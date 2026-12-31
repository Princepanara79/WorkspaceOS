-- Enforce append-only audit_logs for runtime app_user role
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'app_user') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "audit_logs" FROM app_user;
  END IF;
END
$$;
