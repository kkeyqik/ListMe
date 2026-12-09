import type { SupabaseClient, User } from '@supabase/supabase-js';

/**
 * How long a request waits for Supabase Auth before it carries on as signed
 * out of Supabase (the signed listme-session cookie is still checked).
 *
 * When Supabase is unreachable, getUser() retries the token refresh with
 * back-off for about 25 seconds, which made every page and API call for a
 * visitor with an sb-* cookie hang that long. A short cap keeps the site
 * responsive during a Supabase outage.
 */
export const SUPABASE_AUTH_TIMEOUT_MS = 4000;

/**
 * supabase.auth.getUser(), but never waits longer than `timeoutMs`.
 * Resolves to null on timeout or error.
 */
export async function getSupabaseUserWithTimeout(
  supabase: SupabaseClient,
  timeoutMs: number = SUPABASE_AUTH_TIMEOUT_MS,
): Promise<User | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[supabase] auth.getUser() took longer than ${timeoutMs}ms; continuing without a Supabase session`);
      resolve(null);
    }, timeoutMs);
  });
  const lookup = supabase.auth
    .getUser()
    .then(({ data }) => data.user ?? null)
    .catch((err: unknown) => {
      console.warn('[supabase] auth.getUser() failed:', err);
      return null;
    });
  try {
    return await Promise.race([lookup, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
