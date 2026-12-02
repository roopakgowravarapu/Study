import { useState } from 'react';
import { Link, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { BookOpen, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../supabase/client';
import { validateEmail } from '../utils/formatters';

export default function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const saved = sessionStorage.getItem('studyspace_post_auth_redirect');
    const dest = saved || location.state?.from?.pathname || '/dashboard';
    if (saved) sessionStorage.removeItem('studyspace_post_auth_redirect');
    return <Navigate to={dest} replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      await signIn({ email, password });
      const saved = sessionStorage.getItem('studyspace_post_auth_redirect');
      const dest = saved || location.state?.from?.pathname || '/dashboard';
      if (saved) sessionStorage.removeItem('studyspace_post_auth_redirect');
      navigate(dest, { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <div className="brand-mark">
            <BookOpen size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 18 }}>StudySpace</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
              Collaborative Exam Resource Workspace
            </div>
          </div>
        </div>

        <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 6px' }}>Welcome back</h1>
        <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Sign in to access your subjects and collaborative Spaces.
        </p>

        {!isSupabaseConfigured && (
          <div className="alert alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              Supabase is not configured. Add <code>VITE_SUPABASE_URL</code> and{' '}
              <code>VITE_SUPABASE_ANON_KEY</code> in your environment variables.
            </div>
          </div>
        )}

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Email address
            </label>
            <input
              id="login-email"
              type="email"
              className="form-input"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label" htmlFor="login-password">
                Password
              </label>
              <Link
                to="/forgot-password"
                style={{ fontSize: 12.5, color: 'var(--accent)', fontWeight: 500 }}
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="login-password"
              type="password"
              className="form-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{
              width: '100%',
              padding: '10px 14px',
              backgroundColor: '#22c55e',
              borderColor: '#22c55e',
              color: '#ffffff',
            }}
            disabled={submitting || !isSupabaseConfigured}
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p style={{ margin: '20px 0 0', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
          Don&apos;t have an account?{' '}
          <Link to="/signup" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}
