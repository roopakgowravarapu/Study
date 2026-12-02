import { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Copy,
  Check,
  Search,
  Settings,
  UserMinus,
  LogOut,
  Users,
  BookOpen,
  ChevronRight,
  Share2,
  ShieldAlert,
  Trash2,
  FolderOpen,
  MessageSquare,
  UserPlus,
  Clock,
  Calendar,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import Avatar from '../components/Avatar';
import Modal from '../components/Modal';
import BannerPicker from '../components/BannerPicker';
import SpaceCommonExplorer from '../components/SpaceCommonExplorer';
import SpaceChat from '../components/SpaceChat';
import VerifiedBadge from '../components/VerifiedBadge';
import { ExamCountdownModal, ExamCountdownStrip } from '../components/ExamCountdown';
import SpaceSchedulePanel from '../components/SpaceSchedulePanel';
import { getBannerUrl } from '../utils/banners';
import {
  getSpaceDetails,
  getSpaceMembers,
  updateSpace,
  removeSpaceMember,
  leaveSpace,
  transferSpaceOwnership,
  deleteSpace,
  getMySpaceUnreadCounts,
  getSpaceJoinRequests,
  respondSpaceJoinRequest,
  ownerAddFriendToSpace,
  getSpaceExamCountdowns,
  deleteSpaceExamCountdown,
  setSpaceMemberChatMuted,
} from '../services/spacesService';
import { getFriendsAndRequests } from '../services/socialService';
import { isHostUser } from '../services/hostService';
import { supabase } from '../supabase/client';
import { useRealtimeTables } from '../utils/realtime';
import { getLocalCached, setLocalCached } from '../utils/cache';

export default function SpacePage() {
  const { spaceId } = useParams();
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [space, setSpace] = useState(null);
  const [members, setMembers] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState(() => {
    const savedTab = sessionStorage.getItem('studyspace_space_tab');
    if (savedTab === 'common') {
      sessionStorage.removeItem('studyspace_space_tab');
      return 'common';
    }
    return 'members';
  }); // 'members' | 'common'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [copiedId, setCopiedId] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editBanner, setEditBanner] = useState('');
  const [editChatEnabled, setEditChatEnabled] = useState(true);
  const [editRequireApproval, setEditRequireApproval] = useState(true);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [joinRequests, setJoinRequests] = useState([]);
  const [addFriendsOpen, setAddFriendsOpen] = useState(false);
  const [myFriends, setMyFriends] = useState([]);
  const [addingFriendId, setAddingFriendId] = useState(null);
  const [countdowns, setCountdowns] = useState([]);
  const [countdownModalOpen, setCountdownModalOpen] = useState(false);
  const [transferTarget, setTransferTarget] = useState('');
  const [saving, setSaving] = useState(false);

  const activeTabRef = useRef(activeTab);
  activeTabRef.current = activeTab;
  const settingsOpenRef = useRef(settingsOpen);
  settingsOpenRef.current = settingsOpen;

  const applySpaceData = useCallback((sp, mems, unreadMap, reqs, cdns) => {
    setSpace(sp);
    setMembers(mems);
    if (!settingsOpenRef.current) {
      setEditName(sp.name || '');
      setEditDesc(sp.description || '');
      setEditBanner(sp.banner_url || '');
      setEditChatEnabled(sp.chat_enabled !== false);
      setEditRequireApproval(sp.require_approval !== false);
    }
    setUnreadChatCount(unreadMap[spaceId] || 0);
    setJoinRequests(reqs);
    setCountdowns(cdns);
  }, [spaceId]);

  const loadSpace = useCallback(async (silent = false) => {
    const cacheKey = `space_view:${spaceId}`;
    if (!silent) {
      const cached = getLocalCached(cacheKey);
      if (cached?.sp) {
        applySpaceData(cached.sp, cached.mems || [], cached.unreadMap || {}, cached.reqs || [], cached.cdns || []);
        setLoading(false);
        setError('');
      } else {
        setLoading(true);
        setError('');
      }
    }
    try {
      const [sp, mems, unreadMap, reqs, cdns] = await Promise.all([
        getSpaceDetails(spaceId),
        getSpaceMembers(spaceId),
        getMySpaceUnreadCounts().catch(() => ({})),
        getSpaceJoinRequests(spaceId).catch(() => []),
        getSpaceExamCountdowns(spaceId).catch(() => []),
      ]);
      applySpaceData(sp, mems, unreadMap, reqs, cdns);
      setLocalCached(cacheKey, { sp, mems, unreadMap, reqs, cdns });
    } catch (err) {
      if (!silent) {
        if (!getLocalCached(cacheKey)?.sp) {
          setError(err.message || 'Space not found or you are not a member.');
        }
      } else {
        toast('You no longer have access to this Space.', 'info');
        navigate('/dashboard', { replace: true });
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [spaceId, applySpaceData, toast, navigate]);

  useEffect(() => {
    loadSpace(false);
  }, [loadSpace]);

  useEffect(() => {
    const onOAuthTab = () => {
      const savedTab = sessionStorage.getItem('studyspace_space_tab');
      if (savedTab === 'common') {
        sessionStorage.removeItem('studyspace_space_tab');
        setActiveTab('common');
      }
    };
    window.addEventListener('studyspace:classroom-connected', onOAuthTab);
    window.addEventListener('studyspace:classroom-error', onOAuthTab);
    return () => {
      window.removeEventListener('studyspace:classroom-connected', onOAuthTab);
      window.removeEventListener('studyspace:classroom-error', onOAuthTab);
    };
  }, []);

  const silentRefreshSpace = useCallback(() => {
    loadSpace(true);
  }, [loadSpace]);

  useRealtimeTables(
    `space-live-${spaceId}`,
    [
      {
        table: 'space_messages',
        event: 'INSERT',
        filter: `space_id=eq.${spaceId}`,
        onEvent: (payload) => {
          if (payload.new?.sender_id !== user?.id && activeTabRef.current !== 'chat') {
            setUnreadChatCount((c) => c + 1);
          }
        },
      },
      { table: 'space_members', event: '*', filter: `space_id=eq.${spaceId}` },
      { table: 'space_join_requests', event: '*', filter: `space_id=eq.${spaceId}` },
      { table: 'spaces', event: '*', filter: `id=eq.${spaceId}` },
      { table: 'space_exam_countdowns', event: '*', filter: `space_id=eq.${spaceId}` },
    ],
    silentRefreshSpace,
    Boolean(supabase && spaceId)
  );

  const isOwner = Boolean(space && user && space.owner_id === user.id);
  const myMember = members.find((m) => m.user_id === user?.id);
  const canApproveRequests =
    isOwner ||
    isHostUser(user) ||
    Boolean(myMember?.is_verified) ||
    (Boolean(myMember) && Boolean(profile?.is_verified));

  const handleOpenAddFriends = async () => {
    setAddFriendsOpen(true);
    try {
      const { friends } = await getFriendsAndRequests(user.id);
      setMyFriends(friends);
    } catch (err) {
      toast(err.message || 'Could not load friends.', 'error');
    }
  };

  const handleAddFriendToSpace = async (friend) => {
    setAddingFriendId(friend.id);
    try {
      await ownerAddFriendToSpace(space.id, friend.id);
      toast(`Added ${friend.nickname} to ${space.name}!`, 'success');
      loadSpace();
    } catch (err) {
      toast(err.message || 'Could not add friend.', 'error');
    } finally {
      setAddingFriendId(null);
    }
  };

  const handleRespondJoinRequest = async (req, accept) => {
    setJoinRequests((prev) => prev.filter((r) => r.id !== req.id));
    try {
      await respondSpaceJoinRequest(req.id, accept);
      toast(
        accept
          ? `Accepted ${req.requester?.nickname || 'student'} into ${space.name}.`
          : `Declined ${req.requester?.nickname || 'student'}.`,
        accept ? 'success' : 'info'
      );
      loadSpace(true);
    } catch (err) {
      loadSpace(true);
      toast(err.message || 'Could not process join request.', 'error');
    }
  };

  const filteredMembers = members.filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      m.profile?.nickname?.toLowerCase().includes(q) ||
      m.profile?.username?.toLowerCase().includes(q)
    );
  });

  const inviteLink = space
    ? `${window.location.origin}${window.location.pathname}#/join/${space.space_code}`
    : '';

  const handleCopy = (text, setter, label) => {
    navigator.clipboard.writeText(text);
    setter(true);
    toast(`${label} copied!`, 'success');
    setTimeout(() => setter(false), 2000);
  };

  const handleRemoveMember = async (member) => {
    const name = member.profile?.nickname || member.profile?.username || 'this member';
    if (
      !window.confirm(
        `Remove ${name} from ${space.name}? They will lose access to this Space, while their personal resources remain intact.`
      )
    ) {
      return;
    }
    try {
      await removeSpaceMember({
        spaceId: space.id,
        targetUserId: member.user_id,
        actorId: user.id,
        spaceName: space.name,
      });
      toast(`Removed ${name} from Space.`, 'success');
      loadSpace();
    } catch (err) {
      toast(err.message || 'Failed to remove member.', 'error');
    }
  };

  const handleLeaveSpace = async () => {
    if (isOwner) {
      toast('As the Space owner, transfer ownership or delete the Space in Settings.', 'info');
      setSettingsOpen(true);
      return;
    }
    if (
      !window.confirm(
        `Leave "${space.name}"? Your personal subjects remain intact, and you will lose access to Space members' shared libraries.`
      )
    ) {
      return;
    }
    try {
      await leaveSpace({ spaceId: space.id, userId: user.id });
      toast(`You left "${space.name}".`, 'info');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast(err.message || 'Failed to leave Space.', 'error');
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateSpace(space.id, {
        name: editName,
        description: editDesc,
        banner_url: editBanner,
        chat_enabled: editChatEnabled,
        require_approval: editRequireApproval,
      });
      toast('Space settings updated.', 'success');
      setSettingsOpen(false);
      loadSpace();
    } catch (err) {
      toast(err.message || 'Failed to update Space.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!transferTarget) return;
    const targetMember = members.find((m) => m.user_id === transferTarget);
    const targetName = targetMember?.profile?.nickname || 'selected member';
    if (!window.confirm(`Transfer ownership of "${space.name}" to ${targetName}?`)) return;
    try {
      await transferSpaceOwnership(space.id, transferTarget);
      toast(`Ownership transferred to ${targetName}.`, 'success');
      setSettingsOpen(false);
      loadSpace();
    } catch (err) {
      toast(err.message || 'Failed to transfer ownership.', 'error');
    }
  };

  const handleDeleteSpace = async () => {
    if (
      !window.confirm(
        `Permanently delete "${space.name}"? Members' personal subjects and files will NOT be deleted, only this Space and its shares.`
      )
    ) {
      return;
    }
    try {
      await deleteSpace(space.id);
      toast(`Space "${space.name}" deleted.`, 'success');
      navigate('/dashboard', { replace: true });
    } catch (err) {
      toast(err.message || 'Failed to delete Space.', 'error');
    }
  };

  if (loading) {
    return <div style={{ padding: 24, color: 'var(--text-secondary)' }}>Loading Space...</div>;
  }

  if (error || !space) {
    return (
      <div className="empty-state">
        <h2 style={{ margin: '0 0 8px' }}>Space Unavailable</h2>
        <p style={{ color: 'var(--text-secondary)', marginBottom: 16 }}>
          {error || 'Space not found.'}
        </p>
        <Link to="/dashboard" className="btn btn-primary">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const otherMembers = members.filter((m) => m.user_id !== user.id);

  return (
    <div>
      <nav className="breadcrumbs" aria-label="Breadcrumb">
        <Link to="/dashboard" className="breadcrumb-item">
          Dashboard
        </Link>
        <ChevronRight size={14} />
        <span className="breadcrumb-item current">{space.name}</span>
      </nav>

      {/* Space Banner Header */}
      <div className="surface-card" style={{ overflow: 'hidden', marginBottom: 24 }}>
        <div
          style={{
            minHeight: 132,
            backgroundImage: `url("${getBannerUrl(space.banner_url, 3)}")`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
            position: 'relative',
            padding: '20px 24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'flex-end',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'linear-gradient(180deg, rgba(15,23,42,0.32) 0%, rgba(15,23,42,0.78) 100%)',
            }}
          />

          <div style={{ position: 'relative', zIndex: 2, color: '#fff' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700 }}>{space.name}</h1>
              <span className="card-type-badge">ID: {space.space_code}</span>
            </div>
            <p style={{ margin: '6px 0 0', fontSize: 13.5, color: 'rgba(255,255,255,0.9)' }}>
              Owner: {space.owner?.nickname || space.owner?.username} • {members.length}{' '}
              {members.length === 1 ? 'member' : 'members'}
              {space.description ? ` — ${space.description}` : ''}
            </p>
          </div>

          <div style={{ position: 'relative', zIndex: 2, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setCountdownModalOpen(true)}
            >
              <Clock size={14} /> Sem Exam Countdown
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleCopy(space.space_code, setCopiedId, 'Space ID')}
            >
              {copiedId ? <Check size={14} /> : <Copy size={14} />}
              Copy Space ID
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => handleCopy(inviteLink, setCopiedLink, 'Invite Link')}
            >
              {copiedLink ? <Check size={14} /> : <Share2 size={14} />}
              Copy Invite Link
            </button>
            {isOwner ? (
              <>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={handleOpenAddFriends}
                >
                  <UserPlus size={14} /> Add Friends
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setSettingsOpen(true)}
                >
                  <Settings size={14} /> Space Settings
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={handleLeaveSpace}
              >
                <LogOut size={14} /> Leave Space
              </button>
            )}
          </div>
        </div>
      </div>

      {countdowns.length > 0 && (
        <ExamCountdownStrip
          countdowns={countdowns}
          title="Sem Exam Countdown"
          canDeleteFn={(c) => c.created_by === user?.id || isOwner || isHostUser(user)}
          onDelete={async (id) => {
            try {
              await deleteSpaceExamCountdown(id);
              toast('Exam countdown removed.', 'info');
              loadSpace();
            } catch (err) {
              toast(err.message || 'Could not remove countdown.', 'error');
            }
          }}
        />
      )}

      {canApproveRequests && joinRequests.length > 0 && (
        <div className="surface-card" style={{ padding: 18, marginBottom: 20 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 600 }}>
            Pending Join Requests ({joinRequests.length})
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {joinRequests.map((req) => (
              <div
                key={req.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: '10px 12px',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-md)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <Avatar
                    src={req.requester?.avatar_url}
                    name={req.requester?.nickname || req.requester?.username}
                    size={36}
                  />
                  <div>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span>{req.requester?.nickname || req.requester?.username}</span>
                      <VerifiedBadge globalVerified={req.requester?.is_verified} size={14} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      @{req.requester?.username}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleRespondJoinRequest(req, true)}
                  >
                    <Check size={14} /> Accept
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-outline btn-sm"
                    onClick={() => handleRespondJoinRequest(req, false)}
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Space Section Tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'members' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('members')}
        >
          <Users size={15} /> Member Libraries ({members.length})
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'common' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('common')}
        >
          <FolderOpen size={15} /> Common Resources
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'chat' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('chat')}
        >
          <MessageSquare size={15} /> Space Chat
          {unreadChatCount > 0 && (
            <span
              className="badge"
              style={{
                backgroundColor: 'var(--danger)',
                color: '#fff',
                borderColor: 'transparent',
                padding: '1px 6px',
                fontSize: 11,
              }}
            >
              {unreadChatCount}
            </span>
          )}
        </button>
        <button
          type="button"
          className={`btn btn-sm ${activeTab === 'schedule' ? 'btn-primary' : 'btn-secondary'}`}
          onClick={() => setActiveTab('schedule')}
        >
          <Calendar size={15} /> Schedule
        </button>
      </div>

      {activeTab === 'common' ? (
        <SpaceCommonExplorer spaceId={space.id} isSpaceOwner={isOwner} />
      ) : activeTab === 'schedule' ? (
        <SpaceSchedulePanel spaceId={space.id} isSpaceOwner={isOwner} />
      ) : activeTab === 'chat' ? (
        <SpaceChat
          spaceId={space.id}
          spaceName={space.name}
          isSpaceOwner={isOwner}
          chatEnabled={space.chat_enabled !== false}
          onRead={() => setUnreadChatCount(0)}
        />
      ) : (
        <>
          {/* Members Header & Search */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>
                Members ({filteredMembers.length})
              </h2>
              <p style={{ margin: '2px 0 0', fontSize: 13, color: 'var(--text-secondary)' }}>
                Click any member to browse their shared subject library.
              </p>
            </div>

            <div style={{ position: 'relative', width: 280, maxWidth: '100%' }}>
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
                placeholder="Search members..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>

          {/* Member Cards Grid */}
          <div className="member-grid">
            {filteredMembers.map((m) => {
              const prof = m.profile || {};
              const displayName = prof.nickname || prof.username || 'Student';
              const isMe = m.user_id === user.id;

              return (
                <div key={m.id} className="member-card">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Avatar src={prof.avatar_url} name={displayName} size={46} />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: 15,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span>{displayName}</span>
                        <VerifiedBadge
                          isOwner={prof.is_platform_owner}
                          globalVerified={prof.is_verified}
                          spaceVerified={m.is_verified}
                        />
                        {isMe && (
                          <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(You)</span>
                        )}
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--text-muted)' }}>
                        @{prof.username}
                      </div>
                    </div>
                    {m.role === 'owner' && <span className="badge badge-accent">Owner</span>}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 13,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <BookOpen size={14} />
                    <span>
                      {m.shared_subject_count} shared{' '}
                      {m.shared_subject_count === 1 ? 'subject' : 'subjects'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 'auto' }}>
                    <Link
                      to={`/space/${space.id}/member/${m.user_id}`}
                      className="btn btn-primary btn-sm"
                      style={{ flex: 1 }}
                    >
                      <Users size={14} /> View Resources
                    </Link>

                    {isOwner && !isMe && (
                      <button
                        type="button"
                        className="btn btn-danger-outline btn-sm"
                        title="Remove member"
                        onClick={() => handleRemoveMember(m)}
                      >
                        <UserMinus size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Space Settings Modal (Owner) */}
      <Modal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Space Settings"
        maxWidth={540}
      >
        <form onSubmit={handleSaveSettings}>
          <div className="form-group">
            <label className="form-label">Space Name</label>
            <input
              type="text"
              className="form-input"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              required
            />
          </div>
          <div className="form-group">
            <label className="form-label">Description</label>
            <textarea
              className="form-textarea"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
            />
          </div>
          <BannerPicker value={editBanner} onChange={setEditBanner} />

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              id="space-chat-enabled"
              type="checkbox"
              checked={editChatEnabled}
              onChange={(e) => setEditChatEnabled(e.target.checked)}
            />
            <label htmlFor="space-chat-enabled" className="form-label" style={{ margin: 0 }}>
              Enable Space Chat for members
            </label>
          </div>

          <div className="form-group" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input
              id="space-require-approval"
              type="checkbox"
              checked={editRequireApproval}
              onChange={(e) => setEditRequireApproval(e.target.checked)}
            />
            <label htmlFor="space-require-approval" className="form-label" style={{ margin: 0 }}>
              Require owner approval for new members (off = auto-join)
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 20 }}>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Space Details'}
            </button>
          </div>
        </form>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '18px 0' }} />

        <div style={{ marginBottom: 18 }}>
          <h4 style={{ margin: '0 0 8px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <MessageSquare size={16} /> Member Chat Access (Close / Open Chat for Single Person)
          </h4>
          {otherMembers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              No other members in this Space yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 190, overflowY: 'auto' }}>
              {otherMembers.map((m) => (
                <div
                  key={m.user_id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 10px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <span style={{ fontSize: 13.5 }}>
                    <strong>{m.profile?.nickname}</strong>{' '}
                    <span style={{ color: 'var(--text-muted)' }}>@{m.profile?.username}</span>
                  </span>
                  <button
                    type="button"
                    className={`btn btn-sm ${m.chat_muted ? 'btn-primary' : 'btn-danger-outline'}`}
                    onClick={async () => {
                      try {
                        await setSpaceMemberChatMuted(space.id, m.user_id, !m.chat_muted);
                        toast(
                          !m.chat_muted
                            ? `Closed chat for ${m.profile?.nickname}.`
                            : `Re-opened chat for ${m.profile?.nickname}.`,
                          'info'
                        );
                        loadSpace();
                      } catch (err) {
                        toast(err.message || 'Could not update chat access.', 'error');
                      }
                    }}
                  >
                    {m.chat_muted ? 'Open Chat' : 'Close Chat'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <hr style={{ border: 'none', borderTop: '1px solid var(--border)', margin: '18px 0' }} />

        <div style={{ marginBottom: 18 }}>
          <h4 style={{ margin: '0 0 8px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
            <ShieldAlert size={16} /> Transfer Ownership
          </h4>
          {otherMembers.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: 'var(--text-muted)' }}>
              Add another member to transfer Space ownership.
            </p>
          ) : (
            <div style={{ display: 'flex', gap: 8 }}>
              <select
                className="form-select"
                value={transferTarget}
                onChange={(e) => setTransferTarget(e.target.value)}
              >
                <option value="">Select a member...</option>
                {otherMembers.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.profile?.nickname} (@{m.profile?.username})
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!transferTarget}
                onClick={handleTransferOwnership}
              >
                Transfer
              </button>
            </div>
          )}
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 'var(--radius-md)',
            border: '1px solid rgba(220,38,38,0.3)',
            backgroundColor: 'var(--danger-bg)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: 13.5, color: 'var(--danger)' }}>
              Delete Space
            </div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Personal libraries of members are preserved.
            </div>
          </div>
          <button type="button" className="btn btn-danger btn-sm" onClick={handleDeleteSpace}>
            <Trash2 size={14} /> Delete Space
          </button>
        </div>
      </Modal>

      {/* Add Friends to Space Modal (Owner) */}
      <Modal
        isOpen={addFriendsOpen}
        onClose={() => setAddFriendsOpen(false)}
        title={`Add Friends to ${space.name}`}
      >
        {myFriends.length === 0 ? (
          <div className="alert alert-info">
            You don&apos;t have any friends yet. Add classmates on the{' '}
            <Link to="/friends" style={{ textDecoration: 'underline', fontWeight: 600 }}>
              Friends
            </Link>{' '}
            page first.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {myFriends.map((f) => {
              const alreadyInSpace = members.some((m) => m.user_id === f.id);
              return (
                <div
                  key={f.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '10px 12px',
                    border: '1px solid var(--border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <Avatar src={f.avatar_url} name={f.nickname} size={34} />
                    <div>
                      <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                        <span>{f.nickname}</span>
                        <VerifiedBadge globalVerified={f.is_verified} size={14} />
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{f.username}</div>
                    </div>
                  </div>
                  {alreadyInSpace ? (
                    <span className="badge badge-success">In Space</span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={addingFriendId === f.id}
                      onClick={() => handleAddFriendToSpace(f)}
                    >
                      {addingFriendId === f.id ? 'Adding...' : 'Add to Space'}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Modal>

      <ExamCountdownModal
        isOpen={countdownModalOpen}
        onClose={() => setCountdownModalOpen(false)}
        spaceId={space.id}
        isSpaceOwner={isOwner}
        countdowns={countdowns}
        onChanged={loadSpace}
      />
    </div>
  );
}
