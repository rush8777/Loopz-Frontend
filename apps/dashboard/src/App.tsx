import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { WorkspaceProvider } from "./auth/WorkspaceContext";
import { ProtectedRoute } from "./auth/ProtectedRoute";
import { OnboardingGate } from "./auth/OnboardingGate";
import { StartupReady } from "./components/StartupReady";
import { AppShell } from "./components/AppShell";
import { LoginPage } from "./pages/auth/LoginPage";
import { SignupPage } from "./pages/auth/SignupPage";
import { SessionsPage } from "./pages/observe/SessionsPage";
import { PagesPage } from "./pages/observe/PagesPage";
import { EventsPage } from "./pages/observe/EventsPage";
import { EventDetailPage } from "./pages/observe/EventDetailPage";
import { PageEditorPage } from "./pages/observe/PageEditorPage";
import { PageDetailPage } from "./pages/observe/PageDetailPage";
import { SessionDetailPage } from "./pages/observe/SessionDetailPage";
import { UsersPage } from "./pages/users/UsersPage";
import { UserProfilePage } from "./pages/users/UserProfilePage";
import { AnonymousVisitorPage } from "./pages/users/AnonymousVisitorPage";
import { SegmentsPage } from "./pages/segments/SegmentsPage";
import { SegmentBuilderPage } from "./pages/segments/SegmentBuilderPage";
import { SegmentDetailPage } from "./pages/segments/SegmentDetailPage";
import { FunnelsPage } from "./pages/funnels/FunnelsPage";
import { FunnelBuilderPage } from "./pages/funnels/FunnelBuilderPage";
import { FunnelDetailPage } from "./pages/funnels/FunnelDetailPage";
import { ExperienceListPage } from "./pages/experiences/ExperienceListPage";
import { ExperienceEditorPage } from "./pages/experiences/ExperienceEditorPage";
import { GeoAgentDashboard } from "./pages/experiences/GeoAgentDashboard";
const InterfaceKnowledgePage = lazy(() => import("./pages/knowledge/InterfaceKnowledgePage").then(module => ({ default: module.InterfaceKnowledgePage })));
import { geoAgentPages } from "./lib/geoAgentNavigation";
import { SurveyResultsPage } from "./pages/experiences/SurveyResultsPage";
import { DashboardListPage } from "./pages/dashboard/DashboardListPage";
import { DashboardWorkspacePage } from "./pages/dashboard/DashboardWorkspacePage";
import { ExperienceAnalyticsPage } from "./pages/analytics/ExperienceAnalyticsPage";
import { InvitationPage } from "./pages/auth/InvitationPage";
import { UpgradeNowProvider } from "./components/billing/UpgradeNowModal";
import { BillingPage } from "./pages/billing/BillingPage";
import { CheckoutPage } from "./pages/billing/CheckoutPage";
import { OnboardingPage } from "./pages/auth/OnboardingPage";
import { MovcuesAiPage } from "./pages/ai/MovcuesAiPage";


const ThemeStudioPage = lazy(() => import("./pages/experiences/ThemeStudioPage").then(module => ({ default: module.ThemeStudioPage })));

