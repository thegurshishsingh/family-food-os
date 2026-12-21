/// <reference types="npm:@types/react@18.3.1" />
import * as React from 'npm:react@18.3.1'

import { template as studySignupConfirmation } from './study-signup-confirmation.tsx'
import { template as studySignupAdminAlert } from './study-signup-admin-alert.tsx'
import { template as studyWaitlistConfirmation } from './study-waitlist-confirmation.tsx'
import { template as welcome } from './welcome.tsx'
import { cancelledTemplate, paymentFailedTemplate, trialReminderTemplate, trialStartedTemplate } from './billing.tsx'
import { giftBuyerTemplate, giftEndingTemplate, giftRecipientTemplate } from './gift.tsx'

export interface TemplateEntry {
  component: React.ComponentType<any>
  subject: string | ((data: Record<string, any>) => string)
  to?: string
  displayName?: string
  previewData?: Record<string, any>
}

export const TEMPLATES: Record<string, TemplateEntry> = {
  'study-signup-confirmation': studySignupConfirmation,
  'study-signup-admin-alert': studySignupAdminAlert,
  'study-waitlist-confirmation': studyWaitlistConfirmation,
  'welcome': welcome,
  'billing-trial-started': trialStartedTemplate,
  'billing-trial-reminder': trialReminderTemplate,
  'billing-payment-failed': paymentFailedTemplate,
  'billing-cancelled': cancelledTemplate,
  'gift-recipient-card': giftRecipientTemplate,
  'gift-buyer-confirmation': giftBuyerTemplate,
  'gift-ending-reminder': giftEndingTemplate,
}