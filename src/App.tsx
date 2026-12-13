import { lazy, Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import '@/index.css';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/auth';

const queryClient = new QueryClient();
const Dashboard = lazy(() => import('@/pages/dashboard'));
const IslandDetailPage = lazy(() => import('@/pages/island-detail'));
const UploadPage = lazy(() => import('@/pages/upload'));
const ReviewPage = lazy(() => import('@/pages/review'));
const ReviewsPage = lazy(() => import('@/pages/reviews'));
const QuizPage = lazy(() => import('@/pages/quiz'));
const ProfilePage = lazy(() => import('@/pages/profile'));
const LoginPage = lazy(() => import('@/pages/login'));

function RouteLoading() {
  return <div className="grid min-h-[100dvh] place-items-center text-sm text-muted-foreground">Loading your study space…</div>;
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route element={<ProtectedRoutes />}>
            <Route path="/" element={<Dashboard />} />
            <Route path="/islands/:id" element={<IslandDetailPage />} />
            <Route path="/upload" element={<UploadPage />} />
            <Route path="/review/:id" element={<ReviewPage />} />
            <Route path="/reviews" element={<ReviewsPage />} />
            <Route path="/quiz/:zoneId" element={<QuizPage />} />
            <Route path="/profile" element={<ProfilePage />} />
          </Route>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
    </RoutedErrorBoundary>
  );
}

function ProtectedRoutes() {
  const { enabled, loading, session } = useAuth();
  const location = useLocation();
  if (!enabled) return <Navigate to="/login" replace />;
  if (loading) return <div className="grid min-h-[100dvh] place-items-center text-sm text-muted-foreground">Checking your study session…</div>;
  if (!session) return <Navigate to="/login" replace />;
  return <AnimatePresence mode="wait" initial={false}><motion.div key={location.pathname} className="min-h-[100dvh]" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.22, ease: 'easeOut' }}><Outlet /></motion.div></AnimatePresence>;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <TooltipProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
            <Router />
          </BrowserRouter>
          <Toaster />
        </TooltipProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

export default App;
