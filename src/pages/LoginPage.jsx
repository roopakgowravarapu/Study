import { useCallback, useState } from 'react';
import { Link, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { BookOpen, AlertCircle, Mail, Lock, Eye, EyeOff, ArrowRight, RotateCcw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isSupabaseConfigured } from '../supabase/client';
import { validateEmail } from '../utils/formatters';
import AuthShell from '../components/AuthShell';
import LaptopIntroScene from '../components/LaptopIntroScene';

export default function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [showIntro, setShowIntro] = useState(
    () => !sessionStorage.getItem('studyspace_intro_seen')
  );

  const handleIntroComplete = useCallback(() => {
    sessionStorage.setItem('studyspace_intro_seen', '1');
    setShowIntro(false);
  }, []);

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
    <>
      {showIntro && <LaptopIntroScene onComplete={handleIntroComplete} />}
      <AuthShell>
      <div className="auth-card">
        <div className="auth-mobile-brand">
          <div className="brand-mark">
            <BookOpen size={18} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: 17 }}>StudySpace</div>
            <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
              Collaborative Exam Resource Workspace
            </div>
          </div>
        </div>

        <div className="auth-card-header">
          <h1 className="auth-title">Welcome back</h1>
          <p className="auth-subtitle">
            Sign in to access your subjects and collaborative Spaces.
          </p>
        </div>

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
            <div className="input-with-icon">
              <Mail size={16} className="input-lead-icon" />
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
          </div>

          <div className="form-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="form-label" htmlFor="login-password">
                Password
              </label>
              <Link
                to="/forgot-password"
                className="auth-inline-link"
              >
                Forgot password?
              </Link>
            </div>
            <div className="input-with-icon input-with-trail">
              <Lock size={16} className="input-lead-icon" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                className="input-trail-btn"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                tabIndex={-1}
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-emerald auth-submit-btn"
            disabled={submitting || !isSupabaseConfigured}
          >
            <span>{submitting ? 'Signing in...' : 'Sign In'}</span>
            {!submitting && <ArrowRight size={16} className="btn-arrow" />}
          </button>
        </form>

        <p className="auth-footer-text">
          Don&apos;t have an account?{' '}
          <Link to="/signup" className="auth-inline-link strong">
            Create one
          </Link>
        </p>

        <div style={{ display: 'flex', justifyContent: 'center' }}>
          <button
            type="button"
            className="intro-replay-btn"
            onClick={() => setShowIntro(true)}
          >
            <RotateCcw size={12} />
            <span>Replay 3D intro</span>
          </button>
        </div>
      </div>
    </AuthShell>
    </>
  );
}
