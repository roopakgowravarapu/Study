import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  Shield,
  Users,
  Compass,
  Ban,
  Edit3,
  Trash2,
  Unlock,
  Search,
  ExternalLink,
  BadgeCheck,
  Wrench,
  Clock,
  X,
  MessageSquare,
  Send,
} from 'lucide-react';
import { supabase } from '../supabase/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Avatar from '../components/Avatar';
import Modal from '../components/Modal';
import VerifiedBadge, { ScallopedTick, StudySpaceLogoIcon } from '../components/VerifiedBadge';
import BookLoader from '../components/BookLoader';
import { getLocalCached, setLocalCached, dedupeRequest, invalidateCache } from '../utils/cache';
import {
  isHostUser,
  getHostDashboardData,
  hostRenameUser,
  hostDeleteUser,
  hostBlockUserFromSpace,
  hostUnblockUserFromSpace,
  hostDeleteSpace,
  hostSetUserVerified,
  hostSetSpaceMemberVerified,
  getMaintenanceMode,
  hostSetMaintenanceMode,
  hostSetUserBadge,
  getRegistrationsEnabled,
  hostSetRegistrationsEnabled,
} from '../services/hostService';
import { formatDate } from '../utils/formatters';

export default function HostPanelPage() {
  const { user, onlineUserIds, onlineCount } = useAuth();
  const { toast } = useToast();

  const [tab, setTab] = useState('users'); // 'users' | 'spaces' | 'blocked'
  const [data, setData] = useState({ users: [], spaces: [], blocked: [] });
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  const [renamingUser, setRenamingUser] = useState(null);
  const [newNickname, setNewNickname] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [saving, setSaving] = useState(false);
  const [maintenanceOn, setMaintenanceOn] = useState(false);
  const [maintenanceMsg, setMaintenanceMsg] = useState('');
  const [scheduledAt, setScheduledAt] = useState(null);
  const [resumeAt, setResumeAt] = useState(null);
  const [showResumeTime, setShowResumeTime] = useState(true);
  const [showResumeCountdown, setShowResumeCountdown] = useState(true);
  const [schedMins, setSchedMins] = useState('1');
  const [schedSecs, setSchedSecs] = useState('0');
  const [schedDateTime, setSchedDateTime] = useState('');
  const [resumeMins, setResumeMins] = useState('5');
  const [resumeSecs, setResumeSecs] = useState('0');
  const [resumeDateTime, setResumeDateTime] = useState('');
  const [schedNow, setSchedNow] = useState(() => Date.now());
  const [togglingMaintenance, setTogglingMaintenance] = useState(false);
  const [previewMaintOpen, setPreviewMaintOpen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [maintChatMessages, setMaintChatMessages] = useState(() => {
    try {
      const raw = localStorage.getItem('studyspace_maint_chat_host');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [hostReplyText, setHostReplyText] = useState('');
  const [replyTargetClientId, setReplyTargetClientId] = useState(null);
  const hostChatChannelRef = useRef(null);
  const hostChatEndRef = useRef(null);
  const [registrationsOn, setRegistrationsOn] = useState(true);
  const [togglingRegistrations, setTogglingRegistrations] = useState(false);

  const [badgeUser, setBadgeUser] = useState(null);
  const [badgeVerType, setBadgeVerType] = useState('none'); // 'none' | 'blue' | 'gold'
  const [badgeVerDesc, setBadgeVerDesc] = useState('');
  const [badgeAffMode, setBadgeAffMode] = useState('none'); // 'none' | 'studyspace' | 'self' | 'other'
  const [badgeAffAccountId, setBadgeAffAccountId] = useState('');
  const [badgeAffSearch, setBadgeAffSearch] = useState('');
  const [badgeAffDesc, setBadgeAffDesc] = useState('');

  const isHost = isHostUser(user);

  const loadData = useCallback(async () => {
    if (!isHost || !user?.id) return;
    const cacheKey = `host_dashboard:${user.id}`;
    const cached = getLocalCached(cacheKey);
    if (cached) {
      setData(cached.data || { users: [], spaces: [], blocked: [] });
      setMaintenanceOn(Boolean(cached.maint?.enabled));
      setScheduledAt(cached.maint?.scheduledAt || null);
      setResumeAt(cached.maint?.resumeAt || null);
      setChatOpen(Boolean(cached.maint?.chatOpen));
      if (cached.maint?.resumeAt) {
        setShowResumeTime(Boolean(cached.maint?.showResumeTime));
        setShowResumeCountdown(Boolean(cached.maint?.showResumeCountdown));
      }
      setRegistrationsOn(cached.regEnabled !== false);
      setMaintenanceMsg(
        cached.maint?.message || 'The server is currently under maintenance. Please check back shortly.'
      );
      setLoading(false);
    } else {
      setLoading(true);
    }
    try {
      const [res, maint, regEnabled] = await dedupeRequest(cacheKey, () =>
        Promise.all([
          getHostDashboardData(),
          getMaintenanceMode().catch(() => ({ enabled: false })),
          getRegistrationsEnabled().catch(() => true),
        ])
      );
      setData(res || { users: [], spaces: [], blocked: [] });
      setMaintenanceOn(Boolean(maint?.enabled));
      setScheduledAt(maint?.scheduledAt || null);
      setResumeAt(maint?.resumeAt || null);
      setChatOpen(Boolean(maint?.chatOpen));
      if (maint?.resumeAt) {
        setShowResumeTime(Boolean(maint?.showResumeTime));
        setShowResumeCountdown(Boolean(maint?.showResumeCountdown));
      }
      setRegistrationsOn(regEnabled !== false);
      setMaintenanceMsg(
        maint?.message || 'The server is currently under maintenance. Please check back shortly.'
      );
      setLocalCached(cacheKey, { data: res, maint, regEnabled });
    } catch (err) {
      if (!cached) {
        toast(err.message || 'Failed to load Host data.', 'error');
      }
    } finally {
      setLoading(false);
    }
  }, [isHost, user?.id, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Listen for incoming Maintenance Chat messages from users
  useEffect(() => {
    if (!isHost || !supabase) return;
    const channel = supabase.channel('studyspace-maintenance-chat', {
      config: { broadcast: { self: false } },
    });
    channel
      .on('broadcast', { event: 'user_msg' }, ({ payload }) => {
        if (!payload?.text) return;
        const entry = {
          id: payload.id || `u_${Date.now()}`,
          from: 'user',
          clientId: payload.clientId || null,
          senderName: payload.senderName || 'Student',
          text: payload.text,
          createdAt: payload.createdAt || Date.now(),
        };
        setMaintChatMessages((prev) => {
          const next = [...prev, entry].slice(-80);
          try {
            localStorage.setItem('studyspace_maint_chat_host', JSON.stringify(next));
          } catch {}
          return next;
        });
        if (!chatModalOpen) {
          setUnreadChatCount((c) => c + 1);
          toast(`Maintenance message from ${entry.senderName}: "${entry.text}"`, 'info');
        }
        if (entry.clientId) setReplyTargetClientId(entry.clientId);
      })
      .subscribe();
    hostChatChannelRef.current = channel;
    return () => {
      hostChatChannelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [isHost, chatModalOpen, toast]);

  useEffect(() => {
    if (!chatModalOpen) return;
    hostChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [maintChatMessages.length, chatModalOpen, replyTargetClientId]);

  useEffect(() => {
    if (!scheduledAt && !resumeAt) return;
    setSchedNow(Date.now());
    const id = setInterval(() => {
      const nowMs = Date.now();
      setSchedNow(nowMs);
      if (scheduledAt && !maintenanceOn && nowMs >= scheduledAt) {
        setMaintenanceOn(true);
        setScheduledAt(null);
      }
      if (resumeAt && nowMs >= resumeAt) {
        setMaintenanceOn(false);
        setScheduledAt(null);
        setResumeAt(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [scheduledAt, resumeAt, maintenanceOn]);

  if (!isHost) {
    return (
      <div className="empty-state">
        <h2>Access Denied</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          Host Mode is restricted to the platform Host.
        </p>
        <Link to="/dashboard" className="btn btn-primary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const handleToggleRegistrations = async () => {
    const next = !registrationsOn;
    setTogglingRegistrations(true);
    try {
      await hostSetRegistrationsEnabled(next);
      setRegistrationsOn(next);
      toast(
        next
          ? 'New user registrations are now ON.'
          : 'New user registrations turned OFF.',
        next ? 'success' : 'info'
      );
    } catch (err) {
      toast(err.message || 'Could not update registration setting.', 'error');
    } finally {
      setTogglingRegistrations(false);
    }
  };

  const handleToggleMaintenance = async (overrideEnabled = null) => {
    const next = overrideEnabled === null ? !maintenanceOn : overrideEnabled;
    setTogglingMaintenance(true);
    try {
      const opts = next
        ? {
            stopAt: null,
            resumeAt: resumeAt && resumeAt > Date.now() ? resumeAt : null,
            showResumeTime,
            showResumeCountdown,
            chatOpen,
          }
        : {
            stopAt: null,
            resumeAt: null,
            showResumeTime: false,
            showResumeCountdown: false,
            chatOpen,
          };
      await hostSetMaintenanceMode(next, maintenanceMsg, opts);
      setMaintenanceOn(next);
      setScheduledAt(null);
      if (!next) setResumeAt(null);
      toast(
        next
          ? 'Maintenance Mode enabled. Users now see your maintenance message.'
          : 'Maintenance Mode disabled. Site is live for everyone.',
        next ? 'info' : 'success'
      );
    } catch (err) {
      toast(err.message || 'Could not update maintenance mode.', 'error');
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const handleScheduleMaintenance = async () => {
    const nowMs = Date.now();
    let stopMs = null;

    if (!maintenanceOn) {
      if (schedDateTime) {
        const parsed = new Date(schedDateTime).getTime();
        if (!Number.isFinite(parsed) || parsed <= nowMs) {
          toast('Stop time must be in the future.', 'error');
          return;
        }
        stopMs = parsed;
      } else {
        const mins = Math.max(0, parseInt(schedMins || '0', 10) || 0);
        const secs = Math.max(0, parseInt(schedSecs || '0', 10) || 0);
        const totalMs = (mins * 60 + secs) * 1000;
        if (totalMs > 0) {
          stopMs = nowMs + totalMs;
        }
      }
    }

    let startMs = null;
    if (resumeDateTime) {
      const parsedResume = new Date(resumeDateTime).getTime();
      const baseline = stopMs || nowMs;
      if (!Number.isFinite(parsedResume) || parsedResume <= baseline) {
        toast('Website start time must be after the stop time.', 'error');
        return;
      }
      startMs = parsedResume;
    } else {
      const rMins = Math.max(0, parseInt(resumeMins || '0', 10) || 0);
      const rSecs = Math.max(0, parseInt(resumeSecs || '0', 10) || 0);
      const rTotalMs = (rMins * 60 + rSecs) * 1000;
      if (rTotalMs > 0) {
        startMs = (stopMs || nowMs) + rTotalMs;
      }
    }

    if (!stopMs && !startMs) {
      toast('Enter a stop time and/or website start time.', 'error');
      return;
    }

    setTogglingMaintenance(true);
    try {
      const nextEnabled = maintenanceOn;
      await hostSetMaintenanceMode(nextEnabled, maintenanceMsg, {
        stopAt: nextEnabled ? null : stopMs,
        resumeAt: startMs,
        showResumeTime,
        showResumeCountdown,
        chatOpen,
      });
      setScheduledAt(nextEnabled ? null : stopMs);
      setResumeAt(startMs);
      setSchedNow(Date.now());
      toast('Maintenance schedule updated.', 'info');
    } catch (err) {
      toast(err.message || 'Could not save maintenance schedule.', 'error');
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const handleCancelSchedule = async () => {
    setTogglingMaintenance(true);
    try {
      await hostSetMaintenanceMode(maintenanceOn, maintenanceMsg, { chatOpen });
      setScheduledAt(null);
      setResumeAt(null);
      toast('Maintenance schedule cleared.', 'success');
    } catch (err) {
      toast(err.message || 'Could not clear schedule.', 'error');
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const handleToggleMaintenanceChat = async () => {
    const nextChat = !chatOpen;
    setTogglingMaintenance(true);
    try {
      await hostSetMaintenanceMode(maintenanceOn, maintenanceMsg, {
        stopAt: maintenanceOn ? null : scheduledAt,
        resumeAt,
        showResumeTime,
        showResumeCountdown,
        chatOpen: nextChat,
      });
      setChatOpen(nextChat);
      toast(
        nextChat
          ? 'Maintenance Chat is now OPEN — users can text you on the maintenance screen.'
          : 'Maintenance Chat is now CLOSED.',
        nextChat ? 'success' : 'info'
      );
    } catch (err) {
      toast(err.message || 'Could not update maintenance chat.', 'error');
    } finally {
      setTogglingMaintenance(false);
    }
  };

  const handleSendHostReply = async (e) => {
    e.preventDefault();
    const text = hostReplyText.trim();
    if (!text || !hostChatChannelRef.current) return;
    const reply = {
      id: `h_${Date.now()}`,
      from: 'host',
      senderName: 'Host',
      targetClientId: replyTargetClientId || null,
      text,
      createdAt: Date.now(),
    };
    try {
      await hostChatChannelRef.current.send({
        type: 'broadcast',
        event: 'host_reply',
        payload: reply,
      });
      setMaintChatMessages((prev) => {
        const next = [...prev, reply].slice(-80);
        try {
          localStorage.setItem('studyspace_maint_chat_host', JSON.stringify(next));
        } catch {}
        return next;
      });
      setHostReplyText('');
    } catch {
      toast('Could not send reply.', 'error');
    }
  };

  const formatSchedCountdown = (ms) => {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
  };

  const handleRenameSubmit = async (e) => {
    e.preventDefault();
    if (!renamingUser) return;
    setSaving(true);
    try {
      await hostRenameUser(renamingUser.id, newNickname, newUsername);
      toast('User renamed.', 'success');
      setRenamingUser(null);
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to rename user.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteUser = async (u) => {
    if (
      !window.confirm(
        `Permanently delete user "${u.nickname}" (@${u.username}) and all their Spaces, subjects, and uploads?`
      )
    ) {
      return;
    }
    try {
      await hostDeleteUser(u.id);
      toast(`Deleted user ${u.nickname}.`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete user.', 'error');
    }
  };

  const handleBlockFromSpace = async (space, member) => {
    if (
      !window.confirm(
        `Block "${member.nickname}" (@${member.username}) from "${space.name}"? They will be removed and prevented from re-joining.`
      )
    ) {
      return;
    }
    try {
      await hostBlockUserFromSpace(space.id, member.user_id);
      toast(`Blocked ${member.nickname} from ${space.name}.`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to block user.', 'error');
    }
  };

  const handleUnblock = async (item) => {
    try {
      await hostUnblockUserFromSpace(item.space_id, item.user_id);
      toast(`Unblocked ${item.nickname} from ${item.space_name}.`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to unblock user.', 'error');
    }
  };

  const handleDeleteSpace = async (space) => {
    if (!window.confirm(`Permanently delete Space "${space.name}"?`)) return;
    try {
      await hostDeleteSpace(space.id);
      toast(`Deleted Space "${space.name}".`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete Space.', 'error');
    }
  };

  const handleToggleGlobalVerify = async (u) => {
    try {
      const next = !u.is_verified;
      await hostSetUserVerified(u.id, next);
      toast(
        next ? `${u.nickname} is now Verified globally.` : `Removed global verification from ${u.nickname}.`,
        'success'
      );
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to update verification.', 'error');
    }
  };

  const handleToggleSpaceVerify = async (space, member) => {
    try {
      const next = !member.is_verified;
      await hostSetSpaceMemberVerified(space.id, member.user_id, next);
      toast(
        next
          ? `${member.nickname} is now Verified in ${space.name}.`
          : `Removed Space verification from ${member.nickname}.`,
        'success'
      );
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to update Space verification.', 'error');
    }
  };

  const q = search.trim().toLowerCase();
  const filteredUsers = (data.users || []).filter(
    (u) =>
      !q ||
      u.nickname?.toLowerCase().includes(q) ||
      u.username?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q)
  );

  const filteredSpaces = (data.spaces || []).filter(
    (s) =>
      !q ||
      s.name?.toLowerCase().includes(q) ||
      s.space_code?.toLowerCase().includes(q) ||
      s.owner_nickname?.toLowerCase().includes(q)
  );

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 20,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={22} color="var(--accent)" />
            <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>Host Mode</h1>
          </div>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Full platform control: manage users, rename or delete accounts, and block/unblock
            members in Spaces.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn btn-sm ${registrationsOn ? 'btn-primary' : 'btn-danger'}`}
            onClick={handleToggleRegistrations}
            disabled={togglingRegistrations}
          >
            {togglingRegistrations
              ? 'Updating...'
              : registrationsOn
              ? 'Registrations: ON'
              : 'Registrations: OFF'}
          </button>
          <button
            type="button"
            className={`btn btn-sm ${chatOpen ? 'btn-primary' : 'btn-secondary'}`}
            onClick={handleToggleMaintenanceChat}
            disabled={togglingMaintenance}
          >
            <MessageSquare size={14} />
            {chatOpen ? 'Chat: OPEN' : 'Chat: CLOSED'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => {
              setChatModalOpen(true);
              setUnreadChatCount(0);
            }}
          >
            <MessageSquare size={14} />
            Messages{unreadChatCount > 0 ? ` (${unreadChatCount})` : maintChatMessages.length > 0 ? ` (${maintChatMessages.length})` : ''}
          </button>
          <input
            type="text"
            className="form-input"
            style={{ width: 280, maxWidth: '100%', paddingTop: 7, paddingBottom: 7 }}
            placeholder="e.g. Back online at 5:30 PM IST..."
            value={maintenanceMsg}
            onChange={(e) => setMaintenanceMsg(e.target.value)}
            aria-label="Maintenance message"
          />
          {maintenanceOn && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleToggleMaintenance(true)}
              disabled={togglingMaintenance}
            >
              Update Text
            </button>
          )}
          <button
            type="button"
            className={`btn btn-sm ${maintenanceOn ? 'btn-danger' : 'btn-secondary'}`}
            onClick={() => handleToggleMaintenance()}
            disabled={togglingMaintenance}
          >
            <Wrench size={14} />
            {togglingMaintenance
              ? 'Updating...'
              : maintenanceOn
              ? 'Maintenance Mode: ON (Click to Turn Off)'
              : 'Maintenance Mode: OFF'}
          </button>

          <div style={{ position: 'relative', width: 240, maxWidth: '100%' }}>
            <Search
              size={15}
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--text-muted)',
              }}
            />
            <input
              type="search"
              className="form-input"
              style={{ paddingLeft: 34, paddingTop: 7, paddingBottom: 7 }}
              placeholder="Filter users or Spaces..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Scheduled Maintenance Bar (Stop Time + Website Start Time + Display Options) */}
      <div
        className="surface-card"
        style={{
          padding: '14px 16px',
          marginBottom: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        {!maintenanceOn && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13, minWidth: 180 }}>
              <Clock size={15} color="var(--accent)" /> Stop Website (Maintenance):
            </span>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
              <input
                type="number"
                min="0"
                max="1440"
                className="form-input"
                style={{ width: 68, padding: '5px 8px', fontSize: 13 }}
                value={schedMins}
                onChange={(e) => {
                  setSchedMins(e.target.value);
                  if (schedDateTime) setSchedDateTime('');
                }}
                aria-label="Stop minutes"
              />
              <span>min</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
              <input
                type="number"
                min="0"
                max="59"
                className="form-input"
                style={{ width: 64, padding: '5px 8px', fontSize: 13 }}
                value={schedSecs}
                onChange={(e) => {
                  setSchedSecs(e.target.value);
                  if (schedDateTime) setSchedDateTime('');
                }}
                aria-label="Stop seconds"
              />
              <span>sec</span>
            </label>
            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>or exact time:</span>
            <input
              type="datetime-local"
              step="1"
              className="form-input"
              style={{ width: 215, padding: '5px 8px', fontSize: 12.5 }}
              value={schedDateTime}
              onChange={(e) => setSchedDateTime(e.target.value)}
              aria-label="Exact stop date and time"
            />
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, fontSize: 13, minWidth: 180 }}>
            <Clock size={15} color="var(--success)" /> Start Website (Back Online):
          </span>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
            <input
              type="number"
              min="0"
              max="1440"
              className="form-input"
              style={{ width: 68, padding: '5px 8px', fontSize: 13 }}
              value={resumeMins}
              onChange={(e) => {
                setResumeMins(e.target.value);
                if (resumeDateTime) setResumeDateTime('');
              }}
              aria-label="Start minutes"
            />
            <span>min</span>
          </label>
          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12.5 }}>
            <input
              type="number"
              min="0"
              max="59"
              className="form-input"
              style={{ width: 64, padding: '5px 8px', fontSize: 13 }}
              value={resumeSecs}
              onChange={(e) => {
                setResumeSecs(e.target.value);
                if (resumeDateTime) setResumeDateTime('');
              }}
              aria-label="Start seconds"
            />
            <span>sec</span>
          </label>
          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>or exact time:</span>
          <input
            type="datetime-local"
            step="1"
            className="form-input"
            style={{ width: 215, padding: '5px 8px', fontSize: 12.5 }}
            value={resumeDateTime}
            onChange={(e) => setResumeDateTime(e.target.value)}
            aria-label="Exact website start date and time"
          />
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
            paddingTop: 6,
            borderTop: '1px solid var(--border)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showResumeTime}
                onChange={(e) => setShowResumeTime(e.target.checked)}
              />
              <span>Show website start time</span>
            </label>
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={showResumeCountdown}
                onChange={(e) => setShowResumeCountdown(e.target.checked)}
              />
              <span>Show countdown until website starts</span>
            </label>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {scheduledAt && scheduledAt > schedNow && !maintenanceOn && (
              <span
                className="badge badge-accent"
                style={{ fontSize: 12.5, padding: '4px 10px', fontVariantNumeric: 'tabular-nums' }}
              >
                Stops in {formatSchedCountdown(scheduledAt - schedNow)}
              </span>
            )}
            {resumeAt && resumeAt > schedNow && (
              <span
                className="badge badge-success"
                style={{ fontSize: 12.5, padding: '4px 10px', fontVariantNumeric: 'tabular-nums' }}
              >
                Website starts in {formatSchedCountdown(resumeAt - schedNow)}
              </span>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={handleScheduleMaintenance}
              disabled={togglingMaintenance}
            >
              <Clock size={13} /> {scheduledAt || resumeAt ? 'Update Schedule' : 'Schedule'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setPreviewMaintOpen(true)}
            >
              Preview Screen
            </button>
            {(scheduledAt || resumeAt) && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleCancelSchedule}
                disabled={togglingMaintenance}
              >
                <X size={13} /> Clear
              </button>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'users' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('users')}
        >
          <Users size={15} /> Users ({data.users?.length || 0}) • {onlineCount} Active Now
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'spaces' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('spaces')}
        >
          <Compass size={15} /> Spaces &amp; Members ({data.spaces?.length || 0})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${tab === 'blocked' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setTab('blocked')}
        >
          <Ban size={15} /> Blocked from Spaces ({data.blocked?.length || 0})
        </button>
      </div>

      {loading ? (
        <BookLoader size="section" label="Loading Host Mode..." fullHeight />
      ) : tab === 'users' ? (
        <div className="resource-table-wrap">
          <table className="resource-table">
            <thead>
              <tr>
                <th>User</th>
                <th>Username</th>
                <th>Email</th>
                <th>Joined</th>
                <th style={{ textAlign: 'right' }}>Host Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((u) => {
                const isSelf = u.id === user.id;
                const isOnline = onlineUserIds.includes(u.id);
                return (
                  <tr key={u.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <Avatar src={u.avatar_url} name={u.nickname} size={32} />
                        <div>
                          <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                            <span>{u.nickname}</span>
                            <VerifiedBadge profile={u} size={15} />
                            {isSelf && <span className="badge badge-accent">Host</span>}
                            {isOnline && (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  padding: '1px 6px',
                                  borderRadius: 999,
                                  backgroundColor: 'rgba(22, 163, 74, 0.14)',
                                  color: '#15803d',
                                  fontSize: 11,
                                  fontWeight: 600,
                                }}
                              >
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: '50%',
                                    backgroundColor: '#16a34a',
                                  }}
                                />
                                Active
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td>@{u.username}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{u.email}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{formatDate(u.created_at)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className={`btn btn-sm ${
                            u.verification_type === 'gold' ||
                            u.verification_type === 'blue' ||
                            u.is_gold_verified ||
                            u.is_verified ||
                            u.affiliation_type === 'studyspace' ||
                            u.affiliation_type === 'account'
                              ? 'btn-primary'
                              : 'btn-secondary'
                          }`}
                          onClick={() => {
                            const ver =
                              u.verification_type && u.verification_type !== 'none'
                                ? u.verification_type
                                : u.is_gold_verified
                                ? 'gold'
                                : u.is_verified
                                ? 'blue'
                                : 'none';
                            const affType = u.affiliation_type || 'none';
                            let mode = 'none';
                            if (affType === 'studyspace') {
                              mode = 'studyspace';
                            } else if (affType === 'account') {
                              mode = u.affiliated_account_id === user.id ? 'self' : 'other';
                            } else if ((ver === 'blue' || ver === 'gold') && u.affiliated_by) {
                              mode =
                                u.affiliated_by.toLowerCase() === 'studyspace'
                                  ? 'studyspace'
                                  : 'self';
                            }
                            setBadgeUser(u);
                            setBadgeVerType(ver);
                            setBadgeVerDesc(u.verification_description || u.verified_note || '');
                            setBadgeAffMode(mode);
                            setBadgeAffAccountId(
                              mode === 'self' ? user.id : u.affiliated_account_id || ''
                            );
                            setBadgeAffSearch('');
                            setBadgeAffDesc(u.affiliation_description || '');
                          }}
                        >
                          <BadgeCheck size={13} /> Badge / Affiliate
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            setRenamingUser(u);
                            setNewNickname(u.nickname || '');
                            setNewUsername(u.username || '');
                          }}
                        >
                          <Edit3 size={13} /> Rename
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={() => handleDeleteUser(u)}
                          >
                            <Trash2 size={13} /> Delete User
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : tab === 'spaces' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filteredSpaces.map((sp) => (
            <div key={sp.id} className="surface-card" style={{ padding: 18 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  marginBottom: 14,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>
                    {sp.name}{' '}
                    <span className="badge" style={{ marginLeft: 6 }}>
                      {sp.space_code}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 2 }}>
                    Owner: {sp.owner_nickname || 'Unknown'} • {sp.members?.length || 0} members
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <Link to={`/space/${sp.id}`} className="btn btn-secondary btn-sm">
                    <ExternalLink size={13} /> Open Space
                  </Link>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => handleDeleteSpace(sp)}
                  >
                    <Trash2 size={13} /> Delete Space
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {(sp.members || []).map((m) => (
                  <div
                    key={m.user_id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '8px 12px',
                      border: '1px solid var(--border)',
                      borderRadius: 'var(--radius-md)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <strong>{m.nickname}</strong>
                      <VerifiedBadge
                        globalVerified={m.global_verified}
                        spaceVerified={m.is_verified}
                      />
                      <span style={{ color: 'var(--text-muted)', fontSize: 12.5 }}>
                        @{m.username}
                      </span>
                      {m.role === 'owner' && <span className="badge badge-accent">Owner</span>}
                    </div>

                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        className={`btn btn-sm ${m.is_verified ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => handleToggleSpaceVerify(sp, m)}
                      >
                        <BadgeCheck size={13} /> {m.is_verified ? 'Space Verified' : 'Verify in Space'}
                      </button>
                      {m.user_id !== user.id && (
                        <button
                          type="button"
                          className="btn btn-danger-outline btn-sm"
                          onClick={() => handleBlockFromSpace(sp, m)}
                        >
                          <Ban size={13} /> Block from Space
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="surface-card" style={{ padding: 20 }}>
          {data.blocked?.length === 0 ? (
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              No users are currently blocked from any Space.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {data.blocked.map((b) => (
                <div
                  key={b.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div>
                    <strong>{b.nickname}</strong> (@{b.username}) — blocked from{' '}
                    <strong>{b.space_name}</strong>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleUnblock(b)}
                  >
                    <Unlock size={13} /> Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Modal
        isOpen={Boolean(renamingUser)}
        onClose={() => setRenamingUser(null)}
        title={`Rename ${renamingUser?.nickname || 'User'}`}
      >
        <form onSubmit={handleRenameSubmit}>
          <div className="form-group">
            <label className="form-label">Nickname</label>
            <input
              type="text"
              className="form-input"
              value={newNickname}
              onChange={(e) => setNewNickname(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Username</label>
            <input
              type="text"
              className="form-input"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRenamingUser(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(badgeUser)}
        onClose={() => setBadgeUser(null)}
        title={`Badge & Affiliation — ${badgeUser?.nickname || ''}`}
        maxWidth={540}
      >
        {(() => {
          const allUsers = data.users || [];
          const resolvedAffType =
            badgeAffMode === 'none'
              ? 'none'
              : badgeAffMode === 'studyspace'
              ? 'studyspace'
              : 'account';
          const resolvedAffId =
            badgeAffMode === 'self'
              ? user?.id || null
              : badgeAffMode === 'other'
              ? badgeAffAccountId || null
              : null;
          const selectedAffAccount = resolvedAffId
            ? allUsers.find((usr) => usr.id === resolvedAffId) || null
            : null;
          const affCandidates = allUsers.filter((usr) => {
            if (badgeUser && usr.id === badgeUser.id) return false;
            const query = badgeAffSearch.trim().toLowerCase();
            if (!query) return true;
            return (
              usr.nickname?.toLowerCase().includes(query) ||
              usr.username?.toLowerCase().includes(query)
            );
          });

          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!badgeUser || saving) return;
                if (badgeAffMode === 'other' && !selectedAffAccount) {
                  toast('Please select an existing authorized account for affiliation.', 'error');
                  return;
                }
                setSaving(true);
                try {
                  await hostSetUserBadge({
                    userId: badgeUser.id,
                    verificationType: badgeVerType,
                    verificationDescription: badgeVerDesc,
                    affiliationType: resolvedAffType,
                    affiliatedAccountId: resolvedAffId,
                    affiliationDescription: resolvedAffType === 'none' ? '' : badgeAffDesc,
                  });
                  invalidateCache('host_dashboard:');
                  toast(`Updated badge & affiliation for ${badgeUser.nickname}.`, 'success');
                  setBadgeUser(null);
                  loadData();
                } catch (err) {
                  toast(err.message || 'Failed to update badge.', 'error');
                } finally {
                  setSaving(false);
                }
              }}
            >
              {/* Live Preview */}
              {badgeUser && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: 'var(--bg-subtle)',
                    border: '1px solid var(--border)',
                    marginBottom: 16,
                  }}
                >
                  <Avatar src={badgeUser.avatar_url} name={badgeUser.nickname} size={40} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontWeight: 700, fontSize: 14.5 }}>
                      <span>{badgeUser.nickname}</span>
                      <VerifiedBadge
                        verificationType={badgeVerType}
                        verificationDescription={badgeVerDesc}
                        affiliationType={resolvedAffType}
                        affiliatedAccountId={resolvedAffId}
                        affiliationDescription={badgeAffDesc}
                        previewAffiliatedAccount={selectedAffAccount}
                        username={badgeUser.username}
                        interactive={false}
                        size={16}
                      />
                    </div>
                    <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                      @{badgeUser.username}
                    </div>
                  </div>
                  <span className="badge" style={{ marginLeft: 'auto' }}>
                    Live Preview
                  </span>
                </div>
              )}

              {/* Verification Type (Mutually Exclusive Radios) */}
              <div className="form-group">
                <label className="form-label">Verification Type</label>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="verificationType"
                      checked={badgeVerType === 'none'}
                      onChange={() => setBadgeVerType('none')}
                    />
                    <span>No Verification</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="verificationType"
                      checked={badgeVerType === 'blue'}
                      onChange={() => setBadgeVerType('blue')}
                    />
                    <ScallopedTick type="blue" size={16} />
                    <span>Blue Verified Tick</span>
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="verificationType"
                      checked={badgeVerType === 'gold'}
                      onChange={() => setBadgeVerType('gold')}
                    />
                    <ScallopedTick type="gold" size={16} />
                    <span style={{ color: '#b45309', fontWeight: 600 }}>Gold Official / VIP Tick</span>
                  </label>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Verification Description</label>
                <textarea
                  className="form-textarea"
                  rows={2}
                  placeholder="Explain why this account is verified..."
                  value={badgeVerDesc}
                  onChange={(e) => setBadgeVerDesc(e.target.value)}
                />
              </div>

              {/* Independent Affiliation Options */}
              <div className="form-group">
                <label className="form-label">Affiliated By</label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${badgeAffMode === 'none' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      setBadgeAffMode('none');
                      setBadgeAffAccountId('');
                    }}
                  >
                    No Affiliation
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${badgeAffMode === 'studyspace' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      setBadgeAffMode('studyspace');
                      setBadgeAffAccountId('');
                    }}
                  >
                    <StudySpaceLogoIcon size={14} /> StudySpace
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${badgeAffMode === 'self' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      setBadgeAffMode('self');
                      setBadgeAffAccountId(user?.id || '');
                    }}
                  >
                    Me (Roopak / Host)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${badgeAffMode === 'other' ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      setBadgeAffMode('other');
                      if (badgeAffAccountId === user?.id) setBadgeAffAccountId('');
                    }}
                  >
                    Another Account
                  </button>
                </div>

                {badgeAffMode === 'other' && (
                  <div
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    <input
                      type="search"
                      className="form-input"
                      style={{ marginBottom: 8, padding: '6px 10px', fontSize: 13 }}
                      placeholder="Search existing StudySpace accounts..."
                      value={badgeAffSearch}
                      onChange={(e) => setBadgeAffSearch(e.target.value)}
                    />
                    <div style={{ maxHeight: 145, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {affCandidates.slice(0, 20).map((cand) => {
                        const isSelected = badgeAffAccountId === cand.id;
                        return (
                          <button
                            key={cand.id}
                            type="button"
                            onClick={() => setBadgeAffAccountId(cand.id)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 8,
                              padding: '6px 8px',
                              borderRadius: 'var(--radius-sm)',
                              border: isSelected ? '1px solid var(--accent)' : '1px solid transparent',
                              backgroundColor: isSelected ? 'var(--accent-subtle)' : 'var(--bg-surface)',
                              color: 'var(--text-primary)',
                              textAlign: 'left',
                              width: '100%',
                            }}
                          >
                            <Avatar src={cand.avatar_url} name={cand.nickname} size={24} />
                            <span style={{ fontWeight: 600, fontSize: 13 }}>{cand.nickname}</span>
                            <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{cand.username}</span>
                          </button>
                        );
                      })}
                      {affCandidates.length === 0 && (
                        <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: 6 }}>
                          No matching accounts found.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {badgeAffMode !== 'none' && (
                <div className="form-group">
                  <label className="form-label">Affiliation Description</label>
                  <textarea
                    className="form-textarea"
                    rows={2}
                    placeholder="e.g. This account is officially affiliated with StudySpace."
                    value={badgeAffDesc}
                    onChange={(e) => setBadgeAffDesc(e.target.value)}
                  />
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={() => setBadgeUser(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Save Badge'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>
      <Modal
        isOpen={previewMaintOpen}
        onClose={() => setPreviewMaintOpen(false)}
        title="User Maintenance Screen Preview"
      >
        <div style={{ textAlign: 'center', padding: '12px 6px' }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 14,
              backgroundColor: 'rgba(245, 158, 11, 0.14)',
              color: '#d97706',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 14,
            }}
          >
            <Wrench size={26} />
          </div>
          <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 700 }}>
            Server is Under Maintenance
          </h2>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14, lineHeight: 1.55 }}>
            {maintenanceMsg ||
              'The server is currently under maintenance. Please check back shortly.'}
          </p>
          {resumeAt && (showResumeTime || showResumeCountdown) && (
            <div
              style={{
                marginTop: 16,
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
              {showResumeTime && (
                <div>
                  Website starts at:{' '}
                  <strong>
                    {new Date(resumeAt).toLocaleString([], {
                      dateStyle: 'medium',
                      timeStyle: 'medium',
                    })}
                  </strong>
                </div>
              )}
              {showResumeCountdown && resumeAt > schedNow && (
                <div style={{ color: 'var(--accent-text)', fontWeight: 600 }}>
                  Starts in{' '}
                  <strong style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {formatSchedCountdown(resumeAt - schedNow)}
                  </strong>
                </div>
              )}
            </div>
          )}
        </div>
      </Modal>

      {/* Host Maintenance Chat Pop-Up Modal */}
      <Modal
        isOpen={chatModalOpen}
        onClose={() => setChatModalOpen(false)}
        title={`Maintenance Chat (${chatOpen ? 'OPEN' : 'CLOSED'})`}
        maxWidth={620}
      >
        {(() => {
          const threadsMap = new Map();
          for (const m of maintChatMessages) {
            if (m.from === 'user' && m.clientId) {
              const prev = threadsMap.get(m.clientId);
              threadsMap.set(m.clientId, {
                clientId: m.clientId,
                senderName: m.senderName || prev?.senderName || 'Student',
                count: (prev?.count || 0) + 1,
                lastAt: m.createdAt,
              });
            }
          }
          const threads = Array.from(threadsMap.values()).sort((a, b) => b.lastAt - a.lastAt);
          const visibleMessages = replyTargetClientId
            ? maintChatMessages.filter(
                (m) =>
                  m.clientId === replyTargetClientId ||
                  m.targetClientId === replyTargetClientId ||
                  (m.from === 'host' && !m.targetClientId)
              )
            : maintChatMessages;

          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                  {chatOpen
                    ? `${threads.length} active user${threads.length === 1 ? '' : 's'} can text you live.`
                    : 'Chat is currently closed for users.'}
                </span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${chatOpen ? 'btn-danger' : 'btn-primary'}`}
                    onClick={handleToggleMaintenanceChat}
                    disabled={togglingMaintenance}
                  >
                    {chatOpen ? 'Close Chat' : 'Open Chat'}
                  </button>
                  {maintChatMessages.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setMaintChatMessages([]);
                        setReplyTargetClientId(null);
                        localStorage.removeItem('studyspace_maint_chat_host');
                      }}
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              {threads.length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${!replyTargetClientId ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setReplyTargetClientId(null)}
                  >
                    All Users ({maintChatMessages.length})
                  </button>
                  {threads.map((t) => (
                    <button
                      key={t.clientId}
                      type="button"
                      className={`btn btn-sm ${replyTargetClientId === t.clientId ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => setReplyTargetClientId(t.clientId)}
                    >
                      {t.senderName} ({t.count})
                    </button>
                  ))}
                </div>
              )}

              <div
                style={{
                  height: 270,
                  overflowY: 'auto',
                  padding: 12,
                  borderRadius: 'var(--radius-md)',
                  backgroundColor: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                {visibleMessages.length === 0 ? (
                  <div style={{ margin: 'auto', color: 'var(--text-muted)', fontSize: 13 }}>
                    No maintenance messages yet.
                  </div>
                ) : (
                  visibleMessages.map((m) => (
                    <div
                      key={m.id}
                      onClick={() => m.clientId && setReplyTargetClientId(m.clientId)}
                      style={{
                        alignSelf: m.from === 'host' ? 'flex-end' : 'flex-start',
                        maxWidth: '82%',
                        padding: '8px 11px',
                        borderRadius: 10,
                        fontSize: 13,
                        cursor: m.clientId ? 'pointer' : 'default',
                        backgroundColor:
                          m.from === 'host' ? 'var(--accent-subtle)' : 'var(--bg-surface)',
                        border:
                          replyTargetClientId && m.clientId === replyTargetClientId
                            ? '1px solid var(--accent)'
                            : '1px solid var(--border)',
                      }}
                    >
                      <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)', marginBottom: 2 }}>
                        {m.from === 'host'
                          ? m.targetClientId
                            ? `You → ${threadsMap.get(m.targetClientId)?.senderName || 'User'}`
                            : 'You (Broadcast)'
                          : m.senderName}{' '}
                        •{' '}
                        {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <div>{m.text}</div>
                    </div>
                  ))
                )}
                <div ref={hostChatEndRef} />
              </div>

              <form onSubmit={handleSendHostReply} style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="form-input"
                  style={{ flex: 1 }}
                  placeholder={
                    replyTargetClientId
                      ? `Reply to ${threadsMap.get(replyTargetClientId)?.senderName || 'user'}...`
                      : 'Broadcast reply to all users on maintenance screen...'
                  }
                  value={hostReplyText}
                  onChange={(e) => setHostReplyText(e.target.value)}
                />
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!hostReplyText.trim()}
                >
                  <Send size={14} /> Reply
                </button>
              </form>
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
