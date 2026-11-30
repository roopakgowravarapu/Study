import { useState, useEffect, useRef } from 'react';
import { Clock, Plus, Trash2, Volume2, VolumeX } from 'lucide-react';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  createSpaceExamCountdown,
  deleteSpaceExamCountdown,
} from '../services/spacesService';
import { isHostUser } from '../services/hostService';

function playTickSound(audioCtxRef) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(350, ctx.currentTime + 0.03);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.04);
  } catch {
    // Ignore browser audio restriction errors
  }
}

function getTimeRemaining(targetIso) {
  const diff = new Date(targetIso).getTime() - Date.now();
  if (diff <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const minutes = Math.floor((diff / (1000 * 60)) % 60);
  const seconds = Math.floor((diff / 1000) % 60);
  return { expired: false, days, hours, minutes, seconds };
}

const pad2 = (n) => String(n).padStart(2, '0');

export function ExamCountdownStrip({
  countdowns = [],
  title = 'Sem Exam Countdown',
  canDeleteFn,
  onDelete,
}) {
  const [, setTick] = useState(0);
  const [soundOn, setSoundOn] = useState(false);
  const audioCtxRef = useRef(null);

  useEffect(() => {
    if (countdowns.length === 0) return;
    const id = setInterval(() => {
      setTick((t) => t + 1);
      if (soundOn) {
        playTickSound(audioCtxRef);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [countdowns.length, soundOn]);

  if (!countdowns || countdowns.length === 0) return null;

  return (
    <div className="surface-card" style={{ padding: '14px 18px', marginBottom: 20 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 14 }}>
          <Clock size={16} color="var(--accent)" />
          <span>{title}</span>
        </div>

        <button
          type="button"
          className={`btn btn-sm ${soundOn ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => {
            const next = !soundOn;
            setSoundOn(next);
            if (next) playTickSound(audioCtxRef);
          }}
          title={soundOn ? 'Mute tick sound' : 'Play tick-tick countdown sound'}
        >
          {soundOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
          {soundOn ? 'Tick Sound On' : 'Tick Sound Off'}
        </button>
      </div>

      <div className="countdown-grid">
        {countdowns.map((c) => {
          const rem = getTimeRemaining(c.exam_date);
          return (
            <div key={c.id} className="countdown-card">
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{c.exam_name}</div>
                  <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {new Date(c.exam_date).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {c.space?.name ? ` • ${c.space.name}` : ''}
                  </div>
                </div>
                {canDeleteFn?.(c) && (
                  <button
                    type="button"
                    className="btn-icon"
                    title="Delete countdown"
                    onClick={() => onDelete?.(c.id)}
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>

              {rem.expired ? (
                <div style={{ marginTop: 8, fontSize: 13, fontWeight: 600, color: 'var(--success)' }}>
                  Exam Time Reached
                </div>
              ) : (
                <div className="countdown-digits">
                  <span>
                    <strong>{rem.days}</strong>d
                  </span>
                  <span>:</span>
                  <span>
                    <strong>{pad2(rem.hours)}</strong>h
                  </span>
                  <span>:</span>
                  <span>
                    <strong>{pad2(rem.minutes)}</strong>m
                  </span>
                  <span>:</span>
                  <span>
                    <strong>{pad2(rem.seconds)}</strong>s
                  </span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ExamCountdownModal({
  isOpen,
  onClose,
  spaceId,
  isSpaceOwner,
  countdowns,
  onChanged,
}) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [examName, setExamName] = useState('');
  const [examDate, setExamDate] = useState('');
  const [showOnDashboard, setShowOnDashboard] = useState('space'); // 'space' | 'both'
  const [saving, setSaving] = useState(false);

  const isHost = isHostUser(user);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!examName.trim() || !examDate) return;
    setSaving(true);
    try {
      await createSpaceExamCountdown({
        spaceId,
        createdBy: user.id,
        examName,
        examDate: new Date(examDate).toISOString(),
        showOnDashboard: showOnDashboard === 'both',
      });
      toast(`Added countdown for "${examName.trim()}"!`, 'success');
      setExamName('');
      setExamDate('');
      onChanged?.();
    } catch (err) {
      toast(err.message || 'Could not add exam countdown.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    try {
      await deleteSpaceExamCountdown(id);
      toast('Exam countdown removed.', 'info');
      onChanged?.();
    } catch (err) {
      toast(err.message || 'Failed to delete countdown.', 'error');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Sem Exam Countdown" maxWidth={560}>
      <form onSubmit={handleAdd} style={{ marginBottom: 20 }}>
        <div className="form-group">
          <label className="form-label">Exam / Subject Name</label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g. Operating Systems End-Sem"
            value={examName}
            onChange={(e) => setExamName(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label">Exam Date &amp; Time</label>
          <input
            type="datetime-local"
            className="form-input"
            value={examDate}
            onChange={(e) => setExamDate(e.target.value)}
            required
          />
        </div>

        <div className="form-group">
          <label className="form-label">Show Countdown In</label>
          <select
            className="form-select"
            value={showOnDashboard}
            onChange={(e) => setShowOnDashboard(e.target.value)}
          >
            <option value="space">Only in this Space</option>
            <option value="both">Both this Space &amp; Dashboard</option>
          </select>
        </div>

        <button type="submit" className="btn btn-primary" disabled={saving}>
          <Plus size={15} /> {saving ? 'Adding...' : 'Add Exam Countdown'}
        </button>
      </form>

      <ExamCountdownStrip
        countdowns={countdowns}
        title="Active Countdowns"
        canDeleteFn={(c) => c.created_by === user?.id || isSpaceOwner || isHost}
        onDelete={handleDelete}
      />
    </Modal>
  );
}
