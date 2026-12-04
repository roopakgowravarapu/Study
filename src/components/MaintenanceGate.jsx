import { useEffect, useState, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Wrench, Power, Clock } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import { isHostUser, getMaintenanceMode, hostSetMaintenanceMode } from '../services/hostService';
import { useRealtimeTables } from '../utils/realtime';
import { getLocalCached, setLocalCached } from '../utils/cache';

const MAINT_CACHE_KEY = 'site_maintenance_mode';

function formatCountdown(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export default function MaintenanceGate({ children }) {
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const location = useLocation();

  const [maintenance, setMaintenance] = useState(
    () => getLocalCached(MAINT_CACHE_KEY) || { enabled: false, message: '', scheduledAt: null }
  );
  const [checking, setChecking] = useState(() => !getLocalCached(MAINT_CACHE_KEY));
  const [toggling, setToggling] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const autoTriggeredRef = useRef(null);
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

  // Live 1-second tick while maintenance is scheduled
  useEffect(() => {
    if (!maintenance.scheduledAt || maintenance.enabled) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [maintenance.scheduledAt, maintenance.enabled]);

  // When the scheduled second arrives, persist enabled=true if Host is online
  useEffect(() => {
    if (!maintenance.scheduledAt || maintenance.enabled) return;
    if (now < maintenance.scheduledAt) return;
    if (autoTriggeredRef.current === maintenance.scheduledAt) return;
    autoTriggeredRef.current = maintenance.scheduledAt;

    if (isHost) {
      hostSetMaintenanceMode(true, maintenance.message, null)
        .then(() => {
          const next = { enabled: true, message: maintenance.message, scheduledAt: null };
          setMaintenance(next);
          setLocalCached(MAINT_CACHE_KEY, next);
        })
        .catch(() => {});
    }
  }, [now, maintenance.scheduledAt, maintenance.enabled, maintenance.message, isHost]);

  const scheduledRemainingMs =
    maintenance.scheduledAt && !maintenance.enabled ? maintenance.scheduledAt - now : null;
  const effectiveMaintenanceOn =
    maintenance.enabled || (maintenance.scheduledAt && now >= maintenance.scheduledAt);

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

  if (effectiveMaintenanceOn && !isHost && location.pathname !== '/login') {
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
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14.5, lineHeight: 1.55 }}>
            {maintenance.message ||
              'The server is currently under maintenance. Please check back shortly.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {scheduledRemainingMs !== null && scheduledRemainingMs > 0 && (
        <div
          style={{
            backgroundColor: '#eff6ff',
            color: '#1e3a8a',
            borderBottom: '1px solid #bfdbfe',
            padding: '7px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 10,
            flexWrap: 'wrap',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <Clock size={14} />
          <span>
            Scheduled maintenance starts in{' '}
            <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
              {formatCountdown(scheduledRemainingMs)}
            </strong>
          </span>
        </div>
      )}
      {effectiveMaintenanceOn && isHost && (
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
