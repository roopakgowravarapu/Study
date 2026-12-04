import { useState, useEffect, useMemo, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Folder,
  FolderPlus,
  Upload,
  Link2,
  FileText,
  Image as ImageIcon,
  File,
  MoreVertical,
  Eye,
  Download,
  ExternalLink,
  ChevronRight,
  Search,
  Edit3,
  Trash2,
  FolderInput,
  Share2,
  ArrowLeft,
  Info,
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import Modal from './Modal';
import VerifiedBadge from './VerifiedBadge';
import { EditSubjectModal, ShareSubjectModal } from './WorkspaceModals';
import GoogleClassroomImportModal from './GoogleClassroomImportModal';
import {
  getSubjectById,
  getFoldersBySubject,
  createFolder,
  renameFolder,
  moveFolder,
  deleteFolder,
} from '../services/subjectsService';
import {
  getResourcesBySubject,
  uploadFileResource,
  addLinkResource,
  renameResource,
  moveResource,
  deleteResource,
  getPreviewSignedUrl,
  downloadFileResource,
} from '../services/resourcesService';
import {
  formatDate,
  formatFileSize,
  getFileCategory,
  isBrowserPreviewable,
  isOfficeDocument,
  isPresentationFile,
} from '../utils/formatters';
import PptPreviewModal from './PptPreviewModal';
import { getBannerUrl } from '../utils/banners';
import { getCached, getLocalCached, setLocalCached } from '../utils/cache';
import { useRealtimeTables } from '../utils/realtime';
import { takeClassroomReopenFlag } from '../utils/classroomSession';

export default function SubjectExplorer({ subjectId, spaceContext = null, memberContext = null }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [subject, setSubject] = useState(null);
  const [folders, setFolders] = useState([]);
  const [resources, setResources] = useState([]);
  const [currentFolderId, setCurrentFolderId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [pptPreviewResource, setPptPreviewResource] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Menus & Modals
  const [openMenuKey, setOpenMenuKey] = useState(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderCountInput, setFolderCountInput] = useState(1);
  const [creatingFolders, setCreatingFolders] = useState(false);
  const [renamingFolder, setRenamingFolder] = useState(null);
  const [movingFolder, setMovingFolder] = useState(null);
  const [moveTargetFolderId, setMoveTargetFolderId] = useState('');

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [isDraggingPage, setIsDraggingPage] = useState(false);
  const [isDraggingModal, setIsDraggingModal] = useState(false);

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkTitle, setLinkTitle] = useState('');
  const [linkUrl, setLinkUrl] = useState('');

  const [renamingResource, setRenamingResource] = useState(null);
  const [resourceNameInput, setResourceNameInput] = useState('');
  const [movingResource, setMovingResource] = useState(null);
  const [moveResTargetId, setMoveResTargetId] = useState('');

  const [editSubjectOpen, setEditSubjectOpen] = useState(false);
  const [shareSubjectOpen, setShareSubjectOpen] = useState(false);
  const [classroomImportOpen, setClassroomImportOpen] = useState(() => {
    const flag = takeClassroomReopenFlag();
    return flag === `subject:${subjectId}`;
  });

  useEffect(() => {
    const onOAuthDone = () => {
      const flag = takeClassroomReopenFlag();
      if (flag === `subject:${subjectId}`) {
        setClassroomImportOpen(true);
      }
    };
    window.addEventListener('studyspace:classroom-connected', onOAuthDone);
    window.addEventListener('studyspace:classroom-error', onOAuthDone);
    return () => {
      window.removeEventListener('studyspace:classroom-connected', onOAuthDone);
      window.removeEventListener('studyspace:classroom-error', onOAuthDone);
    };
  }, [subjectId]);
  const [previewFallbackResource, setPreviewFallbackResource] = useState(null);
  const [detailResource, setDetailResource] = useState(null);
  const [selectedResourceIds, setSelectedResourceIds] = useState(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const loadData = useCallback(async () => {
    const cachedSubj = getCached(`subject:${subjectId}`, 300000) || getLocalCached(`subject:${subjectId}`);
    const cachedFlds = getCached(`subject_folders:${subjectId}`, 300000) || getLocalCached(`subject_folders:${subjectId}`);
    const cachedRess = getCached(`subject_resources:${subjectId}`, 300000) || getLocalCached(`subject_resources:${subjectId}`);

    if (cachedSubj && cachedFlds && cachedRess) {
      setSubject(cachedSubj);
      setFolders(cachedFlds);
      setResources(cachedRess);
      setLoading(false);
    } else {
      setLoading(true);
    }

    setError('');
    const fetchAll = () =>
      Promise.all([
        getSubjectById(subjectId),
        getFoldersBySubject(subjectId),
        getResourcesBySubject(subjectId),
      ]);

    try {
      const [subj, flds, ress] = await fetchAll();
      setSubject(subj);
      setFolders(flds);
      setResources(ress);
      setLocalCached(`subject:${subjectId}`, subj);
      setLocalCached(`subject_folders:${subjectId}`, flds);
      setLocalCached(`subject_resources:${subjectId}`, ress);
    } catch (err) {
      if (err?.message?.toLowerCase().includes('jwt expired') && supabase) {
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed?.session) {
          try {
            const [subj, flds, ress] = await fetchAll();
            setSubject(subj);
            setFolders(flds);
            setResources(ress);
            return;
          } catch (retryErr) {
            if (!cachedSubj) setError(retryErr.message || 'Could not load subject.');
            return;
          }
        }
      }
      if (!cachedSubj) {
        setError(err.message || 'You do not have access to this subject or it does not exist.');
      }
    } finally {
      setLoading(false);
    }
  }, [subjectId]);

  useEffect(() => {
    loadData();
    setCurrentFolderId(null);
    setSelectedResourceIds(new Set());
  }, [loadData]);

  const silentRefreshSubject = useCallback(async () => {
    if (!subjectId) return;
    try {
      const [subj, flds, ress] = await Promise.all([
        getSubjectById(subjectId),
        getFoldersBySubject(subjectId),
        getResourcesBySubject(subjectId),
      ]);
      setSubject(subj);
      setFolders(flds);
      setResources(ress);
    } catch {
      // Ignore transient background refresh errors
    }
  }, [subjectId]);

  useRealtimeTables(
    `subject-live-${subjectId}`,
    [
      { table: 'subjects', event: '*', filter: `id=eq.${subjectId}` },
      { table: 'folders', event: '*', filter: `subject_id=eq.${subjectId}` },
      { table: 'resources', event: '*', filter: `subject_id=eq.${subjectId}` },
      { table: 'subject_space_shares', event: '*', filter: `subject_id=eq.${subjectId}` },
    ],
    silentRefreshSubject,
    Boolean(supabase && subjectId)
  );

  useEffect(() => {
    setSelectedResourceIds(new Set());
  }, [currentFolderId]);

  useEffect(() => {
    const close = () => setOpenMenuKey(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

  const isOwner = Boolean(subject && user && subject.owner_id === user.id);

  // Build folder breadcrumb trail
  const folderTrail = useMemo(() => {
    const map = new Map(folders.map((f) => [f.id, f]));
    const trail = [];
    let cursor = currentFolderId ? map.get(currentFolderId) : null;
    const guard = new Set();
    while (cursor && !guard.has(cursor.id)) {
      guard.add(cursor.id);
      trail.unshift(cursor);
      cursor = cursor.parent_folder_id ? map.get(cursor.parent_folder_id) : null;
    }
    return trail;
  }, [folders, currentFolderId]);

  // Filter visible folders and resources
  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return folders.filter((f) => f.name.toLowerCase().includes(q));
    }
    return folders.filter((f) => (f.parent_folder_id || null) === (currentFolderId || null));
  }, [folders, currentFolderId, searchQuery]);

  const visibleResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      return resources.filter((r) => r.file_name.toLowerCase().includes(q));
    }
    return resources.filter((r) => (r.folder_id || null) === (currentFolderId || null));
  }, [resources, currentFolderId, searchQuery]);

  // Compute invalid move targets for a folder (cannot move into itself or descendants)
  const getDescendantIds = useCallback(
    (rootId) => {
      const ids = new Set([rootId]);
      let added = true;
      while (added) {
        added = false;
        for (const f of folders) {
          if (f.parent_folder_id && ids.has(f.parent_folder_id) && !ids.has(f.id)) {
            ids.add(f.id);
            added = true;
          }
        }
      }
      return ids;
    },
    [folders]
  );

  // Handlers
  const handleCreateOrRenameFolder = async (e) => {
    e.preventDefault();
    const baseName = folderNameInput.trim();
    if (!baseName) return;
    setCreatingFolders(true);
    try {
      if (renamingFolder) {
        await renameFolder(renamingFolder.id, baseName);
        toast('Folder renamed.', 'success');
      } else {
        const count = Math.max(1, Math.min(50, Number(folderCountInput) || 1));
        if (count === 1) {
          await createFolder({
            subjectId,
            parentFolderId: currentFolderId,
            name: baseName,
            userId: user.id,
          });
          toast('Folder created.', 'success');
        } else {
          await Promise.all(
            Array.from({ length: count }, (_, idx) =>
              createFolder({
                subjectId,
                parentFolderId: currentFolderId,
                name: `${baseName} ${idx + 1}`,
                userId: user.id,
              })
            )
          );
          toast(`Created ${count} folders (${baseName} 1 to ${baseName} ${count}).`, 'success');
        }
      }
      setFolderModalOpen(false);
      setFolderNameInput('');
      setFolderCountInput(1);
      setRenamingFolder(null);
      loadData();
    } catch (err) {
      toast(err.message || 'Folder operation failed.', 'error');
    } finally {
      setCreatingFolders(false);
    }
  };

  const handleMoveFolder = async (e) => {
    e.preventDefault();
    if (!movingFolder) return;
    try {
      await moveFolder(movingFolder.id, moveTargetFolderId || null);
      toast('Folder moved.', 'success');
      setMovingFolder(null);
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to move folder.', 'error');
    }
  };

  const handleDeleteFolder = async (folder) => {
    if (
      !window.confirm(
        `Delete folder "${folder.name}" and all subfolders/files inside it? Other folders in this subject will not be affected.`
      )
    ) {
      return;
    }
    try {
      await deleteFolder(folder.id, subjectId);
      if (currentFolderId === folder.id) setCurrentFolderId(folder.parent_folder_id || null);
      toast(`Deleted "${folder.name}".`, 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete folder.', 'error');
    }
  };

  const uploadFilesList = async (files) => {
    if (!files.length || !isOwner) return;
    setUploading(true);
    let successCount = 0;
    try {
      for (const file of files) {
        await uploadFileResource({
          file,
          ownerId: user.id,
          subjectId,
          folderId: currentFolderId,
        });
        successCount += 1;
      }
      toast(`Uploaded ${successCount} file${successCount > 1 ? 's' : ''}.`, 'success');
      setUploadModalOpen(false);
      setSelectedFiles([]);
      loadData();
    } catch (err) {
      toast(err.message || 'File upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadFiles = async (e) => {
    e.preventDefault();
    await uploadFilesList(selectedFiles);
  };

  const handleAddLink = async (e) => {
    e.preventDefault();
    if (!linkTitle.trim() || !linkUrl.trim()) return;
    try {
      await addLinkResource({
        title: linkTitle,
        url: linkUrl,
        ownerId: user.id,
        subjectId,
        folderId: currentFolderId,
      });
      toast('External link added.', 'success');
      setLinkModalOpen(false);
      setLinkTitle('');
      setLinkUrl('');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to add link.', 'error');
    }
  };

  const handleRenameResource = async (e) => {
    e.preventDefault();
    if (!renamingResource || !resourceNameInput.trim()) return;
    try {
      await renameResource(renamingResource.id, resourceNameInput);
      toast('Resource renamed.', 'success');
      setRenamingResource(null);
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to rename resource.', 'error');
    }
  };

  const handleMoveResource = async (e) => {
    e.preventDefault();
    if (!movingResource) return;
    try {
      await moveResource(movingResource.id, moveResTargetId || null);
      toast('Resource moved.', 'success');
      setMovingResource(null);
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to move resource.', 'error');
    }
  };

  const handleDeleteResource = async (res) => {
    if (!window.confirm(`Delete "${res.file_name}"?`)) return;
    try {
      await deleteResource(res);
      toast('Resource deleted.', 'success');
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete resource.', 'error');
    }
  };

  const toggleSelectResource = (id) => {
    setSelectedResourceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allVisibleSelected =
    visibleResources.length > 0 && visibleResources.every((r) => selectedResourceIds.has(r.id));

  const toggleSelectAllResources = () => {
    if (allVisibleSelected) {
      setSelectedResourceIds(new Set());
    } else {
      setSelectedResourceIds(new Set(visibleResources.map((r) => r.id)));
    }
  };

  const handleBulkDeleteResources = async () => {
    const targets = visibleResources.filter((r) => selectedResourceIds.has(r.id));
    if (targets.length === 0) return;
    if (!window.confirm(`Delete ${targets.length} selected resource${targets.length > 1 ? 's' : ''}?`)) {
      return;
    }
    setBulkDeleting(true);
    try {
      await Promise.all(targets.map((r) => deleteResource(r)));
      toast(`Deleted ${targets.length} resource${targets.length > 1 ? 's' : ''}.`, 'success');
      setSelectedResourceIds(new Set());
      loadData();
    } catch (err) {
      toast(err.message || 'Failed to delete selected resources.', 'error');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handlePreview = async (res) => {
    if (res.resource_type === 'link') {
      try {
        const url = await getPreviewSignedUrl(res, user.id);
        window.open(url, '_blank', 'noopener,noreferrer');
      } catch (err) {
        toast(err.message || 'Unable to open link.', 'error');
      }
      return;
    }

    if (isPresentationFile(res.mime_type, res.file_name)) {
      setPptPreviewResource(res);
      return;
    }

    const nativePreview = isBrowserPreviewable(res.mime_type, res.file_name);
    const officePreview = isOfficeDocument(res.mime_type, res.file_name);

    if (!nativePreview && !officePreview) {
      setPreviewFallbackResource(res);
      return;
    }

    try {
      const signedUrl = await getPreviewSignedUrl(res, user.id);
      const targetUrl = officePreview
        ? `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(signedUrl)}`
        : signedUrl;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      toast(err.message || 'Preview failed.', 'error');
    }
  };

  const handleDownload = async (res) => {
    try {
      await downloadFileResource(res, user.id);
      toast(`Downloading "${res.file_name}"...`, 'info');
    } catch (err) {
      toast(err.message || 'Download failed.', 'error');
    }
  };

  const renderResourceIcon = (res) => {
    if (res.resource_type === 'link') return <Link2 size={18} color="var(--accent)" />;
    const cat = getFileCategory(res);
    if (cat === 'PDF') return <FileText size={18} color="#dc2626" />;
    if (cat === 'Image') return <ImageIcon size={18} color="#059669" />;
    return <File size={18} color="var(--text-secondary)" />;
  };

  if (loading) {
    return <div style={{ padding: 24, color: 'var(--text-secondary)' }}>Loading subject...</div>;
  }

  if (error || !subject) {
    return (
      <div className="empty-state">
        <h2 style={{ margin: '0 0 8px' }}>Access Restricted</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          {error || 'Subject not found.'}
        </p>
        <Link to="/dashboard" className="btn btn-primary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div
      className="dropzone-area"
      onDragOver={(e) => {
        if (!isOwner) return;
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingPage(true);
        }
      }}
      onDragLeave={(e) => {
        if (!isOwner) return;
        if (e.currentTarget === e.target) setIsDraggingPage(false);
      }}
      onDrop={(e) => {
        if (!isOwner) return;
        e.preventDefault();
        setIsDraggingPage(false);
        const dropped = Array.from(e.dataTransfer?.files || []);
        if (dropped.length > 0) uploadFilesList(dropped);
      }}
    >
      {isDraggingPage && (
        <div className="dropzone-overlay">
          <div className="dropzone-card">
            <Upload size={28} color="var(--accent)" style={{ marginBottom: 8 }} />
            <div style={{ fontWeight: 600, fontSize: 16 }}>
              Drop files to upload to {currentFolderId ? 'this folder' : subject.name}
            </div>
          </div>
        </div>
      )}
      {/* Breadcrumbs */}
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/dashboard" className="breadcrumb-item">
          Dashboard
        </Link>

        {spaceContext && (
          <>
            <ChevronRight size={14} />
            <Link to={`/space/${spaceContext.id}`} className="breadcrumb-item">
              {spaceContext.name}
            </Link>
          </>
        )}

        {memberContext && spaceContext && (
          <>
            <ChevronRight size={14} />
            <Link
              to={`/space/${spaceContext.id}/member/${memberContext.id}`}
              className="breadcrumb-item"
            >
              {memberContext.nickname}
            </Link>
          </>
        )}

        <ChevronRight size={14} />
        <button
          type="button"
          className={`breadcrumb-item ${!currentFolderId ? 'current' : ''}`}
          onClick={() => setCurrentFolderId(null)}
        >
          {subject.name}
        </button>

        {folderTrail.map((f, index) => {
          const isLast = index === folderTrail.length - 1;
          return (
            <span key={f.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <ChevronRight size={14} />
              <button
                type="button"
                className={`breadcrumb-item ${isLast ? 'current' : ''}`}
                onClick={() => !isLast && setCurrentFolderId(f.id)}
              >
                {f.name}
              </button>
            </span>
          );
        })}
      </nav>

      {/* Subject Banner Header */}
      <div
        className="surface-card"
        style={{
          overflow: 'hidden',
          marginBottom: 20,
        }}
      >
        <div
          style={{
            height: 112,
            backgroundImage: `url("${getBannerUrl(subject.banner_url)}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            position: 'relative',
            padding: '18px 22px',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(15,23,42,0.3) 0%, rgba(15,23,42,0.75) 100%)',
            }}
          />
          <div style={{ position: 'relative', zIndex: 2, color: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>{subject.name}</h1>
              {!isOwner && <span className="card-type-badge">Read-only Library</span>}
            </div>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: 'rgba(255,255,255,0.88)' }}>
              Owner: {subject.owner?.nickname || subject.owner?.username}
              {subject.description ? ` — ${subject.description}` : ''}
            </p>
          </div>

          <div style={{ position: 'relative', zIndex: 2, display: 'flex', gap: 8 }}>
            {spaceContext && memberContext && (
              <Link
                to={`/space/${spaceContext.id}/member/${memberContext.id}`}
                className="btn btn-secondary btn-sm"
              >
                <ArrowLeft size={14} /> Back to {memberContext.nickname}
              </Link>
            )}
            {isOwner && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShareSubjectOpen(true)}
                >
                  <Share2 size={14} /> Share
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setEditSubjectOpen(true)}
                >
                  <Edit3 size={14} /> Edit
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="explorer-toolbar">
        <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: 360 }}>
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
            placeholder="Search folders and resources in this subject..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {isOwner && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {selectedResourceIds.size > 0 && (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={bulkDeleting}
                onClick={handleBulkDeleteResources}
              >
                <Trash2 size={14} />{' '}
                {bulkDeleting ? 'Deleting...' : `Delete Selected (${selectedResourceIds.size})`}
              </button>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setRenamingFolder(null);
                setFolderNameInput('');
                setFolderCountInput(1);
                setFolderModalOpen(true);
              }}
            >
              <FolderPlus size={15} /> New Folder
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setLinkModalOpen(true)}
            >
              <Link2 size={15} /> Add Link
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setClassroomImportOpen(true)}
            >
              <GraduationCap size={15} /> Import from Classroom
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setUploadModalOpen(true)}
            >
              <Upload size={15} /> Upload Files
            </button>
          </div>
        )}
      </div>

      {/* Folders Section */}
      {visibleFolders.length > 0 && (
        <div style={{ marginBottom: 24 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--text-muted)',
              textTransform: 'uppercase',
              letterSpacing: '0.04em',
              marginBottom: 10,
            }}
          >
            Folders
          </div>
          <div className="folder-grid">
            {visibleFolders.map((folder) => {
              const menuKey = `folder-${folder.id}`;
              return (
                <div
                  key={folder.id}
                  className="folder-card"
                  onClick={() => {
                    setSearchQuery('');
                    setCurrentFolderId(folder.id);
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                    <Folder size={19} color="var(--accent)" style={{ flexShrink: 0 }} />
                    <span
                      style={{
                        fontWeight: 500,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {folder.name}
                    </span>
                  </div>

                  {isOwner && (
                    <div
                      className="dropdown-container"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => setOpenMenuKey(openMenuKey === menuKey ? null : menuKey)}
                        aria-label="Folder options"
                      >
                        <MoreVertical size={15} />
                      </button>
                      {openMenuKey === menuKey && (
                        <div className="dropdown-menu">
                          <button
                            type="button"
                            className="dropdown-item"
                            onClick={() => {
                              setOpenMenuKey(null);
                              setCurrentFolderId(folder.id);
                            }}
                          >
                            <Folder size={14} /> Open
                          </button>
                          <button
                            type="button"
                            className="dropdown-item"
                            onClick={() => {
                              setOpenMenuKey(null);
                              setRenamingFolder(folder);
                              setFolderNameInput(folder.name);
                              setFolderModalOpen(true);
                            }}
                          >
                            <Edit3 size={14} /> Rename
                          </button>
                          <button
                            type="button"
                            className="dropdown-item"
                            onClick={() => {
                              setOpenMenuKey(null);
                              setMovingFolder(folder);
                              setMoveTargetFolderId(folder.parent_folder_id || '');
                            }}
                          >
                            <FolderInput size={14} /> Move
                          </button>
                          <button
                            type="button"
                            className="dropdown-item danger"
                            onClick={() => {
                              setOpenMenuKey(null);
                              handleDeleteFolder(folder);
                            }}
                          >
                            <Trash2 size={14} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Resources Table */}
      <div>
        <div
          style={{
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            marginBottom: 10,
          }}
        >
          Resources ({visibleResources.length})
        </div>

        {visibleResources.length === 0 && visibleFolders.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              {searchQuery
                ? 'No folders or resources match your search.'
                : 'This folder is empty.'}
            </p>
          </div>
        ) : visibleResources.length > 0 ? (
          <div className="resource-table-wrap">
            <table className="resource-table">
              <thead>
                <tr>
                  {isOwner && (
                    <th style={{ width: 38 }}>
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllResources}
                        aria-label="Select all resources"
                      />
                    </th>
                  )}
                  <th>Name</th>
                  <th>Type</th>
                  <th>Size</th>
                  <th>Uploaded By</th>
                  <th>Date</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {visibleResources.map((res) => {
                  const isLink = res.resource_type === 'link';
                  const menuKey = `res-${res.id}`;

                  return (
                    <tr key={res.id}>
                      {isOwner && (
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedResourceIds.has(res.id)}
                            onChange={() => toggleSelectResource(res.id)}
                            aria-label={`Select ${res.file_name}`}
                          />
                        </td>
                      )}
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          {renderResourceIcon(res)}
                          <span style={{ fontWeight: 500 }}>{res.file_name}</span>
                        </div>
                      </td>
                      <td>
                        <span className="badge">{getFileCategory(res)}</span>
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {isLink ? 'URL' : formatFileSize(res.file_size)}
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                          {res.owner?.nickname || res.owner?.username || 'Student'}
                          <VerifiedBadge profile={res.owner} size={13} />
                        </span>
                      </td>
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {formatDate(res.created_at)}
                      </td>
                      <td>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'flex-end',
                            gap: 6,
                          }}
                        >
                          {isLink ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => handlePreview(res)}
                            >
                              <ExternalLink size={13} /> Open Link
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

                          <button
                            type="button"
                            className="btn-icon"
                            title="Resource details"
                            onClick={() => setDetailResource(res)}
                          >
                            <Info size={15} />
                          </button>

                          {isOwner && (
                            <div
                              className="dropdown-container"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="btn-icon"
                                onClick={() =>
                                  setOpenMenuKey(openMenuKey === menuKey ? null : menuKey)
                                }
                              >
                                <MoreVertical size={15} />
                              </button>
                              {openMenuKey === menuKey && (
                                <div className="dropdown-menu">
                                  <button
                                    type="button"
                                    className="dropdown-item"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      setRenamingResource(res);
                                      setResourceNameInput(res.file_name);
                                    }}
                                  >
                                    <Edit3 size={14} /> Rename
                                  </button>
                                  <button
                                    type="button"
                                    className="dropdown-item"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      setMovingResource(res);
                                      setMoveResTargetId(res.folder_id || '');
                                    }}
                                  >
                                    <FolderInput size={14} /> Move
                                  </button>
                                  <button
                                    type="button"
                                    className="dropdown-item danger"
                                    onClick={() => {
                                      setOpenMenuKey(null);
                                      handleDeleteResource(res);
                                    }}
                                  >
                                    <Trash2 size={14} /> Delete
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {/* Create / Rename Folder Modal */}
      <Modal
        isOpen={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title={renamingFolder ? 'Rename Folder' : 'Create Folder'}
      >
        <form onSubmit={handleCreateOrRenameFolder}>
          <div className="form-group">
            <label className="form-label">Folder Name</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Unit"
              value={folderNameInput}
              onChange={(e) => setFolderNameInput(e.target.value)}
              required
              autoFocus
            />
          </div>
          {!renamingFolder && (
            <div className="form-group">
              <label className="form-label">Number of Folders (1 = single, or e.g. 5 for Unit 1 to Unit 5)</label>
              <input
                type="number"
                min="1"
                max="50"
                className="form-input"
                value={folderCountInput}
                onChange={(e) => setFolderCountInput(e.target.value)}
              />
              {Number(folderCountInput) > 1 && folderNameInput.trim() && (
                <span className="form-hint">
                  Will create: <strong>{folderNameInput.trim()} 1</strong> to{' '}
                  <strong>
                    {folderNameInput.trim()} {Math.min(50, Number(folderCountInput))}
                  </strong>
                </span>
              )}
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setFolderModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={creatingFolders}>
              {creatingFolders
                ? 'Creating...'
                : renamingFolder
                ? 'Save'
                : Number(folderCountInput) > 1
                ? `Create ${Math.min(50, Number(folderCountInput))} Folders`
                : 'Create Folder'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Move Folder Modal */}
      <Modal
        isOpen={Boolean(movingFolder)}
        onClose={() => setMovingFolder(null)}
        title={`Move "${movingFolder?.name || ''}"`}
      >
        <form onSubmit={handleMoveFolder}>
          <div className="form-group">
            <label className="form-label">Destination Folder</label>
            <select
              className="form-select"
              value={moveTargetFolderId}
              onChange={(e) => setMoveTargetFolderId(e.target.value)}
            >
              <option value="">Subject Root ({subject.name})</option>
              {movingFolder &&
                folders
                  .filter((f) => !getDescendantIds(movingFolder.id).has(f.id))
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
            </select>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setMovingFolder(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Move Here
            </button>
          </div>
        </form>
      </Modal>

      {/* Upload Files Modal */}
      <Modal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Upload Study Resources"
      >
        <form onSubmit={handleUploadFiles}>
          <div className="form-group">
            <label className="form-label">Drag &amp; Drop or Select Files</label>
            <label
              className={`modal-dropzone ${isDraggingModal ? 'active' : ''}`}
              style={{ display: 'block' }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingModal(true);
              }}
              onDragLeave={() => setIsDraggingModal(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingModal(false);
                const dropped = Array.from(e.dataTransfer?.files || []);
                if (dropped.length > 0) setSelectedFiles(dropped);
              }}
            >
              <Upload size={22} color="var(--accent)" style={{ marginBottom: 6 }} />
              <div style={{ fontWeight: 500, fontSize: 13.5 }}>
                {selectedFiles.length > 0
                  ? `${selectedFiles.length} file${selectedFiles.length > 1 ? 's' : ''} selected: ${selectedFiles.map((f) => f.name).join(', ')}`
                  : 'Drag and drop files here, or click to browse'}
              </div>
              <input
                type="file"
                multiple
                accept=".pdf,.doc,.docx,.ppt,.pptx,.txt,.md,.csv,.png,.jpg,.jpeg,.webp,.gif"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                style={{ display: 'none' }}
              />
            </label>
            <span className="form-hint">Max 50 MB per file. Stored securely in private cloud storage.</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setUploadModalOpen(false)}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={uploading || selectedFiles.length === 0}
            >
              {uploading ? 'Uploading...' : 'Upload'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add External Link Modal */}
      <Modal
        isOpen={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title="Add External Link"
      >
        <form onSubmit={handleAddLink}>
          <div className="form-group">
            <label className="form-label">Link Title</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Gate Overflow OS Notes"
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">URL</label>
            <input
              type="url"
              className="form-input"
              placeholder="https://example.com/notes"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setLinkModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Add Link
            </button>
          </div>
        </form>
      </Modal>

      {/* Rename Resource Modal */}
      <Modal
        isOpen={Boolean(renamingResource)}
        onClose={() => setRenamingResource(null)}
        title="Rename Resource"
      >
        <form onSubmit={handleRenameResource}>
          <div className="form-group">
            <label className="form-label">Display Name</label>
            <input
              type="text"
              className="form-input"
              value={resourceNameInput}
              onChange={(e) => setResourceNameInput(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setRenamingResource(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save
            </button>
          </div>
        </form>
      </Modal>

      {/* Move Resource Modal */}
      <Modal
        isOpen={Boolean(movingResource)}
        onClose={() => setMovingResource(null)}
        title={`Move "${movingResource?.file_name || ''}"`}
      >
        <form onSubmit={handleMoveResource}>
          <div className="form-group">
            <label className="form-label">Destination Folder</label>
            <select
              className="form-select"
              value={moveResTargetId}
              onChange={(e) => setMoveResTargetId(e.target.value)}
            >
              <option value="">Subject Root ({subject.name})</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setMovingResource(null)}
            >
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Move Resource
            </button>
          </div>
        </form>
      </Modal>

      {/* Non-native Preview Explanation Modal */}
      <Modal
        isOpen={Boolean(previewFallbackResource)}
        onClose={() => setPreviewFallbackResource(null)}
        title="Download Required for Preview"
      >
        <p style={{ margin: '0 0 16px', color: 'var(--text-secondary)' }}>
          <strong>{previewFallbackResource?.file_name}</strong> ({getFileCategory(previewFallbackResource || {})})
          cannot be rendered natively in a browser tab. Download the original file to open it in
          your desktop viewer.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPreviewFallbackResource(null)}
          >
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              handleDownload(previewFallbackResource);
              setPreviewFallbackResource(null);
            }}
          >
            <Download size={15} /> Download Original File
          </button>
        </div>
      </Modal>

      {/* Resource Details Modal */}
      <Modal
        isOpen={Boolean(detailResource)}
        onClose={() => setDetailResource(null)}
        title="Resource Details"
      >
        {detailResource && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5 }}>
            <div>
              <strong>Name:</strong> {detailResource.file_name}
            </div>
            <div>
              <strong>Type:</strong> {getFileCategory(detailResource)}
            </div>
            <div>
              <strong>Size:</strong>{' '}
              {detailResource.resource_type === 'link'
                ? 'External URL'
                : formatFileSize(detailResource.file_size)}
            </div>
            <div>
              <strong>Uploaded by:</strong>{' '}
              {detailResource.owner?.nickname || detailResource.owner?.username}
            </div>
            <div>
              <strong>Uploaded on:</strong> {formatDate(detailResource.created_at)}
            </div>
            {detailResource.external_url && (
              <div>
                <strong>URL:</strong>{' '}
                <a
                  href={detailResource.external_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ color: 'var(--accent)', wordBreak: 'break-all' }}
                >
                  {detailResource.external_url}
                </a>
              </div>
            )}
          </div>
        )}
      </Modal>

      <EditSubjectModal
        isOpen={editSubjectOpen}
        onClose={() => setEditSubjectOpen(false)}
        subject={subject}
        onUpdated={loadData}
      />

      <ShareSubjectModal
        isOpen={shareSubjectOpen}
        onClose={() => setShareSubjectOpen(false)}
        subject={subject}
        onChanged={loadData}
      />

      <GoogleClassroomImportModal
        isOpen={classroomImportOpen}
        onClose={() => setClassroomImportOpen(false)}
        subjectId={subjectId}
        folderId={currentFolderId}
        onImported={loadData}
      />

      <PptPreviewModal
        isOpen={Boolean(pptPreviewResource)}
        onClose={() => setPptPreviewResource(null)}
        resource={pptPreviewResource}
        getSignedUrl={(r) => getPreviewSignedUrl(r, user.id)}
      />
    </div>
  );
}
