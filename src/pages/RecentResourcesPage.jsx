import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { Clock, Eye, Download, ExternalLink, FileText } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  getRecentResources,
  getPreviewSignedUrl,
  downloadFileResource,
} from '../services/resourcesService';
import { formatDate, formatFileSize, getFileCategory, isOfficeDocument, isPresentationFile } from '../utils/formatters';
import BookLoader from '../components/BookLoader';
import { getLocalCached, setLocalCached, dedupeRequest } from '../utils/cache';

const PptPreviewModal = lazy(() => import('../components/PptPreviewModal'));

export default function RecentResourcesPage() {
  const { user } = useAuth();
  const { toast } = useToast();

  const [items, setItems] = useState([]);
  const [sortBy, setSortBy] = useState('accessed'); // 'accessed' | 'name' | 'created' | 'type'
  const [loading, setLoading] = useState(true);
  const [pptPreviewResource, setPptPreviewResource] = useState(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const cacheKey = `recent_resources:${user.id}`;
    const cached = getLocalCached(cacheKey);
    if (cached) {
      setItems(cached);
      setLoading(false);
    } else {
      setLoading(true);
    }
    dedupeRequest(cacheKey, () => getRecentResources(user.id))
      .then((res) => {
        if (!active) return;
        setItems(res);
        setLocalCached(cacheKey, res);
      })
      .catch((err) => {
        if (active && !cached) {
          toast(err.message || 'Failed to load recent resources.', 'error');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user, toast]);

  const sortedItems = useMemo(() => {
    const copy = [...items];
    if (sortBy === 'name') {
      copy.sort((a, b) => a.file_name.localeCompare(b.file_name));
    } else if (sortBy === 'created') {
      copy.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    } else if (sortBy === 'type') {
      copy.sort((a, b) => getFileCategory(a).localeCompare(getFileCategory(b)));
    } else {
      copy.sort(
        (a, b) =>
          new Date(b.last_accessed_at || b.created_at) -
          new Date(a.last_accessed_at || a.created_at)
      );
    }
    return copy;
  }, [items, sortBy]);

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
      toast(err.message || 'Preview failed.', 'error');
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
          <h1 style={{ margin: '0 0 4px', fontSize: 24, fontWeight: 700 }}>Recent Resources</h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Files and links you recently uploaded or opened.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <label className="form-label" style={{ margin: 0 }}>
            Sort by:
          </label>
          <select
            className="form-select"
            style={{ width: 'auto' }}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="accessed">Recently Accessed</option>
            <option value="created">Upload Date</option>
            <option value="name">Name</option>
            <option value="type">File Type</option>
          </select>
        </div>
      </div>

      {loading ? (
        <BookLoader size="section" label="Loading recent resources..." fullHeight />
      ) : sortedItems.length === 0 ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Clock size={22} />
          </div>
          <h3 style={{ margin: '0 0 6px' }}>No Recent Resources</h3>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            Upload or open resources inside any subject to see them here.
          </p>
        </div>
      ) : (
        <div className="resource-table-wrap">
          <table className="resource-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Subject</th>
                <th>Type</th>
                <th>Size</th>
                <th>Uploader</th>
                <th>Date</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedItems.map((res) => (
                <tr key={res.id}>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <FileText size={16} color="var(--accent)" />
                      <span style={{ fontWeight: 500 }}>{res.file_name}</span>
                    </div>
                  </td>
                  <td>{res.subject?.name || '—'}</td>
                  <td>
                    <span className="badge">{getFileCategory(res)}</span>
                  </td>
                  <td>{res.resource_type === 'link' ? 'URL' : formatFileSize(res.file_size)}</td>
                  <td>{res.owner?.nickname || res.owner?.username}</td>
                  <td>{formatDate(res.created_at)}</td>
                  <td style={{ textAlign: 'right' }}>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      {res.resource_type === 'link' ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handlePreview(res)}
                        >
                          <ExternalLink size={13} /> Open
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => handlePreview(res)}
                          >
                            <Eye size={13} /> Preview
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleDownload(res)}
                          >
                            <Download size={13} /> Download
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
