import { giftPackageByMonths } from "@/lib/gifts";
import Logo from "@/components/Logo";

interface GiftTicketProps {
  toName: string;
  fromName: string;
  message?: string;
  closing?: string;
  months: number;
  sealTop: string;
  sealBottom: string;
  code?: string;
  /** Colour of the page behind the ticket, for the two punched notches on the tear line. */
  notch?: string;
}

const serif = "Fraunces, serif";

/** The gift card as a paper ticket: gold seal, tear line, gift code on one line. */
export function GiftTicket({ toName, fromName, message = "", closing = "Merry Christmas,", months, sealTop, sealBottom, code = "FFOS-K7PM-Q2XR", notch = "#F4EFE5" }: GiftTicketProps) {
  const title = giftPackageByMonths(months)?.title ?? `${months} months of easier dinners.`;
  return (
    <div
      className="ffos-ticket relative w-full max-w-[480px] rounded-[18px] text-[#1E2A23]"
      style={{
        backgroundColor: "#FBF7EE",
        backgroundImage: "radial-gradient(rgba(120,100,60,.07) 1px, transparent 1.2px), radial-gradient(rgba(120,100,60,.05) 1px, transparent 1.2px)",
        backgroundSize: "7px 7px, 11px 11px",
        backgroundPosition: "0 0, 3px 5px",
        boxShadow: "0 1px 0 rgba(255,255,255,.6) inset, 0 22px 44px -26px rgba(16,32,24,.55), 0 2px 6px rgba(16,32,24,.08)",
      }}
    >
      <div className="relative flex items-center gap-2.5 overflow-hidden rounded-t-[18px] bg-[#223A2D] px-[22px] py-[15px] text-[#F5EFE2]">
        <div aria-hidden="true" className="absolute inset-0 opacity-10" style={{ backgroundImage: "repeating-linear-gradient(135deg, #C8A96A 0 1px, transparent 1px 14px)" }} />
        <Logo size="sm" showText={false} className="relative shrink-0" />
        <span className="relative flex-1 text-base font-semibold" style={{ fontFamily: serif }}>Family Food OS</span>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="relative h-5 w-5" fill="none" stroke="#C8A96A" strokeWidth="1.4" strokeLinecap="round"><path d="M12 21V4" /><path d="M12 8l-4-3M12 8l4-3M12 12.5l-5-3.5M12 12.5l5-3.5M12 17l-6-4M12 17l6-4" /></svg>
      </div>
      <div
        aria-hidden="true"
        className="absolute right-[18px] top-9 flex h-[74px] w-[74px] -rotate-[8deg] flex-col items-center justify-center rounded-full text-center"
        style={{
          background: "radial-gradient(circle at 35% 30%, #E2CB98, #C8A96A 55%, #A9884A)",
          boxShadow: "inset 0 0 0 3px rgba(255,248,230,.35), inset 0 -3px 6px rgba(90,64,20,.35), 0 6px 14px -6px rgba(60,40,10,.55)",
        }}
      >
        <span className="text-[9px] font-bold leading-[1.1] text-[#3E2B0C]">{sealTop}</span>
        <span className="mt-0.5 px-1 text-[13px] font-semibold leading-[1.05] text-[#2F200A]" style={{ fontFamily: serif }}>{sealBottom}</span>
      </div>
      <div className="px-7 pb-[22px] pt-[26px]">
        <p className="m-0 pr-[76px] text-[40px] font-semibold leading-[1.05] tracking-[-0.015em] [overflow-wrap:anywhere]" style={{ fontFamily: serif }}>For {toName || "them"},</p>
        <p className="mt-2 text-[22px] font-medium leading-[1.2] text-[#2F4F3E]" style={{ fontFamily: serif }}>{title}</p>
        {message.trim() && (
          <p className="mt-4 whitespace-pre-line text-lg italic leading-normal text-[#2B2B2B] [overflow-wrap:anywhere]" style={{ fontFamily: serif }}>{message}</p>
        )}
        <p className="mt-3.5 text-[17px] italic leading-[1.4] text-[#4A4E48]" style={{ fontFamily: serif }}>
          {closing}<br /><span className="font-semibold not-italic text-[#1E2A23]">{fromName}</span>
        </p>
      </div>
      <div className="relative mx-4 h-0 border-t-[1.5px] border-dashed border-[#D6CCB6]">
        <span aria-hidden="true" className="absolute -left-7 -top-3 h-[22px] w-[22px] rounded-full" style={{ background: notch }} />
        <span aria-hidden="true" className="absolute -right-7 -top-3 h-[22px] w-[22px] rounded-full" style={{ background: notch }} />
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-7 pb-4 pt-3.5 text-[13px] text-[#5A5E57]">
        <span className="whitespace-nowrap">Gift code <b className="ml-1.5 text-[15px] tracking-[.1em] text-[#1E2A23] [font-variant-numeric:tabular-nums]">{code}</b></span>
        <span className="whitespace-nowrap">familyfoodos.com/redeem</span>
      </div>
    </div>
  );
}
