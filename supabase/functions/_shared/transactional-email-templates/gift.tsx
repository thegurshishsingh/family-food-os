/// <reference types="npm:@types/react@18.3.1" />
import * as React from "npm:react@18.3.1";
import { Body, Button, Container, Head, Html, Link, Preview, Section, Text } from "npm:@react-email/components@0.0.22";
import type { TemplateEntry } from "./registry.ts";

interface GiftCardProps {
  fromName?: string;
  toName?: string;
  recipientEmail?: string;
  months?: number;
  message?: string;
  code?: string;
  redeemUrl?: string;
  arrival?: string;
}

const WORDS: Record<number, string> = { 3: "three months", 6: "six months", 12: "a full year" };
const span = (months = 6) => WORDS[months] ?? `${months} months`;

const Card = ({ fromName = "Someone who loves you", toName = "there", months = 6, message = "" }: GiftCardProps) => (
  <Section style={moss}>
    <Text style={wordmark}>Family Food OS</Text>
    <Text style={hi}>Hi {toName},</Text>
    <Text style={headline}>{fromName} gave you {span(months)} of easier dinners.</Text>
    <Section style={note}>
      {message ? (
        <>
          <Text style={noteLabel}>Their note</Text>
          <Text style={noteText}>{message}</Text>
        </>
      ) : null}
      <Text style={noteFrom}>From <strong>{fromName}</strong></Text>
    </Section>
  </Section>
);

const StartGift = ({ months = 6, code = "", redeemUrl = "https://www.familyfoodos.com/redeem" }: GiftCardProps) => (
  <>
    <Section style={center}>
      <Button href={redeemUrl} style={button}>Start your gift</Button>
      <Text style={strong}>No card needed. Nothing renews.</Text>
      <Text style={muted}>Your {months} months start when you tap the button, not before.</Text>
    </Section>
    <Section style={box}>
      <Text style={boxTitle}>What you get</Text>
      <Text style={li}>• A weekly dinner plan built around your real schedule</Text>
      <Text style={li}>• Swap a night and the grocery list updates</Text>
      <Text style={li}>• Cook, leftover, takeout and eat-out nights in one plan</Text>
    </Section>
    <Text style={codeLine}>Your gift code: <strong style={codeStyle}>{code}</strong><br />Enter it at familyfoodos.com/redeem if the button doesn't work.</Text>
  </>
);

const Help = () => (
  <Text style={help}>Questions? Reply to this email or write to <Link href="mailto:hello@familyfoodos.com" style={link}>hello@familyfoodos.com</Link>.</Text>
);

const RecipientEmail = (props: GiftCardProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`${props.fromName ?? "Someone"} gave you ${span(props.months)} of easier dinners. No card needed.`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Card {...props} />
        <StartGift {...props} />
        <Help />
      </Container>
    </Body>
  </Html>
);

const BuyerEmail = (props: GiftCardProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Your gift for ${props.toName ?? "them"} is paid and scheduled.`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={title}>Your gift is on its way</Text>
        <Text style={text}>You gave <strong>{props.toName ?? "them"}</strong> {props.months ?? 6} months of Family Food OS. Thank you.</Text>
        <Text style={text}>We'll email the card to <strong>{props.recipientEmail ?? "them"}</strong> {props.arrival ?? "within a few minutes"}.</Text>
        <Text style={text}>Below is a copy of the card with the same link and gift code. Forward this email or print it if you'd rather hand it over yourself.</Text>
        <Card {...props} />
        <StartGift {...props} />
        <Text style={muted}>You paid once. Nothing renews, and they never need a card.</Text>
        <Help />
      </Container>
    </Body>
  </Html>
);

interface EndingProps { fromName?: string; endDate?: string; manageUrl?: string }
const EndingEmail = ({ fromName = "your gift giver", endDate = "soon", manageUrl = "https://www.familyfoodos.com/settings#billing" }: EndingProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{`Your gift from ${fromName} ends on ${endDate}. You won't be charged.`}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={title}>Your gift from {fromName} ends on {endDate}</Text>
        <Text style={text}>If you'd like to keep your weekly dinner plan going, you can choose a plan of your own in Settings &gt; Billing.</Text>
        <Section style={center}><Button href={manageUrl} style={button}>Keep my plan</Button></Section>
        <Text style={text}>If you do nothing, your access just ends. You won't be charged.</Text>
        <Help />
      </Container>
    </Body>
  </Html>
);

