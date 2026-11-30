import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import AppLayout from './layouts/AppLayout';

import LoginPage from './pages/LoginPage';
import SignUpPage from './pages/SignUpPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import DashboardPage from './pages/DashboardPage';
import SubjectPage from './pages/SubjectPage';
import SpacePage from './pages/SpacePage';
import MemberLibraryPage from './pages/MemberLibraryPage';
import SpaceMemberSubjectPage from './pages/SpaceMemberSubjectPage';
import JoinSpaceInvitePage from './pages/JoinSpaceInvitePage';
import FriendsPage from './pages/FriendsPage';
import NotificationsPage from './pages/NotificationsPage';
import SearchPage from './pages/SearchPage';
import RecentResourcesPage from './pages/RecentResourcesPage';
import ProfilePage from './pages/ProfilePage';
import HostPanelPage from './pages/HostPanelPage';
import FriendChatPage from './pages/FriendChatPage';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <HashRouter>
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
        </HashRouter>
      </ToastProvider>
    </AuthProvider>
  );
}
