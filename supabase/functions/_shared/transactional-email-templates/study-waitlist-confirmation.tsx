/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Preview,
  Section,
  Text,
} from 'npm:@react-email/components@0.0.22'
import type { TemplateEntry } from './registry.ts'

interface StudyWaitlistConfirmationProps {
  name?: string | null
}

const LOGO_URL = 'https://khotrjtyyrtyuvlzlzrd.supabase.co/storage/v1/object/public/email-assets/logo.jpg'

const StudyWaitlistConfirmationEmail = ({ name }: StudyWaitlistConfirmationProps) => {
  const firstName = name?.trim().split(/\s+/)[0]

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>You're on the Family Food OS list for December 18</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={logoSection}>
            <Img src={LOGO_URL} alt="Family Food OS" width="48" height="48" style={logo} />
          </Section>
          <Heading style={h1}>{firstName ? `Thanks, ${firstName}` : 'Thanks for joining the list'}</Heading>
          <Text style={text}>
            The founding group is full, but your place on the Family Food OS list is saved.
          </Text>
          <Text style={text}>
            We'll email you on <strong>December 18</strong> as soon as Family Food OS opens.
          </Text>
          <Hr style={hr} />
          <Text style={signature}>
            Warmly,
            <br />
            <strong>Mandeep and Isabelle</strong>
            <br />
            Family Food OS
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: StudyWaitlistConfirmationEmail,
  subject: "You're on the Family Food OS list",
  displayName: 'Study waitlist confirmation',
  previewData: { name: 'Alex Rivera' },
} satisfies TemplateEntry

const main = {
  backgroundColor: '#ffffff',
  fontFamily: '"DM Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif',
}
const container = { padding: '32px 28px', maxWidth: '560px', margin: '0 auto' }
const logoSection = { marginBottom: '20px' }
const logo = { borderRadius: '12px' }
const h1 = {
  fontFamily: '"Fraunces", Georgia, serif',
  fontSize: '26px',
  fontWeight: '600' as const,
  color: '#1f1f1c',
  margin: '0 0 16px',
  lineHeight: '1.2',
}
const text = { fontSize: '15px', color: '#5b5b54', lineHeight: '1.6', margin: '0 0 16px' }
const hr = { borderColor: '#e8e4dc', margin: '28px 0 20px' }
const signature = { fontSize: '15px', color: '#1f1f1c', lineHeight: '1.6', margin: '0' }
