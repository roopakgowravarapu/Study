import { useEffect, useRef } from 'react';
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff } from 'lucide-react';
import { useCall } from '../context/CallContext';
import { startIncomingRingtone, startRingbackTone, unlockCallAudio } from '../utils/callSounds';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';

function formatCallDuration(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

export default function CallOverlay() {
  const {
    callState,
    callMode,
    peerUser,
    muted,
    cameraOff,
    durationSec,
    localStream,
    remoteStream,
    acceptIncomingCall,
    declineIncomingCall,
    endCall,
    toggleMute,
    toggleCamera,
  } = useCall();

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  useEffect(() => {
    const unlock = () => unlockCallAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => {
    if (callState === 'incoming') {
      return startIncomingRingtone();
    }
    if (callState === 'outgoing') {
      return startRingbackTone();
    }
  }, [callState]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
      localVideoRef.current.play?.().catch(() => {});
    }
  }, [localStream, callState, callMode]);

  useEffect(() => {
    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
      remoteVideoRef.current.play?.().catch(() => {});
    }
    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
      remoteAudioRef.current.play?.().catch(() => {});
    }
  }, [remoteStream, callState, callMode]);

  if (callState === 'idle' || !peerUser) return null;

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
      <audio ref={remoteAudioRef} autoPlay playsInline />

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
            maxWidth: callMode === 'video' ? 760 : 380,
            overflow: 'hidden',
            backgroundColor: '#0f172a',
            color: '#f8fafc',
            borderColor: 'rgba(255,255,255,0.12)',
          }}
        >
          {callMode === 'video' ? (
            <div style={{ position: 'relative', height: 440, backgroundColor: '#020617' }}>
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <video
                ref={localVideoRef}
                autoPlay
                muted
                playsInline
                style={{
                  position: 'absolute',
                  right: 14,
                  bottom: 14,
                  width: 140,
                  height: 100,
                  objectFit: 'cover',
                  borderRadius: 10,
                  border: '2px solid rgba(255,255,255,0.35)',
                  backgroundColor: '#1e293b',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: 14,
                  top: 14,
                  backgroundColor: 'rgba(15, 23, 42, 0.72)',
                  padding: '6px 12px',
                  borderRadius: 999,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <strong>{peerUser.nickname}</strong>
                <span style={{ color: '#94a3b8' }}>
                  {callState === 'outgoing'
                    ? 'Calling...'
                    : callState === 'connecting'
                    ? 'Connecting...'
                    : formatCallDuration(durationSec)}
                </span>
              </div>
            </div>
          ) : (
            <div style={{ padding: '36px 24px 24px', textAlign: 'center' }}>
              <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14 }}>
                <Avatar src={peerUser.avatar_url} name={peerUser.nickname} size={76} />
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
              <div style={{ fontSize: 13.5, color: '#94a3b8' }}>
                {callState === 'outgoing'
                  ? 'Calling...'
                  : callState === 'connecting'
                  ? 'Connecting...'
                  : formatCallDuration(durationSec)}
              </div>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 14,
              padding: '16px 20px',
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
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
