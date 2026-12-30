import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Users, Check, X, ShieldAlert } from 'lucide-react';
import { supabase } from '../supabase/client';
import { joinSpaceByCode } from '../services/spacesService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useRealtimeTables } from '../utils/realtime';
import { getBannerUrl } from '../utils/banners';
import BookLoader from '../components/BookLoader';

export default function JoinSpaceInvitePage() {
  const { spaceCode } = useParams();
  const navigate = useNavigate();
  const { user, isActingAsStudySpace } = useAuth();
  const { toast } = useToast();

  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [requestSent, setRequestSent] = useState(false);
  const [requestDeclined, setRequestDeclined] = useState(false);
  const [error, setError] = useState('');

  const loadPreview = useCallback(async (silent = false) => {
    if (!spaceCode) return;
    if (!silent) {
      setLoading(true);
      setError('');
    }
    try {
      const { data, error: rpcErr } = await supabase.rpc('get_space_invite_preview', {
        p_space_code: spaceCode,
      });
      if (rpcErr) throw rpcErr;
      setPreview(data);
      if (data?.already_member) {
        navigate(`/space/${data.id}`, { replace: true });
        return;
      }
      if (data?.already_requested) {
        setRequestSent(true);
        setRequestDeclined(false);
      } else if (requestSent) {
        setRequestSent(false);
      }
    } catch (err) {
      if (!silent) {
        setError(err.message || 'Invalid or expired Space invitation link.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [spaceCode, navigate, requestSent]);

  useEffect(() => {
    loadPreview(false);
  }, [spaceCode]);

  useRealtimeTables(
    `invite-live-${preview?.id || spaceCode}-${user?.id || 'anon'}`,
    [
      {
        table: 'space_members',
        event: 'INSERT',
        filter: user?.id ? `user_id=eq.${user.id}` : undefined,
        onEvent: (payload) => {
          if (payload.new?.space_id === preview?.id) {
            toast(`Your request to join "${preview.name}" was accepted!`, 'success');
            navigate(`/space/${preview.id}`, { replace: true });
          }
        },
      },
      {
        table: 'notifications',
        event: 'INSERT',
        filter: user?.id ? `user_id=eq.${user.id}` : undefined,
        onEvent: (payload) => {
          if (payload.new?.type === 'space_join_declined') {
            setRequestSent(false);
            setRequestDeclined(true);
            toast(payload.new?.message || `Your request to join "${preview?.name}" was declined.`, 'info');
          } else if (payload.new?.type === 'space_join_accepted' && preview?.id) {
            navigate(`/space/${preview.id}`, { replace: true });
          }
        },
      },
      {
        table: 'space_join_requests',
        event: '*',
        filter: user?.id ? `user_id=eq.${user.id}` : undefined,
      },
    ],
    () => loadPreview(true),
    Boolean(supabase && user?.id && preview?.id)
  );

  const handleJoin = async () => {
    if (isActingAsStudySpace) {
      toast('The official StudySpace account cannot join user Spaces.', 'error');
      return;
    }
    setJoining(true);
    try {
      const result = await joinSpaceByCode(spaceCode, isActingAsStudySpace);
      const space = result?.space || result;
      if (result?.status === 'pending') {
        setRequestSent(true);
        toast(`Join request sent to ${space.name}'s owner!`, 'info');
      } else {
        toast(`Joined "${space.name}"!`, 'success');
        navigate(`/space/${space.id}`, { replace: true });
      }
    } catch (err) {
      toast(err.message || 'Could not join Space.', 'error');
    } finally {
      setJoining(false);
    }
  };

  if (loading) {
    return (
      <div className="empty-state">
        <BookLoader size="section" label={`Loading Space invitation (${spaceCode})...`} />
      </div>
    );
  }

  if (error || !preview) {
    return (
      <div className="empty-state">
        <h2 style={{ margin: '0 0 8px' }}>Invitation Unavailable</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          {error || 'Space not found.'}
        </p>
        <Link to="/dashboard" className="btn btn-primary">
          Go to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 520, margin: '24px auto' }}>
      <div className="surface-card" style={{ overflow: 'hidden' }}>
        <div
          style={{
            height: 120,
            backgroundImage: `url("${getBannerUrl(preview.banner_url, 3)}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            position: 'relative',
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'flex-end',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(15,23,42,0.3) 0%, rgba(15,23,42,0.78) 100%)',
            }}
          />
          <div style={{ position: 'relative', zIndex: 2, color: '#fff' }}>
            <span className="card-type-badge" style={{ marginBottom: 6 }}>
              Space Invitation • {preview.space_code}
            </span>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{preview.name}</h1>
          </div>
        </div>

        <div style={{ padding: 24 }}>
          <p style={{ margin: '0 0 14px', color: 'var(--text-secondary)', fontSize: 14 }}>
            {preview.description || 'Collaborative Space for sharing and discovering exam resources.'}
          </p>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 16,
              fontSize: 13.5,
              color: 'var(--text-secondary)',
              marginBottom: 22,
            }}
          >
            <span>
              Created by <strong>{preview.owner_nickname}</strong>
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Users size={14} /> {preview.member_count}{' '}
              {preview.member_count === 1 ? 'member' : 'members'}
            </span>
          </div>

          {isActingAsStudySpace ? (
            <div className="alert alert-info">
              <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                The official <strong>@studyspace</strong> account cannot join user Spaces. Switch to
                your personal account to accept this invitation.
              </span>
            </div>
          ) : preview.is_blocked ? (
            <div className="alert alert-error">
              <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>You have been blocked from joining this Space.</span>
            </div>
          ) : preview.already_member ? (
            <div style={{ display: 'flex', gap: 10 }}>
              <Link to={`/space/${preview.id}`} className="btn btn-primary" style={{ flex: 1 }}>
                Already a Member — Open Space
              </Link>
              <Link to="/dashboard" className="btn btn-secondary">
                Dashboard
              </Link>
            </div>
          ) : requestSent ? (
            <div>
              <div className="alert alert-info" style={{ marginBottom: 14 }}>
                <span>
                  Your join request has been sent! Waiting for the Space owner or Host to accept
                  your request.
                </span>
              </div>
              <Link to="/dashboard" className="btn btn-secondary" style={{ width: '100%' }}>
                Back to Dashboard
              </Link>
            </div>
          ) : (
            <div>
              {requestDeclined && (
                <div className="alert alert-error" style={{ marginBottom: 14 }}>
                  <span>Your previous request to join this Space was declined by the owner.</span>
                </div>
              )}
              <div style={{ display: 'flex', gap: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={joining}
                  onClick={handleJoin}
                >
                  <Check size={16} /> {joining ? 'Joining...' : 'Join Space'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => navigate('/dashboard', { replace: true })}
                >
                  <X size={16} /> Decline
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
