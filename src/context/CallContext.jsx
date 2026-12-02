import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { supabase } from '../supabase/client';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';

const CallContext = createContext(null);

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    {
      urls: 'turn:openrelay.metered.ca:80',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
    {
      urls: 'turn:openrelay.metered.ca:443?transport=tcp',
      username: 'openrelayproject',
      credential: 'openrelayproject',
    },
  ],
};

export function CallProvider({ children }) {
  const { user, profile } = useAuth();
  const { toast } = useToast();

  const [callState, setCallState] = useState('idle'); // 'idle' | 'outgoing' | 'incoming' | 'connecting' | 'connected'
  const [callMode, setCallMode] = useState('audio'); // 'audio' | 'video'
  const [peerUser, setPeerUser] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);

  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteMediaStreamRef = useRef(null);
  const sessionChannelRef = useRef(null);
  const sessionSubscribedRef = useRef(false);
  const localIceCandidatesRef = useRef([]);
  const activeCallIdRef = useRef(null);
  const incomingOfferRef = useRef(null);
  const pendingIceRef = useRef([]);
  const callStateRef = useRef('idle');
  callStateRef.current = callState;

  const cleanupCall = useCallback(() => {
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // ignore close error
      }
      pcRef.current = null;
    }
    if (sessionChannelRef.current && supabase) {
      supabase.removeChannel(sessionChannelRef.current);
      sessionChannelRef.current = null;
    }
    sessionSubscribedRef.current = false;
    localIceCandidatesRef.current = [];
    remoteMediaStreamRef.current = null;
    activeCallIdRef.current = null;
    incomingOfferRef.current = null;
    pendingIceRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setPeerUser(null);
    setMuted(false);
    setCameraOff(false);
    setDurationSec(0);
    setCallState('idle');
  }, []);

  useEffect(() => {
    if (callState !== 'connected') {
      setDurationSec(0);
      return;
    }
    const timer = setInterval(() => {
      setDurationSec((s) => s + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [callState]);

  const sendSignalToUser = useCallback((targetUserId, event, payload) => {
    if (!supabase || !targetUserId) return;
    const ch = supabase.channel(`call-ring-${targetUserId}`);
    ch.subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        ch.send({ type: 'broadcast', event, payload }).finally(() => {
          setTimeout(() => supabase.removeChannel(ch), 600);
        });
      }
    });
  }, []);

  const flushLocalIceToSession = useCallback((callId) => {
    const ch = sessionChannelRef.current;
    if (!ch || !sessionSubscribedRef.current || !user?.id) return;
    for (const candidate of localIceCandidatesRef.current) {
      ch.send({
        type: 'broadcast',
        event: 'ice-candidate',
        payload: { from: user.id, callId, candidate },
      }).catch(() => {});
    }
  }, [user?.id]);

  const joinCallSessionChannel = useCallback(
    (callId, onAnswer) =>
      new Promise((resolve) => {
        if (!supabase || !callId) {
          resolve(null);
          return;
        }
        if (sessionChannelRef.current) {
          supabase.removeChannel(sessionChannelRef.current);
        }
        sessionSubscribedRef.current = false;

        const ch = supabase
          .channel(`call-session-${callId}`)
          .on('broadcast', { event: 'ice-candidate' }, async ({ payload }) => {
            if (!payload || payload.from === user?.id || !payload.candidate) return;
            const pc = pcRef.current;
            if (pc && pc.remoteDescription) {
              try {
                await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
              } catch {
                // ignore stale ICE candidate
              }
            } else {
              pendingIceRef.current.push(payload.candidate);
            }
          })
          .on('broadcast', { event: 'call-answer' }, async ({ payload }) => {
            if (!payload || payload.from === user?.id) return;
            await onAnswer?.(payload);
            // Re-send all caller ICE candidates now that callee is definitely subscribed
            flushLocalIceToSession(callId);
          })
          .on('broadcast', { event: 'call-end' }, ({ payload }) => {
            if (!payload || payload.from === user?.id) return;
            toast('Call ended.', 'info');
            cleanupCall();
          })
          .on('broadcast', { event: 'call-decline' }, ({ payload }) => {
            if (!payload || payload.from === user?.id) return;
            toast('Call declined.', 'info');
            cleanupCall();
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              sessionSubscribedRef.current = true;
              flushLocalIceToSession(callId);
              resolve(ch);
            }
          });

        sessionChannelRef.current = ch;
        setTimeout(() => resolve(ch), 3000);
      }),
    [user?.id, cleanupCall, flushLocalIceToSession, toast]
  );

  const createPeerConnection = useCallback(
    (stream, callId) => {
      const pc = new RTCPeerConnection(ICE_SERVERS);
      localIceCandidatesRef.current = [];
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      const remote = new MediaStream();
      remoteMediaStreamRef.current = remote;
      setRemoteStream(remote);

      pc.ontrack = (event) => {
        const target = remoteMediaStreamRef.current || new MediaStream();
        const incomingTracks = event.streams?.[0]?.getTracks() || (event.track ? [event.track] : []);
        for (const t of incomingTracks) {
          if (!target.getTracks().some((existing) => existing.id === t.id)) {
            target.addTrack(t);
          }
        }
        remoteMediaStreamRef.current = target;
        setRemoteStream(new MediaStream(target.getTracks()));
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const jsonCand = event.candidate.toJSON();
        localIceCandidatesRef.current.push(jsonCand);
        if (sessionChannelRef.current && sessionSubscribedRef.current) {
          sessionChannelRef.current
            .send({
              type: 'broadcast',
              event: 'ice-candidate',
              payload: { from: user?.id, callId, candidate: jsonCand },
            })
            .catch(() => {});
        }
      };

      const markConnectedIfReady = () => {
        if (
          pc.connectionState === 'connected' ||
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed'
        ) {
          setCallState('connected');
        } else if (pc.connectionState === 'failed' || pc.iceConnectionState === 'failed') {
          toast('Call connection failed (network/NAT blocked).', 'error');
          cleanupCall();
        }
      };

      pc.onconnectionstatechange = markConnectedIfReady;
      pc.oniceconnectionstatechange = markConnectedIfReady;

      pcRef.current = pc;
      return pc;
    },
    [user?.id, cleanupCall, toast]
  );

  // Listen for incoming call offers on user's ring channel
  useEffect(() => {
    if (!supabase || !user?.id) return;

    const ringChannel = supabase
      .channel(`call-ring-${user.id}`)
      .on('broadcast', { event: 'call-offer' }, ({ payload }) => {
        if (!payload || payload.fromUser?.id === user.id) return;
        if (callStateRef.current !== 'idle') {
          sendSignalToUser(payload.fromUser.id, 'call-decline', {
            callId: payload.callId,
            from: user.id,
          });
          return;
        }
        activeCallIdRef.current = payload.callId;
        incomingOfferRef.current = payload;
        setPeerUser(payload.fromUser);
        setCallMode(payload.mode === 'video' ? 'video' : 'audio');
        setCallState('incoming');
      })
      .on('broadcast', { event: 'call-cancel' }, ({ payload }) => {
        if (payload?.callId && payload.callId === activeCallIdRef.current) {
          toast('Missed call.', 'info');
          cleanupCall();
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ringChannel);
    };
  }, [user?.id, cleanupCall, sendSignalToUser, toast]);

  const getMediaWithFallback = async (mode) => {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
    } catch (err) {
      if (mode === 'video') {
        // Fallback to audio-only if camera is busy (e.g., 2 browsers on same PC)
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        toast('Camera unavailable — joined with audio only.', 'info');
        return audioOnly;
      }
      throw err;
    }
  };

  const startCall = useCallback(
    async (targetUser, mode = 'audio') => {
      if (!supabase || !user?.id || !targetUser?.id) return;
      if (callStateRef.current !== 'idle') {
        toast('You are already in a call.', 'info');
        return;
      }

      try {
        const stream = await getMediaWithFallback(mode);
        localStreamRef.current = stream;
        setLocalStream(stream);

        const callId = `${user.id}-${targetUser.id}-${Date.now()}`;
        activeCallIdRef.current = callId;
        setPeerUser(targetUser);
        setCallMode(mode);
        setCallState('outgoing');

        const pc = createPeerConnection(stream, callId);

        await joinCallSessionChannel(callId, async (answerPayload) => {
          if (!pcRef.current || !answerPayload?.sdp) return;
          if (pcRef.current.signalingState === 'stable') return;
          setCallState('connecting');
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(answerPayload.sdp));
          for (const c of [...pendingIceRef.current, ...(answerPayload.candidates || [])]) {
            try {
              await pcRef.current.addIceCandidate(new RTCIceCandidate(c));
            } catch {
              // ignore
            }
          }
          pendingIceRef.current = [];
        });

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        // Give ICE gatherer 350ms to collect host/srflx candidates to bundle inside the offer
        await new Promise((r) => setTimeout(r, 350));

        sendSignalToUser(targetUser.id, 'call-offer', {
          callId,
          mode,
          sdp: pc.localDescription,
          candidates: [...localIceCandidatesRef.current],
          fromUser: {
            id: user.id,
            nickname: profile?.nickname || profile?.username || 'Student',
            username: profile?.username || 'student',
            avatar_url: profile?.avatar_url || null,
            is_verified: profile?.is_verified,
            is_gold_verified: profile?.is_gold_verified,
            is_platform_owner: profile?.is_platform_owner,
          },
        });
      } catch (err) {
        cleanupCall();
        toast(
          err?.message || 'Could not access microphone/camera. Please allow permissions.',
          'error'
        );
      }
    },
    [
      user,
      profile,
      createPeerConnection,
      joinCallSessionChannel,
      sendSignalToUser,
      cleanupCall,
      toast,
    ]
  );

  const acceptIncomingCall = useCallback(async () => {
    const offerPayload = incomingOfferRef.current;
    if (!offerPayload || !user?.id) return;

    try {
      const mode = offerPayload.mode === 'video' ? 'video' : 'audio';
      const stream = await getMediaWithFallback(mode);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallState('connecting');

      const callId = offerPayload.callId;
      const pc = createPeerConnection(stream, callId);
      const sessionCh = await joinCallSessionChannel(callId);

      await pc.setRemoteDescription(new RTCSessionDescription(offerPayload.sdp));
      for (const c of [...(offerPayload.candidates || []), ...pendingIceRef.current]) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          // ignore
        }
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      await new Promise((r) => setTimeout(r, 350));

      await sessionCh
        ?.send({
          type: 'broadcast',
          event: 'call-answer',
          payload: {
            from: user.id,
            callId,
            sdp: pc.localDescription,
            candidates: [...localIceCandidatesRef.current],
          },
        })
        .catch(() => {});
    } catch (err) {
      cleanupCall();
      toast(
        err?.message || 'Could not access microphone/camera to answer the call.',
        'error'
      );
    }
  }, [user?.id, createPeerConnection, joinCallSessionChannel, cleanupCall, toast]);

  const declineIncomingCall = useCallback(() => {
    const callId = activeCallIdRef.current;
    const callerId = peerUser?.id;
    if (sessionChannelRef.current) {
      sessionChannelRef.current
        .send({ type: 'broadcast', event: 'call-decline', payload: { from: user?.id, callId } })
        .catch(() => {});
    } else if (callerId) {
      sendSignalToUser(callerId, 'call-decline', { from: user?.id, callId });
    }
    cleanupCall();
  }, [peerUser?.id, user?.id, sendSignalToUser, cleanupCall]);

  const endCall = useCallback(() => {
    const callId = activeCallIdRef.current;
    if (callStateRef.current === 'outgoing' && peerUser?.id) {
      sendSignalToUser(peerUser.id, 'call-cancel', { from: user?.id, callId });
    }
    if (sessionChannelRef.current) {
      sessionChannelRef.current
        .send({ type: 'broadcast', event: 'call-end', payload: { from: user?.id, callId } })
        .catch(() => {});
    }
    cleanupCall();
  }, [peerUser?.id, user?.id, sendSignalToUser, cleanupCall]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !muted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  }, [muted]);

  const toggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !cameraOff;
    localStreamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    setCameraOff(next);
  }, [cameraOff]);

  useEffect(() => cleanupCall, [cleanupCall]);

  return (
    <CallContext.Provider
      value={{
        callState,
        callMode,
        peerUser,
        muted,
        cameraOff,
        durationSec,
        localStream,
        remoteStream,
        startCall,
        acceptIncomingCall,
        declineIncomingCall,
        endCall,
        toggleMute,
        toggleCamera,
      }}
    >
      {children}
    </CallContext.Provider>
  );
}

export function useCall() {
  const ctx = useContext(CallContext);
  if (!ctx) throw new Error('useCall must be used within CallProvider');
  return ctx;
}
