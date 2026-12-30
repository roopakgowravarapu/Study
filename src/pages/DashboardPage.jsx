import { useEffect, useState, useCallback } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import {
  MoreVertical,
  FolderPlus,
  Compass,
  LogIn,
  Share2,
  Edit3,
  Trash2,
  Copy,
  Users,
  Lock,
  Globe,
  ExternalLink,
  MessageSquare,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import { useRealtimeTables } from '../utils/realtime';
import { getMySubjects, deleteSubject, getSubjectById, getFoldersBySubject } from '../services/subjectsService';
import { getResourcesBySubject } from '../services/resourcesService';
import {
  getMySpaces,
  leaveSpace,
  getMySpaceUnreadCounts,
  getDashboardExamCountdowns,
  deleteSpaceExamCountdown,
} from '../services/spacesService';
import { getBannerUrl } from '../utils/banners';
import { getCached, getLocalCached, setLocalCached, dedupeRequest } from '../utils/cache';
import { EditSubjectModal, ShareSubjectModal } from '../components/WorkspaceModals';
import VerifiedBadge from '../components/VerifiedBadge';
import { isHostUser } from '../services/hostService';
import { ExamCountdownStrip } from '../components/ExamCountdown';

export default function DashboardPage() {
  const { user, activeProfile, activeProfileId, isActingAsStudySpace } = useAuth();
  const profile = activeProfile;
  const targetUserId = activeProfileId || user?.id;
  const { toast } = useToast();
  const navigate = useNavigate();
  const { refreshKey, openModal } = useOutletContext();

  const [subjects, setSubjects] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [spaceUnreadMap, setSpaceUnreadMap] = useState({});
  const [examCountdowns, setExamCountdowns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all'); // 'all' | 'subjects' | 'spaces'
  const [openMenuId, setOpenMenuId] = useState(null);

  const [editingSubject, setEditingSubject] = useState(null);
  const [sharingSubject, setSharingSubject] = useState(null);

  const loadWorkspace = useCallback(async (silent = false) => {
    if (!targetUserId) return;
    if (!silent) {
      const cachedSubjs = getLocalCached(`my_subjects:${targetUserId}`);
      const cachedSps = getLocalCached(`my_spaces:${targetUserId}`);
      const cachedCdns = getLocalCached(`my_countdowns:${targetUserId}`);
      if (cachedSubjs && cachedSps) {
        setSubjects(cachedSubjs);
        setSpaces(cachedSps);
        if (cachedCdns) setExamCountdowns(cachedCdns);
        setLoading(false);
      } else {
        setLoading(true);
      }
    }
    try {
      const [mySubjects, mySpaces, unreadMap, cdns] = await dedupeRequest(
        `dashboard_ws:${targetUserId}`,
        () =>
          Promise.all([
            getMySubjects(targetUserId),
            getMySpaces(targetUserId),
            getMySpaceUnreadCounts().catch(() => ({})),
            getDashboardExamCountdowns().catch(() => []),
          ])
      );
      setSubjects(mySubjects);
      setSpaces(mySpaces);
      setLocalCached(`my_subjects:${targetUserId}`, mySubjects);
      setLocalCached(`my_spaces:${targetUserId}`, mySpaces);
      setLocalCached(`my_countdowns:${targetUserId}`, cdns);
      setSpaceUnreadMap(unreadMap);
      setExamCountdowns(cdns);
    } catch (err) {
      if (!silent) toast(err.message || 'Failed to load workspace.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [targetUserId, toast]);

  useEffect(() => {
    loadWorkspace(false);
  }, [loadWorkspace, refreshKey]);

  const silentRefreshWorkspace = useCallback(() => {
    loadWorkspace(true);
  }, [loadWorkspace]);

  useRealtimeTables(
    `dashboard-live-${targetUserId || 'anon'}`,
    [
      { table: 'space_members', event: '*', filter: targetUserId ? `user_id=eq.${targetUserId}` : undefined },
      { table: 'spaces', event: '*' },
      { table: 'subjects', event: '*', filter: targetUserId ? `owner_id=eq.${targetUserId}` : undefined },
      { table: 'space_messages', event: 'INSERT' },
      { table: 'space_exam_countdowns', event: '*' },
      {
        table: 'notifications',
        event: 'INSERT',
        filter: user?.id ? `user_id=eq.${user.id}` : undefined,
        onEvent: (payload) => {
          const n = payload.new;
          if (n?.type === 'space_join_accepted' || n?.type === 'space_added') {
            toast(n.message || 'You joined a Space!', 'success');
            silentRefreshWorkspace();
          } else if (n?.type === 'space_join_declined') {
            toast(n.message || 'Your Space join request was declined.', 'info');
            silentRefreshWorkspace();
          }
        },
      },
    ],
    silentRefreshWorkspace,
    Boolean(supabase && user?.id)
  );

  useEffect(() => {
    const closeMenus = () => setOpenMenuId(null);
    window.addEventListener('click', closeMenus);
    return () => window.removeEventListener('click', closeMenus);
  }, []);

  const handleDeleteSubject = async (subject) => {
    if (
      !window.confirm(
        `Delete "${subject.name}"? All folders and uploaded resources inside this subject will be permanently deleted.`
      )
    ) {
      return;
    }
    try {
      await deleteSubject(subject.id);
      toast(`Deleted "${subject.name}".`, 'success');
      loadWorkspace();
    } catch (err) {
      toast(err.message || 'Failed to delete subject.', 'error');
    }
  };

  const handleLeaveSpace = async (space) => {
    if (space.owner_id === user.id) {
      toast('Owners must transfer ownership or delete the Space in Space Settings.', 'info');
      navigate(`/space/${space.id}`);
      return;
    }
    if (
      !window.confirm(
        `Leave "${space.name}"? Your personal subjects will remain intact, and you will lose access to shared materials in this Space.`
      )
    ) {
      return;
    }
    try {
      await leaveSpace({ spaceId: space.id, userId: user.id });
      toast(`Left "${space.name}".`, 'success');
      loadWorkspace();
    } catch (err) {
      toast(err.message || 'Could not leave Space.', 'error');
    }
  };

  const copySpaceId = (code) => {
    navigator.clipboard.writeText(code);
    toast(`Copied Space ID: ${code}`, 'success');
  };

  const unifiedCards = [
    ...(filter === 'all' || filter === 'subjects'
      ? subjects.map((s, idx) => ({ kind: 'subject', item: s, idx }))
      : []),
    ...(filter === 'all' || filter === 'spaces'
      ? spaces.map((sp, idx) => ({ kind: 'space', item: sp, idx: idx + 3 }))
      : []),
  ];

  const isEmpty = !loading && subjects.length === 0 && spaces.length === 0;

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 16,
          marginBottom: 24,
        }}
      >
        <div>
          <p
            style={{
              margin: '0 0 4px',
              fontSize: 13.5,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <span>Welcome back,</span>
            <strong>{profile?.nickname || profile?.username || 'Student'}</strong>
            <VerifiedBadge
              profile={profile}
              isOwner={Boolean(profile?.is_platform_owner || (!isActingAsStudySpace && isHostUser(user)))}
              size={15}
            />
          </p>
          <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>
            My Workspace
          </h1>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilter('all')}
          >
            All ({subjects.length + spaces.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'subjects' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilter('subjects')}
          >
            Subjects ({subjects.length})
          </button>
          <button
            type="button"
            className={`btn btn-sm ${filter === 'spaces' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilter('spaces')}
          >
            Spaces ({spaces.length})
          </button>
        </div>
      </div>

      {examCountdowns.length > 0 && (
        <ExamCountdownStrip
          countdowns={examCountdowns}
          title="Sem Exam Countdown"
          canDeleteFn={(c) => c.created_by === user?.id}
          onDelete={async (id) => {
            try {
              await deleteSpaceExamCountdown(id);
              toast('Exam countdown removed.', 'info');
              loadWorkspace();
            } catch (err) {
              toast(err.message || 'Could not remove countdown.', 'error');
            }
          }}
        />
      )}

      {loading ? (
        <div className="workspace-grid">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="classroom-card"
              style={{ height: 220, backgroundColor: 'var(--bg-subtle)' }}
            />
          ))}
        </div>
      ) : isEmpty ? (
        <div className="empty-state">
          <div className="empty-state-icon">
            <Compass size={24} />
          </div>
          <h2 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 600 }}>
            Your study workspace starts here.
          </h2>
          <p
            style={{
              margin: '0 auto 22px',
              maxWidth: 440,
              color: 'var(--text-secondary)',
              fontSize: 14,
            }}
          >
            Create personal subjects to organize your notes and PYQs, or create and join Spaces to
            discover classmates&apos; study libraries.
          </p>
          <div style={{ display: 'flex', justifyContent: 'center', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openModal('subject')}
            >
              <FolderPlus size={16} /> Create Subject
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => openModal('space')}
            >
              <Compass size={16} /> Create Space
            </button>
            {!isActingAsStudySpace && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => openModal('join')}
              >
                <LogIn size={16} /> Join Space
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="workspace-grid">
          {unifiedCards.map(({ kind, item, idx }) => {
            if (kind === 'subject') {
              const isShared = item.shares && item.shares.length > 0;
              const menuKey = `subject-${item.id}`;

              return (
                <article
                  key={menuKey}
                  className="classroom-card"
                  onMouseEnter={() => {
                    if (!getCached(`subject:${item.id}`, 300000)) {
                      getSubjectById(item.id).catch(() => {});
                      getFoldersBySubject(item.id).catch(() => {});
                      getResourcesBySubject(item.id).catch(() => {});
                    }
                  }}
                >
                  <div
                    className="classroom-card-banner"
                    style={{ backgroundImage: `url("${getBannerUrl(item.banner_url, idx)}")` }}
                    onClick={() => navigate(`/subject/${item.id}`)}
                  >
                    <div className="classroom-card-banner-top">
                      <span className="card-type-badge">
                        {isShared ? <Globe size={11} /> : <Lock size={11} />}
                        {isShared ? `Shared (${item.shares.length})` : 'Personal'}
                      </span>

                      <div
                        className="dropdown-container"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="card-menu-btn"
                          aria-label="Subject options"
                          onClick={() => setOpenMenuId(openMenuId === menuKey ? null : menuKey)}
                        >
                          <MoreVertical size={16} />
                        </button>
                        {openMenuId === menuKey && (
                          <div className="dropdown-menu">
                            <button
                              type="button"
                              className="dropdown-item"
                              onClick={() => navigate(`/subject/${item.id}`)}
                            >
                              <ExternalLink size={14} /> Open Subject
                            </button>
                            <button
                              type="button"
                              className="dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                setSharingSubject(item);
                              }}
                            >
                              <Share2 size={14} /> Manage Sharing
                            </button>
                            <button
                              type="button"
                              className="dropdown-item"
                              onClick={() => {
                                setOpenMenuId(null);
                                setEditingSubject(item);
                              }}
                            >
                              <Edit3 size={14} /> Rename / Edit Banner
                            </button>
                            <button
                              type="button"
                              className="dropdown-item danger"
                              onClick={() => {
                                setOpenMenuId(null);
                                handleDeleteSubject(item);
                              }}
                            >
                              <Trash2 size={14} /> Delete Subject
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="classroom-card-banner-bottom">
                      <h3 className="classroom-card-title">{item.name}</h3>
                      <p
                        className="classroom-card-subtitle"
                        style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                      >
                        <span>{item.owner?.nickname || profile?.nickname || 'You'}</span>
                        <VerifiedBadge
                          profile={item.owner || profile}
                          isOwner={item.owner?.is_platform_owner ?? (profile?.is_platform_owner || isHostUser(user))}
                          size={13}
                        />
                        <span>— Personal</span>
                      </p>
                    </div>
                  </div>

                  <div className="classroom-card-body">
                    <p className="classroom-card-desc">
                      {item.description || 'Personal subject library for notes, PDFs, and links.'}
                    </p>
                  </div>

                  <div className="classroom-card-footer">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setSharingSubject(item)}
                    >
                      <Share2 size={14} /> Share
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => navigate(`/subject/${item.id}`)}
                    >
                      Open Library
                    </button>
                  </div>
                </article>
              );
            }

            // SPACE CARD
            const menuKey = `space-${item.id}`;
            const isOwner = item.owner_id === user.id;
            const unreadChat = spaceUnreadMap[item.id] || 0;

            return (
              <article key={menuKey} className="classroom-card">
                <div
                  className="classroom-card-banner"
                  style={{ backgroundImage: `url("${getBannerUrl(item.banner_url, idx)}")` }}
                  onClick={() => navigate(`/space/${item.id}`)}
                >
                  <div className="classroom-card-banner-top">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="card-type-badge">
                        <Users size={11} />
                        Space {isOwner ? '• Owner' : '• Member'}
                      </span>
                      {unreadChat > 0 && (
                        <span
                          className="card-type-badge"
                          style={{ backgroundColor: '#dc2626', borderColor: '#dc2626' }}
                          title={`${unreadChat} unread chat message${unreadChat > 1 ? 's' : ''}`}
                        >
                          <MessageSquare size={11} /> {unreadChat}
                        </span>
                      )}
                    </div>

                    <div className="dropdown-container" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="card-menu-btn"
                        aria-label="Space options"
                        onClick={() => setOpenMenuId(openMenuId === menuKey ? null : menuKey)}
                      >
                        <MoreVertical size={16} />
                      </button>
                      {openMenuId === menuKey && (
                        <div className="dropdown-menu">
                          <button
                            type="button"
                            className="dropdown-item"
                            onClick={() => navigate(`/space/${item.id}`)}
                          >
                            <ExternalLink size={14} /> Open Space
                          </button>
                          <button
                            type="button"
                            className="dropdown-item"
                            onClick={() => {
                              setOpenMenuId(null);
                              copySpaceId(item.space_code);
                            }}
                          >
                            <Copy size={14} /> Copy Space ID
                          </button>
                          {!isOwner && (
                            <button
                              type="button"
                              className="dropdown-item danger"
                              onClick={() => {
                                setOpenMenuId(null);
                                handleLeaveSpace(item);
                              }}
                            >
                              <Trash2 size={14} /> Leave Space
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="classroom-card-banner-bottom">
                    <h3 className="classroom-card-title">{item.name}</h3>
                    <p
                      className="classroom-card-subtitle"
                      style={{ display: 'flex', alignItems: 'center', gap: 5 }}
                    >
                      <span>Created by {item.owner?.nickname || 'Member'}</span>
                      <VerifiedBadge profile={item.owner} size={13} />
                      <span>— Space</span>
                    </p>
                  </div>
                </div>

                <div className="classroom-card-body">
                  <p className="classroom-card-desc">
                    {item.description || 'Collaborative Space for browsing member resource libraries.'}
                  </p>
                </div>

                <div className="classroom-card-footer">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => copySpaceId(item.space_code)}
                    title="Copy Space ID"
                  >
                    <Copy size={13} /> {item.space_code}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => navigate(`/space/${item.id}`)}
                  >
                    Enter Space
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <EditSubjectModal
        isOpen={Boolean(editingSubject)}
        onClose={() => setEditingSubject(null)}
        subject={editingSubject}
        onUpdated={loadWorkspace}
      />

      <ShareSubjectModal
        isOpen={Boolean(sharingSubject)}
        onClose={() => setSharingSubject(null)}
        subject={sharingSubject}
        onChanged={loadWorkspace}
      />
    </div>
  );
}
