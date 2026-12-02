import { useState, useEffect } from 'react';
import { Copy, Check } from 'lucide-react';
import Modal from './Modal';
import BannerPicker from './BannerPicker';
import { BUILTIN_BANNERS } from '../utils/banners';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  createSubject,
  updateSubject,
  getSubjectShares,
  shareSubjectWithSpace,
  unshareSubjectFromSpace,
} from '../services/subjectsService';
import { createSpace, joinSpaceByCode, getMySpaces } from '../services/spacesService';

export function CreateSubjectModal({ isOpen, onClose, onCreated }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState(BUILTIN_BANNERS[0].url);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Subject name is required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const subject = await createSubject({
        ownerId: user.id,
        name,
        description,
        bannerUrl,
      });
      toast(`Subject "${subject.name}" created.`, 'success');
      setName('');
      setDescription('');
      onCreated?.(subject);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to create subject.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Create Subject">
      <form onSubmit={handleSubmit}>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-group">
          <label className="form-label">Subject Name</label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g. Operating Systems"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label">Description (Optional)</label>
          <textarea
            className="form-textarea"
            placeholder="Notes, PYQs, and reference materials..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <BannerPicker value={bannerUrl} onChange={setBannerUrl} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Creating...' : 'Create Subject'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function EditSubjectModal({ isOpen, onClose, subject, onUpdated }) {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (subject) {
      setName(subject.name || '');
      setDescription(subject.description || '');
      setBannerUrl(subject.banner_url || BUILTIN_BANNERS[0].url);
    }
  }, [subject]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Subject name is required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const updated = await updateSubject(subject.id, {
        name,
        description,
        banner_url: bannerUrl,
      });
      toast('Subject updated.', 'success');
      onUpdated?.(updated);
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update subject.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit Subject">
      <form onSubmit={handleSubmit}>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-group">
          <label className="form-label">Subject Name</label>
          <input
            type="text"
            className="form-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div className="form-group">
          <label className="form-label">Description</label>
          <textarea
            className="form-textarea"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <BannerPicker value={bannerUrl} onChange={setBannerUrl} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function CreateSpaceModal({ isOpen, onClose, onCreated }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [bannerUrl, setBannerUrl] = useState(BUILTIN_BANNERS[3].url);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [createdSpace, setCreatedSpace] = useState(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const handleClose = () => {
    setCreatedSpace(null);
    setName('');
    setDescription('');
    setError('');
    onClose();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Space name is required.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const space = await createSpace({
        ownerId: user.id,
        name,
        description,
        bannerUrl,
      });
      setCreatedSpace(space);
      toast(`Space "${space.name}" created!`, 'success');
      onCreated?.(space);
    } catch (err) {
      setError(err.message || 'Failed to create Space.');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = (text, setter) => {
    navigator.clipboard.writeText(text);
    setter(true);
    setTimeout(() => setter(false), 2000);
  };

  const inviteLink = createdSpace
    ? `${window.location.origin}${window.location.pathname}#/join/${createdSpace.space_code}`
    : '';

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={createdSpace ? 'Space Created' : 'Create Collaborative Space'}
    >
      {createdSpace ? (
        <div>
          <div className="alert alert-success">
            Your Space <strong>{createdSpace.name}</strong> is ready. Share the Space ID or
            invitation link with classmates.
          </div>

          <div className="form-group">
            <label className="form-label">Unique Space ID</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="form-input"
                value={createdSpace.space_code}
                readOnly
                style={{ fontWeight: 600, letterSpacing: '0.04em' }}
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => copyText(createdSpace.space_code, setCopiedId)}
              >
                {copiedId ? <Check size={15} /> : <Copy size={15} />}
                {copiedId ? 'Copied' : 'Copy ID'}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label">Invitation Link</label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input type="text" className="form-input" value={inviteLink} readOnly />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => copyText(inviteLink, setCopiedLink)}
              >
                {copiedLink ? <Check size={15} /> : <Copy size={15} />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 16 }}>
            <button type="button" className="btn btn-primary" onClick={handleClose}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit}>
          {error && <div className="alert alert-error">{error}</div>}
          <div className="form-group">
            <label className="form-label">Space Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Exam Preparation"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Description (Optional)</label>
            <textarea
              className="form-textarea"
              placeholder="Semester 5 study group for sharing subject libraries..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <BannerPicker value={bannerUrl} onChange={setBannerUrl} />
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <button type="button" className="btn btn-secondary" onClick={handleClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? 'Creating...' : 'Create Space'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

export function JoinSpaceModal({ isOpen, onClose, onJoined, initialCode = '' }) {
  const { toast } = useToast();
  const [spaceCode, setSpaceCode] = useState(initialCode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isOpen) {
      setError('');
      if (initialCode) {
        setSpaceCode(initialCode.toUpperCase());
      }
    }
  }, [initialCode, isOpen]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const result = await joinSpaceByCode(spaceCode);
      const space = result?.space || result;
      if (result?.status === 'pending') {
        toast(`Join request sent for "${space.name}"! Waiting for owner approval.`, 'info');
        setSpaceCode('');
        onClose();
      } else {
        toast(`Joined "${space.name}"!`, 'success');
        setSpaceCode('');
        onJoined?.(space);
        onClose();
      }
    } catch (err) {
      setError(err.message || 'Could not join Space.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Join a Space">
      <form onSubmit={handleSubmit}>
        {error && <div className="alert alert-error">{error}</div>}
        <div className="form-group">
          <label className="form-label">Space ID</label>
          <input
            type="text"
            className="form-input"
            placeholder="e.g. EXAM-8X29K"
            value={spaceCode}
            onChange={(e) => setSpaceCode(e.target.value.toUpperCase())}
            style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}
            required
          />
          <span className="form-hint">
            Ask a classmate for their unique Space ID or invitation link.
          </span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting ? 'Joining...' : 'Join Space'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function ShareSubjectModal({ isOpen, onClose, subject, onChanged }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [spaces, setSpaces] = useState([]);
  const [sharedSpaceIds, setSharedSpaceIds] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [togglingId, setTogglingId] = useState(null);

  useEffect(() => {
    if (!isOpen || !subject || !user) return;
    setLoading(true);
    Promise.all([getMySpaces(user.id), getSubjectShares(subject.id)])
      .then(([mySpaces, shares]) => {
        setSpaces(mySpaces);
        setSharedSpaceIds(new Set(shares.map((s) => s.space_id)));
      })
      .catch((err) => toast(err.message || 'Failed to load sharing info.', 'error'))
      .finally(() => setLoading(false));
  }, [isOpen, subject, user, toast]);

  const toggleShare = async (space) => {
    setTogglingId(space.id);
    try {
      if (sharedSpaceIds.has(space.id)) {
        await unshareSubjectFromSpace({
          subjectId: subject.id,
          spaceId: space.id,
          userId: user.id,
          subjectName: subject.name,
          spaceName: space.name,
        });
        setSharedSpaceIds((prev) => {
          const next = new Set(prev);
          next.delete(space.id);
          return next;
        });
        toast(`Stopped sharing "${subject.name}" with ${space.name}.`, 'info');
      } else {
        await shareSubjectWithSpace({
          subjectId: subject.id,
          spaceId: space.id,
          userId: user.id,
          subjectName: subject.name,
          spaceName: space.name,
        });
        setSharedSpaceIds((prev) => new Set(prev).add(space.id));
        toast(`Shared "${subject.name}" with ${space.name}.`, 'success');
      }
      onChanged?.();
    } catch (err) {
      toast(err.message || 'Failed to update sharing.', 'error');
    } finally {
      setTogglingId(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={`Share "${subject?.name || ''}"`}>
      <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
        Select which Spaces can view this subject in your library. Files are never duplicated, and
        you can stop sharing at any time.
      </p>

      {loading ? (
        <div style={{ padding: '16px 0', color: 'var(--text-muted)' }}>Loading your Spaces...</div>
      ) : spaces.length === 0 ? (
        <div className="alert alert-info">
          You haven&apos;t joined or created any Spaces yet. Create or join a Space first to share
          this subject.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {spaces.map((space) => {
            const isShared = sharedSpaceIds.has(space.id);
            return (
              <div
                key={space.id}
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
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{space.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Space ID: {space.space_code}
                  </div>
                </div>
                <button
                  type="button"
                  className={`btn btn-sm ${isShared ? 'btn-danger-outline' : 'btn-primary'}`}
                  disabled={togglingId === space.id}
                  onClick={() => toggleShare(space)}
                >
                  {togglingId === space.id
                    ? 'Updating...'
                    : isShared
                    ? 'Stop Sharing'
                    : 'Share Subject'}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
