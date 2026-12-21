import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useToast } from "@/hooks/use-toast";
import { useDocumentHead } from "@/hooks/useDocumentHead";
import { getStripeEnvironment } from "@/lib/stripe";
import { GiftTicket } from "@/components/gift/GiftTicket";
import Logo from "@/components/Logo";
import { GIFT_NOT_REDEEMABLE_MESSAGE, normalizeGiftCode, pendingGiftCode } from "@/lib/gifts";

const serif = { fontFamily: "Fraunces, serif" };
const FOCUS = "focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-[#C8A96A]";
const PRIMARY = `flex h-14 w-full items-center justify-center rounded-xl bg-[#2F4F3E] text-[17px] font-semibold text-white no-underline disabled:opacity-60 ${FOCUS}`;

type GiftLookup = { redeemable: false } | { redeemable: true; fromName: string; recipientName: string; message: string; months: number };

const longDate = (value: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(new Date(value));

const Redeem = () => {
  useDocumentHead({
    title: "Redeem your Family Food OS gift",
    description: "Enter your gift code to start your prepaid months of Family Food OS. No card needed, and nothing renews.",
    canonical: "/redeem",
  });
  const [params, setParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const code = normalizeGiftCode(params.get("code"));
  const [typed, setTyped] = useState(params.get("code") ?? "");
  const [typedError, setTypedError] = useState<string | null>(null);
  const [redeeming, setRedeeming] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const lookup = useQuery({
    queryKey: ["gift-lookup", code],
    enabled: !!code,
    retry: 1,
    queryFn: async (): Promise<GiftLookup> => {
      const { data, error } = await supabase.functions.invoke("gift-lookup", {
        body: { code, environment: getStripeEnvironment() },
      });
      if (error) throw error;
      return data as GiftLookup;
    },
  });
  const gift = lookup.data?.redeemable ? lookup.data : null;
  const invalid = (!!params.get("code") && !code) || (lookup.isSuccess && !gift);

  const submitCode = (event: React.FormEvent) => {
    event.preventDefault();
    const next = normalizeGiftCode(typed);
    if (!next) {
      setTypedError("Gift codes look like FFOS-XXXX-XXXX. Check yours and try again.");
      return;
    }
    setTypedError(null);
    setProblem(null);
    setParams({ code: next });
  };

  const redeem = async () => {
    if (!code) return;
    setRedeeming(true);
    setProblem(null);
    const { data, error } = await supabase.functions.invoke("redeem-gift", {
      body: { code, environment: getStripeEnvironment() },
    });
    // A refusal comes back as an error whose response body carries the reason.
    const context = (error as { context?: Response } | null)?.context;
    const body = error ? await context?.json?.().catch(() => null) : data;
    setRedeeming(false);
    if (body?.status === "redeemed") {
      pendingGiftCode.clear();
      await queryClient.invalidateQueries({ queryKey: ["billing"] });
      toast({ title: `Your gift is active until ${longDate(body.accessEndsAt)}.` });
      navigate("/planner");
      return;
    }
    if (body?.error === "not_redeemable" || body?.error === "has_paid_plan") pendingGiftCode.clear();
    setProblem(body?.message ?? "We couldn't start your gift. Please try again.");
  };

  const keepCode = () => { if (code) pendingGiftCode.set(code); };

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#2F4F3E] px-4 py-5 text-[#1f1f1f]">
      <div aria-hidden="true" className="absolute -left-[40%] top-[40%] h-80 w-[440px] rounded-full bg-[#4A6E58]/75 blur-[60px]" />
      <div className="relative mx-auto max-w-[440px]">
        <Link to="/" aria-label="Family Food OS" className={`flex items-center justify-center gap-2.5 text-lg font-semibold text-[#FBF7EE] no-underline ${FOCUS}`} style={serif}>
          <Logo size="sm" showText={false} />Family Food OS
        </Link>

        {gift ? (
          <>
            <h1 className="mt-[18px] text-center text-[32px] font-semibold leading-[1.1] text-[#FBF7EE]" style={serif}>You've got a gift, {gift.recipientName}</h1>
            <div className="mt-[18px] flex justify-center">
              <GiftTicket toName={gift.recipientName} fromName={gift.fromName} message={gift.message} closing="With love," months={gift.months} sealTop="Gift" sealBottom={`from ${gift.fromName}`} code={code!} notch="#2F4F3E" />
            </div>
            <div className="mt-[22px] rounded-[22px] bg-[#FBF7EE] px-[18px] py-5">
              {authLoading ? (
                <p className="text-center text-sm text-[#60635E]">Loading…</p>
              ) : user ? (
                <>
                  <button type="button" onClick={redeem} disabled={redeeming} className={PRIMARY}>
                    {redeeming ? "Starting your gift…" : `Start my ${gift.months} months`}
                  </button>
                  <p className="mt-2 text-center text-sm leading-[1.45] text-[#60635E]">Your {gift.months} months start today. No card, and nothing renews.</p>
                </>
              ) : (
                <>
                  <Link to="/signup" onClick={keepCode} className={PRIMARY}>Create my account</Link>
                  <Link to={`/login?next=${encodeURIComponent(`/redeem?code=${code}`)}`} onClick={keepCode} className={`mt-1.5 flex h-11 items-center justify-center text-base font-semibold text-[#2F4F3E] ${FOCUS}`}>I already have an account</Link>
                  <p className="mt-2 text-center text-sm leading-[1.45] text-[#60635E]">Your {gift.months} months start today. No card, and nothing renews.</p>
                </>
              )}
              {problem && <p role="alert" className="mt-3 text-center text-sm font-semibold text-[#8A2B1E]">{problem}</p>}
            </div>
          </>
        ) : (
          <>
            <h1 className="mt-[18px] text-center text-[32px] font-semibold leading-[1.1] text-[#FBF7EE]" style={serif}>Redeem your gift</h1>
            <form onSubmit={submitCode} className="mt-[22px] rounded-[22px] bg-[#FBF7EE] px-[18px] py-5" noValidate>
              <label className="flex flex-col gap-1.5 text-[15px] font-semibold">
                Your gift code
                <input
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  placeholder="FFOS-XXXX-XXXX"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={20}
                  className="h-[52px] rounded-[10px] border border-[#B9B09E] bg-white px-3.5 text-[17px] font-normal uppercase tracking-[.08em] focus:outline focus:outline-[3px] focus:outline-offset-1 focus:outline-[#C8A96A]"
                />
              </label>
              {(typedError || invalid || lookup.isError) && (
                <p role="alert" className="mt-2 text-sm font-semibold text-[#8A2B1E]">
                  {typedError ?? (lookup.isError ? "We couldn't check that code. Please try again." : GIFT_NOT_REDEEMABLE_MESSAGE)}
                </p>
              )}
              <button type="submit" disabled={lookup.isFetching} className={`${PRIMARY} mt-4`}>
                {lookup.isFetching ? "Checking…" : "Find my gift"}
              </button>
              <p className="mt-3 text-center text-sm leading-[1.45] text-[#60635E]">The code is in your gift email and on the printed card.</p>
            </form>
          </>
        )}
      </div>
    </main>
  );
};

export default Redeem;
