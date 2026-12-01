/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import {
  Body,
  Button,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

interface WelcomeEmailProps {
  householdName?: string | null
}

const LOGO_URL = 'https://khotrjtyyrtyuvlzlzrd.supabase.co/storage/v1/object/public/email-assets/logo.jpg'

function formatGreeting(householdName?: string | null): string {
  const trimmed = householdName?.trim()
  if (!trimmed || trimmed.toLowerCase() === 'my family') {
    return 'Hi,'
  }
  if (/\bfamily$/i.test(trimmed)) {
    return `Hi ${trimmed},`
  }
  return `Hi ${trimmed} family,`
}

const WelcomeEmail = ({ householdName }: WelcomeEmailProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>You're all set. Here are four things that make your first week go well.</Preview>
    <Body style={main}>
      <Container style={container}>
        <Section style={logoSection}>
          <Img src={LOGO_URL} alt="Family Food OS" width="48" height="48" style={logo} />
        </Section>

        <Text style={greeting}>{formatGreeting(householdName)}</Text>

        <Text style={text}>
          You're all set. Family Food OS plans your week of dinners around how your family actually
          eats: cook nights, leftovers, takeout, and nights out. Here are four things that make the
          first week go well.
        </Text>

        <Section style={stepSection}>
          <Text style={stepText}>
            <strong>1. Make your first plan.</strong> Open your week and tap to generate it. It
            takes about a minute.
          </Text>
          <Button href="https://www.familyfoodos.com/planner" style={button}>
            Open my week
          </Button>
        </Section>

        <Section style={stepSection}>
          <Text style={stepTextTight}>
            <strong>2. Put it on your home screen.</strong> It opens like an app, with no app store
            needed.
          </Text>
          <Text style={subText}>
            <strong>iPhone:</strong> open familyfoodos.com in Safari, tap the Share icon, scroll
            and tap "Add to Home Screen", then tap Add.
          </Text>
          <Text style={subText}>
            <strong>Android:</strong> open familyfoodos.com in Chrome, tap the three-dot menu, tap
            "Add to Home screen", then tap Add.
          </Text>
          <Text style={subTextLast}>
            On iPhone, dinner reminders only work once it is on your home screen.
          </Text>
        </Section>

        <Section style={stepSection}>
          <Text style={stepTextLast}>
            <strong>3. Check in after dinner.</strong> One tap tells us what really happened
            (cooked, leftovers, takeout, skipped). That is how next week's plan gets better.
          </Text>
        </Section>

        <Section style={stepSection}>
          <Text style={stepTextLast}>
            <strong>4. Change anything.</strong> Swap a meal you don't want, move days around, and
            your grocery list updates to match.{' '}
            <Link href="https://www.familyfoodos.com/groceries" style={link}>
              See your grocery list
            </Link>
          </Text>
        </Section>

        <Text style={text}>
          Questions or something not working? Just reply to this email. It comes straight to us.
        </Text>

        <Hr style={hr} />

        <Text style={signature}>
          <strong>Mandeep and Isabelle</strong>
          <br />
          Family Food OS
        </Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: WelcomeEmail,
  subject: 'Welcome to Family Food OS: your first week starts here',
  displayName: 'Welcome',
  previewData: { householdName: 'Rivera' },
} satisfies TemplateEntry

const main = {
  backgroundColor: '#ffffff',
  fontFamily: '"DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
}
const container = { padding: '32px 24px', maxWidth: '560px', margin: '0 auto' }
const logoSection = { marginBottom: '20px' }
const logo = { borderRadius: '12px' }
const greeting = {
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '22px',
  fontWeight: '600' as const,
  color: '#1f1f1c',
  margin: '0 0 16px',
  lineHeight: '1.3',
}
const text = { fontSize: '15px', color: '#5b5b54', lineHeight: '1.6', margin: '0 0 18px' }
const stepSection = { margin: '0 0 18px' }
const stepText = { fontSize: '15px', color: '#5b5b54', lineHeight: '1.6', margin: '0 0 12px' }
const stepTextTight = { fontSize: '15px', color: '#5b5b54', lineHeight: '1.6', margin: '0 0 8px' }
const stepTextLast = { fontSize: '15px', color: '#5b5b54', lineHeight: '1.6', margin: '0' }
const subText = {
  fontSize: '14px',
  color: '#5b5b54',
  lineHeight: '1.6',
  margin: '0 0 6px',
  paddingLeft: '14px',
}
const subTextLast = {
  fontSize: '14px',
  color: '#5b5b54',
  lineHeight: '1.6',
  margin: '0',
  paddingLeft: '14px',
}
const button = {
  backgroundColor: '#477359',
  color: '#ffffff',
  fontSize: '14px',
  fontWeight: '600' as const,
  textDecoration: 'none',
  borderRadius: '10px',
  padding: '12px 20px',
  display: 'inline-block',
}
const link = { color: '#477359', textDecoration: 'underline', fontWeight: '600' as const }
const hr = { borderColor: '#e8e4dc', margin: '28px 0 20px' }
const signature = { fontSize: '15px', color: '#1f1f1c', lineHeight: '1.6', margin: '0' }