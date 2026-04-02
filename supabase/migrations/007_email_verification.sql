-- Migration 007: Email verification flow documentation
--
-- No schema changes required. Supabase Auth handles email verification
-- natively via the auth.users table.
--
-- Flow:
--   1. onboard-tenant creates user via auth.admin.createUser()
--   2. Supabase sends confirmation email with link to:
--      /functions/v1/verify-email?token_hash=<hash>&type=signup
--   3. verify-email calls supabase.auth.verifyOtp({ token_hash, type })
--   4. On success: redirect to /:slug/admin?verified=true
--   5. On failure: redirect to /signup?error=verification_failed
--
-- The APP_DOMAIN env var must be set for redirect URL construction.

-- No-op statement to satisfy migration runner
SELECT 1;
