import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const googleClientId = Deno.env.get('GOOGLE_CLIENT_ID')!;
    const googleClientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET')!;

    if (!googleClientId || !googleClientSecret) {
      return new Response(
        JSON.stringify({ error: 'Server missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user },
      error: userErr,
    } = await userClient.auth.getUser();

    if (userErr || !user) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json();
    const { action, code, redirect_uri, scope, state } = body;

    if (action === 'login') {
      if (!redirect_uri) {
        return new Response(JSON.stringify({ error: 'Missing redirect_uri' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const params = new URLSearchParams({
        client_id: googleClientId,
        redirect_uri,
        response_type: 'code',
        scope:
          scope ||
          [
            'https://www.googleapis.com/auth/classroom.courses.readonly',
            'https://www.googleapis.com/auth/classroom.courseworkmaterials.readonly',
            'https://www.googleapis.com/auth/classroom.announcements.readonly',
            'https://www.googleapis.com/auth/drive.readonly',
          ].join(' '),
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
      });
      if (state) params.set('state', state);

      return new Response(
        JSON.stringify({
          url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'disconnect') {
      await admin.from('user_google_tokens').delete().eq('user_id', user.id);
      return new Response(JSON.stringify({ ok: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'exchange') {
      if (!code) {
        return new Response(JSON.stringify({ error: 'Missing authorization code' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: googleClientId,
          client_secret: googleClientSecret,
          redirect_uri: redirect_uri || 'postmessage',
          grant_type: 'authorization_code',
        }),
      });

      const tokenJson = await tokenRes.json();
      if (!tokenRes.ok) {
        return new Response(
          JSON.stringify({ error: tokenJson.error_description || tokenJson.error || 'Exchange failed' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const expiresAtMs = Date.now() + Number(tokenJson.expires_in || 3600) * 1000;
      const expiresAt = new Date(expiresAtMs).toISOString();

      const { data: existing } = await admin
        .from('user_google_tokens')
        .select('refresh_token')
        .eq('user_id', user.id)
        .maybeSingle();

      const refreshTokenToStore = tokenJson.refresh_token || existing?.refresh_token || null;

      const payload = {
        user_id: user.id,
        access_token: tokenJson.access_token,
        refresh_token: refreshTokenToStore,
        expires_at: expiresAt,
        updated_at: new Date().toISOString(),
      };

      const saveTokenRow = async (client: ReturnType<typeof createClient>, rowData: typeof payload) => {
        let res = await client.from('user_google_tokens').upsert(rowData, { onConflict: 'user_id' });
        if (res.error && String(res.error.message || '').includes('bigint')) {
          res = await client
            .from('user_google_tokens')
            .upsert({ ...rowData, expires_at: expiresAtMs }, { onConflict: 'user_id' });
        }
        return res;
      };

      let { error: upsertErr } = await saveTokenRow(admin, payload);
      if (upsertErr) {
        const retry = await saveTokenRow(userClient, payload);
        upsertErr = retry.error;
      }

      if (upsertErr) {
        return new Response(
          JSON.stringify({ error: `Failed to store Google token: ${upsertErr.message}` }),
          { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          access_token: tokenJson.access_token,
          expires_at: expiresAt,
          has_refresh_token: Boolean(refreshTokenToStore),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    if (action === 'refresh' || action === 'session') {
      let { data: row, error: selectErr } = await admin
        .from('user_google_tokens')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle();

      if (selectErr) {
        const retry = await userClient
          .from('user_google_tokens')
          .select('*')
          .eq('user_id', user.id)
          .maybeSingle();
        row = retry.data;
        selectErr = retry.error;
      }

      if (selectErr) {
        return new Response(JSON.stringify({ error: selectErr.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      if (!row || !row.refresh_token) {
        return new Response(JSON.stringify({ connected: false }), {
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const parseExpMs = (val: unknown) => {
        if (!val) return 0;
        if (typeof val === 'number') return val;
        const str = String(val);
        return /^\d+$/.test(str) ? Number(str) : new Date(str).getTime();
      };
      const expMs = parseExpMs(row.expires_at);
      const normalizedExpiresAt = expMs ? new Date(expMs).toISOString() : row.expires_at;
      const needsRefresh = action === 'refresh' || expMs - Date.now() < 5 * 60 * 1000;

      if (!needsRefresh && row.access_token) {
        return new Response(
          JSON.stringify({
            connected: true,
            access_token: row.access_token,
            expires_at: normalizedExpiresAt,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const refreshRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: googleClientId,
          client_secret: googleClientSecret,
          refresh_token: row.refresh_token,
          grant_type: 'refresh_token',
        }),
      });

      const refreshJson = await refreshRes.json();
      if (!refreshRes.ok) {
        // Only clear stored refresh token if Google explicitly says invalid_grant
        if (refreshJson.error === 'invalid_grant') {
          await admin.from('user_google_tokens').delete().eq('user_id', user.id);
          return new Response(JSON.stringify({ connected: false, error: 'invalid_grant' }), {
            status: 200,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }
        // Transient error: keep stored token and return existing if still usable
        return new Response(
          JSON.stringify({
            connected: true,
            access_token: row.access_token,
            expires_at: row.expires_at,
            transient_error: true,
          }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const newExpiresAtMs = Date.now() + Number(refreshJson.expires_in || 3600) * 1000;
      const newExpiresAt = new Date(newExpiresAtMs).toISOString();

      const updatePayload = {
        access_token: refreshJson.access_token,
        refresh_token: refreshJson.refresh_token || row.refresh_token,
        expires_at: newExpiresAt,
        updated_at: new Date().toISOString(),
      };
      const updateTokenRow = async (client: ReturnType<typeof createClient>) => {
        let res = await client.from('user_google_tokens').update(updatePayload).eq('user_id', user.id);
        if (res.error && String(res.error.message || '').includes('bigint')) {
          res = await client
            .from('user_google_tokens')
            .update({ ...updatePayload, expires_at: newExpiresAtMs })
            .eq('user_id', user.id);
        }
        return res;
      };
      const { error: updErr } = await updateTokenRow(admin);
      if (updErr) {
        await updateTokenRow(userClient);
      }

      return new Response(
        JSON.stringify({
          connected: true,
          access_token: refreshJson.access_token,
          expires_at: newExpiresAt,
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(JSON.stringify({ error: 'Invalid action' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message || 'Server error' }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
