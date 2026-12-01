import { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  CheckSquare,
  Square,
  Download,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Search,
  Settings2,
  BookOpen,
} from 'lucide-react';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { uploadFileResource, addLinkResource } from '../services/resourcesService';

const MAX_SELECTED_COURSES = 5;
const SCOPE_VERSION = 'v2-announcements';
const SAVED_COURSES_KEY = 'studyspace_saved_classroom_ids';
const TOKEN_KEY = 'studyspace_google_token';
const TOKEN_EXP_KEY = 'studyspace_google_token_exp';
const SCOPE_VER_KEY = 'studyspace_google_scope_v';
const CONNECTED_FLAG_KEY = 'studyspace_google_was_connected';

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/classroom.courses.readonly',
  'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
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

function extractMaterials(items = [], sourceLabel = 'Material', courseName = '') {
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
          key: `drive-${courseName}-${sourceLabel}-${df.id}-${results.length}`,
          type: 'drive',
          sourceLabel,
          courseName,
          fileId: df.id,
          title: df.title || parentTitle,
          alternateLink: df.alternateLink,
        });
      } else if (mat.link) {
        results.push({
          key: `link-${courseName}-${sourceLabel}-${mat.link.url}-${results.length}`,
          type: 'link',
          sourceLabel,
          courseName,
          title: mat.link.title || parentTitle,
          url: mat.link.url,
        });
      } else if (mat.youtubeVideo) {
        results.push({
          key: `yt-${courseName}-${sourceLabel}-${mat.youtubeVideo.id}-${results.length}`,
          type: 'link',
          sourceLabel,
          courseName,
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
    const saved = localStorage.getItem(TOKEN_KEY);
    const exp = Number(localStorage.getItem(TOKEN_EXP_KEY) || 0);
    const ver = localStorage.getItem(SCOPE_VER_KEY);
    return saved && ver === SCOPE_VERSION && Date.now() < exp ? saved : '';
  });

  const [courses, setCourses] = useState([]);
  const [courseSearch, setCourseSearch] = useState('');
  const [savedCourseIds, setSavedCourseIds] = useState(() => {
    try {
      const raw = localStorage.getItem(SAVED_COURSES_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [draftCourseIds, setDraftCourseIds] = useState(new Set(savedCourseIds));
  const [pickingClasses, setPickingClasses] = useState(() => savedCourseIds.length === 0);

  const [activeCourseId, setActiveCourseId] = useState('');
  const [materials, setMaterials] = useState([]);
  const [resourceSearch, setResourceSearch] = useState('');
  const [selectedKeys, setSelectedKeys] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [loadingMaterials, setLoadingMaterials] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState('');

  const requestSilentRefresh = async () => {
    const cleanId = clientId.trim();
    if (!cleanId) return null;
    try {
      await loadGisScript();
      return await new Promise((resolve) => {
        const tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: cleanId,
          scope: GOOGLE_SCOPES,
          callback: (resp) => {
            if (resp.error || !resp.access_token) {
              resolve(null);
              return;
            }
            localStorage.setItem(TOKEN_KEY, resp.access_token);
            localStorage.setItem(SCOPE_VER_KEY, SCOPE_VERSION);
            localStorage.setItem(CONNECTED_FLAG_KEY, 'true');
            localStorage.setItem(
              TOKEN_EXP_KEY,
              String(Date.now() + (Number(resp.expires_in || 3500) - 120) * 1000)
            );
            setAccessToken(resp.access_token);
            resolve(resp.access_token);
          },
        });
        tokenClient.requestAccessToken({ prompt: '' });
      });
    } catch {
      return null;
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    setError('');

    const initLoad = async () => {
      let token = accessToken;
      if (
        !token &&
        localStorage.getItem(CONNECTED_FLAG_KEY) === 'true' &&
        localStorage.getItem(SCOPE_VER_KEY) === SCOPE_VERSION
      ) {
        setLoading(true);
        token = await requestSilentRefresh();
        if (!token) {
          setLoading(false);
          return;
        }
      }

      if (token && courses.length === 0) {
        setLoading(true);
        try {
          let res = await fetch(
            'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=50',
            { headers: { Authorization: `Bearer ${token}` } }
          );
          if (res.status === 401) {
            const fresh = await requestSilentRefresh();
            if (fresh) {
              token = fresh;
              res = await fetch(
                'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=50',
                { headers: { Authorization: `Bearer ${fresh}` } }
              );
            }
          }
          const data = await res.json();
          if (!res.ok) {
            if (res.status === 401) {
              localStorage.removeItem(TOKEN_KEY);
              setAccessToken('');
              return;
            }
            throw new Error(data.error?.message || 'Could not load Google Classroom courses.');
          }
          setCourses(data.courses || []);
        } catch (err) {
          setError(err.message);
        } finally {
          setLoading(false);
        }
      }
    };

    initLoad();
  }, [isOpen, accessToken, courses.length]);

  const handleSwitchAccount = () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(TOKEN_EXP_KEY);
    localStorage.removeItem(CONNECTED_FLAG_KEY);
    if (window.google?.accounts?.oauth2 && accessToken) {
      try {
        window.google.accounts.oauth2.revoke(accessToken, () => {});
      } catch {
        // Ignore revoke error
      }
    }
    setAccessToken('');
    setCourses([]);
    setActiveCourseId('');
    setMaterials([]);
    setSelectedKeys(new Set());
    setCourseSearch('');
    setResourceSearch('');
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
          localStorage.setItem(TOKEN_KEY, resp.access_token);
          localStorage.setItem(SCOPE_VER_KEY, SCOPE_VERSION);
          localStorage.setItem(CONNECTED_FLAG_KEY, 'true');
          localStorage.setItem(
            TOKEN_EXP_KEY,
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

  const toggleDraftCourse = (courseId) => {
    setDraftCourseIds((prev) => {
      const next = new Set(prev);
      if (next.has(courseId)) {
        next.delete(courseId);
      } else {
        if (next.size >= MAX_SELECTED_COURSES) {
          toast(`You can select up to ${MAX_SELECTED_COURSES} classes.`, 'info');
          return prev;
        }
        next.add(courseId);
      }
      return next;
    });
  };

  const handleSaveClasses = () => {
    const arr = Array.from(draftCourseIds);
    if (arr.length === 0) return;
    setSavedCourseIds(arr);
    localStorage.setItem(SAVED_COURSES_KEY, JSON.stringify(arr));
    setPickingClasses(false);
    setActiveCourseId('');
    setMaterials([]);
    setSelectedKeys(new Set());
  };

  const handleDeselectAllClasses = () => {
    setSavedCourseIds([]);
    setDraftCourseIds(new Set());
    localStorage.removeItem(SAVED_COURSES_KEY);
    setActiveCourseId('');
    setMaterials([]);
    setSelectedKeys(new Set());
    setPickingClasses(true);
  };

  const handleOpenCourse = async (courseId) => {
    if (!courseId || !accessToken) return;
    setActiveCourseId(courseId);
    setLoadingMaterials(true);
    setMaterials([]);
    setSelectedKeys(new Set());
    setResourceSearch('');
    setError('');

    try {
      let tokenToUse = accessToken;
      if (Date.now() >= Number(localStorage.getItem(TOKEN_EXP_KEY) || 0)) {
        const fresh = await requestSilentRefresh();
        if (fresh) tokenToUse = fresh;
      }

      const courseName = courses.find((c) => c.id === courseId)?.name || 'Course';
      const [matRes, annRes] = await Promise.all([
        fetch(
          `https://classroom.googleapis.com/v1/courses/${courseId}/courseWorkMaterials?pageSize=50`,
          { headers: { Authorization: `Bearer ${tokenToUse}` } }
        ),
        fetch(
          `https://classroom.googleapis.com/v1/courses/${courseId}/announcements?pageSize=50`,
          { headers: { Authorization: `Bearer ${tokenToUse}` } }
        ),
      ]);
      const [matJson, annJson] = await Promise.all([matRes.json(), annRes.json()]);

      if (matRes.status === 401 || annRes.status === 401 || annRes.status === 403) {
        throw new Error(
          annJson?.error?.message ||
          matJson?.error?.message ||
          'Permission needed for Announcements. Please click "Switch Google Account" to reconnect.'
        );
      }

      const combined = [
        ...extractMaterials(matJson.courseWorkMaterial || [], 'Material', courseName),
        ...extractMaterials(annJson.announcements || [], 'Announcement', courseName),
      ];
      setMaterials(combined);
    } catch (err) {
      setError(err.message || 'Could not load class materials.');
    } finally {
      setLoadingMaterials(false);
    }
  };

  const filteredCourses = useMemo(() => {
    const q = courseSearch.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) => c.name?.toLowerCase().includes(q) || c.section?.toLowerCase().includes(q)
    );
  }, [courses, courseSearch]);

  const savedCoursesList = useMemo(
    () => courses.filter((c) => savedCourseIds.includes(c.id)),
    [courses, savedCourseIds]
  );

  const filteredMaterials = useMemo(() => {
    const q = resourceSearch.trim().toLowerCase();
    if (!q) return materials;
    return materials.filter(
      (m) =>
        m.title?.toLowerCase().includes(q) ||
        m.sourceLabel?.toLowerCase().includes(q)
    );
  }, [materials, resourceSearch]);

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
    <Modal isOpen={isOpen} onClose={onClose} title="Import from Google Classroom" maxWidth={660}>
      {error && (
        <div className="alert alert-error">
          <AlertCircle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
          <span>{error}</span>
        </div>
      )}

      {!accessToken ? (
        <div>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Connect your Google account to save up to 5 classes and import materials &amp;
            announcement files into this folder.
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
          {/* Top Account & Class Controls */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 14,
              padding: '8px 12px',
              backgroundColor: 'var(--bg-app)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-md)',
            }}
          >
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Google Classroom Connected
            </span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {!pickingClasses && (
                <>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setDraftCourseIds(new Set(savedCourseIds));
                      setPickingClasses(true);
                    }}
                  >
                    <Settings2 size={13} /> Change Classes
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={handleDeselectAllClasses}
                  >
                    Deselect Classes
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  handleSwitchAccount();
                  handleConnectGoogle(true);
                }}
              >
                <RefreshCw size={13} /> Switch Account
              </button>
            </div>
          </div>

          {pickingClasses || savedCoursesList.length === 0 ? (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <label className="form-label" style={{ margin: 0 }}>
                  Choose up to {MAX_SELECTED_COURSES} classes ({draftCourseIds.size}/
                  {MAX_SELECTED_COURSES} selected)
                </label>
                {draftCourseIds.size > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setDraftCourseIds(new Set())}
                  >
                    Clear Selection
                  </button>
                )}
              </div>

              <div style={{ position: 'relative', marginBottom: 8 }}>
                <Search
                  size={14}
                  style={{
                    position: 'absolute',
                    left: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--text-muted)',
                  }}
                />
                <input
                  type="search"
                  className="form-input"
                  style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7, fontSize: 13 }}
                  placeholder="Search your Google Classroom classes..."
                  value={courseSearch}
                  onChange={(e) => setCourseSearch(e.target.value)}
                />
              </div>

              <div
                style={{
                  maxHeight: 240,
                  overflowY: 'auto',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: 16,
                }}
              >
                {loading ? (
                  <div style={{ padding: 14, fontSize: 13, color: 'var(--text-muted)' }}>
                    Loading classes...
                  </div>
                ) : filteredCourses.length === 0 ? (
                  <div style={{ padding: 14, fontSize: 13, color: 'var(--text-muted)' }}>
                    No matching classes found.
                  </div>
                ) : (
                  filteredCourses.map((c) => {
                    const checked = draftCourseIds.has(c.id);
                    return (
                      <div
                        key={c.id}
                        onClick={() => toggleDraftCourse(c.id)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 9,
                          padding: '9px 12px',
                          borderBottom: '1px solid var(--border)',
                          cursor: 'pointer',
                          backgroundColor: checked ? 'var(--accent-subtle)' : 'transparent',
                          fontSize: 13.5,
                        }}
                      >
                        {checked ? (
                          <CheckSquare size={16} color="var(--accent)" />
                        ) : (
                          <Square size={16} color="var(--text-muted)" />
                        )}
                        <span style={{ fontWeight: checked ? 600 : 400 }}>
                          {c.name} {c.section ? `(${c.section})` : ''}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={draftCourseIds.size === 0}
                  onClick={handleSaveClasses}
                >
                  Save Classes ({draftCourseIds.size})
                </button>
              </div>
            </div>
          ) : (
            <div>
              {/* Saved Classes Bar: click any class to browse its resources */}
              <div style={{ marginBottom: 14 }}>
                <div
                  style={{
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    marginBottom: 8,
                  }}
                >
                  Your Saved Classes — Click one to view resources
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {savedCoursesList.map((c) => {
                    const isActive = activeCourseId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-secondary'}`}
                        onClick={() => handleOpenCourse(c.id)}
                      >
                        <BookOpen size={13} />
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Resource Search & List for Clicked Class */}
              {activeCourseId && (
                <div>
                  <div style={{ position: 'relative', marginBottom: 8 }}>
                    <Search
                      size={14}
                      style={{
                        position: 'absolute',
                        left: 10,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--text-muted)',
                      }}
                    />
                    <input
                      type="search"
                      className="form-input"
                      style={{ paddingLeft: 32, paddingTop: 7, paddingBottom: 7, fontSize: 13 }}
                      placeholder="Search materials or announcements in this class..."
                      value={resourceSearch}
                      onChange={(e) => setResourceSearch(e.target.value)}
                    />
                  </div>

                  {loadingMaterials ? (
                    <div style={{ padding: 20, fontSize: 13, color: 'var(--text-secondary)' }}>
                      Loading materials &amp; announcements...
                    </div>
                  ) : filteredMaterials.length === 0 ? (
                    <div className="empty-state" style={{ padding: 20, marginBottom: 14 }}>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                        {resourceSearch
                          ? `No resources match "${resourceSearch}".`
                          : 'No materials or announcement attachments found in this class.'}
                      </p>
                    </div>
                  ) : (
                    <div
                      style={{
                        maxHeight: 240,
                        overflowY: 'auto',
                        border: '1px solid var(--border)',
                        borderRadius: 'var(--radius-md)',
                        marginBottom: 16,
                      }}
                    >
                      {filteredMaterials.map((m) => {
                        const checked = selectedKeys.has(m.key);
                        return (
                          <div
                            key={m.key}
                            onClick={() => toggleSelect(m.key)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 10,
                              padding: '9px 12px',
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
                                {m.sourceLabel} • {m.type === 'drive' ? 'Drive File' : 'External Link'}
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
                  )}
                </div>
              )}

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
                  {importing ? 'Importing...' : `Import Selected (${selectedKeys.size})`}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
