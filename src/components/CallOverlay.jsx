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

function RemotePeerTile({ peer, callMode }) {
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
        backgroundColor: '#0f172a',
        borderRadius: 14,
        overflow: 'hidden',
        width: '100%',
        height: '100%',
        minHeight: callMode === 'video' ? 180 : 140,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        border: '1px solid rgba(255,255,255,0.12)',
      }}
    >
      <audio ref={audioRef} autoPlay playsInline />
      {callMode === 'video' ? (
        <video
          ref={videoRef}
          autoPlay
          muted
          playsInline
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      ) : (
        <div style={{ padding: 20, textAlign: 'center' }}>
          <Avatar src={peer.user?.avatar_url} name={peer.user?.nickname} size={68} />
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          left: 12,
          bottom: 12,
          backgroundColor: 'rgba(15, 23, 42, 0.8)',
          padding: '5px 12px',
          borderRadius: 999,
          fontSize: 12.5,
          fontWeight: 600,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <span>{peer.user?.nickname || 'Participant'}</span>
        <VerifiedBadge profile={peer.user} size={13} />
      </div>
    </div>
  );
}

export default function CallOverlay() {
  const { user, profile } = useAuth();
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
  }, [localStream, callState, callMode, remotePeers.length]);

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
  const isGroup = remotePeers.length > 1;
  const isVideo = callMode === 'video';

  // Proper ordered grid columns based on total visible tiles
  const totalTiles = isGroup && isVideo ? remotePeers.length + 1 : remotePeers.length;
  const gridCols =
    totalTiles <= 1
      ? '1fr'
      : totalTiles === 2
      ? 'repeat(2, minmax(0, 1fr))'
      : totalTiles <= 4
      ? 'repeat(2, minmax(0, 1fr))'
      : 'repeat(3, minmax(0, 1fr))';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9998,
        backgroundColor: callState === 'incoming' ? 'rgba(15, 23, 42, 0.72)' : '#020617',
        backdropFilter: callState === 'incoming' ? 'blur(6px)' : 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: callState === 'incoming' ? 16 : 0,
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
            {isVideo ? 'Incoming Video Call...' : 'Incoming Voice Call...'}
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
              {isVideo ? <Video size={16} /> : <Phone size={16} />} Accept
            </button>
          </div>
        </div>
      ) : (
        <div
          style={{
            width: '100vw',
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
            backgroundColor: '#020617',
            color: '#f8fafc',
          }}
        >
          {/* Top Bar */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '12px 20px',
              backgroundColor: 'rgba(15, 23, 42, 0.9)',
              borderBottom: '1px solid rgba(255,255,255,0.08)',
              flexShrink: 0,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <strong style={{ fontSize: 16 }}>
                {isGroup
                  ? `Group ${isVideo ? 'Video' : 'Voice'} Call (${remotePeers.length + 1})`
                  : peerUser.nickname}
              </strong>
              <span style={{ fontSize: 13, color: '#94a3b8' }}>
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

          {/* Add Person Drawer */}
          {addOpen && (
            <div
              style={{
                padding: '10px 20px',
                backgroundColor: '#1e293b',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                flexShrink: 0,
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

          {/* Fullscreen Video / Participant Grid */}
          <div
            style={{
              position: 'relative',
              flex: 1,
              minHeight: 0,
              padding: 14,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {remotePeers.length === 0 ? (
              <div style={{ textAlign: 'center' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
                  <Avatar src={peerUser.avatar_url} name={peerUser.nickname} size={88} />
                </div>
                <div style={{ fontSize: 20, fontWeight: 700 }}>{peerUser.nickname}</div>
                <div style={{ fontSize: 14, color: '#94a3b8', marginTop: 6 }}>
                  {callState === 'outgoing' ? 'Ringing...' : 'Connecting audio & video...'}
                </div>
              </div>
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '100%',
                  display: 'grid',
                  gridTemplateColumns: gridCols,
                  gridAutoRows: '1fr',
                  gap: 12,
                }}
              >
                {remotePeers.map((peer) => (
                  <RemotePeerTile key={peer.user?.id} peer={peer} callMode={callMode} />
                ))}

                {/* In group video calls, place You cleanly as an ordered tile in the grid */}
                {isGroup && isVideo && (
                  <div
                    style={{
                      position: 'relative',
                      backgroundColor: '#0f172a',
                      borderRadius: 14,
                      overflow: 'hidden',
                      width: '100%',
                      height: '100%',
                      border: '1px solid rgba(255,255,255,0.16)',
                    }}
                  >
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        left: 12,
                        bottom: 12,
                        backgroundColor: 'rgba(15, 23, 42, 0.8)',
                        padding: '5px 12px',
                        borderRadius: 999,
                        fontSize: 12.5,
                        fontWeight: 600,
                      }}
                    >
                      {profile?.nickname || 'You'} (You)
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* In 1-on-1 video calls, show You as a corner PiP over the full-screen remote video */}
            {!isGroup && isVideo && (
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                style={{
                  position: 'absolute',
                  right: 24,
                  bottom: 24,
                  width: 170,
                  height: 120,
                  objectFit: 'cover',
                  borderRadius: 12,
                  border: '2px solid rgba(255,255,255,0.45)',
                  backgroundColor: '#1e293b',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                }}
              />
            )}
          </div>

          {/* Bottom Controls */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              padding: '14px 20px',
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              borderTop: '1px solid rgba(255,255,255,0.08)',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              className="btn btn-secondary"
              onClick={toggleMute}
              title={muted ? 'Unmute' : 'Mute'}
              style={{ borderRadius: 999, padding: '10px 18px' }}
            >
              {muted ? <MicOff size={17} /> : <Mic size={17} />}
              {muted ? 'Unmute' : 'Mute'}
            </button>

            {isVideo && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={toggleCamera}
                title={cameraOff ? 'Turn Camera On' : 'Turn Camera Off'}
                style={{ borderRadius: 999, padding: '10px 18px' }}
              >
                {cameraOff ? <VideoOff size={17} /> : <Video size={17} />}
                {cameraOff ? 'Cam On' : 'Cam Off'}
              </button>
            )}

            <button
              type="button"
              className="btn btn-danger"
              onClick={endCall}
              style={{ borderRadius: 999, padding: '10px 22px' }}
            >
              <PhoneOff size={17} /> End Call
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
