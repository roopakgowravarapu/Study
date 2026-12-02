import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';

export default function ResetPasswordPage() {
  const { session, loading: authLoading, updatePassword } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasSession, setHasSession] = useState(false);

  useEffect(() => {
    let active = true;

    const resolveRecoverySession = async () => {
      if (!supabase) {
        if (active) setCheckingSession(false);
        return;
      }

      if (session) {
        if (active) {
          setHasSession(true);
          setCheckingSession(false);
        }
        return;
      }

      if (authLoading) return;

      try {
        const searchParams = new URLSearchParams(window.location.search);
        const code = searchParams.get('code');
        const tokenHash = searchParams.get('token_hash');
        const type = searchParams.get('type');

        if (code) {
          const { data, error: exErr } = await supabase.auth.exchangeCodeForSession(code);
          if (!exErr && data?.session) {
            window.history.replaceState(null, '', `${window.location.pathname}#/reset-password`);
            if (active) {
              setHasSession(true);
              setCheckingSession(false);
            }
            return;
          }
        } else if (tokenHash && type === 'recovery') {
          const { data, error: otpErr } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: 'recovery',
          });
          if (!otpErr && data?.session) {
            window.history.replaceState(null, '', `${window.location.pathname}#/reset-password`);
            if (active) {
              setHasSession(true);
              setCheckingSession(false);
            }
            return;
          }
        }

        // Handle double-hash links like #/reset-password#access_token=...&refresh_token=...
        const hash = window.location.hash || '';
        const tokenFragmentIndex = hash.indexOf('access_token=');
        if (tokenFragmentIndex !== -1) {
          const hashParams = new URLSearchParams(hash.slice(tokenFragmentIndex));
          const accessToken = hashParams.get('access_token');
          const refreshToken = hashParams.get('refresh_token');
          if (accessToken && refreshToken) {
            const { data, error: setErr } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (!setErr && data?.session) {
              window.history.replaceState(null, '', `${window.location.pathname}#/reset-password`);
              if (active) {
                setHasSession(true);
                setCheckingSession(false);
              }
              return;
            }
          }
        }

        const {
          data: { session: latestSession },
        } = await supabase.auth.getSession();
        if (active) {
          setHasSession(Boolean(latestSession));
        }
      } catch {
        if (active) setHasSession(false);
      } finally {
        if (active) setCheckingSession(false);
      }
    };

    resolveRecoverySession();
    return () => {
      active = false;
    };
  }, [session, authLoading]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      await updatePassword(password);
      toast('Password updated successfully.', 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not update password.');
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
          <div style={{ fontWeight: 700, fontSize: 18 }}>StudySpace</div>
        </div>

        <h1 style={{ fontSize: 20, fontWeight: 600, margin: '0 0 6px' }}>Set new password</h1>
        <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Choose a strong password for your StudySpace account.
        </p>

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{error}</span>
          </div>
        )}

        {checkingSession ? (
          <div style={{ padding: '16px 0', color: 'var(--text-secondary)', fontSize: 14 }}>
            Verifying reset link...
          </div>
        ) : !hasSession ? (
          <div>
            <div className="alert alert-error" style={{ marginBottom: 16 }}>
              <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                This password reset link is invalid, expired, or was opened in a different browser
                than where it was requested. Please request a new reset link.
              </span>
            </div>
            <Link
              to="/forgot-password"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 14px', textAlign: 'center' }}
            >
              Request New Reset Link
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <div className="form-group">
              <label className="form-label" htmlFor="new-password">
                New password
              </label>
              <input
                id="new-password"
                type="password"
                className="form-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="confirm-password">
                Confirm password
              </label>
              <input
                id="confirm-password"
                type="password"
                className="form-input"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: '100%', padding: '10px 14px' }}
              disabled={submitting}
            >
              {submitting ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
