import { useEffect, useRef, useState } from 'react';
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, UserPlus, X } from 'lucide-react';
import { useCall } from '../context/CallContext';
import { useAuth } from '../context/AuthContext';
import { getFriendsAndRequests } from '../services/socialService';
import { startIncomingRingtone, startRingbackTone, unlockCallAudio } from '../utils/callSounds';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';

function formatCallDuration(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function RemotePeerMedia({ peer, callMode }) {
  const videoRef = useRef(null);
  const audioRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && peer.stream) {
      videoRef.current.srcObject = peer.stream;
      videoRef.current.play?.().catch(() => {});
    }
    if (audioRef.current && peer.stream) {
      audioRef.current.srcObject = peer.stream;
      audioRef.current.play?.().catch(() => {});
    }
  }, [peer.stream, callMode]);

  return (
    <div
      style={{
        position: 'relative',
        backgroundColor: '#020617',
        borderRadius: 10,
        overflow: 'hidden',
        minHeight: callMode === 'video' ? 220 : 120,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid rgba(255,255,255,0.1)',
      }}
    >
      <audio ref={audioRef} autoPlay playsInline />
      {callMode === 'video' ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'cover', minHeight: 220 }}
        />
      ) : (
        <div style={{ padding: 18, textAlign: 'center' }}>
          <Avatar src={peer.user?.avatar_url} name={peer.user?.nickname} size={58} />
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          left: 10,
          bottom: 10,
          backgroundColor: 'rgba(15, 23, 42, 0.78)',
          padding: '4px 10px',
          borderRadius: 999,
          fontSize: 12,
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: 5,
        }}
      >
        <span>{peer.user?.nickname || 'Participant'}</span>
        <VerifiedBadge profile={peer.user} size={12} />
      </div>
    </div>
  );
}

