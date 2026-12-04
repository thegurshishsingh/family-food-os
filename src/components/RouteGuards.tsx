import { Navigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useHousehold } from "@/hooks/useHousehold";
import { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { RefreshCw } from "lucide-react";

export const RequireAuth = ({ children }: { children: ReactNode }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

export const RequireHousehold = ({ children }: { children: ReactNode }) => {
  const { user, loading: authLoading } = useAuth();
  const { household, loading: hhLoading, error, refresh } = useHousehold();
  if (authLoading || hhLoading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (error) return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background px-6 text-center">
      <p role="alert" className="text-sm text-muted-foreground">{error}</p>
      <Button variant="outline" onClick={() => void refresh()}><RefreshCw className="mr-2 h-4 w-4" />Try again</Button>
    </div>
  );
  if (!household) return <Navigate to="/onboarding" replace />;
  return <>{children}</>;
};

export const RedirectIfAuthed = ({ children }: { children: ReactNode }) => {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (user) {
    const next = new URLSearchParams(window.location.search).get("next");
    return <Navigate to={next && next.startsWith("/") ? next : "/planner"} replace />;
  }
  return <>{children}</>;
};

const LoadingScreen = () => (
  <div className="flex min-h-screen items-center justify-center bg-background">
    <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
  </div>
);
