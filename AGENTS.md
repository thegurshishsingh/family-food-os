# Architecture

- Use Lovable-managed email delivery through the scaffolded email helpers for account and app emails; Lovable owns delivery, retries, suppression, and unsubscribe handling, so do not recreate email queue infrastructure.
- Keep stored per-serving nutrition authoritative on the frontend; legacy ingredient-serving detection is display-only, because uncertain recipe yields must not change existing meal macros.
- Keep the social product card's HTML source in scripts/og-share.html and capture at 2x before downsampling to 1200×630; this preserves sharp typography and reproducible phone proportions.
