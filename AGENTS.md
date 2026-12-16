# Architecture

- Use Lovable-managed email delivery through the scaffolded email helpers for account and app emails; Lovable owns delivery, retries, suppression, and unsubscribe handling, so do not recreate email queue infrastructure.
- Keep stored per-serving nutrition authoritative on the frontend; legacy ingredient-serving detection is display-only, because uncertain recipe yields must not change existing meal macros.
- Keep the social product card's HTML source in scripts/og-share.html and capture at 2x before downsampling to 1200×630; this preserves sharp typography and reproducible phone proportions.
- Keep outreach channel mappings in one config and attribution field validation in the edge-function shared module imported by the frontend; this keeps capture and signup submission consistent without weakening admin access.
- Refresh push time zones at the authenticated app root for the current device endpoint, and resolve legacy UTC or invalid zones to America/Chicago in shared dispatcher rules; this protects reminders before devices refresh and keeps time-zone tests authoritative.
- Authenticate scheduled pushes with the generated managed cron helper and reserve each household/local-day/slot atomically through a service-only RPC before delivery; this prevents public access, overlapping sends, and retries after uncertain outcomes.
- Gate household access on a completed load for the current user ID, preserve query errors, and enforce owner uniqueness; auth refreshes must not look like missing onboarding.
- Read dinner coverage through the security-invoker logged_dinners view for streaks, recap, and admin retention, merging ratings with check-ins by plan date; all surfaces must count the same dinner once.
- Reuse fast first-plan defaults for one-tap planner generation and decide eligibility using the real local weekday, not the selected focus day; this keeps upcoming full weeks and current partial weeks aligned with onboarding.
- Compute Sunday/Monday recaps from deduplicated logged dinners and the latest plan per historical week; share the planner's one-tap handler and report patterns without promising unverified generator behavior.
- Route Stripe API calls through the shared gateway client, decide the billing environment on the server from the BILLING_ENVIRONMENT secret (the request value is only compared, a mismatch or missing setting is refused, never defaulted), and enforce billing access in plan-generation and swap functions; the first plan, study families and admins stay exempt, and past-due access ends after seven days.
