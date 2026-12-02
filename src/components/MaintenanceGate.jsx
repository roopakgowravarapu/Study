import { useEffect, useState, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Wrench, Shield, Power } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import { isHostUser, getMaintenanceMode, hostSetMaintenanceMode } from '../services/hostService';
import { useRealtimeTables } from '../utils/realtime';
import { getLocalCached, setLocalCached } from '../utils/cache';

const MAINT_CACHE_KEY = 'site_maintenance_mode';

export default function MaintenanceGate({ children }) {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [maintenance, setMaintenance] = useState(
    () => getLocalCached(MAINT_CACHE_KEY) || { enabled: false, message: '' }
  );
  const [checking, setChecking] = useState(() => !getLocalCached(MAINT_CACHE_KEY));
  const [toggling, setToggling] = useState(false);
  const isHost = isHostUser(user);

  const loadMaintenance = useCallback(async () => {
    try {
      const state = await getMaintenanceMode();
      setMaintenance(state);
      setLocalCached(MAINT_CACHE_KEY, state);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    loadMaintenance();
  }, [loadMaintenance]);

  useRealtimeTables(
    'site-maintenance-mode',
    [{ table: 'site_settings', event: '*', filter: 'key=eq.maintenance_mode' }],
    loadMaintenance,
    Boolean(supabase)
  );

  const handleTurnOff = async () => {
    setToggling(true);
    try {
      await hostSetMaintenanceMode(false, maintenance.message);
      const next = { ...maintenance, enabled: false };
      setMaintenance(next);
      setLocalCached(MAINT_CACHE_KEY, next);
      toast('Maintenance Mode turned off. Site is live for everyone.', 'success');
    } catch (err) {
      toast(err.message || 'Could not disable maintenance mode.', 'error');
    } finally {
      setToggling(false);
    }
  };

  if ((checking || authLoading) && !isHost && location.pathname !== '/login') {
    return (
      <div
        className="auth-page"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-secondary)',
          fontSize: 14,
        }}
      >
        Loading StudySpace...
      </div>
    );
  }

  if (maintenance.enabled && !isHost && location.pathname !== '/login') {
    return (
      <div
        className="auth-page"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
          textAlign: 'center',
        }}
      >
        <div className="auth-card" style={{ maxWidth: 440, padding: '36px 28px' }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              backgroundColor: 'rgba(245, 158, 11, 0.14)',
              color: '#d97706',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <Wrench size={28} />
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 700 }}>
            Server is Under Maintenance
          </h1>
          <p style={{ margin: '0 0 20px', color: 'var(--text-secondary)', fontSize: 14.5, lineHeight: 1.55 }}>
            {maintenance.message ||
              'The server is currently under maintenance. Please check back shortly.'}
          </p>
          {!user && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => navigate('/login')}
            >
              <Shield size={14} /> Host Sign In
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {maintenance.enabled && isHost && (
        <div
          style={{
            backgroundColor: '#fef3c7',
            color: '#92400e',
            borderBottom: '1px solid #fcd34d',
            padding: '8px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 12,
            flexWrap: 'wrap',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Wrench size={14} /> Maintenance Mode is ON — users see: "{maintenance.message || 'Server is under maintenance.'}"
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleTurnOff}
            disabled={toggling}
            style={{ padding: '4px 10px', fontSize: 12 }}
          >
            <Power size={12} /> {toggling ? 'Turning off...' : 'Turn Off Maintenance'}
          </button>
        </div>
      )}
      {children}
    </>
  );
}
