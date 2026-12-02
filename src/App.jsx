import { Suspense, lazy, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { CallProvider } from './context/CallContext';
import ProtectedRoute from './components/ProtectedRoute';
import MaintenanceGate from './components/MaintenanceGate';
import CallOverlay from './components/CallOverlay';
import AppLayout from './layouts/AppLayout';

import LoginPage from './pages/LoginPage';
import SignUpPage from './pages/SignUpPage';
import DashboardPage from './pages/DashboardPage';

const ForgotPasswordPage = lazy(() => import('./pages/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'));
const SubjectPage = lazy(() => import('./pages/SubjectPage'));
const SpacePage = lazy(() => import('./pages/SpacePage'));
const MemberLibraryPage = lazy(() => import('./pages/MemberLibraryPage'));
const SpaceMemberSubjectPage = lazy(() => import('./pages/SpaceMemberSubjectPage'));
const JoinSpaceInvitePage = lazy(() => import('./pages/JoinSpaceInvitePage'));
const FriendsPage = lazy(() => import('./pages/FriendsPage'));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const SearchPage = lazy(() => import('./pages/SearchPage'));
const RecentResourcesPage = lazy(() => import('./pages/RecentResourcesPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const HostPanelPage = lazy(() => import('./pages/HostPanelPage'));
const FriendChatPage = lazy(() => import('./pages/FriendChatPage'));

function PageFallback() {
  return (
    <div style={{ padding: 24, color: 'var(--text-secondary)', fontSize: 14 }}>
      Loading...
    </div>
  );
}

function PasswordRecoveryRedirect() {
  const { isPasswordRecovery } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    if (isPasswordRecovery && location.pathname !== '/reset-password') {
      navigate('/reset-password', { replace: true });
    }
  }, [isPasswordRecovery, location.pathname, navigate]);

  return null;
}

function getPageLabel(pathname) {
  if (pathname.startsWith('/dashboard')) return 'Dashboard';
  if (pathname.startsWith('/space/') && pathname.includes('/member/')) return 'Member Library';
  if (pathname.startsWith('/space/')) return 'Space';
  if (pathname.startsWith('/subject/')) return 'Subject';
  if (pathname.startsWith('/chat')) return 'Friend Chat';
  if (pathname.startsWith('/friends')) return 'Friends';
  if (pathname.startsWith('/notifications')) return 'Notifications';
  if (pathname.startsWith('/search')) return 'Search';
  if (pathname.startsWith('/recent')) return 'Recent Resources';
  if (pathname.startsWith('/profile')) return 'Profile';
  if (pathname.startsWith('/host')) return 'Host Mode';
  if (pathname.startsWith('/join/')) return 'Space Invite';
  return 'StudySpace';
}

function PresenceActivityTracker() {
  const { user, updatePresenceActivity } = useAuth();
  const location = useLocation();

  useEffect(() => {
    if (!user?.id) return;
    updatePresenceActivity({
      path: location.pathname,
      page_label: getPageLabel(location.pathname),
      scroll_pct: 0,
      scroll_y: 0,
    });
  }, [user?.id, location.pathname, updatePresenceActivity]);

  useEffect(() => {
    if (!user?.id) return;
    let timer = null;
    const onScroll = (e) => {
      const target = e.target === document ? document.documentElement : e.target;
      if (!target || typeof target.scrollTop !== 'number') return;
      const maxScroll = Math.max(0, (target.scrollHeight || 0) - (target.clientHeight || 0));
      const pct = maxScroll > 0 ? Math.min(100, Math.round((target.scrollTop / maxScroll) * 100)) : 0;
      const scrollY = Math.round(target.scrollTop || 0);
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        updatePresenceActivity({
          path: location.pathname,
          page_label: getPageLabel(location.pathname),
          scroll_pct: pct,
          scroll_y: scrollY,
        });
      }, 400);
    };
    window.addEventListener('scroll', onScroll, true);
    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [user?.id, location.pathname, updatePresenceActivity]);

  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <CallProvider>
          <HashRouter>
            <PasswordRecoveryRedirect />
            <PresenceActivityTracker />
            <MaintenanceGate>
              <CallOverlay />
              <Suspense fallback={<PageFallback />}>
            <Routes>
              {/* Public Auth Routes */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignUpPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />

              {/* Protected Workspace Routes */}
              <Route
                element={
                  <ProtectedRoute>
                    <AppLayout />
                  </ProtectedRoute>
                }
              >
                <Route path="/dashboard" element={<DashboardPage />} />
                <Route path="/subject/:subjectId" element={<SubjectPage />} />
                <Route path="/space/:spaceId" element={<SpacePage />} />
                <Route path="/space/:spaceId/member/:memberId" element={<MemberLibraryPage />} />
                <Route
                  path="/space/:spaceId/member/:memberId/subject/:subjectId"
                  element={<SpaceMemberSubjectPage />}
                />
                <Route path="/join/:spaceCode" element={<JoinSpaceInvitePage />} />
                <Route path="/friends" element={<FriendsPage />} />
                <Route path="/chat" element={<FriendChatPage />} />
                <Route path="/chat/:friendId" element={<FriendChatPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/search" element={<SearchPage />} />
                <Route path="/recent" element={<RecentResourcesPage />} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/host" element={<HostPanelPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Routes>
          </Suspense>
          </MaintenanceGate>
        </HashRouter>
        </CallProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
