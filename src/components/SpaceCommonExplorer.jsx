import { useState, useEffect, useMemo, useCallback } from 'react';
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
  GraduationCap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import { useRealtimeTables } from '../utils/realtime';
import { takeClassroomReopenFlag } from '../utils/classroomSession';
import Modal from './Modal';
import VerifiedBadge from './VerifiedBadge';
import GoogleClassroomImportModal from './GoogleClassroomImportModal';
import {
  getSpaceCommonFolders,
  createSpaceCommonFolder,
  renameSpaceCommonFolder,
  deleteSpaceCommonFolder,
  getSpaceCommonResources,
  uploadSpaceCommonFile,
  addSpaceCommonLink,
  renameSpaceCommonResource,
  deleteSpaceCommonResource,
  getSpaceCommonPreviewUrl,
  downloadSpaceCommonResource,
} from '../services/spacesService';
import {
  formatDate,
  formatFileSize,
  getFileCategory,
  isBrowserPreviewable,
  isOfficeDocument,
  isPresentationFile,
} from '../utils/formatters';
import PptPreviewModal from './PptPreviewModal';

export default function SpaceCommonExplorer({ spaceId, isSpaceOwner }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [folders, setFolders] = useState([]);
  const [resources, setResources] = useState([]);
  const [currentFolderId, setCurrentFolderId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const [openMenuKey, setOpenMenuKey] = useState(null);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folderNameInput, setFolderNameInput] = useState('');
  const [folderCountInput, setFolderCountInput] = useState(1);
  const [creatingFolders, setCreatingFolders] = useState(false);
  const [renamingFolder, setRenamingFolder] = useState(null);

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
  const [previewFallbackResource, setPreviewFallbackResource] = useState(null);
  const [pptPreviewResource, setPptPreviewResource] = useState(null);
  const [classroomImportOpen, setClassroomImportOpen] = useState(() => {
    const flag = takeClassroomReopenFlag();
    return flag === 'space-common';
  });

  useEffect(() => {
    const onOAuthDone = () => {
      const flag = takeClassroomReopenFlag();
      if (flag === 'space-common') {
        setClassroomImportOpen(true);
      }
    };
    window.addEventListener('studyspace:classroom-connected', onOAuthDone);
    window.addEventListener('studyspace:classroom-error', onOAuthDone);
    return () => {
      window.removeEventListener('studyspace:classroom-connected', onOAuthDone);
      window.removeEventListener('studyspace:classroom-error', onOAuthDone);
    };
  }, []);
  const [selectedResourceIds, setSelectedResourceIds] = useState(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);

  const loadCommon = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const [flds, ress] = await Promise.all([
        getSpaceCommonFolders(spaceId),
        getSpaceCommonResources(spaceId),
      ]);
      setFolders(flds);
      setResources(ress);
    } catch (err) {
      if (!silent) toast(err.message || 'Failed to load common resources.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [spaceId, toast]);

  useEffect(() => {
    loadCommon(false);
    setCurrentFolderId(null);
    setSelectedResourceIds(new Set());
  }, [loadCommon]);

  const silentRefreshCommon = useCallback(() => {
    loadCommon(true);
  }, [loadCommon]);

  useRealtimeTables(
    `space-common-${spaceId}`,
    [
      { table: 'space_common_folders', event: '*', filter: `space_id=eq.${spaceId}` },
      { table: 'space_common_resources', event: '*', filter: `space_id=eq.${spaceId}` },
    ],
    silentRefreshCommon,
    Boolean(supabase && spaceId)
  );

  useEffect(() => {
    setSelectedResourceIds(new Set());
  }, [currentFolderId]);

  useEffect(() => {
    const close = () => setOpenMenuKey(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, []);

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

  const visibleFolders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) return folders.filter((f) => f.name.toLowerCase().includes(q));
    return folders.filter((f) => (f.parent_folder_id || null) === (currentFolderId || null));
  }, [folders, currentFolderId, searchQuery]);

  const visibleResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q) return resources.filter((r) => r.file_name.toLowerCase().includes(q));
    return resources.filter((r) => (r.folder_id || null) === (currentFolderId || null));
  }, [resources, currentFolderId, searchQuery]);

  const handleSaveFolder = async (e) => {
    e.preventDefault();
    const baseName = folderNameInput.trim();
    if (!baseName) return;
    setCreatingFolders(true);
    try {
      if (renamingFolder) {
        await renameSpaceCommonFolder(renamingFolder.id, baseName);
        toast('Folder renamed.', 'success');
      } else {
        const count = Math.max(1, Math.min(50, Number(folderCountInput) || 1));
        if (count === 1) {
          await createSpaceCommonFolder({
            spaceId,
            parentFolderId: currentFolderId,
            name: baseName,
            userId: user.id,
          });
          toast('Common folder created.', 'success');
        } else {
          await Promise.all(
            Array.from({ length: count }, (_, idx) =>
              createSpaceCommonFolder({
                spaceId,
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
      loadCommon();
    } catch (err) {
      toast(err.message || 'Folder operation failed.', 'error');
    } finally {
      setCreatingFolders(false);
    }
  };

  const handleDeleteFolder = async (folder) => {
    if (!window.confirm(`Delete common folder "${folder.name}" and its contents?`)) return;
    try {
      await deleteSpaceCommonFolder(folder.id, spaceId);
      if (currentFolderId === folder.id) setCurrentFolderId(folder.parent_folder_id || null);
      toast(`Deleted "${folder.name}".`, 'success');
      loadCommon();
    } catch (err) {
      toast(err.message || 'Failed to delete folder.', 'error');
    }
  };

  const uploadCommonFilesList = async (files) => {
    if (!files.length) return;
    setUploading(true);
    let count = 0;
    try {
      for (const file of files) {
        await uploadSpaceCommonFile({
          file,
          userId: user.id,
          spaceId,
          folderId: currentFolderId,
        });
        count += 1;
      }
      toast(`Uploaded ${count} file${count > 1 ? 's' : ''} to Common Resources.`, 'success');
      setUploadModalOpen(false);
      setSelectedFiles([]);
      loadCommon();
    } catch (err) {
      toast(err.message || 'Upload failed.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleUploadFiles = async (e) => {
    e.preventDefault();
    await uploadCommonFilesList(selectedFiles);
  };

  const handleAddLink = async (e) => {
    e.preventDefault();
    if (!linkTitle.trim() || !linkUrl.trim()) return;
    try {
      await addSpaceCommonLink({
        title: linkTitle,
        url: linkUrl,
        userId: user.id,
        spaceId,
        folderId: currentFolderId,
      });
      toast('Link added to Common Resources.', 'success');
      setLinkModalOpen(false);
      setLinkTitle('');
      setLinkUrl('');
      loadCommon();
    } catch (err) {
      toast(err.message || 'Failed to add link.', 'error');
    }
  };

  const handleRenameResource = async (e) => {
    e.preventDefault();
    if (!renamingResource || !resourceNameInput.trim()) return;
    try {
      await renameSpaceCommonResource(renamingResource.id, resourceNameInput);
      toast('Resource renamed.', 'success');
      setRenamingResource(null);
      loadCommon();
    } catch (err) {
      toast(err.message || 'Rename failed.', 'error');
    }
  };

  const handleDeleteResource = async (res) => {
    if (!window.confirm(`Delete "${res.file_name}" from Common Resources?`)) return;
    try {
      await deleteSpaceCommonResource(res);
      toast('Resource deleted.', 'success');
      loadCommon();
    } catch (err) {
      toast(err.message || 'Delete failed.', 'error');
    }
  };

  const deletableVisible = useMemo(
    () => visibleResources.filter((r) => r.uploaded_by === user?.id || isSpaceOwner),
    [visibleResources, user?.id, isSpaceOwner]
  );

  const allDeletableSelected =
    deletableVisible.length > 0 && deletableVisible.every((r) => selectedResourceIds.has(r.id));

  const toggleSelectResource = (id) => {
    setSelectedResourceIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllResources = () => {
    if (allDeletableSelected) {
      setSelectedResourceIds(new Set());
    } else {
      setSelectedResourceIds(new Set(deletableVisible.map((r) => r.id)));
    }
  };

  const handleBulkDeleteResources = async () => {
    const targets = deletableVisible.filter((r) => selectedResourceIds.has(r.id));
    if (targets.length === 0) return;
    if (!window.confirm(`Delete ${targets.length} selected common resource${targets.length > 1 ? 's' : ''}?`)) {
      return;
    }
    setBulkDeleting(true);
    try {
      await Promise.all(targets.map((r) => deleteSpaceCommonResource(r)));
      toast(`Deleted ${targets.length} resource${targets.length > 1 ? 's' : ''}.`, 'success');
      setSelectedResourceIds(new Set());
      loadCommon();
    } catch (err) {
      toast(err.message || 'Failed to delete selected resources.', 'error');
    } finally {
      setBulkDeleting(false);
    }
  };

  const handlePreview = async (res) => {
    if (res.resource_type === 'link') {
      window.open(res.external_url, '_blank', 'noopener,noreferrer');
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
      const signedUrl = await getSpaceCommonPreviewUrl(res);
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
      await downloadSpaceCommonResource(res);
      toast(`Downloading "${res.file_name}"...`, 'info');
    } catch (err) {
      toast(err.message || 'Download failed.', 'error');
    }
  };

  const renderIcon = (res) => {
    if (res.resource_type === 'link') return <Link2 size={18} color="var(--accent)" />;
    const cat = getFileCategory(res);
    if (cat === 'PDF') return <FileText size={18} color="#dc2626" />;
    if (cat === 'Image') return <ImageIcon size={18} color="#059669" />;
    return <File size={18} color="var(--text-secondary)" />;
  };

  if (loading) {
    return <div style={{ padding: 20, color: 'var(--text-secondary)' }}>Loading Common Resources...</div>;
  }

  return (
    <div
      className="dropzone-area"
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingPage(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingPage(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingPage(false);
        const dropped = Array.from(e.dataTransfer?.files || []);
        if (dropped.length > 0) uploadCommonFilesList(dropped);
      }}
    >
      {isDraggingPage && (
        <div className="dropzone-overlay">
          <div className="dropzone-card">
            <Upload size={28} color="var(--accent)" style={{ marginBottom: 8 }} />
            <div style={{ fontWeight: 600, fontSize: 16 }}>
              Drop files to upload to Common Resources
            </div>
          </div>
        </div>
      )}
      <div className="alert alert-info" style={{ marginBottom: 16 }}>
        <span>
          <strong>Common Space Folder:</strong> Any member can upload files, create folders, or add
          links here. Every current and future member of this Space can view, preview, and download
          these resources.
        </span>
      </div>

      {/* Folder Breadcrumbs */}
      <nav className="breadcrumbs" aria-label="Common Folder Breadcrumb">
        <button
          type="button"
          className={`breadcrumb-item ${!currentFolderId ? 'current' : ''}`}
          onClick={() => setCurrentFolderId(null)}
        >
          Common Root
        </button>
        {folderTrail.map((f, idx) => {
          const isLast = idx === folderTrail.length - 1;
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
            placeholder="Search common folders and files..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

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
      </div>

      {/* Folders */}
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
              const canManage = folder.created_by === user?.id || isSpaceOwner;
              const menuKey = `cfolder-${folder.id}`;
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

                  {canManage && (
                    <div className="dropdown-container" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="btn-icon"
                        onClick={() => setOpenMenuKey(openMenuKey === menuKey ? null : menuKey)}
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
                              setRenamingFolder(folder);
                              setFolderNameInput(folder.name);
                              setFolderModalOpen(true);
                            }}
                          >
                            <Edit3 size={14} /> Rename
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

      {/* Resources */}
      {visibleResources.length === 0 && visibleFolders.length === 0 ? (
        <div className="empty-state">
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
            {searchQuery
              ? 'No common resources match your search.'
              : 'No common resources uploaded yet. Click "Upload Files" to share with everyone in this Space!'}
          </p>
        </div>
      ) : visibleResources.length > 0 ? (
        <div className="resource-table-wrap">
          <table className="resource-table">
            <thead>
              <tr>
                {deletableVisible.length > 0 && (
                  <th style={{ width: 38 }}>
                    <input
                      type="checkbox"
                      checked={allDeletableSelected}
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
                const isMine = res.uploaded_by === user?.id;
                const canDelete = isMine || isSpaceOwner;
                const menuKey = `cres-${res.id}`;

                return (
                  <tr key={res.id}>
                    {deletableVisible.length > 0 && (
                      <td>
                        {canDelete && (
                          <input
                            type="checkbox"
                            checked={selectedResourceIds.has(res.id)}
                            onChange={() => toggleSelectResource(res.id)}
                            aria-label={`Select ${res.file_name}`}
                          />
                        )}
                      </td>
                    )}
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        {renderIcon(res)}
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
                        {res.uploader?.nickname || res.uploader?.username || 'Member'}
                        <VerifiedBadge profile={res.uploader} size={13} />
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{formatDate(res.created_at)}</td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 6 }}>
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

                        {(isMine || canDelete) && (
                          <div className="dropdown-container" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              className="btn-icon"
                              onClick={() => setOpenMenuKey(openMenuKey === menuKey ? null : menuKey)}
                            >
                              <MoreVertical size={15} />
                            </button>
                            {openMenuKey === menuKey && (
                              <div className="dropdown-menu">
                                {isMine && (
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
                                )}
                                {canDelete && (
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
                                )}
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

      {/* Folder Modal */}
      <Modal
        isOpen={folderModalOpen}
        onClose={() => setFolderModalOpen(false)}
        title={renamingFolder ? 'Rename Folder' : 'New Common Folder'}
      >
        <form onSubmit={handleSaveFolder}>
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
            <button type="button" className="btn btn-secondary" onClick={() => setFolderModalOpen(false)}>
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

      {/* Upload Files Modal */}
      <Modal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        title="Upload to Common Resources"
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
            <span className="form-hint">All Space members (including future members) can access these files.</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setUploadModalOpen(false)}>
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

      {/* Add Link Modal */}
      <Modal isOpen={linkModalOpen} onClose={() => setLinkModalOpen(false)} title="Add Common Link">
        <form onSubmit={handleAddLink}>
          <div className="form-group">
            <label className="form-label">Link Title</label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Official Syllabus PDF"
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
              placeholder="https://example.com"
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              required
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary" onClick={() => setLinkModalOpen(false)}>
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
            <button type="button" className="btn btn-secondary" onClick={() => setRenamingResource(null)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Save
            </button>
          </div>
        </form>
      </Modal>

      {/* Fallback Preview Modal */}
      <Modal
        isOpen={Boolean(previewFallbackResource)}
        onClose={() => setPreviewFallbackResource(null)}
        title="Download Required for Preview"
      >
        <p style={{ margin: '0 0 16px', color: 'var(--text-secondary)' }}>
          <strong>{previewFallbackResource?.file_name}</strong> cannot be rendered natively in a browser tab.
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

      <GoogleClassroomImportModal
        isOpen={classroomImportOpen}
        onClose={() => setClassroomImportOpen(false)}
        folderId={currentFolderId}
        onUploadFile={(file) =>
          uploadSpaceCommonFile({
            file,
            userId: user.id,
            spaceId,
            folderId: currentFolderId,
          })
        }
        onAddLink={(title, url) =>
          addSpaceCommonLink({
            title,
            url,
            userId: user.id,
            spaceId,
            folderId: currentFolderId,
          })
        }
        onImported={loadCommon}
      />

      <PptPreviewModal
        isOpen={Boolean(pptPreviewResource)}
        onClose={() => setPptPreviewResource(null)}
        resource={pptPreviewResource}
        getSignedUrl={(r) => getSpaceCommonPreviewUrl(r)}
      />
    </div>
  );
}
