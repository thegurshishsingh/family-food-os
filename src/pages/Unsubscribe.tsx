import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet-async";
import { CheckCircle2, Loader2, MailX } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import Logo from "@/components/Logo";

type Status = "loading" | "valid" | "already_unsubscribed" | "invalid" | "done" | "error";

const Unsubscribe = () => {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [status, setStatus] = useState<Status>(token ? "loading" : "invalid");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setStatus("invalid");
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const url = `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/handle-email-unsubscribe?token=${encodeURIComponent(token)}`;
        const res = await fetch(url, {
          headers: { apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? "" },
        });
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (data?.valid) setStatus("valid");
        else if (data?.reason === "already_unsubscribed") setStatus("already_unsubscribed");
        else setStatus("invalid");
      } catch {
        if (!cancelled) setStatus("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleConfirm = async () => {
    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke("handle-email-unsubscribe", {
      body: { token },
    });
    setSubmitting(false);
    if (error || data?.error) {
      setStatus("error");
      return;
    }
    setStatus("done");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <Helmet>
        <title>Unsubscribe — Family Food OS</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <div className="w-full max-w-md rounded-3xl border border-border/60 bg-card p-8 text-center shadow-sm">
        <div className="flex justify-center mb-6">
          <Logo size="md" />
        </div>

        {status === "loading" && (
          <div className="py-6 flex flex-col items-center gap-3">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">Checking your unsubscribe link…</p>
          </div>
        )}

        {status === "valid" && (
          <div className="space-y-4">
            <h1 className="font-serif text-2xl font-semibold text-foreground">
              Unsubscribe from emails
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Confirm below to stop receiving Family Food OS app emails at this address.
            </p>
            <Button
              onClick={handleConfirm}
              disabled={submitting}
              className="w-full h-11 rounded-xl"
            >
              {submitting ? "Updating…" : "Confirm Unsubscribe"}
            </Button>
          </div>
        )}

        {(status === "done" || status === "already_unsubscribed") && (
          <div className="space-y-4">
            <CheckCircle2 className="mx-auto h-9 w-9 text-primary" />
            <h1 className="font-serif text-2xl font-semibold text-foreground">
              {status === "done" ? "You're unsubscribed" : "Already unsubscribed"}
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              You won't receive further app emails from Family Food OS at this address.
            </p>
            <Button variant="outline" asChild className="rounded-xl">
              <Link to="/">Back to Family Food OS</Link>
            </Button>
          </div>
        )}

        {(status === "invalid" || status === "error") && (
          <div className="space-y-4">
            <MailX className="mx-auto h-9 w-9 text-muted-foreground" />
            <h1 className="font-serif text-2xl font-semibold text-foreground">
              Link unavailable
            </h1>
            <p className="text-sm text-muted-foreground leading-relaxed">
              This unsubscribe link is invalid or expired. Email{" "}
              <a href="mailto:hello@familyfoodos.com" className="text-primary underline">
                hello@familyfoodos.com
              </a>{" "}
              and we'll take care of it right away.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default Unsubscribe;