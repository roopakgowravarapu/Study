import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../supabase/client';
import BookLoader from './BookLoader';

export default function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return <Navigate to="/login" replace />;
  }

  if (loading) {
    return (
      <div className="auth-page">
        <BookLoader size="page" label="Loading workspace..." />
      </div>
    );
  }

  if (!user) {
    if (location.pathname && location.pathname !== '/dashboard') {
      sessionStorage.setItem('studyspace_post_auth_redirect', location.pathname);
    }
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
