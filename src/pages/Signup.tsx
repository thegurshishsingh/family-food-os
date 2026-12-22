import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ArrowLeft, Eye, EyeOff, Mail } from "lucide-react";
import Logo from "@/components/Logo";
import { useToast } from "@/hooks/use-toast";
import { useDocumentHead } from "@/hooks/useDocumentHead";
import { isExistingAccountSignup, loginHrefFor, resendToastCopy } from "@/lib/signupResult";
import { trackOnce } from "@/lib/metaPixel";
import {
  PRIMARY_CTA_HREF,
  PRIMARY_CTA_LABEL,
  PUBLIC_LAUNCH_DATE,
  SIGNUP_OPEN,
  STUDY_CAPACITY,
  STUDY_MODE_KEY,
  STUDY_SIGNUP_EMAIL_KEY,
} from "@/config/launch";

const Signup = () => {
  const [studyMode] = useState(() => {
    // Once sign-up is open there is no study mode: ?study=1 and the old study keys are ignored.
    if (SIGNUP_OPEN) return false;
    const queryStudy = new URLSearchParams(window.location.search).get("study") === "1";
    return queryStudy || sessionStorage.getItem(STUDY_MODE_KEY) === "1";
  });
  const [firstName, setFirstName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resending, setResending] = useState(false);
  const [existingEmail, setExistingEmail] = useState<string | null>(null);
  const [resetSending, setResetSending] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  useDocumentHead({
    title: studyMode ? "Create your study account — Family Food OS" : "Sign up — Family Food OS",
    description: studyMode
      ? "Create the Family Food OS account linked to your founding-study place."
      : "Create a free Family Food OS account in two minutes and start planning weekly dinners that fit your real life.",
    canonical: "/signup",
  });

  useEffect(() => {
    if (!SIGNUP_OPEN && new URLSearchParams(window.location.search).get("study") === "1") {
      sessionStorage.setItem(STUDY_MODE_KEY, "1");
    }
    if (studyMode) {
      setEmail(sessionStorage.getItem(STUDY_SIGNUP_EMAIL_KEY) ?? "");
    }
  }, [studyMode]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = firstName.trim();
    if (!trimmedName) {
      toast({ variant: "destructive", title: "First name required", description: "Please enter your first name." });
      return;
    }
    setLoading(true);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: window.location.origin + "/onboarding",
        data: { full_name: trimmedName, first_name: trimmedName },
      },
    });
    setLoading(false);
    if (error) {
      toast({ variant: "destructive", title: "Signup failed", description: error.message });
      return;
    }
    if (isExistingAccountSignup(data)) {
      // Already registered: nothing was sent, so never show "Check your email".
      setExistingEmail(email.trim());
      setPassword("");
      return;
    }
    if (data.user?.id) trackOnce(`registration_${data.user.id}`, "CompleteRegistration");
    if (!data.session) {
      setPendingEmail(email.trim());
      setResendCooldown(60);
      toast({
        title: "Check your email",
        description: "We sent you a verification link. Click it to activate your account.",
      });
      setPassword("");
    } else {
      navigate("/onboarding");
    }
  };

  const handleResendVerification = async () => {
    if (!pendingEmail || resendCooldown > 0 || resending) return;
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: pendingEmail,
      options: { emailRedirectTo: window.location.origin + "/onboarding" },
    });
    setResending(false);
    if (error) {
      toast({ variant: "destructive", title: "Could not resend email", description: error.message });
      return;
    }
    setResendCooldown(60);
    toast(resendToastCopy(pendingEmail));
  };

  const handleForgotPassword = async () => {
    if (!existingEmail || resetSending) return;
    setResetSending(true);
    const { error } = await supabase.auth.resetPasswordForEmail(existingEmail, {
      redirectTo: window.location.origin + "/reset-password",
    });
    setResetSending(false);
    if (error) {
      toast({ variant: "destructive", title: "Could not send the reset email", description: error.message });
      return;
    }
    toast({ title: "Password reset email sent", description: `Check ${existingEmail} for a link to choose a new password.` });
  };

  const handleGoogleSignup = async () => {
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + "/onboarding",
    });
    if (result?.error) {
      toast({ variant: "destructive", title: "Google signup failed", description: String(result.error) });
    }
  };

  const handleAppleSignup = async () => {
    const result = await lovable.auth.signInWithOAuth("apple", {
      redirect_uri: window.location.origin + "/onboarding",
    });
    if (result?.error) {
      toast({ variant: "destructive", title: "Apple signup failed", description: String(result.error) });
    }
  };

  if (!SIGNUP_OPEN && !studyMode) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm">
          <Link to="/" className="mb-8 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Back to home
          </Link>
          <Logo size="md" className="mb-6" />
          <h1 className="font-serif text-3xl font-semibold tracking-tight">
            Family Food OS opens {PUBLIC_LAUNCH_DATE}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Our first {STUDY_CAPACITY} families are planning their real weeks now.
          </p>
          <Button size="lg" className="mt-7 h-12 w-full" asChild>
            <Link to={PRIMARY_CTA_HREF}>{PRIMARY_CTA_LABEL}</Link>
          </Button>
          <p className="mt-6 text-center text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link to="/login" className="font-medium text-primary hover:underline">Log in</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground mb-8">
          <ArrowLeft className="w-4 h-4" /> Back to home
        </Link>

        <Logo size="md" className="mb-2" />

        {existingEmail ? (
          <div className="space-y-5 mt-4">
            <div>
              <h1 className="text-2xl font-serif font-semibold mb-1">You already have an account with that email.</h1>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Log in with <span className="font-medium text-foreground">{existingEmail}</span> to get back to your plan.
              </p>
            </div>
            <Button asChild className="w-full h-11">
              <Link to={loginHrefFor(existingEmail)}>Log in</Link>
            </Button>
            <p className="text-center text-sm text-muted-foreground">
              <button
                type="button"
                onClick={handleForgotPassword}
                disabled={resetSending}
                className="text-primary font-medium hover:underline"
              >
                {resetSending ? "Sending…" : "Forgot password?"}
              </button>
            </p>
            <p className="text-center text-xs text-muted-foreground">
              <button
                type="button"
                onClick={() => setExistingEmail(null)}
                className="text-primary font-medium hover:underline"
              >
                Use a different address
              </button>
            </p>
          </div>
        ) : pendingEmail ? (
          <div className="space-y-5 mt-4">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-primary/10 text-primary">
              <Mail className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-serif font-semibold mb-1">Check your email</h1>
              <p className="text-muted-foreground text-sm leading-relaxed">
                We sent a verification link to <span className="font-medium text-foreground">{pendingEmail}</span>. Click the link in your inbox to finish setting up your account.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              className="w-full h-11"
              onClick={handleResendVerification}
              disabled={resendCooldown > 0 || resending}
            >
              {resending
                ? "Sending…"
                : resendCooldown > 0
                  ? `Resend verification email (${resendCooldown}s)`
                  : "Resend verification email"}
            </Button>
            <p className="text-center text-xs text-muted-foreground">
              Wrong email?{" "}
              <button
                type="button"
                onClick={() => { setPendingEmail(null); setResendCooldown(0); }}
                className="text-primary font-medium hover:underline"
              >
                Use a different address
              </button>
            </p>
          </div>
        ) : (
          <>
            <h1 className="text-2xl font-serif font-semibold mb-1">
              {studyMode ? "Create your study account" : "Create your account"}
            </h1>
            <p className="text-muted-foreground text-sm mb-8">
              {studyMode
                ? "Study families use Family Food OS free and are never charged."
                : "Start planning your family's real week of food"}
            </p>

            <Button variant="outline" className="w-full mb-3 h-11" onClick={handleGoogleSignup}>
              <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24"><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 01-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
              Continue with Google
            </Button>

            <Button variant="outline" className="w-full mb-6 h-11" onClick={handleAppleSignup}>
              <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" fill="currentColor"><path d="M17.05 12.04c-.03-2.5 2.04-3.7 2.13-3.76-1.16-1.7-2.97-1.93-3.61-1.96-1.54-.16-3 .9-3.78.9-.77 0-1.97-.88-3.24-.85-1.67.02-3.21.97-4.07 2.46-1.73 3-.44 7.45 1.25 9.89.82 1.19 1.8 2.53 3.08 2.48 1.24-.05 1.71-.8 3.21-.8 1.49 0 1.92.8 3.23.77 1.33-.02 2.18-1.21 3-2.41.94-1.38 1.33-2.72 1.35-2.79-.03-.01-2.59-.99-2.61-3.94zM14.6 4.6c.68-.83 1.14-1.98 1.01-3.13-.98.04-2.17.65-2.88 1.48-.63.73-1.19 1.9-1.04 3.02 1.1.09 2.22-.55 2.91-1.37z"/></svg>
              Continue with Apple
            </Button>

            <div className="relative mb-6">
              <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
              <div className="relative flex justify-center text-xs uppercase"><span className="bg-background px-2 text-muted-foreground">or</span></div>
            </div>

            <form onSubmit={handleSignup} className="space-y-4">
              <div>
                <Label htmlFor="firstName">First name</Label>
                <Input
                  id="firstName"
                  type="text"
                  autoComplete="given-name"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="Your first name"
                  required
                  maxLength={100}
                  className="mt-1.5"
                />
              </div>
              <div>
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  required
                  className="mt-1.5"
                />
                {studyMode && (
                  <p className="mt-2 text-xs text-muted-foreground">Use the email you joined the study with.</p>
                )}
              </div>
              <div>
                <Label htmlFor="password">Password</Label>
                <div className="relative mt-1.5">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    required
                    minLength={6}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <Button type="submit" className="w-full h-11" disabled={loading}>
                {loading ? "Creating account..." : "Create account"}
              </Button>
            </form>

            <p className="text-center text-xs text-muted-foreground mt-4 leading-relaxed">
              By creating an account, you agree to our{" "}
              <Link to="/terms" className="text-primary hover:underline">Terms</Link> and{" "}
              <Link to="/privacy" className="text-primary hover:underline">Privacy Policy</Link>.
            </p>

            <p className="text-center text-sm text-muted-foreground mt-6">
              Already have an account?{" "}
              <Link to="/login" className="text-primary font-medium hover:underline">Log in</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
};

export default Signup;
