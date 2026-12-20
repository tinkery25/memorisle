import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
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
      // shares one cache entry. For five minutes after first load, switching
      // pages or returning to the tab reuses it instead of calling the
      // backend (tab switches must not look like page refreshes); mutations
      // invalidate the keys they actually change.
      staleTime: 300_000,
      gcTime: 30 * 60_000,
      refetchOnWindowFocus: false,
      retry: 1,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
    mutations: { retry: 0 },
  },
});
const pageLoaders = {
  dashboard: () => import('@/pages/dashboard'),
  islandDetail: () => import('@/pages/island-detail'),
  upload: () => import('@/pages/upload'),
  review: () => import('@/pages/review'),
  reviews: () => import('@/pages/reviews'),
  quiz: () => import('@/pages/quiz'),
  profile: () => import('@/pages/profile'),
} as const;
const Dashboard = lazy(pageLoaders.dashboard);
const IslandDetailPage = lazy(pageLoaders.islandDetail);
const UploadPage = lazy(pageLoaders.upload);
const ReviewPage = lazy(pageLoaders.review);
const ReviewsPage = lazy(pageLoaders.reviews);
const QuizPage = lazy(pageLoaders.quiz);
const ProfilePage = lazy(pageLoaders.profile);
const LoginPage = lazy(() => import('@/pages/login'));

/** Warm every signed-in route chunk once, on idle, so first tab switches
 *  never flash the Suspense fallback. */
function usePrefetchAppPages(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const run = () => {
      if (!cancelled) Object.values(pageLoaders).forEach((load) => void load());
    };
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => { cancelled = true; window.cancelIdleCallback(id); };
    }
    const timer = globalThis.setTimeout(run, 1500);
    return () => { cancelled = true; globalThis.clearTimeout(timer); };
  }, [enabled]);
}

function RouteLoading() {
  return <div className="grid min-h-[100dvh] place-items-center text-sm text-muted-foreground">Loading your study space…</div>;
}

/**
 * A service worker installed by an older build keeps serving its cached
 * Pippin art/Lottie JSONs after a deploy (stable /public/ URLs), which made
 * the mascot vanish or play pre-gallop frames on refresh. Once a newer SW
 * exists, drop the old controller and reload once so the new precache and
 * runtime rules take over.
 */
function useServiceWorkerRefresh() {
  const checking = useRef(false);
  useEffect(() => {
    if (checking.current || !('serviceWorker' in navigator)) return undefined;
    checking.current = true;
    void navigator.serviceWorker.getRegistration().then(async (registration) => {
      if (!registration) return;
      await registration.update().catch(() => undefined);
      if (registration.waiting) {
        navigator.serviceWorker.controller?.postMessage({ type: 'SKIP_WAITING' });
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          window.location.reload();
        }, { once: true });
      }
    }).catch(() => undefined);
  }, []);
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
  usePrefetchAppPages(Boolean(session));
  if (!enabled) return <Navigate to="/login" replace />;
  if (loading) return <div className="grid min-h-[100dvh] place-items-center text-sm text-muted-foreground">Checking your study session…</div>;
  if (!session) return <Navigate to="/login" replace />;
  return <Outlet />;
}

function RoutedErrorBoundary({ children }: { children: ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

function AppInner() {
  useServiceWorkerRefresh();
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

function App() {
  return <AppInner />;
}

export default App;
