import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { supabase } from '../supabase/client';
import { useAuth } from './AuthContext';
import { useToast } from './ToastContext';
import { showBrowserNotification, requestBrowserNotificationPermission } from '../utils/callSounds';

const CallContext = createContext(null);
const ACTIVE_CALL_STORAGE_KEY = 'studyspace_active_call';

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
  const [peerUser, setPeerUser] = useState(null); // primary caller/callee for display
  const [remotePeers, setRemotePeers] = useState([]); // [{ user, stream }]
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [durationSec, setDurationSec] = useState(0);
  const [localStream, setLocalStream] = useState(null);

  const localStreamRef = useRef(null);
  const roomChannelRef = useRef(null);
  const roomSubscribedRef = useRef(false);
  const activeRoomIdRef = useRef(null);
  const incomingInviteRef = useRef(null);
  const peersMapRef = useRef(new Map()); // peerId -> { pc, user, stream, pendingIce: [], localIce: [] }
  const orphanIceRef = useRef(new Map()); // peerId -> candidate[]
  const callStateRef = useRef('idle');
  callStateRef.current = callState;

  const mySummary = useCallback(
    () => ({
      id: user?.id,
      nickname: profile?.nickname || profile?.username || 'Student',
      username: profile?.username || 'student',
      avatar_url: profile?.avatar_url || null,
      is_verified: profile?.is_verified,
      is_gold_verified: profile?.is_gold_verified,
      is_platform_owner: profile?.is_platform_owner,
    }),
    [user?.id, profile]
  );

  const syncRemotePeersState = useCallback(() => {
    const list = [];
    for (const entry of peersMapRef.current.values()) {
      list.push({ user: entry.user, stream: entry.stream });
    }
    setRemotePeers(list);
  }, []);

  const cleanupCall = useCallback((clearPersisted = true) => {
    if (clearPersisted) {
      try {
        sessionStorage.removeItem(ACTIVE_CALL_STORAGE_KEY);
      } catch {
        // ignore
      }
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    for (const entry of peersMapRef.current.values()) {
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    peersMapRef.current.clear();
    orphanIceRef.current.clear();

    if (roomChannelRef.current && supabase) {
      supabase.removeChannel(roomChannelRef.current);
      roomChannelRef.current = null;
    }
    roomSubscribedRef.current = false;
    activeRoomIdRef.current = null;
    incomingInviteRef.current = null;
    setLocalStream(null);
    setRemotePeers([]);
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
    const timer = setInterval(() => setDurationSec((s) => s + 1), 1000);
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

  const createPeerEntry = useCallback(
    (remoteUser, roomId) => {
      const existing = peersMapRef.current.get(remoteUser.id);
      if (existing) {
        try {
          existing.pc.close();
        } catch {
          // ignore
        }
      }

      const pc = new RTCPeerConnection(ICE_SERVERS);
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => pc.addTrack(track, localStreamRef.current));
      }

      const remoteStream = new MediaStream();
      const bufferedOrphans = orphanIceRef.current.get(remoteUser.id) || [];
      orphanIceRef.current.delete(remoteUser.id);
      const entry = {
        pc,
        user: remoteUser,
        stream: remoteStream,
        pendingIce: [...bufferedOrphans],
        localIce: [],
      };
      peersMapRef.current.set(remoteUser.id, entry);
      syncRemotePeersState();

      pc.ontrack = (event) => {
        const incomingTracks = event.streams?.[0]?.getTracks() || (event.track ? [event.track] : []);
        for (const t of incomingTracks) {
          if (!entry.stream.getTracks().some((ex) => ex.id === t.id)) {
            entry.stream.addTrack(t);
          }
        }
        entry.stream = new MediaStream(entry.stream.getTracks());
        syncRemotePeersState();
      };

      pc.onicecandidate = (event) => {
        if (!event.candidate) return;
        const cand = event.candidate.toJSON();
        entry.localIce.push(cand);
        if (roomChannelRef.current && roomSubscribedRef.current) {
          roomChannelRef.current
            .send({
              type: 'broadcast',
              event: 'room-ice',
              payload: { from: user?.id, to: remoteUser.id, roomId, candidate: cand },
            })
            .catch(() => {});
        }
      };

      const checkConn = () => {
        if (
          pc.connectionState === 'connected' ||
          pc.iceConnectionState === 'connected' ||
          pc.iceConnectionState === 'completed'
        ) {
          setCallState('connected');
        }
      };
      pc.onconnectionstatechange = checkConn;
      pc.oniceconnectionstatechange = checkConn;

      return entry;
    },
    [user?.id, syncRemotePeersState]
  );

  const joinRoomChannel = useCallback(
    (roomId) =>
      new Promise((resolve) => {
        if (!supabase || !roomId) {
          resolve(null);
          return;
        }
        if (roomChannelRef.current) {
          supabase.removeChannel(roomChannelRef.current);
        }
        roomSubscribedRef.current = false;

        const ch = supabase
          .channel(`call-room-${roomId}`)
          .on('broadcast', { event: 'room-join' }, async ({ payload }) => {
            const newcomer = payload?.user;
            if (!newcomer?.id || newcomer.id === user?.id) return;
            setCallState((st) => (st === 'outgoing' ? 'connecting' : st));

            const entry = createPeerEntry(newcomer, roomId);
            const offer = await entry.pc.createOffer();
            await entry.pc.setLocalDescription(offer);
            await new Promise((r) => setTimeout(r, 250));

            ch.send({
              type: 'broadcast',
              event: 'room-offer',
              payload: {
                roomId,
                to: newcomer.id,
                from: mySummary(),
                sdp: entry.pc.localDescription,
                candidates: [...entry.localIce],
              },
            }).catch(() => {});
          })
          .on('broadcast', { event: 'room-offer' }, async ({ payload }) => {
            if (!payload || payload.to !== user?.id || !payload.from?.id) return;
            const entry = createPeerEntry(payload.from, roomId);
            await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            for (const c of [...(payload.candidates || []), ...entry.pendingIce]) {
              try {
                await entry.pc.addIceCandidate(new RTCIceCandidate(c));
              } catch {
                // ignore
              }
            }
            entry.pendingIce = [];

            const answer = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(answer);
            await new Promise((r) => setTimeout(r, 250));

            ch.send({
              type: 'broadcast',
              event: 'room-answer',
              payload: {
                roomId,
                to: payload.from.id,
                from: mySummary(),
                sdp: entry.pc.localDescription,
                candidates: [...entry.localIce],
              },
            }).catch(() => {});
          })
          .on('broadcast', { event: 'room-answer' }, async ({ payload }) => {
            if (!payload || payload.to !== user?.id || !payload.from?.id) return;
            const entry = peersMapRef.current.get(payload.from.id);
            if (!entry || entry.pc.signalingState === 'stable') return;
            await entry.pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
            for (const c of [...(payload.candidates || []), ...entry.pendingIce]) {
              try {
                await entry.pc.addIceCandidate(new RTCIceCandidate(c));
              } catch {
                // ignore
              }
            }
            entry.pendingIce = [];
          })
          .on('broadcast', { event: 'room-ice' }, async ({ payload }) => {
            if (!payload || payload.to !== user?.id || !payload.from || !payload.candidate) return;
            const entry = peersMapRef.current.get(payload.from);
            if (!entry) {
              const prev = orphanIceRef.current.get(payload.from) || [];
              prev.push(payload.candidate);
              orphanIceRef.current.set(payload.from, prev);
              return;
            }
            if (entry.pc.remoteDescription) {
              try {
                await entry.pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
              } catch {
                // ignore
              }
            } else {
              entry.pendingIce.push(payload.candidate);
            }
          })
          .on('broadcast', { event: 'room-leave' }, ({ payload }) => {
            if (!payload?.from || payload.from === user?.id) return;
            const entry = peersMapRef.current.get(payload.from);
            if (entry) {
              try {
                entry.pc.close();
              } catch {
                // ignore
              }
              peersMapRef.current.delete(payload.from);
              syncRemotePeersState();
            }
            if (peersMapRef.current.size === 0 && callStateRef.current === 'connected') {
              toast('Call ended.', 'info');
              cleanupCall();
            }
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              roomSubscribedRef.current = true;
              resolve(ch);
            }
          });

        roomChannelRef.current = ch;
        setTimeout(() => resolve(ch), 3000);
      }),
    [user?.id, createPeerEntry, mySummary, syncRemotePeersState, cleanupCall, toast]
  );

  // Listen for incoming call invites on user's ring channel
  useEffect(() => {
    if (!supabase || !user?.id) return;

    const ringChannel = supabase
      .channel(`call-ring-${user.id}`)
      .on('broadcast', { event: 'call-room-invite' }, ({ payload }) => {
        if (!payload || payload.fromUser?.id === user.id) return;
        if (callStateRef.current !== 'idle') {
          sendSignalToUser(payload.fromUser.id, 'call-decline', {
            roomId: payload.roomId,
            fromName: profile?.nickname || 'User',
          });
          return;
        }
        activeRoomIdRef.current = payload.roomId;
        incomingInviteRef.current = payload;
        setPeerUser(payload.fromUser);
        setCallMode(payload.mode === 'video' ? 'video' : 'audio');
        setCallState('incoming');
        showBrowserNotification({
          title: `${payload.fromUser?.nickname || 'Someone'} is calling...`,
          body: `Incoming ${payload.mode === 'video' ? 'video' : 'voice'} call on StudySpace`,
          tag: `call-${payload.roomId}`,
        });
      })
      .on('broadcast', { event: 'call-decline' }, ({ payload }) => {
        if (payload?.roomId === activeRoomIdRef.current && peersMapRef.current.size === 0) {
          toast(`${payload.fromName || 'User'} declined the call.`, 'info');
          cleanupCall();
        } else if (payload?.roomId === activeRoomIdRef.current) {
          toast(`${payload.fromName || 'User'} declined.`, 'info');
        }
      })
      .on('broadcast', { event: 'call-cancel' }, ({ payload }) => {
        if (payload?.roomId && payload.roomId === activeRoomIdRef.current) {
          toast('Missed call.', 'info');
          cleanupCall();
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ringChannel);
    };
  }, [user?.id, profile?.nickname, cleanupCall, sendSignalToUser, toast]);

  const getMediaWithFallback = async (mode) => {
    try {
      return await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
    } catch (err) {
      if (mode === 'video') {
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
        toast('You are already in a call. Use "+ Add Person" to add them.', 'info');
        return;
      }

      try {
        const stream = await getMediaWithFallback(mode);
        localStreamRef.current = stream;
        setLocalStream(stream);

        const roomId = `${user.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        activeRoomIdRef.current = roomId;
        setPeerUser(targetUser);
        setCallMode(mode);
        setCallState('outgoing');
        requestBrowserNotificationPermission();
        sessionStorage.setItem(
          ACTIVE_CALL_STORAGE_KEY,
          JSON.stringify({ roomId, mode, peerUser: targetUser, savedAt: Date.now() })
        );

        await joinRoomChannel(roomId);

        sendSignalToUser(targetUser.id, 'call-room-invite', {
          roomId,
          mode,
          fromUser: mySummary(),
        });
      } catch (err) {
        cleanupCall();
        toast(
          err?.message || 'Could not access microphone/camera. Please allow permissions.',
          'error'
        );
      }
    },
    [user?.id, joinRoomChannel, sendSignalToUser, mySummary, cleanupCall, toast]
  );

  const inviteToCall = useCallback(
    (targetUser) => {
      if (!activeRoomIdRef.current || !targetUser?.id) return;
      if (targetUser.id === user?.id || peersMapRef.current.has(targetUser.id)) {
        toast(`${targetUser.nickname} is already in this call.`, 'info');
        return;
      }
      sendSignalToUser(targetUser.id, 'call-room-invite', {
        roomId: activeRoomIdRef.current,
        mode: callMode,
        fromUser: mySummary(),
      });
      toast(`Calling ${targetUser.nickname} to join...`, 'info');
    },
    [user?.id, callMode, sendSignalToUser, mySummary, toast]
  );

  const acceptIncomingCall = useCallback(async () => {
    const invite = incomingInviteRef.current;
    if (!invite || !user?.id) return;

    try {
      const mode = invite.mode === 'video' ? 'video' : 'audio';
      const stream = await getMediaWithFallback(mode);
      localStreamRef.current = stream;
      setLocalStream(stream);
      setCallState('connecting');
      requestBrowserNotificationPermission();
      sessionStorage.setItem(
        ACTIVE_CALL_STORAGE_KEY,
        JSON.stringify({
          roomId: invite.roomId,
          mode,
          peerUser: invite.fromUser,
          savedAt: Date.now(),
        })
      );

      const ch = await joinRoomChannel(invite.roomId);
      await ch
        ?.send({
          type: 'broadcast',
          event: 'room-join',
          payload: { roomId: invite.roomId, user: mySummary() },
        })
        .catch(() => {});
    } catch (err) {
      cleanupCall();
      toast(
        err?.message || 'Could not access microphone/camera to answer the call.',
        'error'
      );
    }
  }, [user?.id, joinRoomChannel, mySummary, cleanupCall, toast]);

  const declineIncomingCall = useCallback(() => {
    const roomId = activeRoomIdRef.current;
    const callerId = peerUser?.id;
    if (callerId) {
      sendSignalToUser(callerId, 'call-decline', {
        roomId,
        fromName: profile?.nickname || 'User',
      });
    }
    cleanupCall();
  }, [peerUser?.id, profile?.nickname, sendSignalToUser, cleanupCall]);

  const endCall = useCallback(() => {
    const roomId = activeRoomIdRef.current;
    if (callStateRef.current === 'outgoing' && peerUser?.id) {
      sendSignalToUser(peerUser.id, 'call-cancel', { roomId });
    }
    if (roomChannelRef.current) {
      roomChannelRef.current
        .send({ type: 'broadcast', event: 'room-leave', payload: { roomId, from: user?.id } })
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

  // Auto-rejoin active call room if the user refreshed the browser mid-call
  useEffect(() => {
    if (!supabase || !user?.id) return;
    let raw = null;
    try {
      raw = sessionStorage.getItem(ACTIVE_CALL_STORAGE_KEY);
    } catch {
      raw = null;
    }
    if (!raw) return;

    let saved = null;
    try {
      saved = JSON.parse(raw);
    } catch {
      sessionStorage.removeItem(ACTIVE_CALL_STORAGE_KEY);
      return;
    }
    if (!saved?.roomId || Date.now() - (saved.savedAt || 0) > 2 * 60 * 60 * 1000) {
      sessionStorage.removeItem(ACTIVE_CALL_STORAGE_KEY);
      return;
    }

    (async () => {
      try {
        const mode = saved.mode === 'video' ? 'video' : 'audio';
        const stream = await getMediaWithFallback(mode);
        localStreamRef.current = stream;
        setLocalStream(stream);
        activeRoomIdRef.current = saved.roomId;
        setPeerUser(saved.peerUser || { nickname: 'Call' });
        setCallMode(mode);
        setCallState('connecting');

        const ch = await joinRoomChannel(saved.roomId);
        await ch
          ?.send({
            type: 'broadcast',
            event: 'room-join',
            payload: { roomId: saved.roomId, user: mySummary() },
          })
          .catch(() => {});
      } catch {
        cleanupCall(true);
      }
    })();
  }, [user?.id, joinRoomChannel, mySummary, cleanupCall]);

  useEffect(() => () => cleanupCall(false), [cleanupCall]);

  return (
    <CallContext.Provider
      value={{
        callState,
        callMode,
        peerUser,
        remotePeers,
        muted,
        cameraOff,
        durationSec,
        localStream,
        startCall,
        inviteToCall,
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
