import { useState, useEffect } from 'react';
import { GraduationCap, CheckSquare, Square, Download, AlertCircle, ExternalLink, RefreshCw } from 'lucide-react';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { uploadFileResource, addLinkResource } from '../services/resourcesService';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
  'https://www.googleapis.com/auth/classroom.coursework.me.readonly',
  'https://www.googleapis.com/auth/classroom.announcements.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
].join(' ');

function loadGisScript() {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve();
      return;
    }
    const existing = document.querySelector('script[data-gis="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load Google Sign-In script.')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gis = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Google Sign-In script.'));
    document.head.appendChild(script);
  });
}

function extractMaterials(items = [], sourceLabel = 'Material') {
  const results = [];
  for (const item of items) {
    const parentTitle =
      item.title ||
      (item.text ? item.text.replace(/\s+/g, ' ').trim().slice(0, 60) : '') ||
      `${sourceLabel} Attachment`;
    for (const mat of item.materials || []) {
      if (mat.driveFile?.driveFile) {
        const df = mat.driveFile.driveFile;
        results.push({
          key: `drive-${sourceLabel}-${df.id}-${results.length}`,
          type: 'drive',
          sourceLabel,
          fileId: df.id,
          title: df.title || parentTitle,
          alternateLink: df.alternateLink,
        });
      } else if (mat.link) {
        results.push({
          key: `link-${sourceLabel}-${mat.link.url}-${results.length}`,
          type: 'link',
          sourceLabel,
          title: mat.link.title || parentTitle,
          url: mat.link.url,
        });
      } else if (mat.youtubeVideo) {
        results.push({
          key: `yt-${sourceLabel}-${mat.youtubeVideo.id}-${results.length}`,
          type: 'link',
          sourceLabel,
          title: mat.youtubeVideo.title || parentTitle,
          url: mat.youtubeVideo.alternateLink || `https://www.youtube.com/watch?v=${mat.youtubeVideo.id}`,
        });
      }
    }
  }
  return results;
}

