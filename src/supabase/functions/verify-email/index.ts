/**
 * verify-email — Supabase Auth email confirmation callback
 *
 * Called by the link in the Supabase confirmation email:
 *   GET /functions/v1/verify-email?token_hash=<hash>&type=signup&slug=<slug>
 *
 * On success: redirect 302 → /:slug/admin?verified=true
 * On failure: redirect 302 → /signup?error=verification_failed
 */

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

Deno.serve(async (req: Request): Promise<Response> => {
  const appDomain = Deno.env.get('APP_DOMAIN') ?? 'http://localhost:5173';
  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  if (req.method !== 'GET') {
    return new Response(JSON.stringify({ error: 'method_not_allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const url = new URL(req.url);
  const tokenHash = url.searchParams.get('token_hash');
  const type = url.searchParams.get('type');
  const slug = url.searchParams.get('slug');

  if (!tokenHash || type !== 'signup') {
    const redirectUrl = slug
      ? `${appDomain}/${slug}/admin?error=verification_failed`
      : `${appDomain}/signup?error=verification_failed`;
    return Response.redirect(redirectUrl, 302);
  }

  // Use anon client — verifyOtp does not require service role
  const supabase = createClient(supabaseUrl, supabaseAnonKey);

  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: 'signup',
  });

  if (error) {
    const failUrl = slug
      ? `${appDomain}/${slug}/admin?error=verification_failed`
      : `${appDomain}/signup?error=verification_failed`;
    return Response.redirect(failUrl, 302);
  }

  // Success — redirect to admin panel
  const successUrl = slug
    ? `${appDomain}/${slug}/admin?verified=true`
    : `${appDomain}/signup?verified=true`;
  return Response.redirect(successUrl, 302);
});
