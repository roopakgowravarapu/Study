import { supabase } from '../supabase/client';
import { BUILTIN_BANNERS } from '../utils/banners';
import { generateSpaceCode } from '../utils/formatters';

export async function getMySpaces(userId) {
  const { data, error } = await supabase
    .from('space_members')
    .select(
      `
      role,
      joined_at,
      space:spaces(
        *,
        owner:profiles!spaces_owner_id_fkey(id, username, nickname, avatar_url)
      )
    `
    )
    .eq('user_id', userId)
    .order('joined_at', { ascending: false });

  if (error) throw error;
  return (data || [])
    .filter((row) => row.space)
    .map((row) => ({
      ...row.space,
      my_role: row.role,
      joined_at: row.joined_at,
    }));
}

export async function createSpace({ ownerId, name, description, bannerUrl }) {
  const randomBanner =
    bannerUrl || BUILTIN_BANNERS[Math.floor(Math.random() * BUILTIN_BANNERS.length)].url;
  const spaceCode = generateSpaceCode(name);

  const { data, error } = await supabase
    .from('spaces')
    .insert({
      space_code: spaceCode,
      owner_id: ownerId,
      name: name.trim(),
      description: (description || '').trim(),
      banner_url: randomBanner,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function joinSpaceByCode(spaceCode) {
  const cleanCode = spaceCode.trim().toUpperCase();
  if (!cleanCode) throw new Error('Please enter a Space ID.');

  const { data, error } = await supabase.rpc('join_space_by_code', {
    p_space_code: cleanCode,
  });

  if (error) throw new Error(error.message || 'Could not join Space.');
  return data;
}

export async function getSpaceDetails(spaceId) {
  const { data, error } = await supabase
    .from('spaces')
    .select(
      `
      *,
      owner:profiles!spaces_owner_id_fkey(id, username, nickname, avatar_url)
    `
    )
    .eq('id', spaceId)
    .single();

  if (error) throw error;
  return data;
}

export async function getSpaceMembers(spaceId) {
  const { data: members, error } = await supabase
    .from('space_members')
    .select(
      `
      id,
      role,
      joined_at,
      user_id,
      profile:profiles!space_members_user_id_fkey(id, username, nickname, avatar_url, bio)
    `
    )
    .eq('space_id', spaceId)
    .order('joined_at', { ascending: true });

  if (error) throw error;

  // Fetch shared subject counts per member in this Space
  const { data: shares } = await supabase
    .from('subject_space_shares')
    .select('shared_by, subject_id')
    .eq('space_id', spaceId);

  const countMap = {};
  for (const s of shares || []) {
    countMap[s.shared_by] = (countMap[s.shared_by] || 0) + 1;
  }

  return (members || []).map((m) => ({
    ...m,
    shared_subject_count: countMap[m.user_id] || 0,
  }));
}

export async function getMemberSharedSubjectsInSpace(spaceId, memberId) {
  const { data, error } = await supabase
    .from('subject_space_shares')
    .select(
      `
      id,
      created_at,
      subject:subjects(
        *,
        owner:profiles!subjects_owner_id_fkey(id, username, nickname, avatar_url)
      )
    `
    )
    .eq('space_id', spaceId)
    .eq('shared_by', memberId);

  if (error) throw error;
  return (data || []).map((row) => row.subject).filter(Boolean);
}

export async function updateSpace(spaceId, updates) {
  const payload = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.description !== undefined) payload.description = updates.description.trim();
  if (updates.banner_url !== undefined) payload.banner_url = updates.banner_url;

  const { data, error } = await supabase
    .from('spaces')
    .update(payload)
    .eq('id', spaceId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function removeSpaceMember({ spaceId, targetUserId, actorId, spaceName }) {
  const { error } = await supabase
    .from('space_members')
    .delete()
    .eq('space_id', spaceId)
    .eq('user_id', targetUserId);

  if (error) throw error;

  // Also remove any subject shares by that removed member from this space
  await supabase
    .from('subject_space_shares')
    .delete()
    .eq('space_id', spaceId)
    .eq('shared_by', targetUserId);

  await supabase.from('notifications').insert({
    user_id: targetUserId,
    actor_id: actorId,
    type: 'member_removed',
    title: 'Removed from Space',
    message: `You were removed from ${spaceName}. Your personal subjects remain intact.`,
    link: '/dashboard',
  });
}

export async function leaveSpace({ spaceId, userId }) {
  const { error } = await supabase
    .from('space_members')
    .delete()
    .eq('space_id', spaceId)
    .eq('user_id', userId);

  if (error) throw error;

  await supabase
    .from('subject_space_shares')
    .delete()
    .eq('space_id', spaceId)
    .eq('shared_by', userId);
}

export async function transferSpaceOwnership(spaceId, newOwnerId) {
  const { error } = await supabase.rpc('transfer_space_ownership', {
    p_space_id: spaceId,
    p_new_owner_id: newOwnerId,
  });
  if (error) throw error;
}

export async function deleteSpace(spaceId) {
  const { error } = await supabase.from('spaces').delete().eq('id', spaceId);
  if (error) throw error;
}
