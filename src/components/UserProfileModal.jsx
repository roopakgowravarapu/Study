import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Users, MessageSquare, Compass } from 'lucide-react';
import Modal from './Modal';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';
import { getUserPublicProfile } from '../services/socialService';
import { formatDate } from '../utils/formatters';

export default function UserProfileModal({ isOpen, onClose, userId }) {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !userId) return;
    setLoading(true);
    setError('');
    getUserPublicProfile(userId)
      .then(setData)
      .catch((err) => setError(err.message || 'Could not load profile.'))
      .finally(() => setLoading(false));
  }, [isOpen, userId]);

  const prof = data?.profile;
  const friends = data?.friends || [];

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Student Profile" maxWidth={480}>
      {loading ? (
        <div style={{ padding: 20, color: 'var(--text-secondary)' }}>Loading profile...</div>
      ) : error || !prof ? (
        <div className="alert alert-error">{error || 'Profile not found.'}</div>
      ) : (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 16 }}>
            <Avatar src={prof.avatar_url} name={prof.nickname} size={62} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 18, display: 'flex', alignItems: 'center', gap: 6 }}>
                <span>{prof.nickname}</span>
                <VerifiedBadge
                  isOwner={prof.is_platform_owner}
                  isGoldVerified={prof.is_gold_verified}
                  globalVerified={prof.is_verified}
                  username={prof.username}
                  verifiedNote={prof.verified_note}
                  affiliatedBy={prof.affiliated_by}
                  size={17}
                />
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-muted)' }}>@{prof.username}</div>
              {(prof.is_verified || prof.is_gold_verified || prof.is_platform_owner) && (
                <div style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 500, marginTop: 3 }}>
                  {prof.verified_note ||
                    `Affiliated by ${prof.affiliated_by || 'StudySpace'}`}
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginTop: 6,
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Calendar size={13} /> Joined {formatDate(prof.created_at)}
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Compass size={13} /> {data.spaces_count || 0} Spaces
                </span>
              </div>
            </div>
          </div>

          {prof.bio && (
            <p
              style={{
                margin: '0 0 16px',
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-app)',
                fontSize: 13.5,
                color: 'var(--text-secondary)',
              }}
            >
              {prof.bio}
            </p>
          )}

          <div style={{ marginBottom: 18 }}>
            <div
              style={{
                fontWeight: 600,
                fontSize: 13.5,
                marginBottom: 8,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Users size={15} /> Friends ({friends.length})
            </div>

            {friends.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
                No friends listed yet.
              </p>
            ) : (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  maxHeight: 200,
                  overflowY: 'auto',
                }}
              >
                {friends.map((f) => (
                  <div
                    key={f.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '7px 10px',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <Avatar src={f.avatar_url} name={f.nickname} size={30} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 4 }}>
                        <span>{f.nickname}</span>
                        <VerifiedBadge
                          isOwner={f.is_platform_owner}
                          globalVerified={f.is_verified}
                          size={13}
                        />
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        @{f.username}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onClose();
                navigate(`/chat/${prof.id}`);
              }}
            >
              <MessageSquare size={15} /> Open Chat
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
