import { createClient } from 'npm:@supabase/supabase-js@2'
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors'
import { sendTemplateEmail } from '../_shared/transactional-email-templates/send-email.ts'

const REPLY_TO = 'hello@familyfoodos.com'

async function writeEmailLog(
  serviceClient: ReturnType<typeof createClient>,
  entry: {
    recipientEmail: string
    status: 'sent' | 'suppressed' | 'failed'
    errorMessage?: string
  }
) {
  const { error } = await serviceClient.from('email_send_log').insert({
    message_id: null,
    template_name: 'welcome',
    recipient_email: entry.recipientEmail,
    status: entry.status,
    error_message: entry.errorMessage?.slice(0, 1000) ?? null,
  })

  if (error) {
    console.error('[send-welcome-email] email log write failed:', {
      code: error.code,
      message: error.message,
      status: entry.status,
    })
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const authHeader = req.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  })

  const {
    data: { user },
    error: authError,
  } = await userClient.auth.getUser()

  if (authError || !user || !user.email) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  // Confirm the user has finished onboarding (has a household) and read its name.
  const { data: household, error: hhError } = await userClient
    .from('households')
    .select('id, name')
    .eq('owner_id', user.id)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (hhError || !household) {
    return new Response(JSON.stringify({ error: 'Household not found' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }

  const rawName = typeof household.name === 'string' ? household.name.trim() : ''
  const householdName =
    rawName && rawName.toLowerCase() !== 'my family' ? rawName : undefined

  const serviceClient = createClient(supabaseUrl, serviceRoleKey)

  try {
    const result = await sendTemplateEmail('welcome', user.email, {
      templateData: householdName ? { householdName } : {},
      idempotencyKey: `welcome-${user.id}`,
      replyTo: REPLY_TO,
    })

    await writeEmailLog(serviceClient, {
      recipientEmail: user.email,
      status: result.sent ? 'sent' : 'suppressed',
    })

    return new Response(JSON.stringify({ ok: true, ...result }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    console.error('[send-welcome-email] send failed:', message)
    await writeEmailLog(serviceClient, {
      recipientEmail: user.email,
      status: 'failed',
      errorMessage: message,
    })
    return new Response(JSON.stringify({ ok: false, error: 'Email send failed' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })
  }
})