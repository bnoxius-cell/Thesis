import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import AuthPage from "@/pages/authentication/AuthPage";
import { useAuth } from "@/pages/authentication/AuthContext";
import AppLayout from "./AppLayout";
import FocusLayout from "./FocusLayout";
import PublicLayout from "./PublicLayout";
import RequireAdmin from "./RequireAdmin";
import RequireAuth from "./RequireAuth";
import RequireFaculty from "./RequireFaculty";
import NotFound from "./NotFound";
import RedirectTo from "./RedirectTo";
import usePageTitle from "./usePageTitle";

const AboutPage = lazy(() => import("@/features/about/AboutPage"));
const LegalPage = lazy(() => import("@/features/legal/LegalPage"));
const HomePage = lazy(() => import("@/features/home/HomePage"));
const PlanPage = lazy(() => import("@/features/plan/PlanPage"));
const StudyPage = lazy(() => import("@/features/study/StudyPage"));
const FilesPage = lazy(() => import("@/features/files/FilesPage"));
const SubjectPage = lazy(() => import("@/features/study/SubjectPage"));
const ReviewerPage = lazy(() => import("@/features/study/ReviewerPage"));
const DeckPage = lazy(() => import("@/features/flashcards/DeckPage"));
const FlashcardReviewPage = lazy(() => import("@/features/flashcards/FlashcardReviewPage"));
const PracticePage =lazy(() => import("@/features/practice/PracticePage"));
const PeoplePage = lazy(() => import("@/features/people/PeoplePage"));
const ProfilePage = lazy(() => import("@/features/people/ProfilePage"));
const MyProfilePage = lazy(() => import("@/features/profile/ProfilePage"));
const NotificationsPage = lazy(() => import("@/features/notifications/NotificationsPage"));
const SettingsPage = lazy(() => import("@/features/settings/SettingsPage"));
const WellbeingPage = lazy(() => import("@/features/wellbeing/WellbeingPage"));
const ProgressPage = lazy(() => import("@/features/progress/ProgressPage"));
const CheckInPage = lazy(() => import("@/features/checkin/CheckInPage"));
const FaceCheckPage = lazy(() => import("@/features/facecheck/FaceCheckPage"));
const FaceReportPage = lazy(() => import("@/features/facecheck/FaceReportPage"));
const AdminPage = lazy(() => import("@/features/admin/AdminPage"));
const ClassesPage = lazy(() => import("@/features/classes/ClassesPage"));
const StudentClassPage = lazy(() => import("@/features/classes/StudentClassPage"));
const EnrolPage = lazy(() => import("@/features/classes/EnrolPage"));
const TeachingPage = lazy(() => import("@/features/teaching/TeachingPage"));
const ClassPage = lazy(() => import("@/features/teaching/ClassPage"));
const ScanFlow = lazy(() => import("@/features/teaching/ScanFlow"));
const ScanReport = lazy(() => import("@/features/teaching/ScanReport"));
const MoodFlow = lazy(() => import("@/features/teaching/MoodFlow"));
const MoodReading = lazy(() => import("@/features/teaching/MoodReading"));
const SessionReport = lazy(() => import("@/features/teaching/session/SessionReport"));
const SessionFlow = lazy(() => import("@/features/teaching/session/SessionFlow"));
const SentReport = lazy(() => import("@/features/teaching/SentReport"));
const FacultyAgreement = lazy(() => import("@/features/teaching/FacultyAgreement"));
// Development-only specimen of the shared primitives, and face check, class scan and class mood numbers for tuning.
const UiSpecimen = import.meta.env.DEV ? lazy(() => import("./dev/UiSpecimen")) : null;
const FaceTuning = import.meta.env.DEV ? lazy(() => import("./dev/FaceTuning")) : null;
const ClassScanTuning = import.meta.env.DEV ? lazy(() => import("./dev/ClassScanTuning")) : null;
const ClassMoodTuning = import.meta.env.DEV ? lazy(() => import("./dev/ClassMoodTuning")) : null;

// Sign-in for visitors. A signed-in student goes on to the page they first asked for, or Home.
function SignInRoute() {
  const { isLoggedin } = useAuth();
  const from = useLocation().state?.from;
  usePageTitle("Sign in");
  if (isLoggedin) return <Navigate to={typeof from === "string" ? from : "/home"} replace />;
  return <AuthPage />;
}

