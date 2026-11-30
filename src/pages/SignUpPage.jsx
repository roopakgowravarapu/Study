import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { BookOpen, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../supabase/client';
import { validateEmail, validateUsername } from '../utils/formatters';

export default function SignUpPage() {
  const { user, signUp } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const saved = sessionStorage.getItem('studyspace_post_auth_redirect');
    if (saved) {
      sessionStorage.removeItem('studyspace_post_auth_redirect');
      return <Navigate to={saved} replace />;
    }
    return <Navigate to="/dashboard" replace />;
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (!validateEmail(email)) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!validateUsername(username)) {
      setError('Username must be 3–30 characters (letters, numbers, and underscores only).');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await signUp({ email, username, password });
      if (data?.session) {
        const saved = sessionStorage.getItem('studyspace_post_auth_redirect');
        if (saved) sessionStorage.removeItem('studyspace_post_auth_redirect');
        navigate(saved || '/dashboard', { replace: true });
      } else {
        setSuccessMsg(
          'Account created! Please check your email inbox to confirm your address before signing in.'
        );
      }
    } catch (err) {
      setError(err.message || 'Unable to create account.');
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

        <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 6px' }}>Create your account</h1>
        <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Build your personal study library and collaborate in Spaces.
        </p>

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="alert alert-success">
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="signup-email">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              className="form-input"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
            />
            <span className="form-hint">Your email is kept private and never shown to other students.</span>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="signup-username">
              Username
            </label>
            <input
              id="signup-username"
              type="text"
              className="form-input"
              placeholder="e.g. alex_cs24"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
            <span className="form-hint">3–30 characters, letters, numbers, or underscores.</span>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="signup-password">
              Password
            </label>
            <input
              id="signup-password"
              type="password"
              className="form-input"
              placeholder="At least 6 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '10px 14px' }}
            disabled={submitting || !isSupabaseConfigured}
          >
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <p style={{ margin: '20px 0 0', textAlign: 'center', fontSize: 13, color: 'var(--text-secondary)' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: 'var(--accent)', fontWeight: 600 }}>
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
