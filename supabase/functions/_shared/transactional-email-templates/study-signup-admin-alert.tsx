/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

// Single clearly named setting for the study admin notification recipient.
// Override with the STUDY_ADMIN_EMAIL environment secret if you want to change it without editing code.
export const STUDY_ADMIN_NOTIFICATION_EMAIL =
  Deno.env.get('STUDY_ADMIN_EMAIL') || 'mandeep@familyfoodos.com'

interface StudySignupAdminAlertProps {
  name?: string | null
  email?: string
  householdType?: string | null
  currentPlanningTool?: string | null
  signedUpAt?: string
  status?: 'joined' | 'waitlist'
  utmSource?: string | null
  utmContent?: string | null
  heardAbout?: string | null
}

const StudySignupAdminAlertEmail = ({
  name,
  email,
  householdType,
  currentPlanningTool,
  signedUpAt,
  status = 'joined',
  utmSource,
  utmContent,
  heardAbout,
}: StudySignupAdminAlertProps) => (
  <Html lang="en" dir="ltr">
    <Head />
    <Preview>New Real Week Project signup: {email || 'new household'}</Preview>
    <Body style={main}>
      <Container style={container}>
        <Heading style={h1}>{status === 'waitlist' ? 'New waitlist signup' : 'New study signup'}</Heading>
        <Text style={text}>
          A household just {status === 'waitlist' ? 'joined the waitlist for' : 'signed up for'}{' '}
          <strong>The Real Week Project</strong>.
        </Text>
        <Section style={card}>
          <Text style={row}>
            <strong>Name:</strong> {name || 'Not provided'}
          </Text>
          <Text style={row}>
            <strong>Email:</strong> {email || 'Not provided'}
          </Text>
          <Text style={row}>
            <strong>Household size:</strong> {householdType || 'Not provided'}
          </Text>
          <Text style={row}>
            <strong>Currently uses:</strong> {currentPlanningTool || 'Not provided'}
          </Text>
          <Text style={row}>
            <strong>Status:</strong> {status === 'waitlist' ? 'Waitlist' : 'Joined'}
          </Text>
          <Text style={lastRow}>
            <strong>Source:</strong> {utmSource || 'Not provided'}{utmContent ? ` / ${utmContent}` : ''}
          </Text>
          <Text style={row}>
            <strong>Heard about us:</strong> {heardAbout || 'Not provided'}
          </Text>
          <Text style={lastRow}>
            <strong>Signed up at:</strong> {signedUpAt || 'Just now'}
          </Text>
        </Section>
        <Hr style={hr} />
        <Text style={footer}>Family Food OS · The Real Week Project</Text>
      </Container>
    </Body>
  </Html>
)

export const template = {
  component: StudySignupAdminAlertEmail,
  subject: (data: Record<string, any>) =>
    `${data?.status === 'waitlist' ? 'New waitlist signup' : 'New study signup'}: ${data?.name || data?.email || 'New household'}`,
  displayName: 'Study signup admin alert',
  to: STUDY_ADMIN_NOTIFICATION_EMAIL,
  previewData: {
    name: 'Alex Rivera',
    email: 'alex@example.com',
    householdType: '4 people',
    currentPlanningTool: 'Notes or a spreadsheet',
    signedUpAt: '2026-11-30 02:20 UTC',
    status: 'joined',
    utmSource: 'facebook',
    utmContent: 'bedford-moms',
    heardAbout: 'Facebook group',
  },
} satisfies TemplateEntry

const main = {
  backgroundColor: '#ffffff',
  fontFamily: '"DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
}
const container = { padding: '32px 28px', maxWidth: '560px', margin: '0 auto' }
const h1 = {
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '24px',
  fontWeight: '600' as const,
  color: '#1f1f1c',
  margin: '0 0 12px',
}
const text = { fontSize: '15px', color: '#5b5b54', lineHeight: '1.6', margin: '0 0 18px' }
const card = {
  backgroundColor: '#f7f5f0',
  borderRadius: '12px',
  padding: '18px 20px',
  border: '1px solid #e8e4dc',
}
const row = { fontSize: '14px', color: '#1f1f1c', lineHeight: '1.6', margin: '0 0 8px' }
const lastRow = { fontSize: '14px', color: '#1f1f1c', lineHeight: '1.6', margin: '0' }
const hr = { borderColor: '#e8e4dc', margin: '24px 0 16px' }
const footer = { fontSize: '12px', color: '#8a8a82', margin: '0' }