import { lazy, Suspense, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'framer-motion';
import { ErrorBoundary } from '@/components/error-boundary';
import { Toaster } from '@/components/ui/toaster';
import { TooltipProvider } from '@/components/ui/tooltip';
import NotFound from '@/pages/not-found';
import LandingPage from '@/public/pages/landing';
import AboutPage from '@/public/pages/about';
import PrivacyPage from '@/public/pages/privacy';
import TermsPage from '@/public/pages/terms';
import { PublicLayout } from '@/public/public-layout';
import '@/index.css';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { AuthProvider, useAuth } from '@/lib/auth';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Every screen asking for the dashboard, profile, reviews or an island
      // shares one cache entry. Within a minute of the first load, switching
      // pages or coming back to the tab reuses it instead of calling the
      // backend; mutations invalidate the keys they actually change.
      staleTime: 60_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: { retry: 0 },
  },
});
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

/** Old bookmarks keep their query string, then land on the /app route. */
function LegacyPathRedirect({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={`${to}${search}`} replace />;
}

function LegacyParamRedirect({ base }: { base: string }) {
  const params = useParams();
  const { search } = useLocation();
  const value = Object.values(params)[0] ?? '';
  return <Navigate to={`${base}/${value}${search}`} replace />;
}

function Router() {
  return (
    <RoutedErrorBoundary>
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route
            path="/"
            element={
              <PublicLayout path="/">
                <LandingPage />
              </PublicLayout>
            }
          />
          <Route
            path="/about"
            element={
              <PublicLayout path="/about">
                <AboutPage />
              </PublicLayout>
            }
          />
          <Route
            path="/privacy"
            element={
              <PublicLayout path="/privacy">
                <PrivacyPage />
              </PublicLayout>
            }
          />
          <Route
            path="/terms"
            element={
              <PublicLayout path="/terms">
                <TermsPage />
              </PublicLayout>
            }
          />

          <Route path="/login" element={<LoginPage />} />

          <Route path="/app" element={<ProtectedRoutes />}>
            <Route index element={<Dashboard />} />
            <Route path="islands/:id" element={<IslandDetailPage />} />
            <Route path="upload" element={<UploadPage />} />
            <Route path="review/:id" element={<ReviewPage />} />
            <Route path="reviews" element={<ReviewsPage />} />
            <Route path="quiz/:zoneId" element={<QuizPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>

          <Route path="/upload" element={<LegacyPathRedirect to="/app/upload" />} />
          <Route path="/reviews" element={<LegacyPathRedirect to="/app/reviews" />} />
          <Route path="/profile" element={<LegacyPathRedirect to="/app/profile" />} />
          <Route path="/islands/:id" element={<LegacyParamRedirect base="/app/islands" />} />
          <Route path="/review/:id" element={<LegacyParamRedirect base="/app/review" />} />
          <Route path="/quiz/:zoneId" element={<LegacyParamRedirect base="/app/quiz" />} />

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
