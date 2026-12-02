import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Loader2 } from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { signupAttribution } from "@/lib/study-attribution";
import { HEARD_ABOUT_OPTIONS } from "../../supabase/functions/_shared/study-attribution";
import {
  PUBLIC_LAUNCH_DATE,
  STUDY_MODE_KEY,
  STUDY_SIGNUP_EMAIL_KEY,
} from "@/config/launch";

const HOUSEHOLD_SIZES = [
  "Just me",
  "2 people",
  "3 people",
  "4 people",
  "5 people",
  "6+ people",
];

const PLANNING_TOOLS = [
  "Nothing",
  "Mealime",
  "Ollie",
  "Plan to Eat",
  "Notes or a spreadsheet",
  "Other",
];

const COOLDOWN_KEY = "rwp_signup_last_submit";
const COOLDOWN_MS = 60 * 1000;
const MIN_FILL_MS = 2500;

const signupSchema = z.object({
  name: z.string().trim().max(120, "Name must be under 120 characters").optional(),
  email: z
    .string()
    .trim()
    .min(4, "Please enter a valid email")
    .max(255, "Email must be under 255 characters")
    .email("Please enter a valid email"),
  householdSize: z.string().optional(),
  currentPlanningTool: z.string().optional(),
  consent: z.literal(true, {
    errorMap: () => ({ message: "Please check the consent box to join the study." }),
  }),
});

type StudyStatus = "joined" | "waitlist";

interface StudySignupFormProps {
  initialPlanningTool?: string;
  isFull?: boolean;
  onStatusChange?: (status: StudyStatus) => void;
}

