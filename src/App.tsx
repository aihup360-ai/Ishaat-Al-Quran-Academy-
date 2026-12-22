import React, { useEffect, useState } from 'react';
import { apiRequest, setSessionToken } from './api';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthPages } from './components/AuthPages';
import { BookingPage } from './components/BookingModalAndPage';
import { ChatbotWidget } from './components/ChatbotWidget';
import {
  type BookItem,
  LiveOnlineClassroom,
  QuranReadingClassroom,
} from './components/Classrooms';
import { Footer, Navbar, PortalAppBar, type PublicRoute } from './components/NavbarAndFooter';
import { PublicPages } from './components/PublicPages';
import { QuranReader } from './components/QuranReader';
import { StudentDashboard } from './components/StudentDashboard';
import { TeacherDashboard } from './components/TeacherDashboard';
import type {
  AuthUser,
  PublicTeacher,
  SubjectRecord,
} from './shared/types';
import {
  OFFICIAL_ACADEMY_EMAIL,
  OFFICIAL_ACADEMY_NAME,
  OFFICIAL_ACADEMY_WHATSAPP,
} from './shared/teacherProfileStats';

const VALID_ROUTES = new Set<PublicRoute>([
  'home',
  'about',
  'teachers',
  'courses',
  'quran',
  'how-it-works',
  'contact',
  'faq',
  'booking',
  'login',
  'register-student',
  'register-teacher',
  'privacy',
  'terms',
  'refund-policy',
  'fee-policy',
  'dashboard',
  'reading-classroom',
  'live-classroom',
]);

