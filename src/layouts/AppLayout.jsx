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
    studySpaceProfile,
    isActingAsStudySpace,
    switchActiveAccount,
    onlineCount,
  } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [switchMenuOpen, setSwitchMenuOpen] = useState(false);
  const [activeModal, setActiveModal] = useState(null); // 'subject' | 'space' | 'join' | null
  const [joinInitialCode, setJoinInitialCode] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const createMenuRef = useRef(null);
  const switchMenuRef = useRef(null);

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
      if (switchMenuRef.current && !switchMenuRef.current.contains(e.target)) {
        setSwitchMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!user || !supabase) return;

    const loadUnread = async () => {
      const { count } = await supabase
        .from('notifications')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('is_read', false);
      setUnreadCount(count || 0);
    };

    loadUnread();

    const channel = supabase
      .channel(`notifications:${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${user.id}` },
        () => loadUnread()
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);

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
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setActiveModal('join')}
          >
            <LogIn size={15} />
            <span className="hide-xs">Join Space</span>
          </button>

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

          {isHostUser(user) && (
            <div className="dropdown-container" ref={switchMenuRef}>
              <button
                type="button"
                className={`btn btn-sm ${isActingAsStudySpace ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSwitchMenuOpen((o) => !o)}
                title="Switch between Roopak and StudySpace official account"
              >
                {isActingAsStudySpace ? (
                  <StudySpaceLogoIcon size={16} />
                ) : (
                  <Avatar src={profile?.avatar_url} name={profile?.nickname || 'Roopak'} size={18} />
                )}
                <span className="hide-xs">{isActingAsStudySpace ? 'StudySpace' : profile?.nickname || 'Roopak'}</span>
                <ChevronDown size={13} />
              </button>

              {switchMenuOpen && (
                <div className="dropdown-menu" style={{ minWidth: 230, right: 0 }}>
                  <div
                    style={{
                      padding: '6px 10px',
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
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => {
                      switchActiveAccount('personal');
                      setSwitchMenuOpen(false);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <Avatar src={profile?.avatar_url} name={profile?.nickname || 'Roopak'} size={22} />
                      <span>{profile?.nickname || 'Roopak'}</span>
                      <VerifiedBadge profile={profile} size={13} interactive={false} />
                    </span>
                    {!isActingAsStudySpace && <Check size={14} color="var(--accent)" />}
                  </button>
                  <button
                    type="button"
                    className="dropdown-item"
                    style={{ justifyContent: 'space-between' }}
                    onClick={() => {
                      switchActiveAccount('studyspace');
                      setSwitchMenuOpen(false);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <StudySpaceLogoIcon size={22} />
                      <span>StudySpace</span>
                      <VerifiedBadge
                        profile={studySpaceProfile}
                        username="studyspace"
                        verificationType="gold"
                        size={13}
                        interactive={false}
                      />
                    </span>
                    {isActingAsStudySpace && <Check size={14} color="var(--accent)" />}
                  </button>
                </div>
              )}
            </div>
          )}

          <Link
            to="/profile"
            title={activeProfile?.nickname || 'Profile'}
            onMouseEnter={() => prefetchRoute('/profile')}
            onFocus={() => prefetchRoute('/profile')}
          >
            {isActingAsStudySpace ? (
              <StudySpaceLogoIcon size={34} />
            ) : (
              <Avatar
                src={activeProfile?.avatar_url}
                name={activeProfile?.nickname || activeProfile?.username}
                size={34}
              />
            )}
          </Link>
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
