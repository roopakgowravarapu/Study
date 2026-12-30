import { supabase } from '../supabase/client';

export async function searchUsersByUsername(query, currentUserId) {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner, created_at')
    .or(`username.ilike.%${q}%,nickname.ilike.%${q}%`)
    .neq('id', currentUserId)
    .limit(20);

  if (error) throw error;
  return data || [];
}

export async function getFriendsAndRequests(userId) {
  const [{ data: friendships, error: fErr }, { data: requests, error: rErr }] = await Promise.all([
    supabase
      .from('friendships')
      .select(
        `
        id,
        created_at,
        user_one:profiles!friendships_user_one_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner),
        user_two:profiles!friendships_user_two_id_fkey(id, username, nickname, avatar_url, is_verified, is_gold_verified, verified_note, affiliated_by, is_platform_owner)
      `
      )
      .or(`user_one_id.eq.${userId},user_two_id.eq.${userId}`),
    supabase
      .from('friend_requests')
      .select(
        `
        id,
        sender_id,
        receiver_id,
        status,
        created_at,
        sender:profiles!friend_requests_sender_id_fkey(id, username, nickname, avatar_url),
        receiver:profiles!friend_requests_receiver_id_fkey(id, username, nickname, avatar_url)
      `
      )
      .eq('status', 'pending')
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`),
  ]);

  if (fErr) throw fErr;
  if (rErr) throw rErr;

  const friends = (friendships || []).map((f) => {
    const friendProfile = f.user_one.id === userId ? f.user_two : f.user_one;
    return { friendship_id: f.id, created_at: f.created_at, ...friendProfile };
  });

  const incoming = (requests || []).filter((r) => r.receiver_id === userId);
  const outgoing = (requests || []).filter((r) => r.sender_id === userId);

  return { friends, incoming, outgoing };
}

export async function sendFriendRequest({ senderId, receiverId, senderNickname }) {
  const { data, error } = await supabase
    .from('friend_requests')
    .insert({
      sender_id: senderId,
      receiver_id: receiverId,
      status: 'pending',
    })
    .select()
    .single();

  if (error) {
    if (error.code === '23505') throw new Error('A friend request already exists.');
    throw error;
  }

  await supabase.from('notifications').insert({
    user_id: receiverId,
    actor_id: senderId,
    type: 'friend_request',
    title: 'New Friend Request',
    message: `${senderNickname || 'A student'} sent you a friend request.`,
    link: '/friends',
  });

  return data;
}

export async function acceptFriendRequest(requestId) {
  const { error } = await supabase.rpc('accept_friend_request', {
    p_request_id: requestId,
  });
  if (error) throw error;
}

export async function rejectOrCancelFriendRequest(requestId) {
  const { error } = await supabase.from('friend_requests').delete().eq('id', requestId);
  if (error) throw error;
}

export async function removeFriend(friendId) {
  const { error } = await supabase.rpc('remove_friendship', {
    p_friend_id: friendId,
  });
  if (error) throw error;
}

// ============================================================================
// NOTIFICATIONS
// ============================================================================

export async function getNotifications(userId, asStudySpace = false) {
  if (asStudySpace) {
    const { data, error } = await supabase.rpc('get_account_notifications', {
      p_as_studyspace: true,
      p_limit: 50,
    });
    if (error) throw error;
    return Array.isArray(data) ? data : [];
  }
  const { data, error } = await supabase
    .from('notifications')
    .select(
      `
      *,
      actor:profiles!notifications_actor_id_fkey(id, username, nickname, avatar_url)
    `
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) throw error;
  return data || [];
}

export async function markNotificationRead(notificationId, asStudySpace = false) {
  if (asStudySpace) {
    const { error } = await supabase.rpc('mark_account_notifications_read', {
      p_as_studyspace: true,
      p_notification_id: notificationId,
    });
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', notificationId);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId, asStudySpace = false) {
  if (asStudySpace) {
    const { error } = await supabase.rpc('mark_account_notifications_read', {
      p_as_studyspace: true,
      p_notification_id: null,
    });
    if (error) throw error;
    return;
  }
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

// ============================================================================
// GLOBAL SEARCH
// ============================================================================

export async function globalSearch(query, userId) {
  const q = query.trim();
  if (!q) {
    return { subjects: [], spaces: [], folders: [], resources: [], members: [] };
  }

  const [subjectsRes, spacesRes, foldersRes, resourcesRes, membersRes] = await Promise.all([
    supabase
      .from('subjects')
      .select('*, owner:profiles!subjects_owner_id_fkey(id, username, nickname)')
      .ilike('name', `%${q}%`)
      .limit(15),
    supabase.from('spaces').select('*').ilike('name', `%${q}%`).limit(15),
    supabase
      .from('folders')
      .select('*, subject:subjects(id, name, owner_id)')
      .ilike('name', `%${q}%`)
      .limit(15),
    supabase
      .from('resources')
      .select(
        '*, owner:profiles!resources_owner_id_fkey(id, username, nickname), subject:subjects(id, name, owner_id)'
      )
      .ilike('file_name', `%${q}%`)
      .limit(20),
    supabase
      .from('profiles')
      .select('id, username, nickname, avatar_url')
      .or(`username.ilike.%${q}%,nickname.ilike.%${q}%`)
      .neq('id', userId)
      .limit(15),
  ]);

  return {
    subjects: subjectsRes.data || [],
    spaces: spacesRes.data || [],
    folders: foldersRes.data || [],
    resources: resourcesRes.data || [],
    members: membersRes.data || [],
  };
}

// ============================================================================
// DIRECT MESSAGES (1-on-1 Chat)
// ============================================================================

export async function getDirectMessagesPage(
  currentUserId,
  otherUserId,
  { limit = 40, beforeCreatedAt = null, asStudySpace = false } = {}
) {
  if (asStudySpace) {
    const { data, error } = await supabase.rpc('get_direct_messages_for_account', {
      p_partner_id: otherUserId,
      p_before: beforeCreatedAt,
      p_limit: limit,
      p_as_studyspace: true,
    });
    if (error) throw error;
    const rows = data || [];
    return {
      messages: rows.slice().reverse(),
      hasMore: rows.length === limit,
    };
  }

  let query = supabase
    .from('direct_messages')
    .select('*')
    .or(
      `and(sender_id.eq.${currentUserId},receiver_id.eq.${otherUserId}),and(sender_id.eq.${otherUserId},receiver_id.eq.${currentUserId})`
    )
    .order('created_at', { ascending: false })
    .limit(limit);

  if (beforeCreatedAt) {
    query = query.lt('created_at', beforeCreatedAt);
  }

  const { data, error } = await query;
  if (error) throw error;
  const rows = data || [];
  return {
    messages: rows.slice().reverse(),
    hasMore: rows.length === limit,
  };
}

export async function getDirectMessages(currentUserId, otherUserId, asStudySpace = false) {
  const { messages } = await getDirectMessagesPage(currentUserId, otherUserId, {
    limit: 40,
    asStudySpace,
  });
  return messages;
}

export async function sendDirectMessage(receiverId, content, asStudySpace = false) {
  const params = {
    p_receiver_id: receiverId,
    p_content: content.trim(),
  };
  if (asStudySpace) {
    params.p_as_studyspace = true;
  }
  const { data, error } = await supabase.rpc('send_direct_message', params);
  if (error) throw new Error(error.message || 'Could not send message.');
  return data;
}

export async function markDirectMessagesRead(currentUserId, otherUserId, asStudySpace = false) {
  if (asStudySpace) {
    await supabase.rpc('mark_direct_messages_read_for_account', {
      p_partner_id: otherUserId,
      p_as_studyspace: true,
    });
    return;
  }
  await supabase
    .from('direct_messages')
    .update({ is_read: true })
    .eq('sender_id', otherUserId)
    .eq('receiver_id', currentUserId)
    .eq('is_read', false);
}

export async function deleteDirectMessage(messageId) {
  const { error } = await supabase.from('direct_messages').delete().eq('id', messageId);
  if (error) throw error;
}

export async function getUserPublicProfile(targetUserId) {
  const { data, error } = await supabase.rpc('get_user_public_profile', {
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  return data;
}

export async function getDmConversations(asStudySpace = false) {
  const { data, error } = await supabase.rpc('get_dm_conversations', {
    p_as_studyspace: Boolean(asStudySpace),
  });
  if (error) throw error;
  return data || [];
}

export async function getChatBlockStatus(currentUserId, otherUserId) {
  const { data, error } = await supabase
    .from('direct_chat_blocks')
    .select('*')
    .or(
      `and(blocker_id.eq.${currentUserId},blocked_id.eq.${otherUserId}),and(blocker_id.eq.${otherUserId},blocked_id.eq.${currentUserId})`
    );
  if (error) throw error;
  const rows = data || [];
  return {
    closedByMe: rows.some((r) => r.blocker_id === currentUserId),
    closedByOther: rows.some((r) => r.blocker_id === otherUserId),
  };
}

export async function closeDirectChat(currentUserId, otherUserId) {
  const { error } = await supabase
    .from('direct_chat_blocks')
    .insert({ blocker_id: currentUserId, blocked_id: otherUserId });
  if (error && error.code !== '23505') throw error;
}

export async function reopenDirectChat(currentUserId, otherUserId) {
  const { error } = await supabase
    .from('direct_chat_blocks')
    .delete()
    .eq('blocker_id', currentUserId)
    .eq('blocked_id', otherUserId);
  if (error) throw error;
}