const preview = {
  fromName: "Mom and Dad",
  toName: "Priya",
  recipientEmail: "priya@example.com",
  months: 6,
  message: "We may not be there to make dinner every night, but we can still make your evenings a little easier.",
  code: "FFOS-K7PM-Q2XR",
  redeemUrl: "https://www.familyfoodos.com/redeem?code=FFOS-K7PM-Q2XR",
  arrival: "on December 25, 2026 at 8:00 AM Central Time",
};

export const giftRecipientTemplate = {
  component: RecipientEmail,
  subject: (data: Record<string, any>) => `${data?.fromName ?? "Someone"} sent you ${data?.months ?? 6} months of easier dinners`,
  displayName: "Gift card (recipient)",
  previewData: preview,
} satisfies TemplateEntry;

export const giftBuyerTemplate = {
  component: BuyerEmail,
  subject: (data: Record<string, any>) => `Your gift for ${data?.toName ?? "them"} is confirmed`,
  displayName: "Gift confirmation (buyer)",
  previewData: preview,
} satisfies TemplateEntry;

export const giftEndingTemplate = {
  component: EndingEmail,
  subject: (data: Record<string, any>) => `Your gift from ${data?.fromName ?? "your gift giver"} ends on ${data?.endDate ?? "soon"}`,
  displayName: "Gift ending reminder",
  previewData: { fromName: "Mom and Dad", endDate: "June 25, 2027", manageUrl: "https://www.familyfoodos.com/settings#billing" },
} satisfies TemplateEntry;

const serif = '"Fraunces", Georgia, serif';
const main = { backgroundColor: "#ffffff", fontFamily: '"DM Sans", Arial, sans-serif', color: "#1f1f1f" };
const container = { padding: "28px 24px", maxWidth: "600px", margin: "0 auto", backgroundColor: "#F4EFE5" };
const moss = { backgroundColor: "#2F4F3E", borderRadius: "22px", padding: "30px 20px 20px" };
const wordmark = { margin: "0 12px", fontFamily: serif, fontWeight: 600, fontSize: "18px", color: "#FBF7EE" };
const hi = { margin: "26px 12px 0", fontFamily: serif, fontStyle: "italic", fontSize: "20px", color: "#E9E4D8" };
const headline = { margin: "6px 12px 26px", fontFamily: serif, fontWeight: 600, fontSize: "34px", lineHeight: "1.1", color: "#FBF7EE" };
const note = { backgroundColor: "#FBF7EE", borderRadius: "18px", padding: "20px 24px" };
const noteLabel = { margin: "0", fontSize: "13px", fontWeight: 600, color: "#60635E" };
const noteText = { margin: "6px 0 0", fontFamily: serif, fontSize: "21px", lineHeight: "1.4", color: "#1f1f1f", whiteSpace: "pre-line" as const };
const noteFrom = { margin: "10px 0 0", fontSize: "15px", color: "#1f1f1f" };
const center = { textAlign: "center" as const, marginTop: "26px" };
const button = { backgroundColor: "#2F4F3E", color: "#ffffff", borderRadius: "12px", padding: "18px 40px", fontSize: "18px", fontWeight: 600, textDecoration: "none" };
const strong = { margin: "14px 0 0", fontSize: "15px", fontWeight: 600 };
const muted = { margin: "6px 0 0", fontSize: "14px", color: "#60635E", textAlign: "center" as const };
const box = { marginTop: "26px", backgroundColor: "#ffffff", border: "1px solid #DFDAD0", borderRadius: "18px", padding: "20px 24px" };
const boxTitle = { margin: "0 0 6px", fontFamily: serif, fontWeight: 600, fontSize: "19px" };
const li = { margin: "4px 0 0", fontSize: "15px", lineHeight: "1.45" };
const codeLine = { margin: "22px 0 0", textAlign: "center" as const, fontSize: "14px", lineHeight: "1.6", color: "#60635E" };
const codeStyle = { letterSpacing: ".08em", color: "#1f1f1f" };
const help = { margin: "18px 0 0", textAlign: "center" as const, fontSize: "13px", color: "#60635E" };
const link = { color: "#2F4F3E" };
const title = { margin: "0 0 12px", fontFamily: serif, fontWeight: 600, fontSize: "28px", lineHeight: "1.2", color: "#1E2A23" };
const text = { margin: "0 0 12px", fontSize: "15px", lineHeight: "1.6", color: "#3B3F3A" };
