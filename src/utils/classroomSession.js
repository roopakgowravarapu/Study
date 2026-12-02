import { supabase } from '../supabase/client';

export const EXPIRATION_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before expiry

const TOKEN_KEY = 'studyspace_google_token';
const TOKEN_EXP_KEY = 'studyspace_google_token_exp';
const CONNECTED_FLAG_KEY = 'studyspace_google_was_connected';
const OAUTH_PENDING_KEY = 'studyspace_google_oauth_pending';
const REOPEN_MODAL_KEY = 'studyspace_google_reopen_modal';
const OAUTH_ERROR_KEY = 'studyspace_google_oauth_error';
const SCOPE_VER_KEY = 'studyspace_google_scope_v';
const SCOPE_VERSION = 'v2-announcements';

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
        // Transient/network/5xx error: preserve existing stored token
        return getStoredClassroomToken().token || null;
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

export async function exchangeClassroomCodeViaBackend(code, redirectUri = 'postmessage') {
  if (!supabase) throw new Error('Supabase not configured');
  const jwt = await ensureFreshSupabaseAuth();
  if (!jwt) throw new Error('Please sign in to StudySpace first.');

  const { data, error } = await supabase.functions.invoke('google-classroom-oauth', {
    body: { action: 'exchange', code, redirect_uri: redirectUri },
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
  localStorage.setItem(SCOPE_VER_KEY, SCOPE_VERSION);
  return data;
}

export function getClassroomRedirectUri() {
  return `${window.location.origin}${window.location.pathname}`;
}

export async function startClassroomOAuthRedirect({ scope, clientId, modalContext = 'default' }) {
  const redirectUri = getClassroomRedirectUri();
  const state = `classroom_oauth_${Math.random().toString(36).slice(2)}_${Date.now()}`;

  sessionStorage.setItem(
    OAUTH_PENDING_KEY,
    JSON.stringify({
      state,
      returnHash: window.location.hash || '#/dashboard',
      modalContext,
      redirectUri,
    })
  );

  let authUrl = '';
  if (supabase) {
    try {
      const jwt = await ensureFreshSupabaseAuth();
      if (jwt) {
        const { data, error } = await supabase.functions.invoke('google-classroom-oauth', {
          body: { action: 'login', redirect_uri: redirectUri, scope, state },
          headers: { Authorization: `Bearer ${jwt}` },
        });
        if (!error && data?.url) {
          authUrl = data.url;
        }
      }
    } catch {
      // Fallback to client-constructed URL below if needed
    }
  }

  if (!authUrl) {
    if (!clientId) throw new Error('Google OAuth Client ID is required.');
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope,
      access_type: 'offline',
      prompt: 'consent',
      include_granted_scopes: 'true',
      state,
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  window.location.assign(authUrl);
}

let inflightCallbackPromise = null;

export async function consumePendingClassroomOAuthCallback() {
  if (typeof window === 'undefined') return null;
  const searchParams = new URLSearchParams(window.location.search);
  const code = searchParams.get('code');
  const oauthError = searchParams.get('error');
  const state = searchParams.get('state') || '';

  if (!code && !oauthError) return null;
  if (!state.startsWith('classroom_oauth_')) return null;

  if (inflightCallbackPromise) return inflightCallbackPromise;

  inflightCallbackPromise = (async () => {
    let pending = null;
    try {
      const raw = sessionStorage.getItem(OAUTH_PENDING_KEY);
      if (raw) pending = JSON.parse(raw);
    } catch {
      pending = null;
    }
    sessionStorage.removeItem(OAUTH_PENDING_KEY);

    const returnHash = pending?.returnHash || '#/dashboard';
    const redirectUri = pending?.redirectUri || getClassroomRedirectUri();
    if (pending?.modalContext === 'space-common') {
      sessionStorage.setItem('studyspace_space_tab', 'common');
    }
    // Strip ?code=...&state=... first without touching hash, then assign hash so HashRouter navigates
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
    if (window.location.hash !== returnHash) {
      window.location.hash = returnHash;
    }

    if (oauthError) {
      const msg = searchParams.get('error_description') || oauthError;
      sessionStorage.setItem(OAUTH_ERROR_KEY, msg);
      sessionStorage.setItem(REOPEN_MODAL_KEY, pending?.modalContext || 'default');
      window.dispatchEvent(new CustomEvent('studyspace:classroom-error', { detail: msg }));
      return { error: msg };
    }

    try {
      sessionStorage.removeItem(OAUTH_ERROR_KEY);
      const exchanged = await exchangeClassroomCodeViaBackend(code, redirectUri);
      sessionStorage.setItem(REOPEN_MODAL_KEY, pending?.modalContext || 'default');
      window.dispatchEvent(new CustomEvent('studyspace:classroom-connected', { detail: exchanged }));
      return exchanged;
    } catch (err) {
      const msg = err?.message || 'Failed to complete Google Classroom login.';
      sessionStorage.setItem(OAUTH_ERROR_KEY, msg);
      sessionStorage.setItem(REOPEN_MODAL_KEY, pending?.modalContext || 'default');
      window.dispatchEvent(new CustomEvent('studyspace:classroom-error', { detail: msg }));
      return { error: msg };
    }
  })();

  return inflightCallbackPromise;
}

export async function waitForPendingClassroomOAuth() {
  if (inflightCallbackPromise) {
    try {
      await inflightCallbackPromise;
    } catch {
      // handled via OAUTH_ERROR_KEY
    }
  }
}

export function takeClassroomOAuthError() {
  if (typeof window === 'undefined') return '';
  const val = sessionStorage.getItem(OAUTH_ERROR_KEY) || '';
  if (val) sessionStorage.removeItem(OAUTH_ERROR_KEY);
  return val;
}

export function takeClassroomReopenFlag() {
  if (typeof window === 'undefined') return null;
  const val = sessionStorage.getItem(REOPEN_MODAL_KEY);
  if (val) sessionStorage.removeItem(REOPEN_MODAL_KEY);
  return val;
}
