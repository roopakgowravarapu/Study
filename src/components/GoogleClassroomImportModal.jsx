import { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  Download,
  AlertCircle,
  ExternalLink,
  RefreshCw,
  Search,
  Settings2,
  BookOpen,
  FileText,
  Link2,
  Check,
} from 'lucide-react';
import Modal from './Modal';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { uploadFileResource, addLinkResource } from '../services/resourcesService';
import {
  refreshClassroomSessionViaBackend,
  exchangeClassroomCodeViaBackend,
  getStoredClassroomToken,
  setStoredClassroomToken,
  clearStoredClassroomToken,
} from '../utils/classroomSession';
import { supabase } from '../supabase/client';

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

function extractPostAttachments(matList = [], postTitle = '', sourceLabel = 'Material', postId = '') {
  const attachments = [];
  matList.forEach((mat, idx) => {
    if (mat.driveFile?.driveFile) {
      const df = mat.driveFile.driveFile;
      attachments.push({
        key: `drive-${postId}-${df.id}-${idx}`,
        type: 'drive',
        fileId: df.id,
        title: df.title || postTitle,
        alternateLink: df.alternateLink,
      });
    } else if (mat.link) {
      attachments.push({
        key: `link-${postId}-${mat.link.url}-${idx}`,
        type: 'link',
        title: mat.link.title || postTitle,
        url: mat.link.url,
      });
    } else if (mat.youtubeVideo) {
      attachments.push({
        key: `yt-${postId}-${mat.youtubeVideo.id}-${idx}`,
        type: 'link',
        title: mat.youtubeVideo.title || postTitle,
        url:
          mat.youtubeVideo.alternateLink ||
          `https://www.youtube.com/watch?v=${mat.youtubeVideo.id}`,
      });
    }
  });
  return attachments;
}

