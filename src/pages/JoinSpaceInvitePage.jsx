import { useEffect, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { joinSpaceByCode } from '../services/spacesService';
import { useToast } from '../context/ToastContext';

export default function JoinSpaceInvitePage() {
  const { spaceCode } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!spaceCode) return;
    joinSpaceByCode(spaceCode)
      .then((space) => {
        toast(`Joined "${space.name}"!`, 'success');
        navigate(`/space/${space.id}`, { replace: true });
      })
      .catch((err) => {
        setError(err.message || 'Could not join Space.');
      });
  }, [spaceCode, navigate, toast]);

  return (
    <div className="empty-state">
      {error ? (
        <>
          <h2 style={{ margin: '0 0 8px' }}>Invitation Issue</h2>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>{error}</p>
          <Link to="/dashboard" className="btn btn-primary">
            Go to Dashboard
          </Link>
        </>
      ) : (
        <p style={{ color: 'var(--text-secondary)' }}>Joining Space {spaceCode}...</p>
      )}
    </div>
  );
}
