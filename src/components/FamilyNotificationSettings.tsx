import { useState } from "react";
import { Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DINNER_REMINDER_RANGE,
  EVENING_CHECKIN_RANGE,
  formatReminderTime,
  reminderTimeOptions,
} from "@/lib/reminderTimes";

interface FamilyNotificationSettingsProps {
  status: string;
  busy: boolean;
  dinnerTime: string;
  eveningTime: string;
  eveningEnabled: boolean;
  onEnable: () => void | Promise<void>;
  onDisable: () => void | Promise<void>;
  onDinnerTimeChange: (value: string) => void;
  onEveningTimeChange: (value: string) => void;
  onEveningEnabledChange: (value: boolean) => void;
  onSendTest: () => Promise<boolean>;
}

/** What a family sees in Settings → Notifications. Admins get the full diagnostic panel instead. */
export function FamilyNotificationSettings({
  status,
  busy,
  dinnerTime,
  eveningTime,
  eveningEnabled,
  onEnable,
  onDisable,
  onDinnerTimeChange,
  onEveningTimeChange,
  onEveningEnabledChange,
  onSendTest,
}: FamilyNotificationSettingsProps) {
  const [test, setTest] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const on = status === "subscribed";

  if (status === "unsupported") {
    return (
      <p className="text-sm text-muted-foreground">
        Your browser doesn't support notifications. On iPhone, add Family Food OS to your Home Screen first
        (Share → Add to Home Screen), then turn them on from there.
      </p>
    );
  }
  if (status === "denied") {
    return (
      <p className="text-sm text-muted-foreground">
        Notifications are blocked for this site. Allow them in your browser or phone settings, then refresh.
      </p>
    );
  }

  const sendTest = async () => {
    setTest("sending");
    setTest((await onSendTest()) ? "sent" : "failed");
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <Label htmlFor="notifications-on" className="text-sm">Notifications</Label>
          <p className="text-xs text-muted-foreground mt-0.5">
            A reminder with tonight's dinner, and an evening check-in when you have a streak going.
          </p>
        </div>
        <Switch
          id="notifications-on"
          checked={on}
          disabled={busy || status === "loading"}
          onCheckedChange={(value) => (value ? onEnable() : onDisable())}
        />
      </div>

      {on && (
        <>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="dinner-reminder-time" className="text-sm">Dinner reminder time</Label>
            <Select value={dinnerTime} onValueChange={onDinnerTimeChange}>
              <SelectTrigger id="dinner-reminder-time" className="h-9 w-[124px]">
                <SelectValue>{formatReminderTime(dinnerTime)}</SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-64">
                {reminderTimeOptions(DINNER_REMINDER_RANGE, dinnerTime).map((option) => (
                  <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="evening-checkin-on" className="text-sm">Evening check-in</Label>
              <Switch id="evening-checkin-on" checked={eveningEnabled} onCheckedChange={onEveningEnabledChange} />
            </div>
            {eveningEnabled && (
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="evening-checkin-time" className="text-xs text-muted-foreground">Check-in time</Label>
                <Select value={eveningTime} onValueChange={onEveningTimeChange}>
                  <SelectTrigger id="evening-checkin-time" className="h-9 w-[124px]">
                    <SelectValue>{formatReminderTime(eveningTime)}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="max-h-64">
                    {reminderTimeOptions(EVENING_CHECKIN_RANGE, eveningTime).map((option) => (
                      <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-2 border-t border-border/50 pt-4">
            <Button variant="outline" size="sm" onClick={sendTest} disabled={test === "sending"}>
              <Send className="w-3.5 h-3.5 mr-1.5" />
              {test === "sending" ? "Sending…" : "Send me a test notification"}
            </Button>
            {test === "sent" && (
              <p role="status" className="text-xs text-primary">Sent. Check your device in a few seconds.</p>
            )}
            {test === "failed" && (
              <p role="alert" className="text-xs text-destructive">
                We couldn't send a test. Turn notifications off and on again, then try once more.
              </p>
            )}
          </div>
        </>
      )}
    </div>
  );
}