function extractClassroomPosts(items = [], sourceLabel = 'Material', courseName = '') {
  const posts = [];
  for (const item of items) {
    const title =
      item.title ||
      (item.text ? item.text.replace(/\s+/g, ' ').trim() : '') ||
      `${sourceLabel}`;
    const attachments = extractPostAttachments(
      item.materials || [],
      title,
      sourceLabel,
      item.id || String(posts.length)
    );
    if (attachments.length === 0) continue;

    posts.push({
      id: `${sourceLabel}-${item.id || posts.length}`,
      sourceLabel,
      courseName,
      title,
      description: item.description || '',
      postedAt: item.updateTime || item.creationTime || '',
      attachments,
    });
  }
  return posts;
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
  const [posts, setPosts] = useState([]);
  const [resourceSearch, setResourceSearch] = useState('');
  const [importingKey, setImportingKey] = useState(null);
  const [importedKeys, setImportedKeys] = useState(new Set());
  const [loading, setLoading] = useState(false);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [error, setError] = useState('');

  const requestSilentRefresh = async () => {
    const backendToken = await refreshClassroomSessionViaBackend(true);
    if (backendToken) {
      setAccessToken(backendToken);
      return backendToken;
    }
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
            localStorage.setItem(SCOPE_VER_KEY, SCOPE_VERSION);
            setStoredClassroomToken(
              resp.access_token,
              Date.now() + (Number(resp.expires_in || 3500) - 120) * 1000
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
      if (!token) {
        const stored = getStoredClassroomToken();
        if (
          stored.token &&
          localStorage.getItem(SCOPE_VER_KEY) === SCOPE_VERSION &&
          Date.now() < stored.exp
        ) {
          token = stored.token;
          setAccessToken(stored.token);
        }
      }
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
    clearStoredClassroomToken();
    supabase?.functions?.invoke('google-classroom-oauth', { body: { action: 'disconnect' } }).catch(() => {});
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
    setPosts([]);
    setCourseSearch('');
    setResourceSearch('');
    setError('');
  };

  const loadCoursesWithToken = async (token) => {
    const res = await fetch(
      'https://classroom.googleapis.com/v1/courses?courseStates=ACTIVE&pageSize=50',
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'Could not load Google Classroom courses.');
    setCourses(data.courses || []);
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

      const startImplicitFallback = () => {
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
            localStorage.setItem(SCOPE_VER_KEY, SCOPE_VERSION);
            setStoredClassroomToken(
              resp.access_token,
              Date.now() + (Number(resp.expires_in || 3500) - 120) * 1000
            );
            try {
              await loadCoursesWithToken(resp.access_token);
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
      };

      // Prefer Authorization Code Flow (access_type: 'offline' + prompt: 'consent') via Supabase Edge Function
      if (window.google.accounts.oauth2.initCodeClient) {
        const codeClient = window.google.accounts.oauth2.initCodeClient({
          client_id: cleanId,
          scope: GOOGLE_SCOPES,
          ux_mode: 'popup',
          access_type: 'offline',
          prompt: 'consent',
          callback: async (resp) => {
            if (resp.error || !resp.code) {
              setError(resp.error_description || resp.error || 'Google sign-in cancelled.');
              setLoading(false);
              return;
            }
            try {
              const exchanged = await exchangeClassroomCodeViaBackend(resp.code);
              localStorage.setItem(SCOPE_VER_KEY, SCOPE_VERSION);
              setAccessToken(exchanged.access_token);
              if (!exchanged.has_refresh_token) {
                setError(
                  'Connected temporarily, but Google did not issue a refresh token because StudySpace already had prior permission. Remove StudySpace once at myaccount.google.com/permissions and reconnect for permanent login.'
                );
              }
              await loadCoursesWithToken(exchanged.access_token);
              setLoading(false);
            } catch (err) {
              if (err?.name === 'FunctionsFetchError') {
                // Edge function not deployed/reachable: fall back to GIS token client
                startImplicitFallback();
              } else {
                setError(err?.message || 'Failed to save Google Classroom session.');
                setLoading(false);
              }
            }
          },
        });
        codeClient.requestCode();
      } else {
        startImplicitFallback();
      }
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
    setPosts([]);
  };

  const handleDeselectAllClasses = () => {
    setSavedCourseIds([]);
    setDraftCourseIds(new Set());
    localStorage.removeItem(SAVED_COURSES_KEY);
    setActiveCourseId('');
    setPosts([]);
    setPickingClasses(true);
  };

  const handleOpenCourse = async (courseId) => {
    if (!courseId || !accessToken) return;
    setActiveCourseId(courseId);
    setLoadingPosts(true);
    setPosts([]);
    setResourceSearch('');
    setError('');

    try {
      let tokenToUse = accessToken;
      if (Date.now() >= Number(localStorage.getItem(TOKEN_EXP_KEY) || 0)) {
        const fresh = await requestSilentRefresh();
        if (fresh) tokenToUse = fresh;
      }

      const courseName = courses.find((c) => c.id === courseId)?.name || 'Course';
      const fetchCourseItems = (tok) =>
        Promise.all([
          fetch(
            `https://classroom.googleapis.com/v1/courses/${courseId}/courseWorkMaterials?pageSize=50`,
            { headers: { Authorization: `Bearer ${tok}` } }
          ),
          fetch(
            `https://classroom.googleapis.com/v1/courses/${courseId}/announcements?pageSize=50`,
            { headers: { Authorization: `Bearer ${tok}` } }
          ),
        ]);

      let [matRes, annRes] = await fetchCourseItems(tokenToUse);
      if (matRes.status === 401 || annRes.status === 401) {
        const fresh = await requestSilentRefresh();
        if (fresh) {
          tokenToUse = fresh;
          [matRes, annRes] = await fetchCourseItems(fresh);
        }
      }
      const [matJson, annJson] = await Promise.all([matRes.json(), annRes.json()]);

      if (matRes.status === 401 || annRes.status === 401 || annRes.status === 403) {
        throw new Error(
          annJson?.error?.message ||
            matJson?.error?.message ||
            'Permission needed for Announcements. Please click "Switch Account" to reconnect.'
        );
      }

      const combined = [
        ...extractClassroomPosts(matJson.courseWorkMaterial || [], 'Material', courseName),
        ...extractClassroomPosts(annJson.announcements || [], 'Announcement', courseName),
      ].sort((a, b) => new Date(b.postedAt || 0) - new Date(a.postedAt || 0));

      setPosts(combined);
    } catch (err) {
      setError(err.message || 'Could not load class posts.');
    } finally {
      setLoadingPosts(false);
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

  const filteredPosts = useMemo(() => {
    const q = resourceSearch.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.sourceLabel.toLowerCase().includes(q) ||
        p.attachments.some((a) => a.title.toLowerCase().includes(q))
    );
  }, [posts, resourceSearch]);

  const importSingleAttachment = async (item, tokenToUse) => {
    const saveLink = onAddLink
      ? onAddLink
      : (title, url) => addLinkResource({ title, url, ownerId: user.id, subjectId, folderId });
    const saveFile = onUploadFile
      ? onUploadFile
      : (file) => uploadFileResource({ file, ownerId: user.id, subjectId, folderId });

    if (item.type === 'link') {
      await saveLink(item.title, item.url);
      return;
    }

    const metaRes = await fetch(
      `https://www.googleapis.com/drive/v3/files/${item.fileId}?fields=id,name,mimeType`,
      { headers: { Authorization: `Bearer ${tokenToUse}` } }
    );
    const meta = await metaRes.json();
    const isGoogleNative = meta.mimeType?.startsWith('application/vnd.google-apps.');

    const downloadUrl = isGoogleNative
      ? `https://www.googleapis.com/drive/v3/files/${item.fileId}/export?mimeType=application/pdf`
      : `https://www.googleapis.com/drive/v3/files/${item.fileId}?alt=media`;

    const fileRes = await fetch(downloadUrl, {
      headers: { Authorization: `Bearer ${tokenToUse}` },
    });

    if (!fileRes.ok) {
      if (item.alternateLink) {
        await saveLink(item.title, item.alternateLink);
        return;
      }
      throw new Error(`Could not download "${item.title}".`);
    }

    const blob = await fileRes.blob();
    const finalName = isGoogleNative
      ? `${(meta.name || item.title).replace(/\.pdf$/i, '')}.pdf`
      : meta.name || item.title;
    const fileObj = new File([blob], finalName, {
      type: isGoogleNative ? 'application/pdf' : meta.mimeType || blob.type,
    });

    await saveFile(fileObj);
  };

  const handleImportAttachment = async (att) => {
    setImportingKey(att.key);
    try {
      let tokenToUse = accessToken;
      if (Date.now() >= Number(localStorage.getItem(TOKEN_EXP_KEY) || 0)) {
        const fresh = await requestSilentRefresh();
        if (fresh) tokenToUse = fresh;
      }
      await importSingleAttachment(att, tokenToUse);
      setImportedKeys((prev) => new Set(prev).add(att.key));
      toast(`Imported "${att.title}"!`, 'success');
      onImported?.();
    } catch (err) {
      toast(err.message || 'Import failed.', 'error');
    } finally {
      setImportingKey(null);
    }
  };

  const handleImportPost = async (post) => {
    setImportingKey(post.id);
    try {
      let tokenToUse = accessToken;
      if (Date.now() >= Number(localStorage.getItem(TOKEN_EXP_KEY) || 0)) {
        const fresh = await requestSilentRefresh();
        if (fresh) tokenToUse = fresh;
      }
      let count = 0;
      for (const att of post.attachments) {
        if (importedKeys.has(att.key)) continue;
        await importSingleAttachment(att, tokenToUse);
        setImportedKeys((prev) => new Set(prev).add(att.key));
        count += 1;
      }
      toast(`Imported ${count} item${count !== 1 ? 's' : ''} from "${post.title}"!`, 'success');
      onImported?.();
    } catch (err) {
      toast(err.message || 'Import failed.', 'error');
    } finally {
      setImportingKey(null);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Import from Google Classroom" maxWidth={700}>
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
            announcements directly into this folder.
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
                        <input type="checkbox" checked={checked} readOnly />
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
              {/* Saved Classes Bar */}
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
                  Your Saved Classes — Click one to browse announcements &amp; materials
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

              {/* Classroom Stream/Materials Feed for Clicked Class */}
              {activeCourseId && (
                <div>
                  <div style={{ position: 'relative', marginBottom: 10 }}>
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
                      placeholder="Search announcements, materials, or filenames..."
                      value={resourceSearch}
                      onChange={(e) => setResourceSearch(e.target.value)}
                    />
                  </div>

                  {loadingPosts ? (
                    <div style={{ padding: 20, fontSize: 13, color: 'var(--text-secondary)' }}>
                      Loading class announcements &amp; materials...
                    </div>
                  ) : filteredPosts.length === 0 ? (
                    <div className="empty-state" style={{ padding: 20, marginBottom: 14 }}>
                      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
                        {resourceSearch
                          ? `No posts or files match "${resourceSearch}".`
                          : 'No materials or announcement attachments found in this class.'}
                      </p>
                    </div>
                  ) : (
                    <div
                      style={{
                        maxHeight: 330,
                        overflowY: 'auto',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 10,
                        marginBottom: 14,
                      }}
                    >
                      {filteredPosts.map((post) => {
                        const allImported = post.attachments.every((a) => importedKeys.has(a.key));
                        return (
                          <div
                            key={post.id}
                            style={{
                              border: '1px solid var(--border)',
                              borderRadius: 'var(--radius-md)',
                              backgroundColor: 'var(--bg-surface)',
                              padding: '12px 14px',
                            }}
                          >
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'flex-start',
                                justifyContent: 'space-between',
                                gap: 10,
                                marginBottom: 8,
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                  <span className="badge badge-accent">{post.sourceLabel}</span>
                                  {post.postedAt && (
                                    <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                                      {new Date(post.postedAt).toLocaleDateString(undefined, {
                                        month: 'short',
                                        day: 'numeric',
                                        year: 'numeric',
                                      })}
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontWeight: 600, fontSize: 14, marginTop: 4 }}>
                                  {post.title}
                                </div>
                              </div>

                              {post.attachments.length > 1 && (
                                <button
                                  type="button"
                                  className={`btn btn-sm ${allImported ? 'btn-secondary' : 'btn-primary'}`}
                                  disabled={importingKey === post.id || allImported}
                                  onClick={() => handleImportPost(post)}
                                >
                                  {allImported ? (
                                    <>
                                      <Check size={13} /> Imported
                                    </>
                                  ) : importingKey === post.id ? (
                                    'Importing...'
                                  ) : (
                                    <>
                                      <Download size={13} /> Import All ({post.attachments.length})
                                    </>
                                  )}
                                </button>
                              )}
                            </div>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              {post.attachments.map((att) => {
                                const isDone = importedKeys.has(att.key);
                                const isBusy = importingKey === att.key || importingKey === post.id;
                                return (
                                  <div
                                    key={att.key}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'space-between',
                                      gap: 10,
                                      padding: '7px 10px',
                                      border: '1px solid var(--border)',
                                      borderRadius: 'var(--radius-sm)',
                                      backgroundColor: 'var(--bg-app)',
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 8,
                                        minWidth: 0,
                                        flex: 1,
                                      }}
                                    >
                                      {att.type === 'drive' ? (
                                        <FileText size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
                                      ) : (
                                        <Link2 size={15} color="var(--accent)" style={{ flexShrink: 0 }} />
                                      )}
                                      <span
                                        style={{
                                          fontSize: 13,
                                          fontWeight: 500,
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          whiteSpace: 'nowrap',
                                        }}
                                      >
                                        {att.title}
                                      </span>
                                    </div>

                                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                                      {(att.url || att.alternateLink) && (
                                        <a
                                          href={att.url || att.alternateLink}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="btn-icon"
                                          title="Open in Google"
                                        >
                                          <ExternalLink size={13} />
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        className={`btn btn-sm ${isDone ? 'btn-secondary' : 'btn-primary'}`}
                                        disabled={isBusy || isDone}
                                        onClick={() => handleImportAttachment(att)}
                                      >
                                        {isDone ? (
                                          <>
                                            <Check size={13} /> Imported
                                          </>
                                        ) : isBusy ? (
                                          'Importing...'
                                        ) : (
                                          <>
                                            <Download size={13} /> Import
                                          </>
                                        )}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-secondary" onClick={onClose}>
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
