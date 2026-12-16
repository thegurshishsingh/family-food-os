# Test subscriptions and billing
- [x] Enable Lovable Payments with Stripe and create the four requested test prices.
- [x] Add subscription storage, access rules, webhook handling, and billing emails.
- [x] Add the post-first-plan trial picker, checkout, planner access prompts, and Settings billing section.
- [x] Update trial copy, add access and founding-date tests, run all 265 tests, and check the build.
- [x] Deploy and verify test-only payment functions without creating accounts or publishing.
- Signed-in screens, a completed test checkout, portal actions, webhook-driven emails, and live payment status remain unverified because this run must not sign in or create accounts; Stripe stays in test mode.

# Study source tracking
- [x] Add channel redirects and 30-day first-touch capture.
- [x] Save validated attribution and optional heard-about answers; include in admin reporting, CSV, and alerts.
- [x] Test redirect and real signup, verify saved values, and remove test rows and email logs; 144 tests passed, with 375px/1280px layouts checked.
- Admin screen and CSV visual verification unavailable: the current session does not have admin access; no permissions changed.

# Continuous study flow and launch gate
- [x] Add protected study-family flags, account links, joined/waitlist status, atomic 15-family cap, and admin reporting data.
- [x] Connect joined signups to prefilled study account creation and waitlist success states.
- [x] Add study confirmation and waitlist emails, plus admin status alerts.
- [x] Gate public signup until December 18 and switch all public primary buttons to the founding study.
- [x] Show account, first-plan, and status fields in admin and CSV.
- [x] Test joined and new-account linking, closed/study signup modes, 16th-signup waitlist behavior, and 375px/1280px layouts.
- [x] Remove temporary functions, test accounts, signups, and email logs; admin-page visual check skipped by user request and data verified directly.

# Finish retention part 2
- [x] Save and refresh device time zones on app open; protect UTC subscriptions with US Central fallback (0 of 8 subscriptions currently UTC).
- [x] Run the full tests and confirm a clean build log (174 tests across 10 files passed).
- [x] Deploy send-push and dispatch-scheduled-pushes; confirm public-key availability and rejection of unauthenticated sends.
- [x] Commit all changes.
- Signed-in and live notification testing excluded by user request.

# Repair scheduled reminders
- [ ] Match managed private scheduler authentication and replace the legacy job command.
- [ ] Atomically reserve household/day/slot sends to prevent retries or overlapping calls from duplicating reminders or exceeding two per day.
- [ ] Test, deploy, verify a scheduled HTTP response, and commit.

# Tester fixes and reminder completion
- [ ] Finish scheduler auth, verify scheduled 200, and retain atomic limits.
- [ ] Prevent household reload races and error redirects; enforce one household per owner.
- [ ] Count rated dinners consistently across progress, streaks, recap, pushes, and retention.
- [ ] Audit per-serving nutrition and report tester's displayed plan week without changing dates.
- [ ] Run all tests, check build, deploy both functions, and commit.
