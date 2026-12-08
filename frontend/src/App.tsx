import React, { lazy, Suspense, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from '@/components/AuthScreen';
import { LearnerLiveSupport } from '@/components/LearnerLiveSupport';
import { TourController } from '@/components/TourController';
import { SystemScroll } from '@/components/SystemScroll';
import { AccountRoute, AdminRoute, ProtectedRoute } from '@/routes/guards';
import { ClassroomActivityGate, ClassroomBoundary } from '@/components/ClassroomContext';
import '@/components/Classrooms.css';
import { ClassroomTeachingBoundary } from '@/components/ClassroomTeachingBoundary';
import { ClassroomLiveLessonNotice } from '@/components/ClassroomTeachingControls';
import { useClassroom } from '@/components/ClassroomState';

const HomeDashboard = lazy(() => import('@/pages/app/HomeDashboard').then(module => ({ default: module.HomeDashboard })));
const SignupPage = lazy(() => import('@/pages/public/Signuppage').then(module => ({ default: module.SignupPage })));
const LoginPage = lazy(() => import('@/pages/public/Loginpage').then(module => ({ default: module.LoginPage })));
const SandboxPage = lazy(() => import('@/pages/app/SandboxPage').then(module => ({ default: module.SandboxPage })));
const SandboxPreview = lazy(() => import('@/pages/public/SandboxPreview').then(module => ({ default: module.SandboxPreview })));
const LandingPage = lazy(() => import('@/pages/public/Landingpage').then(module => ({ default: module.LandingPage })));
const ProgressPage = lazy(() => import('@/pages/app/Progresspage').then(module => ({ default: module.ProgressPage })));
const ProfileSettings = lazy(() => import('@/pages/app/ProfileSettings').then(module => ({ default: module.ProfileSettings })));
const LeaderboardPage = lazy(() => import('@/pages/app/LeaderboardPage').then(module => ({ default: module.LeaderboardPage })));
const WelcomePage = lazy(() => import('@/pages/public/WelcomePage').then(module => ({ default: module.WelcomePage })));
const CampaignPage = lazy(() => import('@/pages/app/CampaignPage').then(module => ({ default: module.CampaignPage })));
const CampaignInside = lazy(() => import('@/pages/app/CampaignInside'));
const LessonActivity = lazy(() => import('@/pages/app/lessonactivity'));
const ClassroomTheoryPage = lazy(() => import('@/pages/app/ClassroomTheoryPage'));
const ClassroomGameDemoPage = lazy(() => import('@/pages/app/ClassroomGameDemoPage'));
const AdminPanel = lazy(() => import('@/pages/admin/AdminPanel').then(module => ({ default: module.AdminPanel })));
const UserManualPage = lazy(() => import('@/pages/public/UserManualPage'));
const TutorialsPage = lazy(() => import('@/pages/public/TutorialsPage'));
const PatchNotesPage = lazy(() => import('@/pages/public/PatchNotesPage'));
const ClassroomsPage = lazy(() => import('@/pages/app/ClassroomsPage'));
const ClassroomTeachingPage = lazy(() => import('@/pages/app/ClassroomTeachingPage'));
const AdminAccessRequestPage = lazy(() => import('@/pages/app/AdminAccessRequestPage'));
const ForgotPasswordPage = lazy(() => import('@/pages/public/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('@/pages/public/ResetPasswordPage'));

function ClassroomLesson(): React.ReactElement {
  const { section } = useClassroom();
  return section?.can_manage ? <ClassroomTheoryPage /> : <LessonActivity />;
}

const RouteLoading: React.FC = () => (
  <main
    aria-busy="true"
    aria-label="Loading page"
    style={{
      minHeight: '100vh',
      display: 'grid',
      placeItems: 'center',
      background: '#0d1117',
      color: '#c9d1d9',
      fontFamily: 'system-ui, sans-serif',
    }}
  >
    Loading…
  </main>
);

export const App: React.FC = () => {
  const backgroundRef = useRef<HTMLDivElement>(null);
  return (
    <BrowserRouter>
      <SystemScroll />
      <AuthProvider>
        <ClassroomBoundary>
        <ClassroomTeachingBoundary>
        <TourController backgroundRef={backgroundRef} />
        <div ref={backgroundRef} style={{ minHeight: '100vh' }}>
          <LearnerLiveSupport />
          <ClassroomLiveLessonNotice />
          <Suspense fallback={<RouteLoading />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route path="/reset-password" element={<ResetPasswordPage />} />
              <Route path="/sandbox/preview" element={<SandboxPreview />} />
              <Route path="/welcome" element={<WelcomePage />} />
              <Route path="/leaderboard" element={<LeaderboardPage />} />
              <Route path="/manual" element={<UserManualPage />} />
              <Route path="/tutorials" element={<TutorialsPage />} />
              <Route path="/patch-notes" element={<PatchNotesPage />} />

              <Route path="/home" element={<ProtectedRoute><HomeDashboard /></ProtectedRoute>} />
              <Route path="/sandbox" element={<ProtectedRoute><ClassroomActivityGate><SandboxPage /></ClassroomActivityGate></ProtectedRoute>} />
              <Route path="/classrooms" element={<AccountRoute><ClassroomsPage /></AccountRoute>} />
              <Route path="/classroom/teaching" element={<AccountRoute><ClassroomTeachingPage /></AccountRoute>} />
              <Route path="/classroom/theory/:questId" element={<AccountRoute><ClassroomTheoryPage /></AccountRoute>} />
              <Route path="/classroom/game-demo" element={<AccountRoute><ClassroomGameDemoPage /></AccountRoute>} />
              <Route path="/admin-access-request" element={<AccountRoute><AdminAccessRequestPage /></AccountRoute>} />

              <Route path="/progress" element={<AccountRoute><ProgressPage /></AccountRoute>} />
              <Route path="/profile" element={<AccountRoute><ProfileSettings /></AccountRoute>} />

              <Route path="/campaign" element={<AccountRoute><CampaignPage /></AccountRoute>} />
              <Route path="/campaign/inside/:phase" element={<AccountRoute><CampaignInside /></AccountRoute>} />
              <Route path="/lesson/:questId" element={<AccountRoute><ClassroomActivityGate><ClassroomLesson /></ClassroomActivityGate></AccountRoute>} />

              <Route path="/admin" element={<AdminRoute><AdminPanel /></AdminRoute>} />

              <Route path="/settings" element={<Navigate to="/home" replace />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </div>
        </ClassroomTeachingBoundary>
        </ClassroomBoundary>
      </AuthProvider>
    </BrowserRouter>
  );
};

export default App;
