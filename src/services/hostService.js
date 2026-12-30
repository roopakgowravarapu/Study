import { supabase } from '../supabase/client';

export const HOST_EMAIL = 'roopakgowravarapu@gmail.com';

export function isHostUser(user) {
  return Boolean(user?.email && user.email.toLowerCase() === HOST_EMAIL);
}

export async function getHostDashboardData() {
  const { data, error } = await supabase.rpc('host_get_dashboard_data');
  if (error) throw error;
  return data;
}

export async function hostRenameUser(userId, nickname, username) {
  const { error } = await supabase.rpc('host_rename_user', {
    p_user_id: userId,
    p_nickname: nickname,
    p_username: username,
  });
  if (error) throw error;
}

export async function hostDeleteUser(userId) {
  const { error } = await supabase.rpc('host_delete_user', {
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function hostBlockUserFromSpace(spaceId, userId) {
  const { error } = await supabase.rpc('host_block_user_from_space', {
    p_space_id: spaceId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function hostUnblockUserFromSpace(spaceId, userId) {
  const { error } = await supabase.rpc('host_unblock_user_from_space', {
    p_space_id: spaceId,
    p_user_id: userId,
  });
  if (error) throw error;
}

export async function hostDeleteSpace(spaceId) {
  const { error } = await supabase.rpc('host_delete_space', {
    p_space_id: spaceId,
  });
  if (error) throw error;
}

export async function hostSetUserVerified(userId, verified) {
  const { error } = await supabase.rpc('host_set_user_verified', {
    p_user_id: userId,
    p_verified: verified,
  });
  if (error) throw error;
}

export async function hostSetSpaceMemberVerified(spaceId, userId, verified) {
  const { error } = await supabase.rpc('host_set_space_member_verified', {
    p_space_id: spaceId,
    p_user_id: userId,
    p_verified: verified,
  });
  if (error) throw error;
}

const LEGACY_SCHEDULE_PREFIX_RE = /^\[\[MAINT_SCHED:(\d+)\]\]/;
const META_PREFIX_RE = /^\[\[MAINT_META:(\{[^\]]*\})\]\]/;

export function parseMaintenancePayload(rawMessage) {
  const text = typeof rawMessage === 'string' ? rawMessage : '';
  const defaultMsg = 'The server is currently under maintenance. Please check back shortly.';

  const metaMatch = text.match(META_PREFIX_RE);
  if (metaMatch) {
    try {
      const meta = JSON.parse(metaMatch[1]);
      const clean = text.replace(META_PREFIX_RE, '').trim();
      return {
        scheduledAt: Number.isFinite(Number(meta.stopAt)) && Number(meta.stopAt) > 0 ? Number(meta.stopAt) : null,
        resumeAt: Number.isFinite(Number(meta.resumeAt)) && Number(meta.resumeAt) > 0 ? Number(meta.resumeAt) : null,
        showResumeTime: Boolean(meta.showResumeTime),
        showResumeCountdown: Boolean(meta.showResumeCountdown),
        chatOpen: Boolean(meta.chatOpen),
        message: clean || defaultMsg,
      };
    } catch {
      // fall through to default
    }
  }

  const legacyMatch = text.match(LEGACY_SCHEDULE_PREFIX_RE);
  if (legacyMatch) {
    const ts = Number(legacyMatch[1]);
    const clean = text.replace(LEGACY_SCHEDULE_PREFIX_RE, '').trim();
    return {
      scheduledAt: Number.isFinite(ts) && ts > 0 ? ts : null,
      resumeAt: null,
      showResumeTime: false,
      showResumeCountdown: false,
      chatOpen: false,
      message: clean || defaultMsg,
    };
  }

  return {
    scheduledAt: null,
    resumeAt: null,
    showResumeTime: false,
    showResumeCountdown: false,
    chatOpen: false,
    message: text || defaultMsg,
  };
}

export function encodeMaintenancePayload(message, options = {}) {
  const clean = (message || '')
    .replace(META_PREFIX_RE, '')
    .replace(LEGACY_SCHEDULE_PREFIX_RE, '')
    .trim();

  // Support legacy numeric argument or options object
  const opts =
    typeof options === 'number'
      ? { stopAt: options }
      : options && typeof options === 'object'
      ? options
      : {};

  const stopAt = opts.stopAt && Number.isFinite(Number(opts.stopAt)) ? Math.round(Number(opts.stopAt)) : null;
  const resumeAt = opts.resumeAt && Number.isFinite(Number(opts.resumeAt)) ? Math.round(Number(opts.resumeAt)) : null;
  const showResumeTime = Boolean(opts.showResumeTime);
  const showResumeCountdown = Boolean(opts.showResumeCountdown);
  const chatOpen = Boolean(opts.chatOpen);

  if (stopAt || resumeAt || showResumeTime || showResumeCountdown || chatOpen) {
    const meta = JSON.stringify({
      stopAt,
      resumeAt,
      showResumeTime,
      showResumeCountdown,
      chatOpen,
    });
    return `[[MAINT_META:${meta}]]${clean}`;
  }
  return clean;
}

export async function getMaintenanceMode() {
  if (!supabase) {
    return {
      enabled: false,
      message: '',
      scheduledAt: null,
      resumeAt: null,
      showResumeTime: false,
      showResumeCountdown: false,
      chatOpen: false,
    };
  }
  const { data, error } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'maintenance_mode')
    .maybeSingle();
  if (error || !data?.value) {
    return {
      enabled: false,
      message: '',
      scheduledAt: null,
      resumeAt: null,
      showResumeTime: false,
      showResumeCountdown: false,
      chatOpen: false,
    };
  }
  const parsed = parseMaintenancePayload(data.value.message);
  return {
    enabled: Boolean(data.value.enabled),
    message: parsed.message,
    scheduledAt: parsed.scheduledAt,
    resumeAt: parsed.resumeAt,
    showResumeTime: parsed.showResumeTime,
    showResumeCountdown: parsed.showResumeCountdown,
    chatOpen: parsed.chatOpen,
  };
}

export async function hostSetMaintenanceMode(enabled, message, options = null) {
  const opts =
    typeof options === 'number'
      ? { stopAt: enabled ? null : options }
      : options && typeof options === 'object'
      ? {
          ...options,
          stopAt: enabled ? null : options.stopAt ?? null,
        }
      : {};
  const encoded = encodeMaintenancePayload(message, opts);
  const { data, error } = await supabase.rpc('host_set_maintenance_mode', {
    p_enabled: Boolean(enabled),
    p_message: encoded || null,
  });
  if (error) throw error;

  const parsed = parseMaintenancePayload(data?.message ?? encoded);
  const state = {
    enabled: Boolean(data?.enabled ?? enabled),
    message: parsed.message,
    scheduledAt: parsed.scheduledAt,
    resumeAt: parsed.resumeAt,
    showResumeTime: parsed.showResumeTime,
    showResumeCountdown: parsed.showResumeCountdown,
    chatOpen: parsed.chatOpen,
  };
  try {
    window.dispatchEvent(new CustomEvent('studyspace:maintenance-updated', { detail: state }));
  } catch {
    // ignore in non-browser contexts
  }
  return data;
}

export async function hostSetUserBadge({
  userId,
  verificationType = 'none',
  verificationDescription = '',
  affiliationType = 'none',
  affiliatedAccountId = null,
  affiliationDescription = '',
}) {
  const { error } = await supabase.rpc('host_set_user_badge_v2', {
    p_user_id: userId,
    p_verification_type: verificationType,
    p_verification_description: verificationDescription || null,
    p_affiliation_type: affiliationType,
    p_affiliated_account_id: affiliationType === 'account' ? affiliatedAccountId : null,
    p_affiliation_description: affiliationDescription || null,
  });

  // Fallback to legacy RPC if v2 migration hasn't been applied in Supabase yet
  if (error && (error.code === 'PGRST202' || String(error.message || '').includes('host_set_user_badge_v2'))) {
    const legacyErr = (
      await supabase.rpc('host_set_user_badge', {
        p_user_id: userId,
        p_global_verified: verificationType === 'blue',
        p_gold_verified: verificationType === 'gold',
        p_verified_note: verificationDescription || null,
        p_affiliated_by: affiliationType === 'studyspace' ? 'StudySpace' : 'Roopak (Host)',
      })
    ).error;
    if (legacyErr) throw legacyErr;
    return;
  }

  if (error) throw error;
}

export async function getRegistrationsEnabled() {
  if (!supabase) return true;
  const { data, error } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'registrations_enabled')
    .maybeSingle();
  if (error || !data?.value) return true;
  return data.value.enabled !== false;
}

export async function hostSetRegistrationsEnabled(enabled) {
  const { data, error } = await supabase.rpc('host_set_registrations_enabled', {
    p_enabled: Boolean(enabled),
  });
  if (error) throw error;
  return data;
}

export async function hostGetStudySpaceAccount() {
  const fallback = {
    id: null,
    username: 'studyspace',
    nickname: 'StudySpace',
    avatar_url: `${import.meta.env.BASE_URL}studyspace-logo.svg`,
    is_platform_owner: true,
    is_gold_verified: true,
    verification_type: 'gold',
    verification_description: 'This is the official StudySpace organization account.',
    affiliation_type: 'none',
  };
  if (!supabase) return fallback;
  try {
    const { data, error } = await supabase.rpc('host_get_studyspace_account');
    if (error || !data) return fallback;
    return data;
  } catch {
    return fallback;
  }
}