function readRouteFromHash(): PublicRoute {
  try {
    const raw = window.location.hash.replace(/^#\/?/, '').trim() as PublicRoute;
    return VALID_ROUTES.has(raw) ? raw : 'home';
  } catch {
    return 'home';
  }
}

export const App: React.FC = () => {
  const [route, setRoute] = useState<PublicRoute>(() => readRouteFromHash());
  const [bookingTeacherId, setBookingTeacherId] = useState<number | null>(null);
  const [dark, setDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('iqa_theme') === 'dark';
    } catch {
      return false;
    }
  });

  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [welcomeBanner, setWelcomeBanner] = useState<string | null>(null);

  const [overview, setOverview] = useState<{
    settings: Record<string, unknown>;
    subjects: SubjectRecord[];
    teachers: PublicTeacher[];
    reviews: any[];
    faqs: any[];
  }>({
    settings: {
      academyName: OFFICIAL_ACADEMY_NAME,
      tagline: 'Learn · Recite · Grow',
      trialClassesCount: 3,
      whatsappContact: OFFICIAL_ACADEMY_WHATSAPP,
      supportEmail: OFFICIAL_ACADEMY_EMAIL,
      quranPrimarySource: 'AlQuran Cloud & Quran.com Public APIs',
    },
    subjects: [],
    teachers: [],
    reviews: [],
    faqs: [],
  });

  // Classroom context passed when launching from dashboards
  const [readingContext, setReadingContext] = useState<{
    books: BookItem[];
    lessons: any[];
    students: { studentId: number; fullName: string }[];
  }>({ books: [], lessons: [], students: [] });
  const [liveClassId, setLiveClassId] = useState<number | null>(null);
  const [liveClassesList, setLiveClassesList] = useState<any[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (dark) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('iqa_theme', dark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [dark]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(readRouteFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  async function refreshUser() {
    setAuthError(null);
    try {
      const res = await apiRequest<{ user: AuthUser | null }>('/api/auth/me');
      setUser(res.user);
      if (!res.user) {
        setSessionToken(null);
      }
    } catch (err) {
      setAuthError((err as Error).message || 'Unable to verify your session.');
    } finally {
      setAuthChecked(true);
    }
  }

  useEffect(() => {
    void apiRequest<any>('/api/public/overview')
      .then((res) => setOverview(res))
      .catch(() => {});
    void refreshUser();
  }, []);

  function navigate(nextRoute: PublicRoute, teacherId?: number) {
    if (teacherId !== undefined) setBookingTeacherId(teacherId);
    setRoute(nextRoute);
    try {
      const nextUrl =
        nextRoute === 'home'
          ? `${window.location.pathname}${window.location.search}`
          : `#${nextRoute}`;
      if (window.location.hash !== (nextRoute === 'home' ? '' : `#${nextRoute}`)) {
        window.history.replaceState(null, '', nextUrl);
      }
    } catch {
      // ignore history errors in sandboxed iframes
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleLogout() {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // Clear local auth state regardless of network hiccup
    } finally {
      setSessionToken(null);
      setUser(null);
      setAuthError(null);
      navigate('home');
    }
  }

  const academyName = String(
    overview.settings.academyName || OFFICIAL_ACADEMY_NAME
  );
  const tagline = String(overview.settings.tagline || 'Learn · Recite · Grow');
  const whatsappContact = String(
    overview.settings.whatsappContact || OFFICIAL_ACADEMY_WHATSAPP
  );
  const supportEmail = String(
    overview.settings.supportEmail || OFFICIAL_ACADEMY_EMAIL
  );
  const quranSource = String(
    overview.settings.quranPrimarySource ||
      'AlQuran Cloud & Quran.com Public APIs'
  );

  function renderBody() {
    if (route === 'booking') {
      return (
        <BookingPage
          subjects={overview.subjects}
          teachers={overview.teachers}
          initialTeacherId={bookingTeacherId}
          onGoRegister={() => navigate('register-student')}
        />
      );
    }

    if (route === 'quran') {
      return (
        <QuranReader
          user={user}
          onRequireLogin={() => navigate('login')}
          onExit={() => navigate(user ? 'dashboard' : 'home')}
          onNavigatePublic={(r) => navigate(r)}
        />
      );
    }

    if (
      route === 'login' ||
      route === 'register-student' ||
      route === 'register-teacher'
    ) {
      return (
        <AuthPages
          mode={route}
          subjects={overview.subjects}
          onSwitchMode={(m) => navigate(m)}
          onSuccess={(loggedInUser, welcomeMessage) => {
            setUser(loggedInUser);
            setAuthChecked(true);
            setAuthError(null);
            setWelcomeBanner(welcomeMessage ?? null);
            navigate('dashboard');
          }}
        />
      );
    }

    if (route === 'reading-classroom') {
      if (!user) {
        return (
          <AuthPages
            mode="login"
            subjects={overview.subjects}
            onSwitchMode={(m) => navigate(m)}
            onSuccess={(u) => {
              setUser(u);
              setAuthChecked(true);
              setAuthError(null);
              navigate('dashboard');
            }}
          />
        );
      }
      return (
        <QuranReadingClassroom
          user={user}
          books={readingContext.books}
          lessons={readingContext.lessons}
          assignedStudents={readingContext.students}
          onBack={() => navigate('dashboard')}
          onOpenQuranReader={() => navigate('quran')}
        />
      );
    }

    if (route === 'live-classroom') {
      if (!user) {
        return (
          <AuthPages
            mode="login"
            subjects={overview.subjects}
            onSwitchMode={(m) => navigate(m)}
            onSuccess={(u) => {
              setUser(u);
              setAuthChecked(true);
              setAuthError(null);
              navigate('dashboard');
            }}
          />
        );
      }
      return (
        <LiveOnlineClassroom
          user={user}
          classSessionId={liveClassId}
          availableClasses={liveClassesList.map((c) => ({
            id: c.id,
            enrollmentId: c.enrollment_id ?? null,
            studentId: c.student_id,
            studentName: c.student_name || user.fullName,
            teacherId: c.teacher_id,
            teacherName: c.teacher_name || user.fullName,
            subjectId: c.subject_id,
            subjectName: c.subject_name,
            scheduledStartUtc: c.scheduled_start_utc,
            scheduledEndUtc: c.scheduled_end_utc,
            scheduledTimezone: c.scheduled_timezone,
            durationMinutes: c.duration_minutes,
            billableMinutes: c.billable_minutes,
            rateSnapshot: c.rate_snapshot,
            currencySnapshot: c.currency_snapshot,
            rateSource: c.rate_source,
            status: c.status,
            teacherAttendanceStatus: c.teacher_attendance_status,
            studentAttendanceStatus: c.student_attendance_status,
            teacherJoinTime: c.teacher_join_time,
            teacherLeaveTime: c.teacher_leave_time,
            studentJoinTime: c.student_join_time,
            studentLeaveTime: c.student_leave_time,
            cancellationTimestamp: c.cancellation_timestamp,
            cancellationReason: c.cancellation_reason,
            attendanceConfirmationSource: c.attendance_confirmation_source,
            disputeStatus: c.dispute_status,
            disputeReason: c.dispute_reason,
            completionVerifiedAt: c.completion_verified_at,
            feeAmount: c.fee_amount ?? 0,
            feeStatus: c.fee_status ?? 'none',
            teacherEarningAmount: c.earning_amount ?? 0,
            teacherEarningStatus: c.earning_status ?? 'none',
            notes: c.notes ?? '',
          }))}
          onSelectClass={(id) => setLiveClassId(id)}
          onBack={() => navigate('dashboard')}
          onOpenReadingClassroom={() => navigate('reading-classroom')}
        />
      );
    }

    if (route === 'dashboard') {
      if (!authChecked) {
        return (
          <div className="mx-auto max-w-[1200px] px-4 py-12 text-sm text-stone-500">
            Verifying session...
          </div>
        );
      }
      if (!user && authError) {
        return (
          <div className="mx-auto max-w-[540px] px-4 py-12">
            <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200 space-y-4">
              <p className="font-semibold">Unable to verify your session</p>
              <p className="text-xs opacity-90">{authError}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void refreshUser()}
                  className="rounded-lg bg-emerald-800 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-900"
                >
                  Retry Session Check
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthError(null);
                    navigate('login');
                  }}
                  className="rounded-lg border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-800 dark:border-emerald-900 dark:bg-[#101C18] dark:text-stone-100"
                >
                  Go to Login
                </button>
              </div>
            </div>
          </div>
        );
      }
      if (!user) {
        return (
          <AuthPages
            mode="login"
            subjects={overview.subjects}
            onSwitchMode={(m) => navigate(m)}
            onSuccess={(u) => {
              setUser(u);
              setAuthChecked(true);
              setAuthError(null);
              navigate('dashboard');
            }}
          />
        );
      }

      const dashboardKey = `${user.id}-${user.activeMode}`;

      if (user.activeMode === 'admin') {
        return (
          <AdminDashboard
            key={dashboardKey}
            user={user}
            onRefreshUser={refreshUser}
            onLogout={handleLogout}
          />
        );
      }

      if (user.activeMode === 'teacher') {
        return (
          <TeacherDashboard
            key={dashboardKey}
            user={user}
            subjects={overview.subjects}
            onRefreshUser={refreshUser}
            onLogout={handleLogout}
            onOpenReadingClassroom={(books, lessons, students) => {
              setReadingContext({ books, lessons, students });
              navigate('reading-classroom');
            }}
            onOpenLiveClassroom={(classId, classes) => {
              setLiveClassId(classId);
              setLiveClassesList(classes);
              navigate('live-classroom');
            }}
          />
        );
      }

      return (
        <StudentDashboard
          key={dashboardKey}
          user={user}
          subjects={overview.subjects}
          teachers={overview.teachers}
          initialBanner={welcomeBanner}
          onClearInitialBanner={() => setWelcomeBanner(null)}
          onRefreshUser={refreshUser}
          onLogout={handleLogout}
          onOpenReadingClassroom={(books, lessons) => {
            setReadingContext({ books, lessons, students: [] });
            navigate('reading-classroom');
          }}
          onOpenLiveClassroom={(classId, classes) => {
            setLiveClassId(classId);
            setLiveClassesList(classes);
            navigate('live-classroom');
          }}
          onOpenQuranReader={() => navigate('quran')}
        />
      );
    }

    return (
      <PublicPages
        route={route}
        settings={overview.settings}
        subjects={overview.subjects}
        teachers={overview.teachers}
        reviews={overview.reviews}
        faqs={overview.faqs}
        onNavigate={navigate}
      />
    );
  }

  const isWorkspaceRoute =
    route === 'quran' ||
    ((route === 'reading-classroom' || route === 'live-classroom') && Boolean(user));
  const isDashboardAppRoute = route === 'dashboard' && Boolean(user);
  const showPublicFooter = !isWorkspaceRoute && !isDashboardAppRoute;

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#FAF8F4] text-[#111827] dark:bg-[#0B1210] dark:text-[#F3F4F6]">
      {!isWorkspaceRoute &&
        (isDashboardAppRoute ? (
          <PortalAppBar
            academyName={academyName}
            user={user}
            dark={dark}
            onToggleDark={() => setDark((d) => !d)}
            onNavigate={(r) => navigate(r)}
          />
        ) : (
          <Navbar
            route={route}
            onNavigate={(r) => navigate(r)}
            user={user}
            dark={dark}
            onToggleDark={() => setDark((d) => !d)}
            academyName={academyName}
          />
        ))}

      <main className="flex-1 min-w-0 flex flex-col">{renderBody()}</main>

      {showPublicFooter && (
        <Footer
          onNavigate={(r) => navigate(r)}
          academyName={academyName}
          tagline={tagline}
          whatsapp={whatsappContact}
          supportEmail={supportEmail}
          quranSource={quranSource}
        />
      )}

      {showPublicFooter && (
        <ChatbotWidget
          user={user}
          whatsappContact={whatsappContact}
          onContactSupport={() => navigate('contact')}
        />
      )}
    </div>
  );
};

export default App;
