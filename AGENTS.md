# Architecture

- Use Lovable-managed email delivery through the scaffolded email helpers for account and app emails; Lovable owns delivery, retries, suppression, and unsubscribe handling, so do not recreate email queue infrastructure.
- Keep stored per-serving nutrition authoritative on the frontend; legacy ingredient-serving detection is display-only, because uncertain recipe yields must not change existing meal macros.
