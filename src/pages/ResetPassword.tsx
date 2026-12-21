import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import Logo from "@/components/Logo";
import { useToast } from "@/hooks/use-toast";
import { useDocumentHead } from "@/hooks/useDocumentHead";

const ResetPassword = () => {
  useDocumentHead({
    title: "Choose a new password — Family Food OS",
    description: "Set a new password for your Family Food OS account.",
    canonical: "/reset-password",
  });
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      toast({
        variant: "destructive",
        title: "Could not save your password",
        description: "Open the link from your email again, or ask for a new one from the log in page.",
      });
      return;
    }
    toast({ title: "Password updated", description: "You're logged in." });
    navigate("/planner");
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background px-4">
      <div className="w-full max-w-sm">
        <Logo size="md" className="mb-2" />
        <h1 className="text-2xl font-serif font-semibold mb-1">Choose a new password</h1>
        <p className="text-muted-foreground text-sm mb-8">Use at least 6 characters.</p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              minLength={6}
              required
              autoComplete="new-password"
              className="mt-1.5"
            />
          </div>
          <Button type="submit" className="w-full h-11" disabled={saving}>
            {saving ? "Saving…" : "Save password"}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground mt-6">
          <Link to="/login" className="text-primary font-medium hover:underline">Back to log in</Link>
        </p>
      </div>
    </div>
  );
};

export default ResetPassword;
