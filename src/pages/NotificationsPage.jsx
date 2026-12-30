import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import { useRealtimeTables } from '../utils/realtime';
import { getLocalCached, setLocalCached, dedupeRequest } from '../utils/cache';
import BookLoader from '../components/BookLoader';
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/socialService';
import { formatDate } from '../utils/formatters';

export default function NotificationsPage() {
  const { user, activeProfileId, isActingAsStudySpace } = useAuth();
  const actorId = activeProfileId || user?.id;
  const { toast } = useToast();
  const navigate = useNavigate();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadNotifications = useCallback(async (silent = false) => {
    if (!actorId) return;
    const cacheKey = `notifications_view:${actorId}`;
    if (!silent) {
      const cached = getLocalCached(cacheKey);
      if (cached) {
        setNotifications(cached);
        setLoading(false);
      } else {
        setNotifications([]);
        setLoading(true);
      }
    }
    try {
      const data = await dedupeRequest(cacheKey, () =>
        getNotifications(actorId, isActingAsStudySpace)
      );
      setNotifications(data);
      setLocalCached(cacheKey, data);
      // Automatically mark notifications as read once the user views the page
      if (data.some((n) => !n.is_read)) {
        markAllNotificationsRead(actorId, isActingAsStudySpace).catch(() => {});
      }
    } catch (err) {
      if (!silent && !getLocalCached(cacheKey)) {
        toast(err.message || 'Failed to load notifications.', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [actorId, isActingAsStudySpace, toast]);

  useEffect(() => {
    loadNotifications(false);
  }, [loadNotifications]);

  const silentRefreshNotifications = useCallback(() => {
    loadNotifications(true);
  }, [loadNotifications]);

  useRealtimeTables(
    `notifications-page-${actorId || 'anon'}`,
    [{ table: 'notifications', event: '*', filter: actorId ? `user_id=eq.${actorId}` : undefined }],
    silentRefreshNotifications,
    Boolean(supabase && actorId)
  );

  const handleOpen = async (n) => {
    if (!n.is_read) {
      await markNotificationRead(n.id, isActingAsStudySpace);
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
      );
    }
    if (n.link) {
      navigate(n.link);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllNotificationsRead(actorId, isActingAsStudySpace);
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      toast('All notifications marked as read.', 'success');
    } catch (err) {
      toast(err.message || 'Could not update notifications.', 'error');
    }
  };

  const unreadCount = notifications.filter((n) => !n.is_read).length;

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
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>Notifications</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
            {unreadCount} unread {unreadCount === 1 ? 'notification' : 'notifications'}
          </p>
        </div>

        {unreadCount > 0 && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleMarkAllRead}>
            <CheckCheck size={15} /> Mark All as Read
          </button>
        )}
      </div>

      {loading ? (
        <BookLoader size="section" label="Loading notifications..." />
      ) : notifications.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Bell size={22} />
          </div>
          <h3 style={{ margin: '0 0 6px' }}>No Notifications</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Friend requests, Space updates, and subject sharing alerts will appear here.
          </p>
        </div>
      ) : (
        <div className="surface-card" style={{ overflow: 'hidden' }}>
          {notifications.map((n) => (
            <div
              key={n.id}
              onClick={() => handleOpen(n)}
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid var(--border)',
                cursor: n.link ? 'pointer' : 'default',
                backgroundColor: n.is_read ? 'transparent' : 'var(--accent-subtle)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: n.is_read ? 500 : 600, fontSize: 14 }}>
                  {n.title}
                </div>
                <div style={{ fontSize: 13.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {n.message}
                </div>
              </div>
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                  {formatDate(n.created_at)}
                </div>
                {!n.is_read && (
                  <span className="badge badge-accent" style={{ marginTop: 4 }}>
                    New
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
