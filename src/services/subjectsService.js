import { supabase } from '../supabase/client';
import { BUILTIN_BANNERS } from '../utils/banners';
import { setCached } from '../utils/cache';

export async function getMySubjects(userId) {
  const { data, error } = await supabase
    .from('subjects')
    .select(
      `
      *,
      owner:profiles!subjects_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner),
      shares:subject_space_shares(space_id, space:spaces(id, name, space_code))
    `
    )
    .eq('owner_id', userId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  const list = data || [];
  setCached(`my_subjects:${userId}`, list);
  return list;
}

export async function getSubjectById(subjectId) {
  const { data, error } = await supabase
    .from('subjects')
    .select(
      `
      *,
      owner:profiles!subjects_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .eq('id', subjectId)
    .single();

  if (error) throw error;
  setCached(`subject:${subjectId}`, data);
  return data;
}

export async function createSubject({ ownerId, name, description, bannerUrl }) {
  const randomBanner =
    bannerUrl || BUILTIN_BANNERS[Math.floor(Math.random() * BUILTIN_BANNERS.length)].url;

  const { data, error } = await supabase
    .from('subjects')
    .insert({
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

export async function updateSubject(subjectId, updates) {
  const payload = {};
  if (updates.name !== undefined) payload.name = updates.name.trim();
  if (updates.description !== undefined) payload.description = updates.description.trim();
  if (updates.banner_url !== undefined) payload.banner_url = updates.banner_url;

  const { data, error } = await supabase
    .from('subjects')
    .update(payload)
    .eq('id', subjectId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSubject(subjectId) {
  // Fetch all storage paths in this subject so we can clean up private storage objects
  const { data: files } = await supabase
    .from('resources')
    .select('storage_path')
    .eq('subject_id', subjectId)
    .not('storage_path', 'is', null);

  if (files && files.length > 0) {
    const paths = files.map((f) => f.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from('study-resources').remove(paths);
    }
  }

  const { error } = await supabase.from('subjects').delete().eq('id', subjectId);
  if (error) throw error;
}

// ============================================================================
// SUBJECT SHARING WITH SPACES
// ============================================================================

export async function getSubjectShares(subjectId) {
  const { data, error } = await supabase
    .from('subject_space_shares')
    .select('id, space_id, created_at, space:spaces(id, name, space_code)')
    .eq('subject_id', subjectId);

  if (error) throw error;
  return data || [];
}

export async function shareSubjectWithSpace({ subjectId, spaceId, userId, subjectName, spaceName }) {
  const { data, error } = await supabase
    .from('subject_space_shares')
    .insert({
      subject_id: subjectId,
      space_id: spaceId,
      shared_by: userId,
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new Error('Subject is already shared with this Space.');
    throw error;
  }

  // Notify space members (best-effort)
  const { data: members } = await supabase
    .from('space_members')
    .select('user_id')
    .eq('space_id', spaceId)
    .neq('user_id', userId);

  if (members && members.length > 0) {
    const notifications = members.map((m) => ({
      user_id: m.user_id,
      actor_id: userId,
      type: 'subject_shared',
      title: 'New Subject Shared',
      message: `Shared "${subjectName}" in ${spaceName}`,
      link: `/space/${spaceId}/member/${userId}/subject/${subjectId}`,
    }));
    await supabase.from('notifications').insert(notifications);
  }

  return data;
}

export async function unshareSubjectFromSpace({ subjectId, spaceId, userId, subjectName, spaceName }) {
  const { error } = await supabase
    .from('subject_space_shares')
    .delete()
    .eq('subject_id', subjectId)
    .eq('space_id', spaceId);

  if (error) throw error;

  const { data: members } = await supabase
    .from('space_members')
    .select('user_id')
    .eq('space_id', spaceId)
    .neq('user_id', userId);

  if (members && members.length > 0) {
    const notifications = members.map((m) => ({
      user_id: m.user_id,
      actor_id: userId,
      type: 'subject_unshared',
      title: 'Subject Unshared',
      message: `Removed "${subjectName}" from ${spaceName}`,
      link: `/space/${spaceId}`,
    }));
    await supabase.from('notifications').insert(notifications);
  }
}

// ============================================================================
// NESTED FOLDERS
// ============================================================================

export async function getFoldersBySubject(subjectId) {
  const { data, error } = await supabase
    .from('folders')
    .select('*')
    .eq('subject_id', subjectId)
    .order('name', { ascending: true });

  if (error) throw error;
  const list = data || [];
  setCached(`subject_folders:${subjectId}`, list);
  return list;
}

export async function createFolder({ subjectId, parentFolderId, name, userId }) {
  const { data, error } = await supabase
    .from('folders')
    .insert({
      subject_id: subjectId,
      parent_folder_id: parentFolderId || null,
      name: name.trim(),
      created_by: userId,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function renameFolder(folderId, name) {
  const { data, error } = await supabase
    .from('folders')
    .update({ name: name.trim() })
    .eq('id', folderId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function moveFolder(folderId, newParentFolderId) {
  const { data, error } = await supabase
    .from('folders')
    .update({ parent_folder_id: newParentFolderId || null })
    .eq('id', folderId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteFolder(folderId, subjectId) {
  // Find all descendant folder IDs so we can clean up storage files before cascade delete
  const { data: allFolders } = await supabase
    .from('folders')
    .select('id, parent_folder_id')
    .eq('subject_id', subjectId);

  const toDelete = new Set([folderId]);
  let added = true;
  while (added && allFolders) {
    added = false;
    for (const f of allFolders) {
      if (f.parent_folder_id && toDelete.has(f.parent_folder_id) && !toDelete.has(f.id)) {
        toDelete.add(f.id);
        added = true;
      }
    }
  }

  const folderIds = Array.from(toDelete);
  const { data: files } = await supabase
    .from('resources')
    .select('storage_path')
    .in('folder_id', folderIds)
    .not('storage_path', 'is', null);

  if (files && files.length > 0) {
    const paths = files.map((f) => f.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from('study-resources').remove(paths);
    }
  }

  const { error } = await supabase.from('folders').delete().eq('id', folderId);
  if (error) throw error;
}
