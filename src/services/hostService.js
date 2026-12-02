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

export async function getMaintenanceMode() {
  if (!supabase) return { enabled: false, message: '' };
  const { data, error } = await supabase
    .from('site_settings')
    .select('value')
    .eq('key', 'maintenance_mode')
    .maybeSingle();
  if (error || !data?.value) return { enabled: false, message: '' };
  return {
    enabled: Boolean(data.value.enabled),
    message:
      data.value.message ||
      'The server is currently under maintenance. Please check back shortly.',
  };
}

export async function hostSetMaintenanceMode(enabled, message) {
  const { data, error } = await supabase.rpc('host_set_maintenance_mode', {
    p_enabled: Boolean(enabled),
    p_message: message || null,
  });
  if (error) throw error;
  return data;
}

export async function hostSetUserBadge({
  userId,
  globalVerified,
  goldVerified,
  verifiedNote,
  affiliatedBy,
}) {
  const { error } = await supabase.rpc('host_set_user_badge', {
    p_user_id: userId,
    p_global_verified: Boolean(globalVerified),
    p_gold_verified: Boolean(goldVerified),
    p_verified_note: verifiedNote || null,
    p_affiliated_by: affiliatedBy || 'StudySpace',
  });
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
