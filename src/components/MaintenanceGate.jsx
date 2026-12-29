import { useEffect, useState, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { Wrench, Power, Clock, MessageSquare, Send } from 'lucide-react';
import BookLoader from './BookLoader';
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
  const { user, profile, loading: authLoading } = useAuth();
  const { toast } = useToast();
  const location = useLocation();

  const [maintenance, setMaintenance] = useState(
    () =>
      getLocalCached(MAINT_CACHE_KEY) || {
        enabled: false,
        message: '',
        scheduledAt: null,
        resumeAt: null,
        showResumeTime: false,
        showResumeCountdown: false,
        chatOpen: false,
      }
  );
  const [checking, setChecking] = useState(() => !getLocalCached(MAINT_CACHE_KEY));
  const [toggling, setToggling] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [chatMessages, setChatMessages] = useState([]);
  const [chatText, setChatText] = useState('');
  const [guestName, setGuestName] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const chatChannelRef = useRef(null);
  const maintChatEndRef = useRef(null);
  const clientIdRef = useRef(
    (() => {
      try {
        const existing = sessionStorage.getItem('ss_maint_client_id');
        if (existing) return existing;
        const id = `u_${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem('ss_maint_client_id', id);
        return id;
      } catch {
        return `u_${Math.random().toString(36).slice(2, 10)}`;
      }
    })()
  );
  const autoStartTriggeredRef = useRef(null);
  const autoResumeTriggeredRef = useRef(null);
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
    const onLocalUpdate = (e) => {
      if (e?.detail) {
        setMaintenance(e.detail);
        setLocalCached(MAINT_CACHE_KEY, e.detail);
      } else {
        loadMaintenance();
      }
    };
    window.addEventListener('studyspace:maintenance-updated', onLocalUpdate);
    return () => {
      window.removeEventListener('studyspace:maintenance-updated', onLocalUpdate);
    };
  }, [loadMaintenance]);

  // Poll only when a maintenance schedule (stop or resume) is actively pending
  useEffect(() => {
    if (!maintenance.scheduledAt && !maintenance.resumeAt) return;
    const pollId = setInterval(loadMaintenance, 15000);
    return () => clearInterval(pollId);
  }, [maintenance.scheduledAt, maintenance.resumeAt, loadMaintenance]);

  useRealtimeTables(
    'site-maintenance-mode',
    [{ table: 'site_settings', event: '*', filter: 'key=eq.maintenance_mode' }],
    loadMaintenance,
    Boolean(supabase)
  );

  // Live 1-second tick while stop or resume time is scheduled
  useEffect(() => {
    const hasStopTimer = Boolean(maintenance.scheduledAt && !maintenance.enabled);
    const hasResumeTimer = Boolean(maintenance.resumeAt);
    if (!hasStopTimer && !hasResumeTimer) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [maintenance.scheduledAt, maintenance.resumeAt, maintenance.enabled]);

  // When the scheduled stop second arrives, persist enabled=true if Host is online
  useEffect(() => {
    if (!maintenance.scheduledAt || maintenance.enabled) return;
    if (now < maintenance.scheduledAt) return;
    if (autoStartTriggeredRef.current === maintenance.scheduledAt) return;
    autoStartTriggeredRef.current = maintenance.scheduledAt;

    if (isHost) {
      const nextOpts = {
        stopAt: null,
        resumeAt: maintenance.resumeAt,
        showResumeTime: maintenance.showResumeTime,
        showResumeCountdown: maintenance.showResumeCountdown,
        chatOpen: maintenance.chatOpen,
      };
      hostSetMaintenanceMode(true, maintenance.message, nextOpts)
        .then(() => {
          const next = {
            enabled: true,
            message: maintenance.message,
            scheduledAt: null,
            resumeAt: maintenance.resumeAt,
            showResumeTime: maintenance.showResumeTime,
            showResumeCountdown: maintenance.showResumeCountdown,
            chatOpen: maintenance.chatOpen,
          };
          setMaintenance(next);
          setLocalCached(MAINT_CACHE_KEY, next);
        })
        .catch(() => {});
    }
  }, [
    now,
    maintenance.scheduledAt,
    maintenance.enabled,
    maintenance.message,
    maintenance.resumeAt,
    maintenance.showResumeTime,
    maintenance.showResumeCountdown,
    isHost,
  ]);

  // When the scheduled website start/resume second arrives, bring site back online
  useEffect(() => {
    if (!maintenance.resumeAt) return;
    if (now < maintenance.resumeAt) return;
    if (autoResumeTriggeredRef.current === maintenance.resumeAt) return;
    autoResumeTriggeredRef.current = maintenance.resumeAt;

    if (isHost) {
      hostSetMaintenanceMode(false, maintenance.message, null)
        .then(() => {
          const next = {
            enabled: false,
            message: maintenance.message,
            scheduledAt: null,
            resumeAt: null,
            showResumeTime: false,
            showResumeCountdown: false,
          };
          setMaintenance(next);
          setLocalCached(MAINT_CACHE_KEY, next);
          toast('Scheduled maintenance ended. Website is back online.', 'success');
        })
        .catch(() => {});
    }
  }, [now, maintenance.resumeAt, maintenance.message, isHost, toast]);

  const scheduledRemainingMs =
    maintenance.scheduledAt && !maintenance.enabled ? maintenance.scheduledAt - now : null;
  const resumeExpired = Boolean(maintenance.resumeAt && now >= maintenance.resumeAt);
  const rawMaintenanceOn =
    maintenance.enabled || Boolean(maintenance.scheduledAt && now >= maintenance.scheduledAt);
  const effectiveMaintenanceOn = rawMaintenanceOn && !resumeExpired;
  const resumeRemainingMs =
    effectiveMaintenanceOn && maintenance.resumeAt ? Math.max(0, maintenance.resumeAt - now) : null;

  // Subscribe to Maintenance Chat Broadcast when maintenance is active & chat is open for non-host users
  useEffect(() => {
    if (!supabase || !effectiveMaintenanceOn || !maintenance.chatOpen || isHost) return;
    const channel = supabase.channel('studyspace-maintenance-chat', {
      config: { broadcast: { self: false } },
    });
    channel
      .on('broadcast', { event: 'host_reply' }, ({ payload }) => {
        if (!payload?.text) return;
        if (payload.targetClientId && payload.targetClientId !== clientIdRef.current) return;
        setChatMessages((prev) => [
          ...prev,
          {
            id: payload.id || `h_${Date.now()}`,
            from: 'host',
            senderName: 'Host',
            text: payload.text,
            createdAt: payload.createdAt || Date.now(),
          },
        ]);
      })
      .subscribe();
    chatChannelRef.current = channel;
    return () => {
      chatChannelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [effectiveMaintenanceOn, maintenance.chatOpen, isHost]);

  useEffect(() => {
    maintChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages.length]);

  const handleSendMaintChat = async (e) => {
    e.preventDefault();
    const text = chatText.trim();
    if (!text || !chatChannelRef.current) return;
    const senderName =
      profile?.nickname ||
      user?.email?.split('@')[0] ||
      guestName.trim() ||
      'Student';
    const msg = {
      id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      clientId: clientIdRef.current,
      senderName,
      text,
      createdAt: Date.now(),
    };
    setSendingChat(true);
    try {
      await chatChannelRef.current.send({
        type: 'broadcast',
        event: 'user_msg',
        payload: msg,
      });
      setChatMessages((prev) => [...prev, { ...msg, from: 'me' }]);
      setChatText('');
    } catch {
      toast('Could not send message right now.', 'error');
    } finally {
      setSendingChat(false);
    }
  };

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

  const isHostLoginBypass =
    location.pathname === '/login' &&
    new URLSearchParams(location.search).get('host') === '1';

  if ((checking || authLoading) && !isHost && !isHostLoginBypass) {
    return (
      <div
        className="auth-page"
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <BookLoader size="page" label="Loading StudySpace..." />
      </div>
    );
  }

  if (effectiveMaintenanceOn && !isHost && !isHostLoginBypass) {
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

          {maintenance.resumeAt && (maintenance.showResumeTime || maintenance.showResumeCountdown) && (
            <div
              style={{
                marginTop: 18,
                padding: '12px 14px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                fontSize: 13.5,
              }}
            >
              {maintenance.showResumeTime && (
                <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                  Website starts at:{' '}
                  <strong>
                    {new Date(maintenance.resumeAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'medium',
                    })}
                  </strong>
                </div>
              )}
              {maintenance.showResumeCountdown && resumeRemainingMs !== null && (
                <div style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                  Starts in{' '}
                  <strong style={{ fontVariantNumeric: 'tabular-nums', fontSize: 15 }}>
                    {formatCountdown(resumeRemainingMs)}
                  </strong>
                </div>
              )}
            </div>
          )}

          {maintenance.chatOpen && (
            <div
              style={{
                marginTop: 20,
                padding: 14,
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                textAlign: 'left',
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13.5 }}>
                <MessageSquare size={15} color="var(--accent)" /> Message the Host
              </div>

              {!user && (
                <input
                  type="text"
                  className="form-input"
                  style={{ padding: '6px 10px', fontSize: 13 }}
                  placeholder="Your name (optional)"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                />
              )}

              {chatMessages.length > 0 && (
                <div
                  style={{
                    maxHeight: 160,
                    overflowY: 'auto',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 6,
                    padding: 6,
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                  }}
                >
                  {chatMessages.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: m.from === 'me' ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                        padding: '6px 10px',
                        borderRadius: 8,
                        fontSize: 12.5,
                        backgroundColor: m.from === 'me' ? 'var(--accent-subtle)' : 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <div style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>
                        {m.from === 'me' ? 'You' : 'Host'}
                      </div>
                      <div>{m.text}</div>
                    </div>
                  ))}
                  <div ref={maintChatEndRef} />
                </div>
              )}

              <form onSubmit={handleSendMaintChat} style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ flex: 1, padding: '7px 10px', fontSize: 13 }}
                  placeholder="Type a message to the Host..."
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={sendingChat || !chatText.trim()}
                >
                  <Send size={13} /> Send
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {isHost && scheduledRemainingMs !== null && scheduledRemainingMs > 0 && (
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
