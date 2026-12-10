import { useState, useEffect, useCallback, lazy, Suspense } from "react";
import { supabase, isConfigured } from "./supabase";
import Header from "./components/Header";
import ErrorBanner from "./components/ErrorBanner";

import { loadTasks, loadQuizAttempts } from "./api/tasks";

const AuthScreen = lazy(() => import("./components/AuthScreen"));
const ResetPasswordScreen = lazy(() =>
  import("./components/ResetPasswordScreen")
);
const SyllabusUpload = lazy(() => import("./pages/SyllabusUpload"));
const StudyKanban = lazy(() => import("./pages/StudyKanban"));
const Timetable = lazy(() => import("./pages/Timetable"));

function PageFallback() {
  return (
    <div className="flex flex-col items-center justify-center py-24 px-4 gap-3">
      <span className="material-symbols-outlined text-4xl text-secondary animate-spin">
        progress_activity
      </span>
      <span className="font-label text-sm text-on-surface-variant">
        Loading…
      </span>
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [attempts, setAttempts] = useState([]);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [view, setView] = useState("board");
  const [loading, setLoading] = useState(isConfigured);
  const [error, setError] = useState(null);

  const userId = session?.user?.id ?? null;
  const tasksLoading = Boolean(userId && isConfigured && loadedUserId !== userId);

  // ── Auth: read session on mount + listen for changes ──
  useEffect(() => {
    if (!isConfigured) return;

    supabase.auth.getSession().then(({ data: { session: s } }) => {
      setSession(s);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s);
      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
      }
      if (!s?.user?.id) {
        setTasks([]);
        setAttempts([]);
        setLoadedUserId(null);
        setIsPasswordRecovery(false);
      }
    });

    return () => subscription?.unsubscribe?.();
  }, []);

  // ── Load tasks & attempts whenever the authenticated user changes ──
  const refreshTasks = useCallback(async () => {
    if (!userId || !isConfigured) return;
    try {
      const [taskData, attemptData] = await Promise.all([
        loadTasks(),
        loadQuizAttempts(),
      ]);
      setTasks(taskData);
      setAttempts(attemptData);
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, [userId]);

  useEffect(() => {
    let ignore = false;
    if (!userId || !isConfigured) return;

    Promise.all([loadTasks(), loadQuizAttempts()])
      .then(([taskData, attemptData]) => {
        if (!ignore) {
          setTasks(taskData);
          setAttempts(attemptData);
          setLoadedUserId(userId);
          setError(null);
        }
      })
      .catch((err) => {
        if (!ignore) {
          setLoadedUserId(userId);
          setError(err.message);
        }
      });

    return () => {
      ignore = true;
    };
  }, [userId]);

  // ── Logout ──
  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSession(null);
    setTasks([]);
    setAttempts([]);
    setLoadedUserId(null);
    setIsPasswordRecovery(false);
    setView("board");
  };

  // ── Missing configuration screen ──
  if (!isConfigured) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="bg-surface-container-lowest border border-error/30 rounded-2xl p-8 max-w-lg shadow-xl text-center">
          <div className="w-16 h-16 rounded-full bg-error-container text-on-error-container flex items-center justify-center mx-auto mb-4">
            <span className="material-symbols-outlined text-3xl">warning</span>
          </div>
          <h1 className="font-serif text-2xl text-primary font-bold mb-2">
            Supabase Configuration Missing
          </h1>
          <p className="font-body text-sm text-on-surface-variant mb-6 text-left leading-relaxed">
            The application cannot connect to your backend because the Supabase environment variables were not found during the deployment build.
          </p>
          <div className="bg-surface-container-low p-4 rounded-xl text-left font-mono text-xs text-on-surface mb-6 border border-outline-variant space-y-2">
            <p className="font-sans font-semibold text-secondary">
              Add these variables in your hosting dashboard (Vercel / Netlify / Cloudflare):
            </p>
            <div className="bg-surface p-2 rounded border border-outline-variant/60 select-all">
              <strong>VITE_SUPABASE_URL</strong> = https://your-project.supabase.co
            </div>
            <div className="bg-surface p-2 rounded border border-outline-variant/60 select-all">
              <strong>VITE_SUPABASE_ANON_KEY</strong> = eyJhbGci...
            </div>
          </div>
          <p className="font-body text-xs text-on-surface-variant">
            After saving these variables in your hosting settings, trigger a <strong>Redeploy</strong>.
          </p>
        </div>
      </div>
    );
  }

  // ── Loading state ──
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <span className="material-symbols-outlined text-4xl text-secondary animate-spin">
            progress_activity
          </span>
          <span className="font-label text-sm text-on-surface-variant">Loading…</span>
        </div>
      </div>
    );
  }

  // ── No session → auth screen ──
  if (!session) {
    return (
      <Suspense fallback={<PageFallback />}>
        <AuthScreen />
      </Suspense>
    );
  }

  // ── Password recovery flow ──
  if (isPasswordRecovery) {
    return (
      <Suspense fallback={<PageFallback />}>
        <ResetPasswordScreen onComplete={() => setIsPasswordRecovery(false)} />
      </Suspense>
    );
  }

  return (
    <div className="bg-surface text-on-surface min-h-screen flex flex-col">
      <Header
        view={view}
        onNavigate={setView}
        onLogout={handleLogout}
        userEmail={session.user?.email}
      />

      <main className="w-full pt-28 sm:pt-20 flex-1">
        {error && (
          <div className="max-w-3xl mx-auto mt-4 px-4">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />
          </div>
        )}

        <Suspense fallback={<PageFallback />}>
          <div key={view} className="animate-page-enter">
            {view === "upload" && (
              <SyllabusUpload
                onDone={async () => {
                  await refreshTasks();
                  setView("board");
                }}
              />
            )}

            {view === "board" && (
              <StudyKanban
                tasks={tasks}
                attempts={attempts}
                loading={tasksLoading}
                refreshTasks={refreshTasks}
                onNavigate={setView}
              />
            )}

            {view === "timetable" && (
              <Timetable
                tasks={tasks}
                loading={tasksLoading}
                onNavigate={setView}
              />
            )}
          </div>
        </Suspense>
      </main>
    </div>
  );
}
