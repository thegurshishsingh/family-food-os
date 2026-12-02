/// <reference types="npm:@types/react@18.3.1" />

import * as React from 'npm:react@18.3.1'
import {
  Body,
  Button,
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

interface StudySignupConfirmationProps {
  name?: string | null
}

const LOGO_URL = 'https://khotrjtyyrtyuvlzlzrd.supabase.co/storage/v1/object/public/email-assets/logo.jpg'

const StudySignupConfirmationEmail = ({ name }: StudySignupConfirmationProps) => {
  const firstName = name?.trim().split(/\s+/)[0]

  return (
    <Html lang="en" dir="ltr">
      <Head />
      <Preview>Thanks for joining The Real Week Project — here's what happens next</Preview>
      <Body style={main}>
        <Container style={container}>
          <Section style={logoSection}>
            <Img src={LOGO_URL} alt="Family Food OS" width="48" height="48" style={logo} />
          </Section>
          <Heading style={h1}>
            {firstName ? `Thank you, ${firstName}!` : 'Thank you for joining!'}
          </Heading>
          <Text style={text}>
            We got your signup for <strong>The Real Week Project</strong> and are really glad your
            household is part of it.
          </Text>
          <Text style={text}>
            <strong>What happens next:</strong> Create your account, then plan one real week, tap
            through a quick dinner check-in each night, and answer a few short questions at the end.
          </Text>
          <Section style={buttonSection}>
            <Button href="https://www.familyfoodos.com/signup?study=1" style={button}>
              Create my account
            </Button>
          </Section>
          <Text style={text}>Use this same email address when you sign up.</Text>
          <Text style={text}>
            As a reminder, taking part in the study is completely free — study families use Family
            Food OS free and are never charged.
          </Text>
          <Hr style={hr} />
          <Text style={signature}>
            Warmly,
            <br />
            <strong>Mandeep and Isabelle, Family Food OS</strong>
          </Text>
        </Container>
      </Body>
    </Html>
  )
}

export const template = {
  component: StudySignupConfirmationEmail,
  subject: "You're in — The Real Week Project",
  displayName: 'Study signup confirmation',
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
const buttonSection = { margin: '4px 0 16px' }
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
const hr = { borderColor: '#e8e4dc', margin: '28px 0 20px' }
const signature = { fontSize: '15px', color: '#1f1f1c', lineHeight: '1.6', margin: '0' }