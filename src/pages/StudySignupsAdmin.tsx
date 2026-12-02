import { useEffect, useState } from "react";
import { Helmet } from "react-helmet-async";
import { Link, Navigate } from "react-router-dom";
import { Loader2, Download, Trash2, Inbox } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "sonner";
import { summarizeStudySources } from "@/lib/study-attribution";

type Signup = {
  id: string;
  name: string | null;
  email: string;
  household_type: string | null;
  current_planning_tool: string | null;
  consent: boolean;
  created_at: string;
  status: string;
  user_id: string | null;
  account_created: boolean;
  has_first_plan: boolean;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  referrer: string | null;
  landing_path: string | null;
  heard_about: string | null;
};

const StudySignupsAdmin = () => {
  const { user, loading: authLoading } = useAuth();
  const { isAdmin, loading: adminLoading } = useIsAdmin();
  const [signups, setSignups] = useState<Signup[]>([]);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    const [accounts, attribution] = await Promise.all([
      supabase.rpc("get_admin_study_signups"),
      supabase.from("study_signups").select("id, utm_source, utm_medium, utm_campaign, utm_content, referrer, landing_path, heard_about"),
    ]);
    if (accounts.error || attribution.error) {
      toast.error("Could not load signups");
    } else {
      const sources = new Map((attribution.data ?? []).map((row) => [row.id, row]));
      setSignups((accounts.data ?? []).map((row) => ({
        ...row,
        utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null,
        referrer: null, landing_path: null, heard_about: null,
        ...sources.get(row.id),
      })));
    }
    setLoading(false);
  };

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin]);

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("study_signups").delete().eq("id", id);
    if (error) {
      toast.error("Could not delete this signup");
      return;
    }
    setSignups((prev) => prev.filter((s) => s.id !== id));
    toast.success("Signup removed");
  };

  const exportCsv = () => {
    const header = [
      "Name",
      "Email",
      "Household size",
      "Currently uses",
      "Source", "Medium", "Campaign", "Content", "Referrer", "Landing path", "Heard about us",
      "Consent",
      "Status",
      "Account created",
      "First plan created",
      "Submitted at",
    ];
    const rows = signups.map((s) => [
      s.name ?? "",
      s.email,
      s.household_type ?? "",
      s.current_planning_tool ?? "",
      s.utm_source ?? "", s.utm_medium ?? "", s.utm_campaign ?? "", s.utm_content ?? "",
      s.referrer ?? "", s.landing_path ?? "", s.heard_about ?? "",
      s.consent ? "Yes" : "No",
      s.status,
      s.account_created ? "Yes" : "No",
      s.has_first_plan ? "Yes" : "No",
      new Date(s.created_at).toISOString(),
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/^[=+@-]/, "'$&").replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `study-signups-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (authLoading || adminLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) return <Navigate to="/" replace />;

  return (
    <div className="min-h-screen bg-background">
      <Helmet>
        <title>Study signups | Admin</title>
        <meta name="robots" content="noindex, nofollow" />
      </Helmet>

      <main className="container mx-auto max-w-7xl px-4 py-12">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground">
              Study signups
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              The Real Week Project — {signups.length} submission{signups.length === 1 ? "" : "s"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" asChild>
              <Link to="/admin/analytics">Engagement analytics</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link to="/real-week-project">Back to project</Link>
            </Button>
            <Button onClick={exportCsv} disabled={signups.length === 0}>
              <Download className="mr-2 h-4 w-4" /> Export CSV
            </Button>
          </div>
        </div>

        {!loading && signups.length > 0 && (
          <section className="mb-8 grid gap-6 sm:grid-cols-2" aria-label="Signup source summary">
            {(["utm_source", "heard_about"] as const).map((field) => (
              <div key={field}>
                <h2 className="mb-3 font-serif text-xl text-foreground">
                  {field === "utm_source" ? "Signups by source" : "Signups by heard about us"}
                </h2>
                <Table>
                  <TableHeader><TableRow><TableHead>{field === "utm_source" ? "Source" : "Heard about us"}</TableHead><TableHead>Joined</TableHead><TableHead>Waitlist</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {summarizeStudySources(signups, field).map((group) => (
                      <TableRow key={group.label}><TableCell>{group.label}</TableCell><TableCell>{group.joined}</TableCell><TableCell>{group.waitlist}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </section>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : signups.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-border/60 bg-card/50 py-20 text-center">
            <Inbox className="h-10 w-10 text-muted-foreground/50" />
            <p className="mt-4 text-sm text-muted-foreground">No signups yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-border/60 bg-card/50">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>Household size</TableHead>
                  <TableHead>Currently uses</TableHead>
                  <TableHead>Source / content</TableHead>
                  <TableHead>Heard about us</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Account created</TableHead>
                  <TableHead>First plan</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="w-12" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {signups.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="text-foreground">{s.name ?? "—"}</TableCell>
                    <TableCell className="font-medium text-foreground">{s.email}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.household_type ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.current_planning_tool ?? "—"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{s.utm_source || "—"}{s.utm_content ? ` / ${s.utm_content}` : ""}</TableCell>
                    <TableCell className="text-muted-foreground">{s.heard_about || "—"}</TableCell>
                    <TableCell className="capitalize text-muted-foreground">{s.status}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.account_created ? "Yes" : "No"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {s.has_first_plan ? "Yes" : "No"}
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {new Date(s.created_at).toLocaleString()}
                    </TableCell>
                    <TableCell>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleDelete(s.id)}
                        aria-label="Delete signup"
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground hover:text-destructive" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </main>
    </div>
  );
};

export default StudySignupsAdmin;
