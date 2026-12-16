import { Helmet } from "react-helmet-async";
import { Link, Navigate } from "react-router-dom";
import { Loader2, ArrowLeft } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Button } from "@/components/ui/button";
import WeeklyPlanReadyAnalytics from "@/components/WeeklyPlanReadyAnalytics";
import RetentionSection from "@/components/admin/RetentionSection";
import SignupSourcesSection from "@/components/admin/SignupSourcesSection";

const AdminAnalytics = () => {
  const { user, loading: authLoading } = useAuth();
  const { isAdmin, loading: adminLoading } = useIsAdmin();

  if (authLoading || adminLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-6 h-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (!isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4">
        <div className="max-w-sm text-center space-y-3">
          <h1 className="font-serif text-xl font-semibold text-foreground">Admins only</h1>
          <p className="text-sm text-muted-foreground">
            This page is restricted to Family Food OS administrators.
          </p>
          <Button asChild variant="outline" size="sm">
            <Link to="/planner">Back to planner</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <Helmet>
        <title>Admin — Push & Engagement Analytics — Family Food OS</title>
        <meta name="robots" content="noindex,nofollow" />
      </Helmet>
      <div className="min-h-screen bg-background px-4 py-8">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Link
                to="/admin/study-signups"
                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground mb-2"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Study signups
              </Link>
              <h1 className="text-2xl font-serif font-semibold text-foreground">
                Retention & engagement
              </h1>
              <p className="text-sm text-muted-foreground">
                Household retention metrics and push notification delivery analytics.
              </p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/planner">Back to app</Link>
            </Button>
          </div>

          <RetentionSection />

          <SignupSourcesSection />

          <WeeklyPlanReadyAnalytics />
        </div>
      </div>
    </>
  );
};

export default AdminAnalytics;