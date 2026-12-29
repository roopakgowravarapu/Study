import { useState, useEffect, lazy, Suspense } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Search, BookOpen, Users, Folder, FileText, Eye, Download } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { globalSearch } from '../services/socialService';
import { getPreviewSignedUrl, downloadFileResource } from '../services/resourcesService';
import Avatar from '../components/Avatar';
import BookLoader from '../components/BookLoader';
import { formatDate, getFileCategory, isOfficeDocument, isPresentationFile } from '../utils/formatters';

const PptPreviewModal = lazy(() => import('../components/PptPreviewModal'));

export default function SearchPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialQ = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQ);
  const [pptPreviewResource, setPptPreviewResource] = useState(null);
  const [results, setResults] = useState({
    subjects: [],
    spaces: [],
    folders: [],
    resources: [],
    members: [],
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = searchParams.get('q') || '';
    setQuery(q);
    if (!q.trim() || !user) return;
    setLoading(true);
    globalSearch(q, user.id)
      .then(setResults)
      .catch((err) => toast(err.message || 'Search failed.', 'error'))
      .finally(() => setLoading(false));
  }, [searchParams, user, toast]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setSearchParams(query.trim() ? { q: query.trim() } : {});
  };

  const handlePreview = async (res) => {
    if (res.resource_type === 'file' && isPresentationFile(res.mime_type, res.file_name)) {
      setPptPreviewResource(res);
      return;
    }
    try {
      const url = await getPreviewSignedUrl(res, user.id);
      const targetUrl =
        res.resource_type === 'file' && isOfficeDocument(res.mime_type, res.file_name)
          ? `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(url)}`
          : url;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast(err.message || 'Unable to preview.', 'error');
    }
  };

  const handleDownload = async (res) => {
    try {
      await downloadFileResource(res, user.id);
    } catch (err) {
      toast(err.message || 'Download failed.', 'error');
    }
  };

  return (
    <div>
      <h1 style={{ margin: '0 0 14px', fontSize: 24, fontWeight: 700 }}>Search StudySpace</h1>

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 8, maxWidth: 580, marginBottom: 24 }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)',
            }}
          />
          <input
            type="search"
            className="form-input"
            style={{ paddingLeft: 36 }}
            placeholder="Search subjects, Spaces, folders, files, links, or students..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
      </form>

      {loading ? (
        <BookLoader size="section" label="Searching..." />
      ) : !searchParams.get('q') ? (
        <div className="empty-state">
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Enter a keyword above to search across your subjects, shared Space libraries, folders,
            files, and students.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
          {results.subjects.length > 0 && (
            <section>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>
                Subjects ({results.subjects.length})
              </h2>
              <div className="folder-grid">
                {results.subjects.map((s) => (
                  <div
                    key={s.id}
                    className="folder-card"
                    onClick={() => navigate(`/subject/${s.id}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <BookOpen size={17} color="var(--accent)" />
                      <div>
                        <div style={{ fontWeight: 600 }}>{s.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          By {s.owner?.nickname}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {results.spaces.length > 0 && (
            <section>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>
                Spaces ({results.spaces.length})
              </h2>
              <div className="folder-grid">
                {results.spaces.map((sp) => (
                  <div
                    key={sp.id}
                    className="folder-card"
                    onClick={() => navigate(`/space/${sp.id}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Users size={17} color="var(--accent)" />
                      <div>
                        <div style={{ fontWeight: 600 }}>{sp.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          ID: {sp.space_code}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {results.folders.length > 0 && (
            <section>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>
                Folders ({results.folders.length})
              </h2>
              <div className="folder-grid">
                {results.folders.map((f) => (
                  <div
                    key={f.id}
                    className="folder-card"
                    onClick={() => navigate(`/subject/${f.subject_id}`)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Folder size={17} color="var(--accent)" />
                      <div>
                        <div style={{ fontWeight: 600 }}>{f.name}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          In {f.subject?.name}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {results.resources.length > 0 && (
            <section>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>
                Files &amp; Links ({results.resources.length})
              </h2>
              <div className="resource-table-wrap">
                <table className="resource-table">
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Subject</th>
                      <th>Type</th>
                      <th>Uploaded</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.resources.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <FileText size={16} />
                            <span style={{ fontWeight: 500 }}>{r.file_name}</span>
                          </div>
                        </td>
                        <td>{r.subject?.name || '—'}</td>
                        <td>
                          <span className="badge">{getFileCategory(r)}</span>
                        </td>
                        <td>{formatDate(r.created_at)}</td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handlePreview(r)}
                            >
                              <Eye size={13} /> Preview
                            </button>
                            {r.resource_type === 'file' && (
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                onClick={() => handleDownload(r)}
                              >
                                <Download size={13} /> Download
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {results.members.length > 0 && (
            <section>
              <h2 style={{ fontSize: 16, fontWeight: 600, marginBottom: 10 }}>
                Students ({results.members.length})
              </h2>
              <div className="folder-grid">
                {results.members.map((m) => (
                  <div
                    key={m.id}
                    className="folder-card"
                    onClick={() => navigate('/friends')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <Avatar src={m.avatar_url} name={m.nickname} size={32} />
                      <div>
                        <div style={{ fontWeight: 600 }}>{m.nickname}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          @{m.username}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {results.subjects.length === 0 &&
            results.spaces.length === 0 &&
            results.folders.length === 0 &&
            results.resources.length === 0 &&
            results.members.length === 0 && (
              <div className="empty-state">
                <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                  No results found for &ldquo;{searchParams.get('q')}&rdquo;.
                </p>
              </div>
            )}
        </div>
      )}

      {pptPreviewResource && (
        <Suspense fallback={null}>
          <PptPreviewModal
            isOpen={Boolean(pptPreviewResource)}
            onClose={() => setPptPreviewResource(null)}
            resource={pptPreviewResource}
            getSignedUrl={(r) => getPreviewSignedUrl(r, user.id)}
          />
        </Suspense>
      )}
    </div>
  );
}