const StudySignupForm = ({
  initialPlanningTool,
  isFull = false,
  onStatusChange,
}: StudySignupFormProps) => {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [householdSize, setHouseholdSize] = useState<string>("");
  const [heardAbout, setHeardAbout] = useState("");
  const [currentPlanningTool, setCurrentPlanningTool] = useState<string>(
    initialPlanningTool && PLANNING_TOOLS.includes(initialPlanningTool) ? initialPlanningTool : ""
  );
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [resultStatus, setResultStatus] = useState<StudyStatus | null>(null);

  useEffect(() => {
    if (initialPlanningTool && PLANNING_TOOLS.includes(initialPlanningTool)) {
      setCurrentPlanningTool((prev) => prev || initialPlanningTool);
    }
  }, [initialPlanningTool]);

  const [honeypot, setHoneypot] = useState("");
  const mountedAt = useRef<number>(Date.now());

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (honeypot.trim() !== "") {
      setResultStatus(isFull ? "waitlist" : "joined");
      return;
    }

    if (Date.now() - mountedAt.current < MIN_FILL_MS) {
      toast.error("That was a little too fast — please try again.");
      return;
    }

    const last = Number(localStorage.getItem(COOLDOWN_KEY) || 0);
    if (last && Date.now() - last < COOLDOWN_MS) {
      const secs = Math.ceil((COOLDOWN_MS - (Date.now() - last)) / 1000);
      toast.error(`Please wait ${secs}s before submitting again.`);
      return;
    }

    const result = signupSchema.safeParse({
      name,
      email,
      householdSize,
      currentPlanningTool,
      consent,
    });
    if (!result.success) {
      toast.error(result.error.issues[0]?.message ?? "Please check the form");
      return;
    }

    setSubmitting(true);
    const { data, error } = await supabase.functions.invoke("submit-study-signup", {
      body: {
        name: result.data.name || null,
        email: result.data.email,
        household_type: householdSize || null,
        current_planning_tool: currentPlanningTool || null,
        consent,
        website: honeypot,
        ...signupAttribution(),
        heard_about: heardAbout || null,
      },
    });
    setSubmitting(false);

    const response = data as { error?: string; status?: StudyStatus } | null;
    if (error || response?.error || !response?.status) {
      if (response?.error === "rate_limited") {
        toast.error("This email was used recently. Please try again later.");
      } else {
        toast.error("Something went wrong. Please try again.");
      }
      return;
    }

    const status = response.status;
    localStorage.setItem(COOLDOWN_KEY, String(Date.now()));
    if (status === "joined") {
      sessionStorage.setItem(STUDY_SIGNUP_EMAIL_KEY, result.data.email);
      sessionStorage.setItem(STUDY_MODE_KEY, "1");
      toast.success("Your study spot is saved. Create your account next.");
    } else {
      toast.success(`You're on the list. We'll email you on ${PUBLIC_LAUNCH_DATE}.`);
    }
    onStatusChange?.(status);
    setResultStatus(status);
  };

  if (resultStatus === "joined") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl border border-border/60 bg-card p-6 text-center shadow-sm sm:p-8"
      >
        <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
        <h3 className="mt-4 font-sans text-xl font-bold tracking-tight text-foreground">
          You're in. Now create your account.
        </h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Use the same email so we can link your study spot.
        </p>
        <Button size="lg" className="mt-6 h-12 w-full rounded-full" asChild>
          <Link to="/signup?study=1">
            Create my account <ArrowRight className="ml-2 h-4 w-4" />
          </Link>
        </Button>
      </motion.div>
    );
  }

  if (resultStatus === "waitlist") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-3xl border border-border/60 bg-card p-6 text-center shadow-sm sm:p-8"
      >
        <CheckCircle2 className="mx-auto h-10 w-10 text-primary" />
        <h3 className="mt-4 font-sans text-xl font-bold tracking-tight text-foreground">
          You're on the list. We'll email you on {PUBLIC_LAUNCH_DATE}.
        </h3>
      </motion.div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="relative rounded-3xl border border-border/60 bg-card p-5 text-left shadow-sm sm:p-7 md:p-8"
    >
      <div className="absolute left-[-9999px] top-auto h-0 w-0 overflow-hidden" aria-hidden="true">
        <label htmlFor="rwp-website">Leave this field empty</label>
        <input
          id="rwp-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      <div className="space-y-6">
        {isFull && (
          <p className="rounded-2xl bg-secondary/60 p-4 text-sm leading-relaxed text-foreground">
            The founding group is full. Leave your email and we'll tell you the moment we open on {PUBLIC_LAUNCH_DATE}.
          </p>
        )}

        <div className="space-y-2">
          <Label htmlFor="study-name" className="text-sm font-semibold text-foreground">
            Your name
          </Label>
          <Input
            id="study-name"
            type="text"
            autoComplete="name"
            placeholder="Alex Rivera"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            className="h-12 rounded-xl bg-muted/50"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="study-email" className="text-sm font-semibold text-foreground">
            Email
          </Label>
          <Input
            id="study-email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@home.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={255}
            required
            className="h-12 rounded-xl bg-muted/50"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="study-household" className="text-sm font-semibold text-foreground">
            Household size
          </Label>
          <Select value={householdSize} onValueChange={setHouseholdSize}>
            <SelectTrigger id="study-household" className="h-12 rounded-xl bg-muted/50">
              <SelectValue placeholder="Select..." />
            </SelectTrigger>
            <SelectContent>
              {HOUSEHOLD_SIZES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="study-heard-about" className="text-sm font-semibold text-foreground">
            How did you hear about us? <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Select value={heardAbout} onValueChange={setHeardAbout}>
            <SelectTrigger id="study-heard-about" className="h-12 rounded-xl bg-muted/50">
              <SelectValue placeholder="Select..." />
            </SelectTrigger>
            <SelectContent>
              {HEARD_ABOUT_OPTIONS.map((option) => <SelectItem key={option} value={option}>{option}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="study-planning-tool" className="text-sm font-semibold text-foreground">
            What do you use for dinner planning today?{" "}
            <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Select value={currentPlanningTool} onValueChange={setCurrentPlanningTool}>
            <SelectTrigger id="study-planning-tool" className="h-12 rounded-xl bg-muted/50">
              <SelectValue placeholder="Select..." />
            </SelectTrigger>
            <SelectContent>
              {PLANNING_TOOLS.map((tool) => (
                <SelectItem key={tool} value={tool}>
                  {tool}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-start gap-3 pt-1">
          <Checkbox
            id="study-consent"
            checked={consent}
            onCheckedChange={(checked) => setConsent(checked === true)}
            className="mt-0.5"
          />
          <Label
            htmlFor="study-consent"
            className="cursor-pointer text-sm font-normal leading-relaxed text-muted-foreground"
          >
            I agree to take part in The Real Week Project and for Family Food OS to use my answers
            and check-ins to improve the product. See our{" "}
            <Link to="/privacy" className="text-primary underline underline-offset-2">
              Privacy Policy
            </Link>
            .
          </Label>
        </div>

        <Button
          type="submit"
          size="lg"
          disabled={submitting || !consent}
          className="h-14 w-full rounded-full bg-primary text-base font-semibold text-primary-foreground shadow-md hover:bg-primary/90"
        >
          {submitting ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Joining…
            </>
          ) : (
            <>
              {isFull ? "Join the waitlist" : "Join the study"}
              <ArrowRight className="ml-2 h-4 w-4" />
            </>
          )}
        </Button>

        <p className="text-center text-sm text-muted-foreground">
          No spam. No selling your data. Just your dinner report.
        </p>
      </div>
    </form>
  );
};

export default StudySignupForm;
