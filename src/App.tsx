import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import InstallPrompt from "@/components/InstallPrompt";
import UpdatePrompt from "@/components/UpdatePrompt";
import PendingSyncIndicator from "@/components/PendingSyncIndicator";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useEffect, useRef } from "react";
import { captureFirstTouch } from "@/lib/study-attribution";
import { loadMetaPixel, track } from "@/lib/metaPixel";
import StudyChannelRedirect from "./pages/StudyChannelRedirect";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { recordAccountCreated } from "@/lib/signupAttribution";
import { RequireAuth, RequireHousehold, RedirectIfAuthed } from "@/components/RouteGuards";
import Index from "./pages/Index";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ResetPassword from "./pages/ResetPassword";
import Onboarding from "./pages/Onboarding";
import Planner from "./pages/Planner";
import Guides from "./pages/Guides";
import GuideArticle from "./pages/GuideArticle";
import RealWeekProjectRoute from "./pages/RealWeekProjectRoute";
import DinnerPatternReport from "./pages/DinnerPatternReport";
import StudySignupsAdmin from "./pages/StudySignupsAdmin";
import AdminAnalytics from "./pages/AdminAnalytics";
import Groceries from "./pages/Groceries";
import FamilyProfile from "./pages/FamilyProfile";
import HouseholdSettings from "./pages/HouseholdSettings";
import Profile from "./pages/Profile";
import PlanHistory from "./pages/PlanHistory";
import Notifications from "./pages/Notifications";
import OAuthConsent from "./pages/OAuthConsent";
import PrivacyPolicy from "./pages/PrivacyPolicy";
import TermsOfService from "./pages/TermsOfService";
import Unsubscribe from "./pages/Unsubscribe";
import Switching from "./pages/Switching";
import NotFound from "./pages/NotFound";
import Gift from "./pages/Gift";
import Redeem from "./pages/Redeem";
import { pendingGiftCode, pendingGiftRedirect } from "@/lib/gifts";

import { usePushOpenTracker } from "@/hooks/usePushOpenTracker";
import { usePushTimezoneSync } from "@/hooks/usePushTimezoneSync";

const queryClient = new QueryClient();

const AppRoutes = () => {
  usePushOpenTracker();
  usePushTimezoneSync();
  const location = useLocation();
  const firstPage = useRef(true);
  useEffect(() => {
    void loadMetaPixel();
    if (firstPage.current) {
      firstPage.current = false;
      return;
    }
    track("PageView");
  }, [location.pathname]);
  useEffect(() => {
    captureFirstTouch(location.search, location.pathname, document.referrer);
  }, [location.search, location.pathname]);
  const { user } = useAuth();
  useEffect(() => {
    if (user) void recordAccountCreated(user);
  }, [user?.id]);
  // Someone who created an account or logged in to redeem a gift lands back on the gift.
  const navigate = useNavigate();
  useEffect(() => {
    const target = pendingGiftRedirect({ signedIn: !!user, pendingCode: pendingGiftCode.get(), pathname: location.pathname });
    if (target) navigate(target, { replace: true });
  }, [user?.id, location.pathname, navigate]);
  return (
    <Routes>
      <Route path="/" element={<Index />} />
      <Route path="/gift" element={<Gift />} />
      <Route path="/redeem" element={<Redeem />} />
      <Route path="/.lovable/oauth/consent" element={<OAuthConsent />} />
      <Route path="/guides" element={<Guides />} />
      <Route path="/guides/the-dinner-pattern-report" element={<DinnerPatternReport />} />
      <Route path="/real-week-project" element={<RealWeekProjectRoute />} />
      <Route path="/go/:code" element={<StudyChannelRedirect />} />
      <Route path="/switching" element={<Switching />} />
      <Route path="/coming-from-mealime" element={<Navigate to="/switching?from=mealime" replace />} />
      <Route path="/coming-from-ollie" element={<Navigate to="/switching?from=ollie" replace />} />
      <Route path="/admin/study-signups" element={<StudySignupsAdmin />} />
      <Route path="/admin/analytics" element={<AdminAnalytics />} />
      <Route path="/guides/:slug" element={<GuideArticle />} />
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="/terms" element={<TermsOfService />} />
      <Route path="/unsubscribe" element={<Unsubscribe />} />
      <Route path="/login" element={<RedirectIfAuthed><Login /></RedirectIfAuthed>} />
      <Route path="/signup" element={<RedirectIfAuthed><Signup /></RedirectIfAuthed>} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/onboarding" element={<RequireAuth><Onboarding /></RequireAuth>} />
      <Route path="/planner" element={<RequireHousehold><Planner /></RequireHousehold>} />
      <Route path="/groceries" element={<RequireHousehold><Groceries /></RequireHousehold>} />
      <Route path="/memory" element={<Navigate to="/history" replace />} />
      <Route path="/family-profile" element={<RequireHousehold><FamilyProfile /></RequireHousehold>} />
      <Route path="/history" element={<RequireHousehold><PlanHistory /></RequireHousehold>} />
      <Route path="/checkin" element={<Navigate to="/planner" replace />} />
      <Route path="/settings" element={<RequireHousehold><HouseholdSettings /></RequireHousehold>} />
      <Route path="/notifications" element={<RequireAuth><Notifications /></RequireAuth>} />
      <Route path="/profile" element={<RequireAuth><Profile /></RequireAuth>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <InstallPrompt />
        <PendingSyncIndicator />
        <BrowserRouter>
          <AppRoutes />
          <UpdatePrompt />
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