function AuthEntryReady() {
  const { user, bootstrapping } = useAuth();
  // Login/signup render nothing during bootstrap and redirect signed-in users.
  return <StartupReady ready={!bootstrapping && !user} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <WorkspaceProvider>
          <UpgradeNowProvider>
          <Routes>
          <Route element={<StartupReady />}>
          <Route path="/checkout" element={<CheckoutPage />} />
          <Route path="/invite/:token" element={<InvitationPage />} />

          </Route>

          <Route element={<AuthEntryReady />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/signup" element={<SignupPage />} />
          </Route>

          <Route element={<ProtectedRoute />}>
            <Route path="/onboarding" element={<StartupReady><OnboardingPage /></StartupReady>} />
            <Route element={<OnboardingGate />}>
            <Route
              element={
                <StartupReady><AppShell /></StartupReady>
              }
            >
              <Route index element={<Navigate to="/analytics" replace />} />
              <Route path="billing" element={<BillingPage />} />
              <Route element={<GeoAgentDashboard />}>
                {geoAgentPages.map(page => <Route key={page.id} path={page.path} element={null} />)}
              </Route>
              <Route path="knowledge/interface" element={<Suspense fallback={<p role="status">Loading interface…</p>}><InterfaceKnowledgePage /></Suspense>} />
              <Route path="knowledge/interface/:pageId" element={<Suspense fallback={<p role="status">Loading interface…</p>}><InterfaceKnowledgePage /></Suspense>} />
              <Route path="ai" element={<MovcuesAiPage />} />
              <Route path="dashboard" element={<DashboardListPage />} />
              <Route path="dashboard/new" element={<DashboardWorkspacePage mode="new" />} />
              <Route path="dashboard/:dashboardId" element={<DashboardWorkspacePage mode="view" />} />
              <Route path="dashboard/:dashboardId/edit" element={<DashboardWorkspacePage mode="edit" />} />
              <Route path="analytics" element={<ExperienceAnalyticsPage />} />
              <Route path="observe/sessions" element={<SessionsPage />} />
              <Route path="observe/sessions/:sessionId" element={<SessionDetailPage />} />
              <Route path="observe/pages" element={<PagesPage />} />
              <Route path="observe/events" element={<EventsPage />} />
              <Route path="observe/events/:eventName" element={<EventDetailPage />} />
              <Route path="observe/funnels" element={<FunnelsPage />} />
              <Route path="observe/funnels/new" element={<FunnelBuilderPage />} />
              <Route path="observe/funnels/:funnelId" element={<FunnelDetailPage />} />
              <Route path="observe/funnels/:funnelId/edit" element={<FunnelBuilderPage />} />
              <Route path="observe/pages/new" element={<PageEditorPage />} />
              <Route path="observe/pages/:pageId" element={<PageDetailPage />} />
              <Route path="observe/pages/:pageId/edit" element={<PageEditorPage />} />
              <Route path="observe/elements" element={<Navigate to="/observe/pages" replace />} />
              <Route path="observe/heatmaps" element={<Navigate to="/observe/pages" replace />} />
              <Route path="observe/heatmaps/:pageId" element={<Navigate to="/observe/pages" replace />} />
              <Route path="observe/replay" element={<Navigate to="/observe/sessions" replace />} />
              <Route path="users" element={<UsersPage />} />
              <Route path="users/anonymous/:anonymousId" element={<AnonymousVisitorPage />} />
              <Route path="users/:userId" element={<UserProfilePage />} />
              <Route path="segments" element={<SegmentsPage />} />
              <Route path="segments/new" element={<SegmentBuilderPage />} />
              <Route path="segments/:segmentId" element={<SegmentDetailPage />} />
              <Route path="segments/:segmentId/edit" element={<SegmentBuilderPage />} />
              <Route path="experiences/guides" element={<ExperienceListPage kind="guide" />} />
              <Route path="experiences/themes" element={<Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading Theme Studio…</p>}><ThemeStudioPage /></Suspense>} />
              <Route path="settings/themes" element={<Navigate to="/experiences/themes" replace />} />
              <Route path="experiences/surveys" element={<ExperienceListPage kind="widget" widgetType="survey" singularLabel="survey" pluralLabel="Surveys" description="Collect contextual, multi-step feedback from active users." />} />
              <Route path="experiences/banners" element={<ExperienceListPage kind="widget" widgetType="banner" singularLabel="banner" pluralLabel="Banners" description="Create full-width banner experiences inside your product." />} />
              <Route path="experiences/anchored-cards" element={<ExperienceListPage kind="widget" widgetType="anchored_card" singularLabel="anchored card" pluralLabel="Anchored cards" description="Attach contextual cards to specific parts of your product." />} />
              <Route path="experiences/toasts" element={<ExperienceListPage kind="widget" widgetType="toast" singularLabel="toast" pluralLabel="Toasts" description="Deliver brief, non-blocking product updates." />} />
              <Route path="experiences/cursor-followers" element={<ExperienceListPage kind="widget" widgetType="cursor_follow" singularLabel="cursor follower" pluralLabel="Cursor followers" description="Keep helpful guidance alongside a user's cursor." />} />
              <Route path="experiences/modals" element={<ExperienceListPage kind="widget" widgetType="modal" singularLabel="modal" pluralLabel="Modals" description="Present focused product messages that need attention." />} />
              <Route path="experiences/slideouts" element={<ExperienceListPage kind="widget" widgetType="slideout" singularLabel="slideout" pluralLabel="Slideouts" description="Show detailed updates from the edge of your product." />} />
              <Route path="experiences/hotspots" element={<ExperienceListPage kind="widget" widgetType="hotspot" singularLabel="hotspot" pluralLabel="Hotspots" description="Draw attention to specific product features." />} />
              <Route path="experiences/checklists" element={<ExperienceListPage kind="checklist" singularLabel="checklist" pluralLabel="Checklists" description="Guide users through persistent onboarding tasks." />} />
              <Route path="experiences/:experienceId/edit" element={<ExperienceEditorPage />} />
              <Route path="experiences/:experienceId/results" element={<SurveyResultsPage tab="overview" />} />
              <Route path="experiences/:experienceId/results/responses" element={<SurveyResultsPage tab="responses" />} />
              <Route path="experiences/:experienceId/results/investigate" element={<SurveyResultsPage tab="investigate" />} />
            </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </UpgradeNowProvider>
        </WorkspaceProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