export default function GoogleClassroomImportModal({
  isOpen,
  onClose,
  subjectId,
  folderId,
  onUploadFile,
  onAddLink,
  onImported,
}) {
  const { user } = useAuth();
  const { toast } = useToast();

  const envClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
  const [clientId, setClientId] = useState(
    () => envClientId || localStorage.getItem('studyspace_google_client_id') || ''
  );
  const [accessToken, setAccessToken] = useState(() => {
    const saved = sessionStorage.getItem('studyspace_google_token');
    const exp = Number(sessionStorage.getItem('studyspace_google_token_exp') || 0);
    return saved && Date.now() < exp ? saved : '';
  });
  const [courses, setCourses] = useState([]);
  const [selectedCourseId, setSelectedCourseId] = useState('');
  const [materials, setMaterials] = useState([]);
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (accessToken && courses.length === 0) {
      setLoading(true);
      fetch('https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=50', {
        headers: { Authorization: `Bearer ${accessToken}` },
      })
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) {
            if (res.status === 401) {
              sessionStorage.removeItem('studyspace_google_token');
              setAccessToken('');
              return;
            }
            throw new Error(data.error?.message || 'Could not load Google Classroom courses.');
          }
          setCourses(data.courses || []);
        })
        .catch((err) => setError(err.message))
        .finally(() => setLoading(false));
    }
  }, [isOpen, accessToken, courses.length]);

  const handleSwitchAccount = () => {
    sessionStorage.removeItem('studyspace_google_token');
    sessionStorage.removeItem('studyspace_google_token_exp');
    if (window.google?.accounts?.oauth2 && accessToken) {
      try {
        window.google.accounts.oauth2.revoke(accessToken, () => {});
      } catch {
        // Ignore revoke error
      }
    }
    setAccessToken('');
    setCourses([]);
    setSelectedCourseId('');
    setMaterials([]);
    setSelectedKeys(new Set());
    setError('');
  };

  const handleConnectGoogle = async (forceSelectAccount = false) => {
    const cleanId = clientId.trim();
    if (!cleanId) {
      setError('Please enter your Google OAuth Client ID first.');
      return;
    }
    localStorage.setItem('studyspace_google_client_id', cleanId);
    setError('');
    setLoading(true);

    try {
      await loadGisScript();
      const tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: cleanId,
        scope: GOOGLE_SCOPES,
        callback: async (resp) => {
          if (resp.error) {
            setError(resp.error_description || resp.error);
            setLoading(false);
            return;
          }
          setAccessToken(resp.access_token);
          sessionStorage.setItem('studyspace_google_token', resp.access_token);
          sessionStorage.setItem(
            'studyspace_google_token_exp',
            String(Date.now() + (Number(resp.expires_in || 3500) - 120) * 1000)
          );
          try {
            const res = await fetch(
              'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=50',
              { headers: { Authorization: `Bearer ${resp.access_token}` } }
            );
            const data = await res.json();
            if (!res.ok) throw new Error(data.error?.message || 'Could not load Google Classroom courses.');
            setCourses(data.courses || []);
          } catch (err) {
            setError(err.message);
          } finally {
            setLoading(false);
          }
        },
      });
      tokenClient.requestAccessToken({
        prompt: forceSelectAccount ? 'select_account consent' : 'select_account',
      });
    } catch (err) {
      setError(err.message || 'Could not initialize Google Sign-In.');
      setLoading(false);
    }
  };

  const handleSelectCourse = async (courseId) => {
    setSelectedCourseId(courseId);
    setMaterials([]);
    setSelectedKeys(new Set());
    if (!courseId || !accessToken) return;

    setLoading(true);
    setError('');
    try {
      const [matRes, cwRes, annRes] = await Promise.all([
        fetch(
          `https://classroom.googleapis.com/v1/courses/${courseId}/courseWorkMaterials?pageSize=50`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        ),
        fetch(
          `https://classroom.googleapis.com/v1/courses/${courseId}/courseWork?pageSize=50`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        ),
        fetch(
          `https://classroom.googleapis.com/v1/courses/${courseId}/announcements?pageSize=50`,
          { headers: { Authorization: `Bearer ${accessToken}` } }
        ),
      ]);
      const [matJson, cwJson, annJson] = await Promise.all([
        matRes.json(),
        cwRes.json(),
        annRes.json(),
      ]);

      const combined = [
        ...extractMaterials(matJson.courseWorkMaterial || [], 'Material'),
        ...extractMaterials(cwJson.courseWork || [], 'Assignment'),
        ...extractMaterials(annJson.announcements || [], 'Announcement'),
      ];
      setMaterials(combined);
    } catch (err) {
      setError(err.message || 'Could not load course materials.');
    } finally {
      setLoading(false);
    }
  };

  const toggleSelect = (key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleImport = async () => {
    if (selectedKeys.size === 0) return;
    setImporting(true);
    let importedCount = 0;

    try {
      const saveLink = onAddLink
        ? onAddLink
        : (title, url) => addLinkResource({ title, url, ownerId: user.id, subjectId, folderId });
      const saveFile = onUploadFile
        ? onUploadFile
        : (file) => uploadFileResource({ file, ownerId: user.id, subjectId, folderId });

      const chosen = materials.filter((m) => selectedKeys.has(m.key));
      for (const item of chosen) {
        if (item.type === 'link') {
          await saveLink(item.title, item.url);
          importedCount += 1;
        } else if (item.type === 'drive') {
          // Fetch metadata to check if it's a native Google Doc/Slide/Sheet or binary file (PDF/DOCX/etc.)
          const metaRes = await fetch(
            `https://www.googleapis.com/drive/v3/files/${item.fileId}?fields=id,name,mimeType`,
            { headers: { Authorization: `Bearer ${accessToken}` } }
          );
          const meta = await metaRes.json();
          const isGoogleNative = meta.mimeType?.startsWith('application/vnd.google-apps.');

          const downloadUrl = isGoogleNative
            ? `https://www.googleapis.com/drive/v3/files/${item.fileId}/export?mimeType=application/pdf`
            : `https://www.googleapis.com/drive/v3/files/${item.fileId}?alt=media`;

          const fileRes = await fetch(downloadUrl, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });

          if (!fileRes.ok) {
            // Fallback to link if Drive restricts binary download
            if (item.alternateLink) {
              await saveLink(item.title, item.alternateLink);
              importedCount += 1;
            }
            continue;
          }

          const blob = await fileRes.blob();
          const finalName = isGoogleNative
            ? `${(meta.name || item.title).replace(/\.pdf$/i, '')}.pdf`
            : meta.name || item.title;
          const fileObj = new File([blob], finalName, {
            type: isGoogleNative ? 'application/pdf' : meta.mimeType || blob.type,
          });

          await saveFile(fileObj);
          importedCount += 1;
        }
      }

      toast(`Imported ${importedCount} resource${importedCount > 1 ? 's' : ''} from Google Classroom!`, 'success');
      setSelectedKeys(new Set());
      onImported?.();
      onClose();
    } catch (err) {
      toast(err.message || 'Import failed.', 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Import from Google Classroom" maxWidth={600}>
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      {!accessToken ? (
        <div>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Connect your Google account to browse your Google Classroom courses and import PDFs,
            slides, and links directly into this folder.
          </p>

          {!envClientId && (
            <div className="form-group">
              <label className="form-label">Google OAuth Client ID</label>
              <input
                type="text"
                className="form-input"
                placeholder="xxxxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
              />
              <span className="form-hint">
                From Google Cloud Console → Credentials → OAuth 2.0 Client ID (Web application).
              </span>
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary"
            onClick={() => handleConnectGoogle(true)}
            disabled={loading}
          >
            <GraduationCap size={16} />
            {loading ? 'Connecting...' : 'Connect Google Classroom'}
          </button>
        </div>
      ) : (
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              marginBottom: 14,
              padding: '8px 12px',
              backgroundColor: 'var(--bg-app)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Connected to Google Classroom
            </span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                handleSwitchAccount();
                handleConnectGoogle(true);
              }}
            >
              <RefreshCw size={13} /> Switch Google Account
            </button>
          </div>

          <div className="form-group">
            <label className="form-label">Select Google Classroom Course</label>
            <select
              className="form-select"
              value={selectedCourseId}
              onChange={(e) => handleSelectCourse(e.target.value)}
            >
              <option value="">Choose a course...</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.section ? `(${c.section})` : ''}
                </option>
              ))}
            </select>
          </div>

          {loading ? (
            <div style={{ padding: 20, color: 'var(--text-secondary)' }}>
              Loading course materials...
            </div>
          ) : selectedCourseId && materials.length === 0 ? (
            <div className="empty-state" style={{ padding: 24 }}>
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                No downloadable materials or links found in this course.
              </p>
            </div>
          ) : materials.length > 0 ? (
            <div
              style={{
                maxHeight: 280,
                overflowY: 'auto',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                marginBottom: 16,
              }}
            >
              {materials.map((m) => {
                const checked = selectedKeys.has(m.key);
                return (
                  <div
                    key={m.key}
                    onClick={() => toggleSelect(m.key)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      backgroundColor: checked ? 'var(--accent-subtle)' : 'transparent',
                    }}
                  >
                    {checked ? (
                      <CheckSquare size={16} color="var(--accent)" />
                    ) : (
                      <Square size={16} color="var(--text-muted)" />
                    )}
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 500, fontSize: 13.5 }}>{m.title}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {m.sourceLabel} • {m.type === 'drive' ? 'Drive File (uploads to StudySpace)' : 'External Link'}
                      </div>
                    </div>
                    {(m.url || m.alternateLink) && (
                      <a
                        href={m.url || m.alternateLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="btn-icon"
                        title="Open in Google"
                      >
                        <ExternalLink size={14} />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={importing || selectedKeys.size === 0}
              onClick={handleImport}
            >
              <Download size={15} />
              {importing
                ? 'Importing...'
                : `Import Selected (${selectedKeys.size})`}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
