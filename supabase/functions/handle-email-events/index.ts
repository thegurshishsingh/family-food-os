import { createEmailWebhookHandler } from 'npm:@lovable.dev/email-js@0.8.0'
import { createClient } from 'npm:@supabase/supabase-js@2'

type EmailEvent = {
  event_id: string
  data: {
    recipient: string
    message_id?: string | null
  }
}

type SuppressionReason = 'bounce' | 'complaint' | 'unsubscribe'

const SEND_LOG_STATUS = {
  bounce: 'bounced',
  complaint: 'complained',
  unsubscribe: 'suppressed',
} as const

const SEND_LOG_MESSAGE = {
  bounce: 'Permanent bounce — email address is invalid or rejected',
  complaint: 'Spam complaint — recipient marked email as spam',
  unsubscribe: 'Recipient unsubscribed',
} as const

async function recordSuppression(event: EmailEvent, reason: SuppressionReason) {
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  )
  const normalizedEmail = event.data.recipient.toLowerCase()
  const status = SEND_LOG_STATUS[reason]
  const errorMessage = SEND_LOG_MESSAGE[reason]

  const { error: suppressError } = await supabase
    .from('suppressed_emails')
    .upsert(
      {
        email: normalizedEmail,
        reason,
        metadata: null,
      },
      { onConflict: 'email' },
    )

  if (suppressError) {
    console.error('Failed to record email suppression', {
      code: suppressError.code,
      message: suppressError.message,
      event_id: event.event_id,
    })
    throw new Error('Failed to record email suppression')
  }

  // Redeliveries must not create duplicate convenience log entries. The managed
  // sender remains the source of truth for suppression and future send decisions.
  let existingLogQuery = supabase
    .from('email_send_log')
    .select('id')
    .eq('template_name', 'system')
    .eq('recipient_email', normalizedEmail)
    .eq('status', status)
    .eq('error_message', errorMessage)

  existingLogQuery = event.data.message_id
    ? existingLogQuery.eq('message_id', event.data.message_id)
    : existingLogQuery.is('message_id', null)

  const { data: existingLogs, error: lookupError } = await existingLogQuery.limit(1)
  if (lookupError) {
    console.error('Failed to check email event log', {
      code: lookupError.code,
      message: lookupError.message,
      event_id: event.event_id,
    })
    throw new Error('Failed to check email event log')
  }

  if (existingLogs && existingLogs.length > 0) return

  const { error: insertError } = await supabase
    .from('email_send_log')
    .insert({
      message_id: event.data.message_id ?? null,
      template_name: 'system',
      recipient_email: normalizedEmail,
      status,
      error_message: errorMessage,
      metadata: null,
    })

  if (insertError) {
    console.error('Failed to record email event', {
      code: insertError.code,
      message: insertError.message,
      event_id: event.event_id,
    })
    throw new Error('Failed to record email event')
  }
}

const handler = createEmailWebhookHandler({
  apiKey: Deno.env.get('LOVABLE_API_KEY')!,
  on: {
    'email.bounced': async (event) => {
      await recordSuppression(event, 'bounce')
    },
    'email.complaint': async (event) => {
      await recordSuppression(event, 'complaint')
    },
    'email.unsubscribed': async (event) => {
      await recordSuppression(event, 'unsubscribe')
    },
  },
})

Deno.serve((req) => handler(req))
