-- Server-only persistence for the application's typed ERP store.
CREATE TABLE IF NOT EXISTS public.erp_state (
  id TEXT PRIMARY KEY CHECK (id = 'main'),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  state JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.erp_state ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.erp_state FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.erp_state TO service_role;