export default function CallOverlay() {
  const { user } = useAuth();
  const {
    callState,
    callMode,
    peerUser,
    remotePeers,
    muted,
    cameraOff,
    durationSec,
    localStream,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
    inviteToCall,
  } = useCall();

  const localVideoRef = useRef(null);
  const [addOpen, setAddOpen] = useState(false);
  const [friends, setFriends] = useState([]);
  const [loadingFriends, setLoadingFriends] = useState(false);

  useEffect(() => {
    const unlock = () => unlockCallAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (callState === 'incoming') return startIncomingRingtone();
    if (callState === 'outgoing') return startRingbackTone();
  }, [callState]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play?.().catch(() => {});
    }
  }, [localStream, callState, callMode]);

  useEffect(() => {
    if (callState === 'idle') setAddOpen(false);
  }, [callState]);

  const handleOpenAdd = async () => {
    if (addOpen) {
      setAddOpen(false);
      return;
    }
    setAddOpen(true);
    if (!user?.id) return;
    setLoadingFriends(true);
    try {
      const data = await getFriendsAndRequests(user.id);
      setFriends(data.friends || []);
    } catch {
      setFriends([]);
    } finally {
      setLoadingFriends(false);
    }
  };

  if (callState === 'idle' || !peerUser) return null;

  const participantIds = new Set(remotePeers.map((p) => p.user?.id));
  const invitableFriends = friends.filter((f) => !participantIds.has(f.id));

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        backgroundColor: 'rgba(15, 23, 42, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      {callState === 'incoming' ? (
        <div
          className="auth-card"
          style={{
            width: '100%',
            maxWidth: 360,
            textAlign: 'center',
            padding: '28px 24px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
            <Avatar src={peerUser.avatar_url} name={peerUser.nickname} size={72} />
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              fontSize: 18,
              fontWeight: 700,
              marginBottom: 4,
            }}
          >
            <span>{peerUser.nickname}</span>
            <VerifiedBadge profile={peerUser} size={16} />
          </div>
          <p style={{ margin: '0 0 22px', color: 'var(--text-secondary)', fontSize: 14 }}>
            {callMode === 'video' ? 'Incoming Video Call...' : 'Incoming Voice Call...'}
          </p>

          <div style={{ display: 'flex', justifyContent: 'center', gap: 16 }}>
            <button
              type="button"
              className="btn btn-danger"
              onClick={declineIncomingCall}
              style={{ borderRadius: 999, padding: '10px 20px' }}
            >
              <PhoneOff size={16} /> Decline
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={acceptIncomingCall}
              style={{
                borderRadius: 999,
                padding: '10px 20px',
                backgroundColor: '#16a34a',
                borderColor: '#16a34a',
              }}
            >
              {callMode === 'video' ? <Video size={16} /> : <Phone size={16} />} Accept
            </button>
          </div>
        </div>
      ) : (
        <div
          className="surface-card"
          style={{
            width: '100%',
            maxWidth: remotePeers.length > 1 || callMode === 'video' ? 840 : 420,
            overflow: 'hidden',
            backgroundColor: '#0f172a',
            color: '#f8fafc',
            borderColor: 'rgba(255,255,255,0.12)',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 18px',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <strong style={{ fontSize: 15 }}>
                {remotePeers.length > 1
                  ? `Group ${callMode === 'video' ? 'Video' : 'Voice'} Call (${remotePeers.length + 1})`
                  : peerUser.nickname}
              </strong>
              <span style={{ fontSize: 12.5, color: '#94a3b8' }}>
                {callState === 'outgoing'
                  ? 'Calling...'
                  : callState === 'connecting'
                  ? 'Connecting...'
                  : formatCallDuration(durationSec)}
              </span>
            </div>

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleOpenAdd}
              style={{ borderRadius: 999 }}
            >
              <UserPlus size={14} /> Add Person
            </button>
          </div>

          {addOpen && (
            <div
              style={{
                padding: '10px 18px',
                backgroundColor: '#1e293b',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                  fontSize: 12.5,
                  color: '#cbd5e1',
                }}
              >
                <span>Add friends to this call:</span>
                <button
                  type="button"
                  onClick={() => setAddOpen(false)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#94a3b8',
                    cursor: 'pointer',
                  }}
                >
                  <X size={14} />
                </button>
              </div>
              {loadingFriends ? (
                <div style={{ fontSize: 12.5, color: '#94a3b8' }}>Loading friends...</div>
              ) : invitableFriends.length === 0 ? (
                <div style={{ fontSize: 12.5, color: '#94a3b8' }}>
                  No other friends available to add.
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {invitableFriends.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        inviteToCall(f);
                        setAddOpen(false);
                      }}
                    >
                      <UserPlus size={13} /> {f.nickname}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ position: 'relative', padding: 14 }}>
            {remotePeers.length === 0 ? (
              <div style={{ padding: '44px 20px', textAlign: 'center' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 12 }}>
                  <Avatar src={peerUser.avatar_url} name={peerUser.nickname} size={74} />
                </div>
                <div style={{ fontSize: 16, fontWeight: 600 }}>{peerUser.nickname}</div>
                <div style={{ fontSize: 13, color: '#94a3b8', marginTop: 4 }}>
                  {callState === 'outgoing' ? 'Ringing...' : 'Connecting audio & video...'}
                </div>
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    remotePeers.length === 1 ? '1fr' : 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: 10,
                  maxHeight: 440,
                  overflowY: 'auto',
                }}
              >
                {remotePeers.map((peer) => (
                  <RemotePeerMedia key={peer.user?.id} peer={peer} callMode={callMode} />
                ))}
              </div>
            )}

            {callMode === 'video' && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                style={{
                  position: 'absolute',
                  right: 22,
                  bottom: 22,
                  width: 132,
                  height: 94,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: '2px solid rgba(255,255,255,0.4)',
                  backgroundColor: '#1e293b',
                }}
              />
            )}
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              padding: '14px 20px',
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={toggleMute}
              title={muted ? 'Unmute' : 'Mute'}
              style={{ borderRadius: 999, padding: '10px 16px' }}
            >
              {muted ? <MicOff size={17} /> : <Mic size={17} />}
              {muted ? 'Unmute' : 'Mute'}
            </button>

            {callMode === 'video' && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={toggleCamera}
                title={cameraOff ? 'Turn Camera On' : 'Turn Camera Off'}
                style={{ borderRadius: 999, padding: '10px 16px' }}
              >
                {cameraOff ? <VideoOff size={17} /> : <Video size={17} />}
                {cameraOff ? 'Cam On' : 'Cam Off'}
              </button>
            )}

            <button
              type="button"
              className="btn btn-danger"
              onClick={endCall}
              style={{ borderRadius: 999, padding: '10px 20px' }}
            >
              <PhoneOff size={17} /> End Call
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
