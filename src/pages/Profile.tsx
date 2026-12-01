import { useState, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import AppLayout from "@/components/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Camera, Save, User } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { updateWithSync } from "@/lib/offlineSync";
import { getCleanDisplayName, getNameInitials } from "@/lib/displayName";

const Profile = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [displayName, setDisplayName] = useState("");
  const [emailInput, setEmailInput] = useState("");
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!user) return;
    setEmailInput(user.email ?? "");
    const fetchProfile = async () => {
      const { data } = await supabase
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("user_id", user.id)
        .maybeSingle();
      if (data) {
        setDisplayName(getCleanDisplayName(data.display_name, user.email) ?? "");
        setAvatarUrl(data.avatar_url);
      }
      setLoading(false);
    };
    fetchProfile();
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    const cleanName = displayName.trim();
    setSaving(true);
    const { queued, error } = await updateWithSync(
      "profiles",
      { display_name: cleanName || null },
      { user_id: user.id },
      "Profile name",
    );
    setSaving(false);
    if (error && !queued) {
      toast({ variant: "destructive", title: "Failed to save", description: error.message });
    } else if (queued) {
      toast({ title: "Saved offline", description: "Will sync when you're back online." });
    } else {
      toast({ title: "Profile updated" });
    }
  };

  const handleUpdateEmail = async () => {
    if (!user) return;
    const nextEmail = emailInput.trim();
    if (!nextEmail || nextEmail.toLowerCase() === (user.email ?? "").toLowerCase()) return;
    setSavingEmail(true);
    const { error } = await supabase.auth.updateUser(
      { email: nextEmail },
      { emailRedirectTo: window.location.origin + "/profile" },
    );
    setSavingEmail(false);
    if (error) {
      toast({ variant: "destructive", title: "Could not update email", description: error.message });
    } else {
      toast({
        title: "Check your inbox",
        description: `We sent a confirmation link to ${nextEmail} to complete the email change.`,
      });
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;

    if (!file.type.startsWith("image/")) {
      toast({ variant: "destructive", title: "Invalid file", description: "Please select an image file." });
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast({ variant: "destructive", title: "File too large", description: "Max 2 MB." });
      return;
    }

    setUploading(true);
    const ext = file.name.split(".").pop();
    const path = `${user.id}/avatar.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("avatars")
      .upload(path, file, { upsert: true });

    if (uploadError) {
      toast({ variant: "destructive", title: "Upload failed", description: uploadError.message });
      setUploading(false);
      return;
    }

    const { data: urlData } = supabase.storage.from("avatars").getPublicUrl(path);
    const publicUrl = urlData.publicUrl + "?t=" + Date.now(); // cache bust

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ avatar_url: publicUrl })
      .eq("user_id", user.id);

    setUploading(false);
    if (updateError) {
      toast({ variant: "destructive", title: "Failed to save avatar", description: updateError.message });
    } else {
      setAvatarUrl(publicUrl);
      toast({ title: "Avatar updated" });
    }
  };

  const initials = getNameInitials(displayName, user?.email);
  const emailChanged = emailInput.trim().toLowerCase() !== (user?.email ?? "").toLowerCase() && emailInput.trim().length > 3;

  if (loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center py-20">
          <div className="w-8 h-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="max-w-lg mx-auto">
        <h1 className="text-2xl font-serif font-semibold text-foreground mb-6">Your profile</h1>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Personal info</CardTitle>
            <CardDescription>Update your display name and profile picture.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Avatar */}
            <div className="flex items-center gap-4">
              <div className="relative group cursor-pointer" onClick={() => fileInputRef.current?.click()}>
                <Avatar className="w-20 h-20 border-2 border-border">
                  <AvatarImage src={avatarUrl ?? undefined} alt={displayName} />
                  <AvatarFallback className="bg-secondary text-secondary-foreground text-xl font-medium">
                    {initials ?? <User className="w-7 h-7" />}
                  </AvatarFallback>
                </Avatar>
                <div className="absolute inset-0 rounded-full bg-foreground/40 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Camera className="w-5 h-5 text-background" />
                </div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleAvatarUpload}
                />
              </div>
              <div className="flex-1">
                <p className="text-sm font-medium text-foreground">{uploading ? "Uploading…" : "Profile photo"}</p>
                <p className="text-xs text-muted-foreground">Click the avatar to change. Max 2 MB.</p>
              </div>
            </div>

            {/* Display Name */}
            <div className="space-y-2">
              <Label htmlFor="displayName">Display name</Label>
              <Input
                id="displayName"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name"
              />
              {!displayName.trim() && (
                <p className="text-xs text-muted-foreground">
                  Add your name so we can greet you personally instead of showing a blank profile.
                </p>
              )}
            </div>

            <Button onClick={handleSave} disabled={saving} className="w-full gap-2">
              <Save className="w-4 h-4" />
              {saving ? "Saving…" : "Save changes"}
            </Button>

            {/* Email change */}
            <div className="space-y-2 pt-4 border-t border-border">
              <Label htmlFor="profileEmail">Email address</Label>
              <div className="flex gap-2">
                <Input
                  id="profileEmail"
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleUpdateEmail}
                  disabled={!emailChanged || savingEmail}
                  className="shrink-0"
                >
                  {savingEmail ? "Sending…" : "Update"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                We'll send a confirmation link to verify your new email address before switching it.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
};

export default Profile;
