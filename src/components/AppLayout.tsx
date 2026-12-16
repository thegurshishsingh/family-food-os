import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { CalendarDays, ShoppingCart, Settings, LogOut, User, History, Bell } from "lucide-react";
import Logo from "@/components/Logo";
import { getNameInitials } from "@/lib/displayName";
import { PaymentTestModeBanner } from "@/components/PaymentTestModeBanner";

const NAV = [
  { to: "/planner", label: "Weekly plan", icon: CalendarDays },
  { to: "/history", label: "History", icon: History },
  { to: "/groceries", label: "Groceries", icon: ShoppingCart },
];

const AppLayout = ({ children }: { children: ReactNode }) => {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase
      .from("profiles")
      .select("avatar_url, display_name")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (data) {
          setAvatarUrl(data.avatar_url);
          setDisplayName(data.display_name);
        }
      });
  }, [user]);

  const handleSignOut = async () => {
    await signOut();
    navigate("/");
  };

  return (
    <div className="relative min-h-screen bg-background overflow-x-hidden">
      <PaymentTestModeBanner />
      {/* Ambient theme wash — mirrors the landing page aesthetic */}
      <div className="fixed inset-0 -z-10 pointer-events-none gradient-mesh" aria-hidden="true" />
      <div className="fixed inset-0 -z-10 pointer-events-none overflow-hidden" aria-hidden="true">
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-[760px] h-[420px] rounded-full bg-gradient-to-b from-sage/15 via-primary/8 to-transparent blur-3xl" />
        <div className="absolute -bottom-40 -left-16 w-[380px] h-[380px] rounded-full bg-gradient-to-tr from-accent/10 to-transparent blur-3xl" />
      </div>

      {/* Top nav */}
      <nav className="sticky top-0 z-50 glass-strong border-b border-border/40">

        <div className="container flex items-center justify-between h-14 px-4">
          <Link to="/planner" className="flex items-center gap-2">
            <Logo size="sm" showText={false} />
            <span className="font-serif text-lg font-semibold text-foreground hidden sm:inline">Family Food OS</span>
          </Link>
          <div className="flex items-center gap-1">
            {/* Primary nav: always visible */}
            {NAV.map((n) => (
              <Button
                key={n.to}
                variant={location.pathname === n.to ? "secondary" : "ghost"}
                size="sm"
                className="gap-1.5 px-2 sm:px-3"
                asChild
              >
                <Link to={n.to}>
                  <n.icon className="w-4 h-4" />
                  <span className="hidden lg:inline">{n.label}</span>
                </Link>
              </Button>
            ))}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="ml-2 rounded-full focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background">
                  <Avatar className="h-7 w-7">
                    {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName ?? "Avatar"} />}
                    <AvatarFallback className="text-xs bg-muted text-muted-foreground">
                      {getNameInitials(displayName, user?.email) ?? <User className="w-3.5 h-3.5" />}
                    </AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => navigate("/profile")} className="cursor-pointer gap-2">
                  <User className="w-4 h-4" /> Profile
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/notifications")} className="cursor-pointer gap-2">
                  <Bell className="w-4 h-4" /> Notifications
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => navigate("/settings")} className="cursor-pointer gap-2">
                  <Settings className="w-4 h-4" /> Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer gap-2 text-destructive focus:text-destructive">
                  <LogOut className="w-4 h-4" /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

        </div>
      </nav>
      <main className="container relative z-10 px-4 py-6 max-w-full overflow-x-hidden">{children}</main>
    </div>
  );
};

export default AppLayout;
