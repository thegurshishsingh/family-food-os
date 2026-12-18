/// <reference types="npm:@types/react@18.3.1" />
import * as React from "npm:react@18.3.1";
import { Body, Button, Container, Head, Html, Link, Preview, Text } from "npm:@react-email/components@0.0.22";
import type { TemplateEntry } from "./registry.ts";

interface TrialEmailProps {
  planName: string;
  trialEndDate: string;
  priceAfterTrial: string;
  manageUrl: string;
}

const TrialStartedEmail = ({ planName, trialEndDate, priceAfterTrial, manageUrl }: TrialEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Your 14-day Family Food OS trial has started.</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={heading}>Your 14-day free trial has started</Text>
        <Text style={text}>You chose <strong>{planName}</strong>. Your card will not be charged during the trial.</Text>
        <Text style={text}>Your trial ends on <strong>{trialEndDate}</strong>. After that, your subscription costs <strong>{priceAfterTrial} plus tax</strong> unless you cancel first.</Text>
        <Text style={text}>You can cancel or change your plan any time before then from Manage billing.</Text>
        <Button href={manageUrl} style={button}>Manage billing</Button>
      </Container>
    </Body>
  </Html>
);

const TrialReminderEmail = ({ planName, trialEndDate, priceAfterTrial, manageUrl }: TrialEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>Your first Family Food OS charge is three days away.</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={heading}>Your first charge is three days away</Text>
        <Text style={text}>Your {planName} trial ends on <strong>{trialEndDate}</strong>. Unless you cancel before then, your card will be charged <strong>{priceAfterTrial} plus tax</strong>.</Text>
        <Text style={text}>To cancel, change plans, or update your card, open Manage billing.</Text>
        <Button href={manageUrl} style={button}>Manage billing</Button>
      </Container>
    </Body>
  </Html>
);

const PaymentFailedEmail = ({ manageUrl }: { manageUrl: string }) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>We could not process your Family Food OS payment.</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={heading}>Your payment needs attention</Text>
        <Text style={text}>We could not process your latest Family Food OS payment. Update your card or payment details in Manage billing to keep your family’s planning access.</Text>
        <Button href={manageUrl} style={button}>Fix payment</Button>
        <Text style={small}>If the button does not work, open <Link href={manageUrl} style={link}>your billing settings</Link>.</Text>
      </Container>
    </Body>
  </Html>
);

interface CancelledEmailProps {
  kind?: "trial" | "paid";
  endDate?: string;
  manageUrl?: string;
}

const CancelledEmail = ({ kind = "paid", endDate = "the end of your current period", manageUrl = "https://www.familyfoodos.com/settings#billing" }: CancelledEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>{kind === "trial" ? "Your trial is cancelled and you won't be charged." : "Your plan is cancelled and you won't be charged again."}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Text style={heading}>{kind === "trial" ? "Your trial is cancelled" : "Your plan is cancelled"}</Text>
        {kind === "trial" ? (
          <Text style={text}>Your trial is cancelled and you won't be charged. You can keep planning until <strong>{endDate}</strong>.</Text>
        ) : (
          <Text style={text}>Your plan ends on <strong>{endDate}</strong> and you won't be charged again. You can keep planning until then.</Text>
        )}
        <Button href={manageUrl} style={button}>Changed your mind?</Button>
      </Container>
    </Body>
  </Html>
);

export const cancelledTemplate = {
  component: CancelledEmail,
  subject: (data: Record<string, any>) =>
    data?.kind === "trial" ? "Your Family Food OS trial is cancelled" : "Your Family Food OS plan is cancelled",
  displayName: "Subscription cancelled",
  previewData: {
    kind: "trial",
    endDate: "December 29, 2026",
    manageUrl: "https://www.familyfoodos.com/settings#billing",
  },
} satisfies TemplateEntry;

export const trialStartedTemplate = {
  component: TrialStartedEmail,
  subject: "Your Family Food OS trial has started",
  displayName: "Trial started",
  previewData: {
    planName: "Founding family monthly",
    trialEndDate: "December 30, 2026",
    priceAfterTrial: "$4.99/month",
    manageUrl: "https://www.familyfoodos.com/settings#billing",
  },
} satisfies TemplateEntry;

export const trialReminderTemplate = {
  component: TrialReminderEmail,
  subject: "Your Family Food OS trial ends in 3 days",
  displayName: "Trial reminder",
  previewData: trialStartedTemplate.previewData,
} satisfies TemplateEntry;

export const paymentFailedTemplate = {
  component: PaymentFailedEmail,
  subject: "Action needed: your Family Food OS payment failed",
  displayName: "Payment failed",
  previewData: { manageUrl: "https://www.familyfoodos.com/settings#billing" },
} satisfies TemplateEntry;

const main = { backgroundColor: "#ffffff", fontFamily: '"DM Sans", Arial, sans-serif' };
const container = { padding: "32px 24px", maxWidth: "560px", margin: "0 auto" };
const heading = { fontFamily: '"Fraunces", Georgia, serif', fontSize: "24px", color: "#1f1f1c", lineHeight: "1.3" };
const text = { fontSize: "15px", color: "#5b5b54", lineHeight: "1.6" };
const small = { fontSize: "13px", color: "#5b5b54", lineHeight: "1.6", marginTop: "20px" };
const button = { backgroundColor: "#477359", color: "#ffffff", fontSize: "14px", fontWeight: "600", textDecoration: "none", borderRadius: "10px", padding: "12px 20px" };
const link = { color: "#477359", textDecoration: "underline" };
