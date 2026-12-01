import { useState, useEffect, useCallback } from 'react';
import { Calendar, Plus, Trash2, ExternalLink } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Modal from './Modal';
import VerifiedBadge from './VerifiedBadge';
import {
  getSpaceSchedules,
  createSpaceSchedule,
  deleteSpaceSchedule,
} from '../services/spacesService';
import { isHostUser } from '../services/hostService';
import { supabase } from '../supabase/client';
import { useRealtimeTables } from '../utils/realtime';

export default function SpaceSchedulePanel({ spaceId, isSpaceOwner }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [schedules, setSchedules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [description, setDescription] = useState('');
  const [resourceUrl, setResourceUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const isHost = isHostUser(user);

  const loadSchedules = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await getSpaceSchedules(spaceId);
      setSchedules(data);
    } catch (err) {
      if (!silent) toast(err.message || 'Failed to load schedules.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [spaceId, toast]);

  useEffect(() => {
    loadSchedules(false);
  }, [loadSchedules]);

  const silentRefreshSchedules = useCallback(() => {
    loadSchedules(true);
  }, [loadSchedules]);

  useRealtimeTables(
    `space-schedules-${spaceId}`,
    [{ table: 'space_schedules', event: '*', filter: `space_id=eq.${spaceId}` }],
    silentRefreshSchedules,
    Boolean(supabase && spaceId)
  );

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!title.trim() || !scheduledFor) return;
    setSaving(true);
    try {
      await createSpaceSchedule({
        spaceId,
        createdBy: user.id,
        title,
        description,
        scheduledFor: new Date(scheduledFor).toISOString(),
        resourceUrl,
      });
      toast('Study schedule added!', 'success');
      setModalOpen(false);
      setTitle('');
      setScheduledFor('');
      setDescription('');
      setResourceUrl('');
      loadSchedules();
    } catch (err) {
      toast(err.message || 'Could not add schedule.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete scheduled item "${item.title}"?`)) return;
    try {
      await deleteSpaceSchedule(item.id);
      toast('Schedule removed.', 'info');
      loadSchedules();
    } catch (err) {
      toast(err.message || 'Failed to delete schedule.', 'error');
    }
  };

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 16,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>Study Schedule &amp; Resources</h2>
          <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
            Any Space member can schedule study sessions, revision times, or resource links.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={() => setModalOpen(true)}
        >
          <Plus size={15} /> Schedule Resource / Session
        </button>
      </div>

      {loading ? (
        <div style={{ color: 'var(--text-muted)' }}>Loading schedule...</div>
      ) : schedules.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Calendar size={22} />
          </div>
          <h3 style={{ margin: '0 0 6px' }}>Nothing Scheduled Yet</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Click &ldquo;Schedule Resource / Session&rdquo; to plan exam prep with your Space.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {schedules.map((item) => {
            const canDelete = item.created_by === user?.id || isSpaceOwner || isHost;
            return (
              <div
                key={item.id}
                className="surface-card"
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <strong style={{ fontSize: 15 }}>{item.title}</strong>
                    <span className="badge badge-accent">
                      <Calendar size={12} />
                      {new Date(item.scheduled_for).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>

                  {item.description && (
                    <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'var(--text-secondary)' }}>
                      {item.description}
                    </p>
                  )}

                  <div
                    style={{
                      marginTop: 8,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      fontSize: 12.5,
                      color: 'var(--text-muted)',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      Added by <strong>{item.creator?.nickname || item.creator?.username}</strong>
                      <VerifiedBadge globalVerified={item.creator?.is_verified} size={13} />
                    </span>

                    {item.resource_url && (
                      <a
                        href={item.resource_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          color: 'var(--accent)',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          fontWeight: 500,
                        }}
                      >
                        <ExternalLink size={13} /> Open Resource Link
                      </a>
                    )}
                  </div>
                </div>

                {canDelete && (
                  <button
                    type="button"
                    className="btn-icon"
                    title="Delete schedule"
                    onClick={() => handleDelete(item)}
                  >
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Schedule Study Session or Resource"
      >
        <form onSubmit={handleAdd}>
          <div className="form-group">
            <label className="form-label">Title</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. DBMS Unit 3 Revision & PYQ Review"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Date &amp; Time</label>
            <input
              type="datetime-local"
              className="form-input"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Notes / Topics (Optional)</label>
            <textarea
              className="form-textarea"
              placeholder="Chapters or files to cover..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="form-group">
            <label className="form-label">Resource / Meeting Link (Optional)</label>
            <input
              type="url"
              className="form-input"
              placeholder="https://..."
              value={resourceUrl}
              onChange={(e) => setResourceUrl(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Add to Schedule'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
