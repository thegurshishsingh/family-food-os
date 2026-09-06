import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  let releaseAI: (() => Promise<void>) | undefined;
  try {
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    // Require authenticated user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: claimsData, error: authError } = await userClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (authError || !claimsData?.claims) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { identity, lovedMeals, kidsInsights, rhythm, planCount, preferences, household } = await req.json();
    const allowance = await reserveAI(userClient, "recommendations");
    if (allowance instanceof Response) return allowance;
    releaseAI = allowance;

    // Sanitize all client-supplied strings before interpolating them into the
    // AI prompt. Strip newlines/control chars (used to inject fake
    // instructions) and cap length to prevent prompt-injection / prompt-stuffing.
    const clean = (v: unknown, max = 80): string => {
      if (v == null) return "";
      return String(v)
        .replace(/[\r\n\t]+/g, " ")
        .replace(/[^\p{L}\p{N}\s.,'&()/+-]/gu, "")
        .trim()
        .slice(0, max);
    };
    const cleanList = (v: unknown, maxItems = 20, maxLen = 60): string =>
      Array.isArray(v)
        ? v
            .slice(0, maxItems)
            .map((x) => clean(x, maxLen))
            .filter(Boolean)
            .join(", ")
        : "";
    const cleanNum = (v: unknown): string => {
      const n = Number(v);
      return Number.isFinite(n) ? String(n) : "unknown";
    };

    const month = new Date().toLocaleString("en-US", { month: "long" });
    const isNewUser = !planCount || planCount === 0;

    let prompt: string;

    if (isNewUser && preferences) {
      // New user flow — based on preferences + household info only
      prompt = `You are a warm, knowledgeable family meal planning assistant. A new family just joined and hasn't created any meal plans yet. Based on their preferences, generate 3-5 personalized, encouraging meal suggestions to get them started.

**Family Info:**
- Adults: ${cleanNum(household?.numAdults)}
- Children: ${cleanNum(household?.numChildren)}
- Child age bands: ${cleanList(household?.childAgeBands) || "none"}
- Cuisines they like: ${cleanList(preferences.cuisinesLiked) || "not specified"}
- Cuisines they dislike: ${cleanList(preferences.cuisinesDisliked) || "none"}
- Dietary preferences: ${cleanList(preferences.dietaryPreferences) || "none"}
- Allergies: ${cleanList(preferences.allergies) || "none"}
- Cooking time tolerance: ${clean(preferences.cookingTimeTolerance) || "not specified"}
- Health goal: ${clean(preferences.healthGoal) || "none"}
- Foods to avoid: ${cleanList(preferences.foodsToAvoid) || "none"}
- Current month: ${month}

**Guidelines:**
- Suggest easy, approachable meals perfect for a first week
- Include one seasonal suggestion for ${month}
- If they have children, factor in kid-friendly options
- Respect their dietary preferences and allergies
- Keep suggestions concise (1-2 sentences each)
- Use a warm, encouraging "welcome" tone
- Start each suggestion with a relevant emoji
- Focus on building confidence — these are their first meals with the app`;
    } else {
      // Returning user flow — based on behavioral data
      prompt = `You are a warm, knowledgeable family meal planning assistant. Based on the following household food data, generate 3-5 personalized, actionable meal recommendations. Each recommendation should feel like a helpful friend's suggestion — not algorithmic output.

**Household Data:**
- Plans generated: ${cleanNum(planCount)}
- Cook nights per week: ${cleanNum(identity?.avgCookPerWeek)}
- Favorite cuisine: ${clean(identity?.favCuisine) || "unknown"}
- Average prep time: ${identity?.avgPrep ? cleanNum(identity.avgPrep) + " minutes" : "unknown"}
- Most common cook day: ${clean(identity?.mostCookedDay) || "unknown"}
- Most loved meals: ${
        Array.isArray(lovedMeals)
          ? lovedMeals
              .slice(0, 20)
              .map((m: any) => `${clean(m?.name, 60)} (loved ${cleanNum(m?.count)} times)`)
              .filter((s) => s.trim().length > 0)
              .join(", ") || "none yet"
          : "none yet"
      }
- Kids insights: ${cleanList(kidsInsights, 20, 120) || "none yet"}
- Takeout day: ${clean(rhythm?.takeoutDay) || "no pattern"}
- Average cook nights: ${cleanNum(rhythm?.avgCook)}
- Current month: ${month}

**Guidelines:**
- Include one seasonal suggestion for ${month}
- If the family has loved meals, suggest variations or complementary dishes
- If kids have preferences, factor those in
- Keep suggestions concise (1-2 sentences each)
- Use a warm, encouraging tone
- Start each suggestion with a relevant emoji
- Do NOT repeat data back — give forward-looking advice`;
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      signal: AbortSignal.timeout(120_000),
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          {
            role: "system",
            content:
              "You are a family meal planning expert. Return only the recommendations as a JSON array of strings. No markdown, no code blocks, just a raw JSON array.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!response.ok) {
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limit exceeded. Please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "AI usage limit reached. Please add credits." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const errorText = await response.text();
      console.error("AI gateway error:", response.status, errorText);
      throw new Error("AI gateway error");
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content || "[]";

    let recommendations: string[];
    try {
      const cleaned = content.replace(/```(?:json)?\n?/g, "").trim();
      recommendations = JSON.parse(cleaned);
    } catch {
      recommendations = content
        .split("\n")
        .map((line: string) => line.trim())
        .filter((line: string) => line.length > 0 && !line.startsWith("[") && !line.startsWith("]"));
    }

    return new Response(JSON.stringify({ recommendations }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-recommendations error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } finally {
    await releaseAI?.();
  }
});

async function reserveAI(client: any, operation: string): Promise<Response | (() => Promise<void>)> {
  const headers = { ...corsHeaders, "Content-Type": "application/json" };
  try {
    const { data, error } = await client.rpc("ffos_acquire_ai", { p_operation: operation });
    if (error || !data) throw new Error("Quota unavailable");
    if (data.allowed !== true) {
      if (data.reason !== "busy" && data.reason !== "daily_limit") throw new Error("Invalid quota response");
      const seconds = Math.max(1, Math.min(86400, Math.ceil(Number(data.retry_after) || 60)));
      const message =
        data.reason === "busy"
          ? "An AI request is already running. Please wait and try again."
          : "You've reached today's free AI limit. Your saved plans are still available. Limits reset at midnight UTC.";
      return new Response(JSON.stringify({ error: message }), {
        status: 429,
        headers: { ...headers, "Retry-After": String(seconds) },
      });
    }
    if (typeof data.token !== "string" || !data.token) throw new Error("Invalid quota token");
    return async () => {
      try {
        const { error } = await client.rpc("ffos_release_ai", { p_token: data.token });
        if (error) console.warn("[ai-quota] Release failed; lease will expire.");
      } catch {
        console.warn("[ai-quota] Release failed; lease will expire.");
      }
    };
  } catch {
    return new Response(JSON.stringify({ error: "AI is temporarily unavailable. Please try again shortly." }), {
      status: 503,
      headers: { ...headers, "Retry-After": "60" },
    });
  }
}