function AboutLayout() {
  const { isLoggedin } = useAuth();
  return isLoggedin ? <AppLayout /> : <PublicLayout />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<SignInRoute />} />
      {UiSpecimen && (
        <Route path="/dev/ui" element={<Suspense fallback={null}><UiSpecimen /></Suspense>} />
      )}
      {FaceTuning && (
        <Route path="/dev/face" element={<Suspense fallback={null}><FaceTuning /></Suspense>} />
      )}
      {ClassScanTuning && (
        <Route path="/dev/class-scan" element={<Suspense fallback={null}><ClassScanTuning /></Suspense>} />
      )}
      {ClassMoodTuning && (
        <Route path="/dev/class-mood" element={<Suspense fallback={null}><ClassMoodTuning /></Suspense>} />
      )}

      {/* About keeps the app shell for a signed-in student (frame 298:18491) and the logo bar for a visitor. */}
      <Route element={<AboutLayout />}>
        <Route path="/about" element={<AboutPage />} />
      </Route>

      <Route element={<PublicLayout />}>
        <Route path="/terms-of-service" element={<LegalPage kind="terms" />} />
        <Route path="/privacy-policy" element={<LegalPage kind="privacy" />} />
        <Route path="*" element={<NotFound />} />
      </Route>

      <Route element={<RequireAuth />}>
        <Route element={<AppLayout />}>
          <Route path="/home" element={<HomePage />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/study" element={<StudyPage />} />
          <Route path="/study/subjects/:subjectId" element={<SubjectPage />} />
          <Route path="/study/practice" element={<StudyPage />} />
          <Route path="/study/files/*" element={<FilesPage />} />
          <Route path="/files" element={<RedirectTo to="/study/files" />} />
          <Route path="/study/reviewers" element={<RedirectTo to="/study/practice" />} />
          <Route path="/study/flashcards" element={<RedirectTo to="/study/practice" set={{ show: "flashcards" }} />} />
          <Route path="/study/flashcards/:deckId" element={<DeckPage />} />
          <Route path="/study/reviewers/:reviewerId" element={<ReviewerPage />} />
          <Route path="/wellbeing" element={<WellbeingPage />} />
          <Route path="/wellbeing/progress" element={<ProgressPage />} />
          <Route path="/people" element={<PeoplePage />} />
          <Route path="/people/groups/:groupId" element={<PeoplePage />} />
          <Route path="/people/friends" element={<PeoplePage tab="friends" />} />
          <Route path="/people/:userId" element={<ProfilePage />} />
          <Route path="/profile" element={<MyProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/settings/:section" element={<SettingsPage />} />
          <Route path="/me" element={<RedirectTo to="/profile" />} />
          <Route path="/me/profile" element={<RedirectTo to="/profile" />} />
          <Route path="/me/settings" element={<RedirectTo to="/settings" />} />
          <Route path="/me/account" element={<RedirectTo to="/settings/account" />} />
          <Route path="/me/privacy" element={<RedirectTo to="/settings/privacy" />} />
          <Route path="/me/help" element={<RedirectTo to="/settings/help" />} />
          <Route path="/whats-new" element={<RedirectTo to="/settings/whats-new" />} />
          <Route path="/notifications" element={<NotificationsPage />} />
          <Route path="/classes" element={<ClassesPage />} />
          <Route path="/classes/:classId" element={<StudentClassPage />} />
          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<AdminPage />} />
          </Route>
          <Route element={<RequireFaculty shell />}>
            <Route path="/teaching" element={<TeachingPage />} />
            <Route path="/teaching/:classId" element={<ClassPage />} />
            <Route path="/teaching/:classId/scans/:scanId" element={<ScanReport />} />
            <Route path="/teaching/:classId/moods/:moodId" element={<MoodReading />} />
            <Route path="/teaching/:classId/sessions/:sessionId" element={<SessionReport />} />
            <Route path="/teaching/reports/:reportId" element={<SentReport />} />
          </Route>
        </Route>
        <Route element={<FocusLayout />}>
          <Route path="/study/reviewers/:reviewerId/practice" element={<PracticePage />} />
          <Route path="/study/flashcards/review" element={<FlashcardReviewPage />} />
          <Route path="/wellbeing/check-in/:kind" element={<CheckInPage />} />
          <Route path="/wellbeing/face-check" element={<FaceCheckPage />} />
          <Route path="/wellbeing/face-report" element={<FaceReportPage />} />
          <Route path="/classes/enrol" element={<EnrolPage />} />
          <Route path="/teaching/agreement" element={<FacultyAgreement />} />
          <Route element={<RequireFaculty />}>
            <Route path="/teaching/:classId/scan" element={<ScanFlow />} />
            <Route path="/teaching/:classId/mood" element={<MoodFlow />} />
            <Route path="/teaching/:classId/session" element={<SessionFlow />} />
          </Route>
        </Route>
      </Route>
    </Routes>
  );
}
