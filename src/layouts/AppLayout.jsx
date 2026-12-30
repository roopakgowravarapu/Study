import { Suspense, useEffect, useState, useRef } from 'react';
import { Link, NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  BookOpen,
  Search,
  Plus,
  Users,
  Bell,
  Clock,
  LayoutGrid,
  UserPlus,
  Settings,
  Menu,
  X,
  FolderPlus,
  Compass,
  LogIn,
  Shield,
  MessageSquare,
  ChevronDown,
  Check,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../supabase/client';
import { isHostUser } from '../services/hostService';
import Avatar from '../components/Avatar';
import VerifiedBadge, { StudySpaceLogoIcon } from '../components/VerifiedBadge';
import ChatPopupNotifier from '../components/ChatPopupNotifier';
import { CreateSubjectModal, CreateSpaceModal, JoinSpaceModal } from '../components/WorkspaceModals';
import BookLoader from '../components/BookLoader';
import { prefetchRoute } from '../utils/routePrefetch';

export default function AppLayout() {
  const {
    user,
    profile,
    activeProfile,
    activeProfileId,
    studySpaceProfile,
    isActingAsStudySpace,
    switchActiveAccount,
    signOut,
    onlineCount,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState(null); // 'subject' | 'space' | 'join' | null
  const [joinInitialCode, setJoinInitialCode] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const createMenuRef = useRef(null);
  const profileMenuRef = useRef(null);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onOpenJoin = (e) => {
      const code = typeof e.detail === 'string' ? e.detail.trim().toUpperCase() : '';
      if (code) {
        setJoinInitialCode(code);
        setActiveModal('join');
      }
    };
    window.addEventListener('studyspace:open-join', onOpenJoin);
    return () => window.removeEventListener('studyspace:open-join', onOpenJoin);
  }, []);

  useEffect(() => {
    const windowParams = new URLSearchParams(window.location.search);
    const routeParams = new URLSearchParams(location.search);
    const joinCode = (windowParams.get('join') || routeParams.get('join') || '').trim().toUpperCase();
    if (joinCode) {
      setJoinInitialCode(joinCode);
      setActiveModal('join');
      if (windowParams.get('join')) {
        windowParams.delete('join');
        const nextSearch = windowParams.toString();
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`
        );
      }
    }
  }, [location.search]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (createMenuRef.current && !createMenuRef.current.contains(e.target)) {
        setCreateMenuOpen(false);
      }
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const targetId = activeProfileId || user?.id;
    if (!targetId || !supabase) return;

    const loadUnread = async () => {
      if (isActingAsStudySpace) {
        const { data, error } = await supabase.rpc('get_account_notifications', {
          p_as_studyspace: true,
          p_limit: 60,
        });
        if (!error && Array.isArray(data)) {
          setUnreadCount(data.filter((n) => !n.is_read).length);
          return;
        }
      }
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', targetId)
        .eq('is_read', false);
      setUnreadCount(count || 0);
    };

    loadUnread();

    const channel = supabase
      .channel(`notifications:${targetId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${targetId}` },
        () => loadUnread()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeProfileId, user?.id, isActingAsStudySpace]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/search');
    }
  };

  const triggerWorkspaceRefresh = () => {
    setRefreshKey((k) => k + 1);
  };

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="header-left">
          <button
            type="button"
            className="btn-icon mobile-menu-btn"
            onClick={() => setSidebarOpen((o) => !o)}
            aria-label="Toggle navigation"
          >
            {sidebarOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <Link to="/dashboard" className="brand-link">
            <span className="brand-mark">
              <BookOpen size={17} />
            </span>
            <span>StudySpace</span>
          </Link>
        </div>

        <form className="header-search" onSubmit={handleSearchSubmit}>
          <Search size={16} className="header-search-icon" />
          <input
            type="search"
            className="header-search-input"
            placeholder="Search subjects, Spaces, folders, files, or friends..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </form>

        <div className="header-right">
          {isHostUser(user) && (
            <Link
              to="/host"
              className="btn btn-secondary btn-sm"
              title="Host Mode"
              onMouseEnter={() => prefetchRoute('/host')}
              onFocus={() => prefetchRoute('/host')}
            >
              <Shield size={15} color="var(--accent)" />
              <span className="hide-xs">Host Mode</span>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                  marginLeft: 4,
                  padding: '1px 7px',
                  borderRadius: 999,
                  backgroundColor: 'rgba(22, 163, 74, 0.14)',
                  color: '#15803d',
                  fontSize: 11.5,
                  fontWeight: 700,
                }}
                title={`${onlineCount} active on StudySpace right now`}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    backgroundColor: '#16a34a',
                  }}
                />
                {onlineCount}
              </span>
            </Link>
          )}

          <div className="dropdown-container" ref={createMenuRef}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setCreateMenuOpen((o) => !o)}
            >
              <Plus size={16} />
              <span>Create</span>
            </button>

            {createMenuOpen && (
              <div className="dropdown-menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    setActiveModal('subject');
                  }}
                >
                  <FolderPlus size={15} /> Create Subject
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setCreateMenuOpen(false);
                    setActiveModal('space');
                  }}
                >
                  <Compass size={15} /> Create Space
                </button>
                {!isActingAsStudySpace && (
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      setActiveModal('join');
                    }}
                  >
                    <LogIn size={15} /> Join Space
                  </button>
                )}
              </div>
            )}
          </div>

          {!isActingAsStudySpace && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setActiveModal('join')}
            >
              <LogIn size={15} />
              <span className="hide-xs">Join Space</span>
            </button>
          )}

          <Link
            to="/notifications"
            className="btn-icon"
            style={{ position: 'relative' }}
            aria-label="Notifications"
            onMouseEnter={() => prefetchRoute('/notifications')}
            onFocus={() => prefetchRoute('/notifications')}
          >
            <Bell size={19} />
            {unreadCount > 0 && (
              <span className="notification-badge">{unreadCount > 99 ? '99+' : unreadCount}</span>
            )}
          </Link>

          <div className="dropdown-container" ref={profileMenuRef}>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{
                padding: '3px 8px 3px 4px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                borderRadius: 'var(--radius-sm)',
                border: isActingAsStudySpace
                  ? '1px solid var(--accent)'
                  : '1px solid var(--border-color)',
                background: 'var(--bg-surface)',
              }}
              onClick={() => setProfileMenuOpen((o) => !o)}
              aria-label="Profile menu"
              aria-expanded={profileMenuOpen}
            >
              {isActingAsStudySpace && !studySpaceProfile?.avatar_url ? (
                <StudySpaceLogoIcon size={28} />
              ) : (
                <Avatar
                  src={activeProfile?.avatar_url}
                  name={activeProfile?.nickname || activeProfile?.username}
                  size={28}
                />
              )}
              <ChevronDown size={13} />
            </button>

            {profileMenuOpen && (
              <div className="dropdown-menu" style={{ minWidth: 256, right: 0, padding: '6px' }}>
                <div
                  style={{
                    padding: '8px 10px 10px',
                    borderBottom: '1px solid var(--border-color)',
                    marginBottom: 6,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  {isActingAsStudySpace && !studySpaceProfile?.avatar_url ? (
                    <StudySpaceLogoIcon size={34} />
                  ) : (
                    <Avatar
                      src={activeProfile?.avatar_url}
                      name={activeProfile?.nickname || activeProfile?.username}
                      size={34}
                    />
                  )}
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                        fontWeight: 600,
                        fontSize: 13.5,
                        color: 'var(--text-primary)',
                      }}
                    >
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {activeProfile?.nickname || activeProfile?.username || 'Account'}
                      </span>
                      <VerifiedBadge
                        profile={activeProfile}
                        isOwner={Boolean(activeProfile?.is_platform_owner)}
                        size={14}
                        interactive={false}
                      />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      @{activeProfile?.username || 'user'}
                    </div>
                  </div>
                </div>

                {isHostUser(user) && (
                  <div
                    style={{
                      paddingBottom: 6,
                      marginBottom: 6,
                      borderBottom: '1px solid var(--border-color)',
                    }}
                  >
                    <div
                      style={{
                        padding: '4px 10px',
                        fontSize: 11,
                        fontWeight: 600,
                        color: 'var(--text-muted)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      Switch Account
                    </div>
                    <button
                      type="button"
                      className="dropdown-item"
                      style={{ justifyContent: 'space-between', padding: '7px 10px' }}
                      onClick={() => {
                        switchActiveAccount('personal');
                        setProfileMenuOpen(false);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                        <Avatar src={profile?.avatar_url} name={profile?.nickname || 'Roopak'} size={24} />
                        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.2 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600 }}>
                            {profile?.nickname || 'Roopak'}
                            <VerifiedBadge profile={profile} isOwner size={13} interactive={false} />
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Personal account</span>
                        </span>
                      </span>
                      {!isActingAsStudySpace && <Check size={14} color="var(--accent)" />}
                    </button>

                    <button
                      type="button"
                      className="dropdown-item"
                      style={{ justifyContent: 'space-between', padding: '7px 10px' }}
                      onClick={() => {
                        switchActiveAccount('studyspace');
                        setProfileMenuOpen(false);
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
                        {studySpaceProfile?.avatar_url ? (
                          <Avatar src={studySpaceProfile.avatar_url} name="StudySpace" size={24} />
                        ) : (
                          <StudySpaceLogoIcon size={24} />
                        )}
                        <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', lineHeight: 1.2 }}>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 600 }}>
                            {studySpaceProfile?.nickname || 'StudySpace'}
                            <VerifiedBadge
                              profile={studySpaceProfile}
                              username="studyspace"
                              verificationType="gold"
                              size={13}
                              interactive={false}
                            />
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>Official account</span>
                        </span>
                      </span>
                      {isActingAsStudySpace && <Check size={14} color="var(--accent)" />}
                    </button>
                  </div>
                )}

                <Link
                  to="/profile"
                  className="dropdown-item"
                  onClick={() => setProfileMenuOpen(false)}
                  onMouseEnter={() => prefetchRoute('/profile')}
                >
                  <Settings size={15} /> Profile &amp; Settings
                </Link>
                <button
                  type="button"
                  className="dropdown-item"
                  style={{ color: 'var(--danger)' }}
                  onClick={() => {
                    setProfileMenuOpen(false);
                    signOut();
                  }}
                >
                  <LogOut size={15} /> Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="app-body">
        <div
          className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
          onClick={() => setSidebarOpen(false)}
        />
        <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
          >
            <LayoutGrid size={17} /> My Workspace
          </NavLink>
          <NavLink
            to="/recent"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onMouseEnter={() => prefetchRoute('/recent')}
            onFocus={() => prefetchRoute('/recent')}
          >
            <Clock size={17} /> Recent Resources
          </NavLink>
          <NavLink
            to="/search"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onMouseEnter={() => prefetchRoute('/search')}
            onFocus={() => prefetchRoute('/search')}
          >
            <Search size={17} /> Search
          </NavLink>

          <div className="sidebar-section-label">Community</div>
          <NavLink
            to="/friends"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onMouseEnter={() => prefetchRoute('/friends')}
            onFocus={() => prefetchRoute('/friends')}
          >
            <UserPlus size={17} /> Friends
          </NavLink>
          <NavLink
            to="/chat"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onMouseEnter={() => prefetchRoute('/chat')}
            onFocus={() => prefetchRoute('/chat')}
          >
            <MessageSquare size={17} /> Friend Chat
          </NavLink>
          <NavLink
            to="/notifications"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onMouseEnter={() => prefetchRoute('/notifications')}
            onFocus={() => prefetchRoute('/notifications')}
          >
            <Bell size={17} /> Notifications
            {unreadCount > 0 && (
              <span className="badge badge-accent" style={{ marginLeft: 'auto' }}>
                {unreadCount}
              </span>
            )}
          </NavLink>

          <div className="sidebar-section-label">Account</div>
          <NavLink
            to="/profile"
            className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            onMouseEnter={() => prefetchRoute('/profile')}
            onFocus={() => prefetchRoute('/profile')}
          >
            <Settings size={17} /> Profile & Settings
          </NavLink>

          {isHostUser(user) && (
            <NavLink
              to="/host"
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
              onMouseEnter={() => prefetchRoute('/host')}
              onFocus={() => prefetchRoute('/host')}
            >
              <Shield size={17} /> Host Mode
            </NavLink>
          )}

          <div style={{ marginTop: 'auto', padding: '12px 10px', fontSize: 12, color: 'var(--text-muted)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Users size={13} />
              <span>@{activeProfile?.username || 'student'}</span>
              <VerifiedBadge
                profile={activeProfile}
                isOwner={activeProfile?.is_platform_owner || isHostUser(user)}
                size={13}
              />
            </div>
          </div>
        </aside>

        <main className="main-content">
          <Suspense fallback={<BookLoader size="section" />}>
            <div key={location.pathname} className="page-transition-stage">
              <Outlet context={{ refreshKey, triggerWorkspaceRefresh, openModal: setActiveModal }} />
            </div>
          </Suspense>
        </main>
      </div>

      <CreateSubjectModal
        isOpen={activeModal === 'subject'}
        onClose={() => setActiveModal(null)}
        onCreated={(subject) => {
          triggerWorkspaceRefresh();
          navigate(`/subject/${subject.id}`);
        }}
      />

      <CreateSpaceModal
        isOpen={activeModal === 'space'}
        onClose={() => setActiveModal(null)}
        onCreated={() => {
          triggerWorkspaceRefresh();
        }}
      />

      <JoinSpaceModal
        isOpen={activeModal === 'join'}
        onClose={() => {
          setActiveModal(null);
          setJoinInitialCode('');
        }}
        initialCode={joinInitialCode}
        onJoined={(space) => {
          triggerWorkspaceRefresh();
          navigate(`/space/${space.id}`);
        }}
      />

      <ChatPopupNotifier />
    </div>
  );
}
