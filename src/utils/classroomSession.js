import { supabase } from '../supabase/client';

export const EXPIRATION_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before expiry

const TOKEN_KEY = 'studyspace_google_token';
const TOKEN_EXP_KEY = 'studyspace_google_token_exp';
const CONNECTED_FLAG_KEY = 'studyspace_google_was_connected';

let inflightRefreshPromise = null;

export function getStoredClassroomToken() {
  const token = localStorage.getItem(TOKEN_KEY) || '';
  const exp = Number(localStorage.getItem(TOKEN_EXP_KEY) || 0);
  return { token, exp };
}

export function setStoredClassroomToken(token, expiresAtMs) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(TOKEN_EXP_KEY, String(expiresAtMs));
  localStorage.setItem(CONNECTED_FLAG_KEY, 'true');
}

export function clearStoredClassroomToken() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(TOKEN_EXP_KEY);
  localStorage.removeItem(CONNECTED_FLAG_KEY);
}

export function isClassroomTokenExpiringSoon() {
  const { token, exp } = getStoredClassroomToken();
  if (!token) return true;
  return Date.now() >= exp - EXPIRATION_BUFFER_MS;
}

async function ensureFreshSupabaseAuth() {
  if (!supabase) return null;
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session) return null;
  if (session.expires_at && session.expires_at * 1000 < Date.now() + 60 * 1000) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    return refreshed?.session?.access_token || session.access_token;
  }
  return session.access_token;
}

/**
 * Single-flight background refresh via Supabase Edge Function (if deployed)
 * Falls back gracefully on transient network errors without logging the user out.
 */
export async function refreshClassroomSessionViaBackend(forceRefresh = false) {
  if (!supabase) return null;
  if (inflightRefreshPromise) return inflightRefreshPromise;

  inflightRefreshPromise = (async () => {
    try {
      const jwt = await ensureFreshSupabaseAuth();
      if (!jwt) return null;

      const { data, error } = await supabase.functions.invoke('google-classroom-oauth', {
        body: { action: forceRefresh ? 'refresh' : 'session' },
        headers: { Authorization: `Bearer ${jwt}` },
      });
      if (error) {
        console.warn('[ClassroomSession] Backend refresh error:', error);
        return null;
      }
      if (data?.error === 'invalid_grant') {
        clearStoredClassroomToken();
        return null;
      }
      if (data?.connected && data?.access_token) {
        const expMs = new Date(data.expires_at).getTime();
        setStoredClassroomToken(data.access_token, expMs);
        return data.access_token;
      }
      return null;
    } catch {
      // Transient network error: preserve existing stored token
      return getStoredClassroomToken().token || null;
    } finally {
      inflightRefreshPromise = null;
    }
  })();

  return inflightRefreshPromise;
}

export async function exchangeClassroomCodeViaBackend(code) {
  if (!supabase) throw new Error('Supabase not configured');
  const jwt = await ensureFreshSupabaseAuth();
  if (!jwt) throw new Error('Please sign in to StudySpace first.');

  const { data, error } = await supabase.functions.invoke('google-classroom-oauth', {
    body: { action: 'exchange', code, redirect_uri: 'postmessage' },
    headers: { Authorization: `Bearer ${jwt}` },
  });
  if (error) {
    let detail = error.message || 'Backend exchange failed';
    try {
      if (error.context && typeof error.context.json === 'function') {
        const errBody = await error.context.json();
        if (errBody?.error) detail = errBody.error;
      }
    } catch {
      // ignore parse failure
    }
    const wrapped = new Error(detail);
    wrapped.name = error.name || 'FunctionsError';
    throw wrapped;
  }
  if (data?.error) throw new Error(data.error);
  const expMs = new Date(data.expires_at).getTime();
  setStoredClassroomToken(data.access_token, expMs);
  return data;
}
