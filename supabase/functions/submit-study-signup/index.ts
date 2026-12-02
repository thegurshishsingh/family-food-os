import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sendTemplateEmail } from "../_shared/transactional-email-templates/send-email.ts";
import { STUDY_ADMIN_NOTIFICATION_EMAIL } from "../_shared/transactional-email-templates/study-signup-admin-alert.tsx";
import { validateStudyAttribution } from "../_shared/study-attribution.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type EmailLogStatus = "sent" | "suppressed" | "failed";

async function writeEmailLog(
  supabase: any,
  entry: {
    templateName: string;
    recipientEmail: string;
    status: EmailLogStatus;
    errorMessage?: string;
  },
) {
  const { error } = await supabase.from("email_send_log").insert({
    message_id: null,
    template_name: entry.templateName,
    recipient_email: entry.recipientEmail,
    status: entry.status,
    error_message: entry.errorMessage?.slice(0, 1000) ?? null,
  });

  if (error) {
    console.error("[submit-study-signup] email log write failed:", {
      code: error.code,
      message: error.message,
      templateName: entry.templateName,
      status: entry.status,
    });
  }
}

async function sendStudyEmail(
  supabase: any,
  entry: {
    templateName: "study-signup-confirmation" | "study-waitlist-confirmation" | "study-signup-admin-alert";
    recipientEmail: string;
    idempotencyKey: string;
    templateData: Record<string, unknown>;
    replyTo?: string;
  },
) {
  try {
    const result = await sendTemplateEmail(
      entry.templateName,
      entry.recipientEmail,
      {
        templateData: entry.templateData,
        idempotencyKey: entry.idempotencyKey,
        replyTo: entry.replyTo,
      },
    );

    await writeEmailLog(supabase, {
      templateName: entry.templateName,
      recipientEmail: entry.recipientEmail,
      status: result.sent ? "sent" : "suppressed",
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[submit-study-signup] ${entry.templateName} send failed:`, message);
    await writeEmailLog(supabase, {
      templateName: entry.templateName,
      recipientEmail: entry.recipientEmail,
      status: "failed",
      errorMessage: message,
    });
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return new Response(JSON.stringify({ error: "Invalid request" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const {
      name,
      email,
      household_type,
      current_planning_tool,
      consent,
      website,
    } = body as Record<string, unknown>;

    // Honeypot: bots fill the hidden "website" field. Pretend success silently.
    if (typeof website === "string" && website.trim() !== "") {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Consent is required.
    if (consent !== true) {
      return new Response(
        JSON.stringify({ error: "Consent is required" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Validate email server-side.
    const normalizedEmail =
      typeof email === "string" ? email.trim().toLowerCase() : "";
    if (
      normalizedEmail.length < 4 ||
      normalizedEmail.length > 255 ||
      !EMAIL_RE.test(normalizedEmail)
    ) {
      return new Response(
        JSON.stringify({ error: "Please enter a valid email" }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    // Validate optional name.
    let cleanName: string | null = null;
    if (typeof name === "string" && name.trim() !== "") {
      if (name.trim().length > 120) {
        return new Response(
          JSON.stringify({ error: "Name must be under 120 characters" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      cleanName = name.trim();
    }

    // Validate optional household type against the known list.
    let cleanHousehold: string | null = null;
    if (typeof household_type === "string" && household_type.trim() !== "") {
      if (!HOUSEHOLD_SIZES.includes(household_type.trim())) {
        return new Response(
          JSON.stringify({ error: "Invalid household size" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      cleanHousehold = household_type.trim();
    }

    // Validate optional current planning tool against the known list.
    let cleanPlanningTool: string | null = null;
    if (
      typeof current_planning_tool === "string" &&
      current_planning_tool.trim() !== ""
    ) {
      if (!PLANNING_TOOLS.includes(current_planning_tool.trim())) {
        return new Response(
          JSON.stringify({ error: "Invalid planning tool selection" }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      cleanPlanningTool = current_planning_tool.trim();
    }

    let attribution: Record<string, string | null>;
    try {
      attribution = validateStudyAttribution(body);
    } catch (error) {
      return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Invalid source" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
    );

    const { data: inserted, error } = await supabase
      .from("study_signups")
      .insert({
        name: cleanName,
        email: normalizedEmail,
        household_type: cleanHousehold,
        current_planning_tool: cleanPlanningTool,
        consent: true,
        ...attribution,
      })
      .select("id, created_at, status")
      .single();

    if (error) {
      // The DB throttle trigger raises a check_violation when the same email
      // was used within the last hour.
      if (
        error.message?.includes("rate_limited") ||
        error.code === "23514"
      ) {
        return new Response(
          JSON.stringify({ error: "rate_limited" }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          },
        );
      }
      console.error("study signup insert failed:", error.message);
      return new Response(
        JSON.stringify({ error: "Something went wrong" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        },
      );
    }

    const status = inserted?.status === "waitlist" ? "waitlist" : "joined";

    // Link an existing account by normalized email. New accounts are linked by
    // the auth-user trigger, including Google and Apple sign-in.
    if (status === "joined") {
      const { error: linkError } = await supabase.rpc(
        "link_existing_study_signup",
        { p_email: normalizedEmail },
      );
      if (linkError) {
        console.error("study account link failed:", linkError.message);
      }
    }

    // Send both emails without allowing an email failure to fail the signup.
    const signedUpAt = inserted?.created_at
      ? new Date(inserted.created_at).toUTCString()
      : new Date().toUTCString();
    const signupId = inserted?.id ?? crypto.randomUUID();

    const emailJobs = await Promise.allSettled([
      sendStudyEmail(supabase, {
        templateName: status === "waitlist"
          ? "study-waitlist-confirmation"
          : "study-signup-confirmation",
        recipientEmail: normalizedEmail,
        idempotencyKey: `study-confirm-${signupId}`,
        templateData: { name: cleanName },
        replyTo: "hello@familyfoodos.com",
      }),
      sendStudyEmail(supabase, {
        templateName: "study-signup-admin-alert",
        recipientEmail: STUDY_ADMIN_NOTIFICATION_EMAIL,
        idempotencyKey: `study-admin-${signupId}`,
        templateData: {
          name: cleanName,
          email: normalizedEmail,
          householdType: cleanHousehold,
          currentPlanningTool: cleanPlanningTool,
          signedUpAt,
          status,
          utmSource: attribution.utm_source,
          utmContent: attribution.utm_content,
          heardAbout: attribution.heard_about,
        },
      }),
    ]);

    emailJobs.forEach((result, idx) => {
      if (result.status === "rejected") {
        const label = idx === 0 ? "study-signup-confirmation" : "study-signup-admin-alert";
        console.error(`[submit-study-signup] ${label} unexpected failure:`, result.reason);
      }
    });

    return new Response(JSON.stringify({ ok: true, status }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    console.error("study signup error:", err);
    return new Response(JSON.stringify({ error: "Something went wrong" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
