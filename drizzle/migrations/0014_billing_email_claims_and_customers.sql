CREATE TABLE public.billing_email_claims (
  idempotency_key text PRIMARY KEY,
  template_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.billing_email_claims TO service_role;
ALTER TABLE public.billing_email_claims ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.billing_customers (
  user_id uuid NOT NULL,
  environment text NOT NULL,
  stripe_customer_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, environment)
);
GRANT ALL ON public.billing_customers TO service_role;
ALTER TABLE public.billing_customers ENABLE ROW LEVEL SECURITY;