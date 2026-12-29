import { Suspense, lazy, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { CallProvider } from './context/CallContext';
import ProtectedRoute from './components/ProtectedRoute';
import MaintenanceGate from './components/MaintenanceGate';
import CallOverlay from './components/CallOverlay';
import AppLayout from './layouts/AppLayout';
import BookLoader from './components/BookLoader';
import ErrorBoundary from './components/ErrorBoundary';
import { prefetchCoreRoutes } from './utils/routePrefetch';
import { isHostUser } from './services/hostService';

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
  return <BookLoader size="page" label="Loading..." fullHeight />;
}

function RoutePrefetcher() {
  const { user } = useAuth();
  useEffect(() => {
    if (!user) return;
    prefetchCoreRoutes(isHostUser(user));
  }, [user]);
  return null;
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

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <CallProvider>
          <HashRouter>
            <PasswordRecoveryRedirect />
            <RoutePrefetcher />
            <MaintenanceGate>
              <CallOverlay />
              <ErrorBoundary>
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
          </ErrorBoundary>
          </MaintenanceGate>
        </HashRouter>
        </CallProvider>
      </ToastProvider>
    </AuthProvider>
  );
}
