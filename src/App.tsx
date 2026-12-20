import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { ContentProvider, useContent } from './lib/content';
import { Layout } from './components/Layout';
import { ErrorBox, Spinner } from './components/ui';
import { Forgot, Login, Register, ResetPassword } from './pages/Auth';

// route-level code splitting keeps the first load small
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Onboarding = lazy(() => import('./pages/Onboarding').then((m) => ({ default: m.Onboarding })));
const Placement = lazy(() => import('./pages/Placement').then((m) => ({ default: m.Placement })));
const Vocab = lazy(() => import('./pages/Vocab').then((m) => ({ default: m.Vocab })));
const VocabSession = lazy(() => import('./pages/Vocab').then((m) => ({ default: m.VocabSession })));
const PracticeHub = lazy(() => import('./pages/Practice').then((m) => ({ default: m.PracticeHub })));
const PracticeSetup = lazy(() => import('./pages/Practice').then((m) => ({ default: m.PracticeSetup })));
const ReadingLibrary = lazy(() => import('./pages/Reading').then((m) => ({ default: m.ReadingLibrary })));
const ReadingPassage = lazy(() => import('./pages/Reading').then((m) => ({ default: m.ReadingPassage })));
const ExamList = lazy(() => import('./pages/Exams').then((m) => ({ default: m.ExamList })));
const ExamRun = lazy(() => import('./pages/Exams').then((m) => ({ default: m.ExamRun })));
const ExamResult = lazy(() => import('./pages/Exams').then((m) => ({ default: m.ExamResult })));
const Plan = lazy(() => import('./pages/Plan').then((m) => ({ default: m.Plan })));
const Mistakes = lazy(() => import('./pages/Mistakes').then((m) => ({ default: m.Mistakes })));
const MistakesPractice = lazy(() => import('./pages/Mistakes').then((m) => ({ default: m.MistakesPractice })));
const Stats = lazy(() => import('./pages/Stats').then((m) => ({ default: m.Stats })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const More = lazy(() => import('./pages/Profile').then((m) => ({ default: m.More })));
const ExamInfo = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ExamInfo })));

function Private({ children }: { children: ReactNode }) {
  const { session, loading, profile, recovery } = useAuth();
  const loc = useLocation();
  if (loading) return <Spinner />;
  if (!session) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (recovery) return <Navigate to="/reset-password" replace />;
  if (!profile) return <Spinner label="טוען פרופיל…" />;
  return <>{children}</>;
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { session, loading } = useAuth();
  if (loading) return <Spinner />;
  if (session) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function ContentGate({ children }: { children: ReactNode }) {
  const { content, error, reload } = useContent();
  if (error && !content) return <div className="narrow" style={{ padding: 24 }}><ErrorBox error={error} onRetry={reload} /></div>;
  if (!content) return <Spinner label="טוען תוכן לימודי…" />;
  return <>{children}</>;
}

function Routed() {
  const { session } = useAuth();
  return (
    <ContentProvider enabled={!!session}>
      <Suspense fallback={<Spinner />}>
        <Routes>
          <Route path="/login" element={<PublicOnly><Login /></PublicOnly>} />
          <Route path="/register" element={<PublicOnly><Register /></PublicOnly>} />
          <Route path="/forgot" element={<PublicOnly><Forgot /></PublicOnly>} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/onboarding" element={<Private><Onboarding /></Private>} />
          <Route element={<Private><ContentGate><Layout /></ContentGate></Private>}>
            <Route index element={<Dashboard />} />
            <Route path="placement" element={<Placement />} />
            <Route path="plan" element={<Plan />} />
            <Route path="vocab" element={<Vocab />} />
            <Route path="vocab/session" element={<VocabSession />} />
            <Route path="practice" element={<PracticeHub />} />
            <Route path="practice/:type" element={<PracticeSetup />} />
            <Route path="reading" element={<ReadingLibrary />} />
            <Route path="reading/:id" element={<ReadingPassage />} />
            <Route path="exams" element={<ExamList />} />
            <Route path="exams/run/:attemptId" element={<ExamRun />} />
            <Route path="exams/result/:attemptId" element={<ExamResult />} />
            <Route path="mistakes" element={<Mistakes />} />
            <Route path="mistakes/practice" element={<MistakesPractice />} />
            <Route path="stats" element={<Stats />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="more" element={<More />} />
            <Route path="exam-info" element={<ExamInfo />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </ContentProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <AuthProvider>
        <Routed />
      </AuthProvider>
    </BrowserRouter>
  );
}
