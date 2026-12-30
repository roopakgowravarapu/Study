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
        owner:profiles!spaces_owner_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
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

export async function joinSpaceByCode(spaceCode, asStudySpace = false) {
  if (asStudySpace) {
    throw new Error('The official StudySpace account cannot join Spaces.');
  }
  const cleanCode = spaceCode.trim().toUpperCase();
  if (!cleanCode) throw new Error('Please enter a Space ID.');

  const { data, error } = await supabase.rpc('request_join_space_by_code', {
    p_space_code: cleanCode,
    p_as_studyspace: false,
  });

  if (error) throw new Error(error.message || 'Could not request to join Space.');
  return data; // { status: 'joined' | 'pending', space }
}

export async function getSpaceJoinRequests(spaceId) {
  const { data, error } = await supabase
    .from('space_join_requests')
    .select(
      `
      id,
      space_id,
      user_id,
      status,
      created_at,
      requester:profiles!space_join_requests_user_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by)
    `
    )
    .eq('space_id', spaceId)
    .eq('status', 'pending')
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function respondSpaceJoinRequest(requestId, accept) {
  const { error } = await supabase.rpc('respond_space_join_request', {
    p_request_id: requestId,
    p_accept: accept,
  });
  if (error) throw error;
}

export async function ownerAddFriendToSpace(spaceId, friendId) {
  const { error } = await supabase.rpc('owner_add_friend_to_space', {
    p_space_id: spaceId,
    p_friend_id: friendId,
  });
  if (error) throw error;
}

export async function setSpaceMemberChatMuted(spaceId, userId, muted) {
  const { error } = await supabase.rpc('set_space_member_chat_muted', {
    p_space_id: spaceId,
    p_user_id: userId,
    p_muted: muted,
  });
  if (error) throw error;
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
      is_verified,
      chat_muted,
      joined_at,
      user_id,
      profile:profiles!space_members_user_id_fkey(id, username, nickname, avatar_url, bio, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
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
  if (updates.chat_enabled !== undefined) payload.chat_enabled = Boolean(updates.chat_enabled);
  if (updates.require_approval !== undefined) payload.require_approval = Boolean(updates.require_approval);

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

// ============================================================================
// SPACE COMMON RESOURCES (Shared upload area visible to all & future members)
// ============================================================================

export async function getSpaceCommonFolders(spaceId) {
  const { data, error } = await supabase
    .from('space_common_folders')
    .select('*')
    .eq('space_id', spaceId)
    .order('name', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function createSpaceCommonFolder({ spaceId, parentFolderId, name, userId }) {
  const { data, error } = await supabase
    .from('space_common_folders')
    .insert({
      space_id: spaceId,
      parent_folder_id: parentFolderId || null,
      name: name.trim(),
      created_by: userId,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function renameSpaceCommonFolder(folderId, name) {
  const { data, error } = await supabase
    .from('space_common_folders')
    .update({ name: name.trim() })
    .eq('id', folderId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSpaceCommonFolder(folderId, spaceId) {
  const { data: allFolders } = await supabase
    .from('space_common_folders')
    .select('id, parent_folder_id')
    .eq('space_id', spaceId);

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
    .from('space_common_resources')
    .select('storage_path')
    .in('folder_id', folderIds)
    .not('storage_path', 'is', null);

  if (files && files.length > 0) {
    const paths = files.map((f) => f.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await supabase.storage.from('study-resources').remove(paths);
    }
  }

  const { error } = await supabase.from('space_common_folders').delete().eq('id', folderId);
  if (error) throw error;
}

export async function getSpaceCommonResources(spaceId) {
  const { data, error } = await supabase
    .from('space_common_resources')
    .select(
      `
      *,
      uploader:profiles!space_common_resources_uploaded_by_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .eq('space_id', spaceId)
    .order('created_at', { ascending: false });

  if (error) throw error;
  return data || [];
}

export async function uploadSpaceCommonFile({ file, userId, spaceId, folderId }) {
  if (!file) throw new Error('No file selected.');
  if (file.size > 50 * 1024 * 1024) {
    throw new Error('File exceeds the 50 MB upload limit.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const uniquePrefix = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const storagePath = `space-common/${spaceId}/${userId}/${uniquePrefix}_${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from('study-resources')
    .upload(storagePath, file, {
      contentType: file.type || 'application/octet-stream',
      upsert: false,
    });

  if (uploadError) throw uploadError;

  const { data, error: dbError } = await supabase
    .from('space_common_resources')
    .insert({
      space_id: spaceId,
      folder_id: folderId || null,
      uploaded_by: userId,
      file_name: file.name,
      storage_path: storagePath,
      mime_type: file.type || 'application/octet-stream',
      file_size: file.size,
      resource_type: 'file',
      external_url: null,
    })
    .select(
      `
      *,
      uploader:profiles!space_common_resources_uploaded_by_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .single();

  if (dbError) {
    await supabase.storage.from('study-resources').remove([storagePath]);
    throw dbError;
  }

  return data;
}

export async function addSpaceCommonLink({ title, url, userId, spaceId, folderId }) {
  let cleanUrl = url.trim();
  if (!/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`;
  }

  const { data, error } = await supabase
    .from('space_common_resources')
    .insert({
      space_id: spaceId,
      folder_id: folderId || null,
      uploaded_by: userId,
      file_name: title.trim(),
      storage_path: null,
      mime_type: 'text/uri-list',
      file_size: 0,
      resource_type: 'link',
      external_url: cleanUrl,
    })
    .select(
      `
      *,
      uploader:profiles!space_common_resources_uploaded_by_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .single();

  if (error) throw error;
  return data;
}

export async function renameSpaceCommonResource(resourceId, newName) {
  const { data, error } = await supabase
    .from('space_common_resources')
    .update({ file_name: newName.trim() })
    .eq('id', resourceId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSpaceCommonResource(resource) {
  if (resource.storage_path) {
    await supabase.storage.from('study-resources').remove([resource.storage_path]);
  }
  const { error } = await supabase.from('space_common_resources').delete().eq('id', resource.id);
  if (error) throw error;
}

export async function getSpaceCommonPreviewUrl(resource) {
  if (resource.resource_type === 'link') {
    return resource.external_url;
  }
  const { data, error } = await supabase.storage
    .from('study-resources')
    .createSignedUrl(resource.storage_path, 300);
  if (error) throw error;
  return data.signedUrl;
}

export async function downloadSpaceCommonResource(resource) {
  const { data, error } = await supabase.storage
    .from('study-resources')
    .createSignedUrl(resource.storage_path, 120, {
      download: resource.file_name,
    });
  if (error) throw error;
  const link = document.createElement('a');
  link.href = data.signedUrl;
  link.download = resource.file_name;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// ============================================================================
// SPACE CHAT MESSAGES
// ============================================================================

export async function getSpaceMessages(spaceId) {
  const { data, error } = await supabase
    .from('space_messages')
    .select(
      `
      *,
      sender:profiles!space_messages_sender_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .eq('space_id', spaceId)
    .order('created_at', { ascending: true })
    .limit(200);

  if (error) throw error;
  return data || [];
}

export async function sendSpaceMessage({ spaceId, senderId, content }) {
  const { data, error } = await supabase
    .from('space_messages')
    .insert({
      space_id: spaceId,
      sender_id: senderId,
      content: content.trim(),
    })
    .select(
      `
      *,
      sender:profiles!space_messages_sender_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
    `
    )
    .single();

  if (error) throw error;
  return data;
}

// ============================================================================
// SEM EXAM COUNTDOWNS
// ============================================================================

export async function getSpaceExamCountdowns(spaceId) {
  const { data, error } = await supabase
    .from('space_exam_countdowns')
    .select('*')
    .eq('space_id', spaceId)
    .order('exam_date', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function getDashboardExamCountdowns() {
  const { data, error } = await supabase
    .from('space_exam_countdowns')
    .select('*, space:spaces(id, name)')
    .eq('show_on_dashboard', true)
    .order('exam_date', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function createSpaceExamCountdown({
  spaceId,
  createdBy,
  examName,
  examDate,
  showOnDashboard,
}) {
  const { data, error } = await supabase
    .from('space_exam_countdowns')
    .insert({
      space_id: spaceId,
      created_by: createdBy,
      exam_name: examName.trim(),
      exam_date: examDate,
      show_on_dashboard: Boolean(showOnDashboard),
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSpaceExamCountdown(countdownId) {
  const { error } = await supabase.from('space_exam_countdowns').delete().eq('id', countdownId);
  if (error) throw error;
}

// ============================================================================
// SPACE STUDY SCHEDULES
// ============================================================================

export async function getSpaceSchedules(spaceId) {
  const { data, error } = await supabase
    .from('space_schedules')
    .select(
      `
      *,
      creator:profiles!space_schedules_created_by_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by)
    `
    )
    .eq('space_id', spaceId)
    .order('scheduled_for', { ascending: true });

  if (error) throw error;
  return data || [];
}

export async function createSpaceSchedule({
  spaceId,
  createdBy,
  title,
  description,
  scheduledFor,
  resourceUrl,
}) {
  let cleanUrl = (resourceUrl || '').trim();
  if (cleanUrl && !/^https?:\/\//i.test(cleanUrl)) {
    cleanUrl = `https://${cleanUrl}`;
  }

  const { data, error } = await supabase
    .from('space_schedules')
    .insert({
      space_id: spaceId,
      created_by: createdBy,
      title: title.trim(),
      description: (description || '').trim(),
      scheduled_for: scheduledFor,
      resource_url: cleanUrl,
    })
    .select(
      `
      *,
      creator:profiles!space_schedules_created_by_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by)
    `
    )
    .single();

  if (error) throw error;
  return data;
}

export async function deleteSpaceSchedule(scheduleId) {
  const { error } = await supabase.from('space_schedules').delete().eq('id', scheduleId);
  if (error) throw error;
}

export async function deleteSpaceMessage(messageId) {
  const { error } = await supabase.from('space_messages').delete().eq('id', messageId);
  if (error) throw error;
}

export async function markSpaceChatRead(spaceId) {
  const { error } = await supabase.rpc('mark_space_chat_read', { p_space_id: spaceId });
  if (error) throw error;
}

export async function getMySpaceUnreadCounts() {
  const { data, error } = await supabase.rpc('get_my_space_unread_counts');
  if (error) throw error;
  const map = {};
  for (const row of data || []) {
    map[row.space_id] = Number(row.unread_count || 0);
  }
  return map;
}
