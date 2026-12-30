import { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import {
  Send,
  Trash2,
  MessageSquare,
  UserPlus,
  Lock,
  Users,
  Image,
  Ban,
  Unlock,
  ArrowDown,
  CheckCheck,
  Phone,
  Video,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCall } from '../context/CallContext';
import { supabase } from '../supabase/client';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import BookLoader from '../components/BookLoader';
import { getLocalCached, setLocalCached, dedupeRequest } from '../utils/cache';
import GifPicker, { isGifMessage, getGifUrl } from '../components/GifPicker';
import UserProfileModal from '../components/UserProfileModal';
import { renderChatText } from '../utils/chatLinks';
import {
  getFriendsAndRequests,
  getDmConversations,
  getDirectMessagesPage,
  sendDirectMessage,
  markDirectMessagesRead,
  deleteDirectMessage,
  sendFriendRequest,
  getChatBlockStatus,
  closeDirectChat,
  reopenDirectChat,
} from '../services/socialService';

export default function FriendChatPage() {
  const { friendId } = useParams();
  const { user, activeProfile, activeProfileId, isActingAsStudySpace } = useAuth();
  const profile = activeProfile;
  const actorId = activeProfileId || user?.id;
  const { toast } = useToast();
  const { startCall } = useCall();
  const navigate = useNavigate();

  const [friends, setFriends] = useState([]);
  const [dmPartners, setDmPartners] = useState([]);
  const [outgoingIds, setOutgoingIds] = useState(new Set());
  const [selectedUser, setSelectedUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [blockStatus, setBlockStatus] = useState({ closedByMe: false, closedByOther: false });
  const [text, setText] = useState('');
  const [gifOpen, setGifOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingChat, setLoadingChat] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [sending, setSending] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [unreadIncoming, setUnreadIncoming] = useState(0);
  const [otherTyping, setOtherTyping] = useState(false);
  const bottomRef = useRef(null);
  const messagesBoxRef = useRef(null);
  const messagesContentRef = useRef(null);
  const typingChannelRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const typingClearTimerRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const pendingScrollModeRef = useRef(null);
  const initializedChatIdRef = useRef(null);
  const activeChatIdRef = useRef(null);
  const loadReqIdRef = useRef(0);
  const loadingOlderRef = useRef(false);

  const scrollToBottom = useCallback((behavior = 'auto') => {
    const box = messagesBoxRef.current;
    if (!box) return;
    box.scrollTo({
      top: box.scrollHeight,
      behavior: behavior === 'smooth' ? 'smooth' : 'auto',
    });
    if (behavior !== 'smooth') {
      isNearBottomRef.current = true;
      setShowScrollBtn(false);
      setUnreadIncoming(0);
    }
  }, []);

  const bumpConversationToTop = useCallback((partner, isoTime) => {
    setDmPartners((prev) => {
      const existing = prev.find((p) => p.id === partner.id);
      const updated = existing
        ? { ...existing, last_message_at: isoTime }
        : { ...partner, unread_count: 0, last_message_at: isoTime };
      return [updated, ...prev.filter((p) => p.id !== partner.id)];
    });
  }, []);

  const loadContacts = useCallback(async () => {
    if (!actorId) return;
    const cacheKey = `dm_contacts:${actorId}`;
    const cached = getLocalCached(cacheKey);
    if (cached) {
      setFriends(cached.friends || []);
      setDmPartners(cached.dms || []);
      setOutgoingIds(new Set(cached.outgoingIds || []));
      setLoadingList(false);
    } else {
      setFriends([]);
      setDmPartners([]);
      setLoadingList(true);
    }
    try {
      const [data, dms] = await dedupeRequest(cacheKey, () =>
        Promise.all([
          getFriendsAndRequests(actorId),
          getDmConversations(isActingAsStudySpace).catch(() => []),
        ])
      );
      setFriends(data.friends);
      setDmPartners(dms);
      const outIds = data.outgoing.map((r) => r.receiver_id);
      setOutgoingIds(new Set(outIds));
      setLocalCached(cacheKey, { friends: data.friends, dms, outgoingIds: outIds });

      const allKnown = [...dms];
      for (const f of data.friends) {
        if (!allKnown.some((p) => p.id === f.id)) {
          allKnown.push({ ...f, unread_count: 0 });
        }
      }

      if (friendId) {
        const match = allKnown.find((f) => f.id === friendId);
        if (match) {
          setSelectedUser(match);
        } else {
          const { data: prof } = await supabase
            .from('profiles')
            .select('id, username, nickname, avatar_url, is_verified')
            .eq('id', friendId)
            .single();
          if (prof) setSelectedUser(prof);
        }
      } else if (allKnown.length > 0 && !selectedUser) {
        setSelectedUser(allKnown[0]);
      }
    } catch (err) {
      toast(err.message || 'Failed to load chats.', 'error');
    } finally {
      setLoadingList(false);
    }
  }, [actorId, isActingAsStudySpace, friendId, toast]);

  useEffect(() => {
    setSelectedUser(null);
    loadContacts();
  }, [loadContacts]);

  const loadMessages = useCallback(
    async (targetUser, { background = false } = {}) => {
      if (!actorId || !targetUser) return;
      const chatId = targetUser.id;
      const reqId = ++loadReqIdRef.current;
      const cacheKey = `dm_msgs:${actorId}:${chatId}`;

      try {
        const [{ messages: freshMsgs, hasMore: more }, blk] = await Promise.all([
          getDirectMessagesPage(actorId, chatId, {
            limit: 40,
            asStudySpace: isActingAsStudySpace,
          }),
          getChatBlockStatus(actorId, chatId).catch(() => ({
            closedByMe: false,
            closedByOther: false,
          })),
        ]);

        if (activeChatIdRef.current !== chatId || loadReqIdRef.current !== reqId) return;

        setLocalCached(cacheKey, { messages: freshMsgs, hasMore: more });
        setHasMore(more);
        setBlockStatus(blk);

        // If this is the first render of messages (uncached), position instantly at bottom
        if (initializedChatIdRef.current !== chatId) {
          pendingScrollModeRef.current = 'initial';
        } else if (background && isNearBottomRef.current) {
          pendingScrollModeRef.current = 'instant-if-near';
        }
        setMessages(freshMsgs);

        await markDirectMessagesRead(actorId, chatId, isActingAsStudySpace);
        setDmPartners((prev) =>
          prev.map((p) => (p.id === chatId ? { ...p, unread_count: 0 } : p))
        );
      } catch (err) {
        if (activeChatIdRef.current === chatId && !background && !getLocalCached(cacheKey)) {
          toast(err.message || 'Failed to load messages.', 'error');
        }
      } finally {
        if (activeChatIdRef.current === chatId && loadReqIdRef.current === reqId) {
          setLoadingChat(false);
        }
      }
    },
    [actorId, isActingAsStudySpace, toast]
  );

  // Switch conversation immediately with per-conversation cache & race-condition guard
  useEffect(() => {
    const chatId = selectedUser?.id || null;
    activeChatIdRef.current = chatId;
    initializedChatIdRef.current = null;
    loadingOlderRef.current = false;
    setLoadingOlder(false);
    setUnreadIncoming(0);
    setShowScrollBtn(false);
    isNearBottomRef.current = true;

    if (!selectedUser || !actorId) {
      setMessages([]);
      setHasMore(false);
      setLoadingChat(false);
      return;
    }

    const cacheKey = `dm_msgs:${actorId}:${chatId}`;
    const cached = getLocalCached(cacheKey);
    if (cached?.messages) {
      pendingScrollModeRef.current = 'initial';
      setMessages(cached.messages);
      setHasMore(Boolean(cached.hasMore));
      setLoadingChat(false);
      loadMessages(selectedUser, { background: true });
    } else {
      setMessages([]);
      setHasMore(false);
      setLoadingChat(true);
      pendingScrollModeRef.current = 'initial';
      loadMessages(selectedUser, { background: false });
    }
  }, [selectedUser, actorId, loadMessages]);

  // Coordinated pre-paint scroll positioning
  useLayoutEffect(() => {
    const el = messagesBoxRef.current;
    if (!el || !selectedUser || loadingChat) return;

    const mode = pendingScrollModeRef.current;
    if (!mode) return;
    pendingScrollModeRef.current = null;

    if (mode === 'initial' || mode === 'instant-if-near') {
      initializedChatIdRef.current = selectedUser.id;
      el.scrollTop = el.scrollHeight;
      isNearBottomRef.current = true;
      setShowScrollBtn(false);
      setUnreadIncoming(0);
    } else if (mode === 'send') {
      el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
      isNearBottomRef.current = true;
      setShowScrollBtn(false);
      setUnreadIncoming(0);
    } else if (mode === 'realtime') {
      if (isNearBottomRef.current) {
        el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
        setUnreadIncoming(0);
      }
    } else if (typeof mode === 'object' && mode.type === 'prepend') {
      const delta = el.scrollHeight - mode.prevScrollHeight;
      el.scrollTop = mode.prevScrollTop + delta;
    }
  }, [messages, selectedUser, loadingChat]);

  // Keep bottom pinned when dynamic media (images/GIFs/fonts/mobile keyboard) changes content height
  useEffect(() => {
    const el = messagesBoxRef.current;
    const contentEl = messagesContentRef.current;
    if (!el || !contentEl || typeof ResizeObserver === 'undefined') return;

    const observer = new ResizeObserver(() => {
      if (isNearBottomRef.current) {
        const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
        if (Math.abs(dist) > 2) {
          el.scrollTop = el.scrollHeight;
        }
      }
    });
    observer.observe(contentEl);
    observer.observe(el);
    return () => observer.disconnect();
  }, [selectedUser?.id]);

  const loadOlderMessages = useCallback(async () => {
    if (!actorId || !selectedUser || !hasMore || loadingOlderRef.current || messages.length === 0) {
      return;
    }
    const el = messagesBoxRef.current;
    if (!el) return;

    loadingOlderRef.current = true;
    setLoadingOlder(true);
    const chatId = selectedUser.id;
    const oldest = messages[0];
    const prevScrollHeight = el.scrollHeight;
    const prevScrollTop = el.scrollTop;

    try {
      const { messages: older, hasMore: more } = await getDirectMessagesPage(actorId, chatId, {
        limit: 40,
        beforeCreatedAt: oldest.created_at,
        asStudySpace: isActingAsStudySpace,
      });
      if (activeChatIdRef.current !== chatId) return;

      setHasMore(more);
      if (older.length > 0) {
        pendingScrollModeRef.current = { type: 'prepend', prevScrollHeight, prevScrollTop };
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const uniqueOlder = older.filter((m) => !seen.has(m.id));
          return [...uniqueOlder, ...prev];
        });
      }
    } catch {
      // ignore transient history error
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }, [user, selectedUser, hasMore, messages]);

  const handleMessagesScroll = useCallback(
    (e) => {
      const el = e.currentTarget;
      const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      const nearBottom = distanceFromBottom <= 90;
      isNearBottomRef.current = nearBottom;
      setShowScrollBtn(!nearBottom);
      if (nearBottom) {
        setUnreadIncoming(0);
      }
      if (el.scrollTop <= 80 && hasMore && !loadingOlderRef.current && !loadingChat) {
        loadOlderMessages();
      }
    },
    [hasMore, loadingChat, loadOlderMessages]
  );

  // Typing indicator broadcast channel for active DM
  useEffect(() => {
    setOtherTyping(false);
    if (!supabase || !actorId || !selectedUser) return;
    const roomId = [actorId, selectedUser.id].sort().join('-');
    const ch = supabase
      .channel(`typing-dm-${roomId}`)
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.user_id !== selectedUser.id) return;
        const isTyping = Boolean(payload.typing);
        setOtherTyping(isTyping);
        if (typingClearTimerRef.current) clearTimeout(typingClearTimerRef.current);
        if (isTyping) {
          typingClearTimerRef.current = setTimeout(() => setOtherTyping(false), 3500);
        }
      })
      .subscribe();
    typingChannelRef.current = ch;
    return () => {
      if (typingClearTimerRef.current) clearTimeout(typingClearTimerRef.current);
      typingChannelRef.current = null;
      supabase.removeChannel(ch);
    };
  }, [actorId, selectedUser]);

  const notifyTyping = useCallback(
    (isTyping) => {
      const ch = typingChannelRef.current;
      if (!ch || !actorId) return;
      const now = Date.now();
      if (isTyping && now - lastTypingSentRef.current < 1200) return;
      lastTypingSentRef.current = isTyping ? now : 0;
      ch.send({
        type: 'broadcast',
        event: 'typing',
        payload: { user_id: actorId, typing: isTyping },
      }).catch(() => {});
    },
    [actorId]
  );

  // Listen for incoming DMs from anyone so new message requests appear in sidebar immediately
  useEffect(() => {
    if (!supabase || !actorId) return;
    const channel = supabase
      .channel(`dm-page-${actorId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const row = payload.new || payload.old;
          if (!row) return;
          if (row.sender_id !== actorId && row.receiver_id !== actorId) return;

          if (
            selectedUser &&
            ((row.sender_id === actorId && row.receiver_id === selectedUser.id) ||
              (row.sender_id === selectedUser.id && row.receiver_id === actorId))
          ) {
            if (payload.eventType === 'UPDATE' && payload.new) {
              setMessages((prev) =>
                prev.map((m) => (m.id === payload.new.id ? { ...m, ...payload.new } : m))
              );
            } else if (payload.eventType === 'DELETE' && payload.old) {
              setMessages((prev) => prev.filter((m) => m.id !== payload.old.id));
            } else if (payload.eventType === 'INSERT' && payload.new) {
              const incoming = payload.new;
              if (!isNearBottomRef.current && incoming.sender_id === selectedUser.id) {
                setUnreadIncoming((c) => c + 1);
              }
              pendingScrollModeRef.current = 'realtime';
              setMessages((prev) => {
                if (prev.some((m) => m.id === incoming.id)) return prev;
                const withoutOpt = prev.filter(
                  (m) =>
                    !(
                      String(m.id).startsWith('opt-') &&
                      m.sender_id === incoming.sender_id &&
                      m.content === incoming.content
                    )
                );
                const next = [...withoutOpt, incoming];
                setLocalCached(`dm_msgs:${actorId}:${selectedUser.id}`, {
                  messages: next.slice(-40),
                  hasMore,
                });
                return next;
              });
              if (incoming.sender_id === selectedUser.id) {
                markDirectMessagesRead(actorId, selectedUser.id, isActingAsStudySpace).catch(() => {});
              }
              bumpConversationToTop(selectedUser, incoming.created_at || new Date().toISOString());
            }
          } else {
            loadContacts();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, selectedUser, hasMore, loadContacts, bumpConversationToTop]);

  const sidebarUsers = useMemo(() => {
    const map = new Map();
    for (const p of dmPartners) {
      map.set(p.id, p);
    }
    for (const f of friends) {
      if (!map.has(f.id)) {
        map.set(f.id, { ...f, unread_count: 0, last_message_at: null });
      } else {
        const existing = map.get(f.id);
        map.set(f.id, {
          ...f,
          ...existing,
          is_gold_verified: f.is_gold_verified ?? existing.is_gold_verified,
          verified_note: f.verified_note ?? existing.verified_note,
          affiliated_by: f.affiliated_by ?? existing.affiliated_by,
          is_platform_owner: f.is_platform_owner ?? existing.is_platform_owner,
        });
      }
    }
    if (selectedUser && !map.has(selectedUser.id)) {
      map.set(selectedUser.id, { ...selectedUser, unread_count: 0, last_message_at: null });
    }
    return Array.from(map.values()).sort((a, b) => {
      const ta = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
      const tb = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
      return tb - ta;
    });
  }, [dmPartners, friends, selectedUser]);

  const isFriend = Boolean(selectedUser && friends.some((f) => f.id === selectedUser.id));
  const mySentCount = messages.filter((m) => m.sender_id === actorId).length;
  const isBlocked = blockStatus.closedByMe || blockStatus.closedByOther;
  const blockedByPreFriendLimit = Boolean(selectedUser && !isFriend && mySentCount >= 1);

  const handleSend = async (e, overrideContent = null) => {
    e?.preventDefault();
    const trimmed = (overrideContent ?? text).trim();
    if (!trimmed || sending || !selectedUser || blockedByPreFriendLimit || isBlocked) return;

    const targetChat = selectedUser;
    const optId = `opt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const optimisticMsg = {
      id: optId,
      sender_id: actorId,
      receiver_id: targetChat.id,
      content: trimmed,
      created_at: new Date().toISOString(),
      is_read: false,
      pending: true,
    };

    pendingScrollModeRef.current = 'send';
    setMessages((prev) => [...prev, optimisticMsg]);
    if (!overrideContent) setText('');
    setGifOpen(false);
    setSending(true);

    try {
      const msg = await sendDirectMessage(targetChat.id, trimmed, isActingAsStudySpace);
      setMessages((prev) => {
        const alreadyHasReal = prev.some((m) => m.id === msg.id);
        const next = alreadyHasReal
          ? prev.filter((m) => m.id !== optId)
          : prev.map((m) => (m.id === optId ? msg : m));
        setLocalCached(`dm_msgs:${actorId}:${targetChat.id}`, {
          messages: next.slice(-40),
          hasMore,
        });
        return next;
      });
      bumpConversationToTop(targetChat, msg.created_at || new Date().toISOString());
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optId));
      if (!overrideContent) setText(trimmed);
      toast(err.message || 'Could not send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (msg) => {
    try {
      await deleteDirectMessage(msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err) {
      toast(err.message || 'Could not delete message.', 'error');
    }
  };

  const handleToggleBlock = async () => {
    if (!selectedUser) return;
    try {
      if (blockStatus.closedByMe) {
        await reopenDirectChat(user.id, selectedUser.id);
        setBlockStatus((prev) => ({ ...prev, closedByMe: false }));
        toast(`Unblocked ${selectedUser.nickname}.`, 'success');
      } else {
        if (
          !window.confirm(
            `Block ${selectedUser.nickname}? They will not be able to send messages to your inbox until you unblock them.`
          )
        ) {
          return;
        }
        await closeDirectChat(user.id, selectedUser.id);
        setBlockStatus((prev) => ({ ...prev, closedByMe: true }));
        toast(`Blocked ${selectedUser.nickname}.`, 'info');
      }
    } catch (err) {
      toast(err.message || 'Could not update block status.', 'error');
    }
  };

  const handleAddFriend = async () => {
    if (!selectedUser) return;
    try {
      await sendFriendRequest({
        senderId: user.id,
        receiverId: selectedUser.id,
        senderNickname: profile?.nickname || profile?.username,
      });
      setOutgoingIds((prev) => new Set(prev).add(selectedUser.id));
      toast(`Friend request sent to ${selectedUser.nickname}.`, 'success');
    } catch (err) {
      toast(err.message || 'Could not send request.', 'error');
    }
  };

  const formatTime = (iso) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div className="friend-chat-page">
      <div style={{ marginBottom: 12, flexShrink: 0 }}>
        <h1 style={{ margin: '0 0 2px', fontSize: 22, fontWeight: 700 }}>Friend Chat</h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Chat directly with your StudySpace friends and incoming message requests.
        </p>
      </div>

      <div className="friend-chat-layout">
        {/* Left Sidebar: Friends & Incoming DM Partners */}
        <div className="friend-chat-list">
          <div
            style={{
              padding: '12px 14px',
              borderBottom: '1px solid var(--border)',
              fontWeight: 600,
              fontSize: 13,
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>Conversations ({sidebarUsers.length})</span>
            <Link to="/friends" style={{ color: 'var(--accent)', fontSize: 12 }}>
              Find Friends
            </Link>
          </div>

          {loadingList ? (
            <BookLoader size="section" label="Loading chats..." />
          ) : sidebarUsers.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Users size={24} style={{ opacity: 0.5, marginBottom: 6 }} />
              <p style={{ margin: '0 0 10px', fontSize: 13 }}>No conversations yet.</p>
              <Link to="/friends" className="btn btn-primary btn-sm">
                Find Students
              </Link>
            </div>
          ) : (
            sidebarUsers.map((f) => {
              const active = selectedUser?.id === f.id;
              const isUserFriend = friends.some((fr) => fr.id === f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  className={`friend-chat-item ${active ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedUser(f);
                    navigate(`/chat/${f.id}`);
                  }}
                >
                  <Avatar src={f.avatar_url} name={f.nickname} size={36} />
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        fontSize: 13.5,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {f.nickname}
                      </span>
                      <VerifiedBadge profile={f} size={13} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      @{f.username} {!isUserFriend && '• Message request'}
                    </div>
                  </div>
                  {f.unread_count > 0 && (
                    <span className="badge badge-accent">{f.unread_count}</span>
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Right Panel: Chat Conversation */}
        <div className="friend-chat-pane">
          {!selectedUser ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text-secondary)',
                padding: 24,
              }}
            >
              <MessageSquare size={32} style={{ opacity: 0.45, marginBottom: 10 }} />
              <p style={{ margin: 0 }}>Select a conversation on the left to start chatting.</p>
            </div>
          ) : (
            <>
              <div
                style={{
                  padding: '12px 18px',
                  borderBottom: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  backgroundColor: 'var(--bg-surface)',
                }}
              >
                <div
                  style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
                  onClick={() => setProfileModalOpen(true)}
                  title="View profile"
                >
                  <Avatar src={selectedUser.avatar_url} name={selectedUser.nickname} size={34} />
                  <div>
                    <div style={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 5 }}>
                      <span>{selectedUser.nickname}</span>
                      <VerifiedBadge profile={selectedUser} size={14} />
                    </div>
                    <div style={{ fontSize: 12, color: otherTyping ? 'var(--accent)' : 'var(--text-muted)', fontWeight: otherTyping ? 600 : 400 }}>
                      {otherTyping
                        ? 'typing...'
                        : `@${selectedUser.username} ${isFriend ? '• Friends' : '• Not friends yet'}`}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {isFriend && !blockStatus.closedByMe && !blockStatus.closedByOther && (
                    <>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startCall(selectedUser, 'audio')}
                        title="Voice Call"
                      >
                        <Phone size={14} /> Call
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => startCall(selectedUser, 'video')}
                        title="Video Call"
                      >
                        <Video size={14} /> Video
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={`btn btn-sm ${blockStatus.closedByMe ? 'btn-primary' : 'btn-danger-outline'}`}
                    onClick={handleToggleBlock}
                  >
                    {blockStatus.closedByMe ? (
                      <>
                        <Unlock size={13} /> Unblock
                      </>
                    ) : (
                      <>
                        <Ban size={13} /> Block
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                <div
                  ref={messagesBoxRef}
                  className="space-chat-messages"
                  style={{ flex: 1 }}
                  onScroll={handleMessagesScroll}
                >
                  <div
                    ref={messagesContentRef}
                    style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 'auto' }}
                  >
                    {loadingOlder && (
                      <div style={{ display: 'flex', justifyContent: 'center', padding: '4px 0' }}>
                        <BookLoader size="inline" />
                      </div>
                    )}
                    {loadingChat ? (
                      <BookLoader size="section" label="Loading messages..." />
                    ) : messages.length === 0 ? (
                    <div style={{ textAlign: 'center', marginTop: 60, color: 'var(--text-secondary)' }}>
                      <MessageSquare size={28} style={{ opacity: 0.45, marginBottom: 8 }} />
                      <p style={{ margin: 0 }}>
                        {isFriend
                          ? `Say hello to ${selectedUser.nickname}!`
                          : `You can send 1 message to ${selectedUser.nickname} before your friend request is accepted.`}
                      </p>
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isMine = msg.sender_id === actorId;
                      return (
                        <div key={msg.id} className={`chat-row ${isMine ? 'mine' : 'theirs'}`}>
                          {!isMine && (
                            <Avatar
                              src={selectedUser.avatar_url}
                              name={selectedUser.nickname}
                              size={28}
                            />
                          )}
                          <div className="chat-bubble">
                            <div className="chat-sender-meta">
                              <span className="chat-sender-name">
                                {isMine ? 'You' : selectedUser.nickname}
                              </span>
                              <VerifiedBadge profile={isMine ? profile : selectedUser} size={13} />
                            </div>
                            {isGifMessage(msg.content) ? (
                              <img src={getGifUrl(msg.content)} alt="GIF" className="chat-gif" />
                            ) : (
                              <p className="chat-text">{renderChatText(msg.content)}</p>
                            )}
                            <div className="chat-time">
                              <span>{formatTime(msg.created_at)}</span>
                              {isMine && (
                                <span
                                  title={msg.is_read ? 'Seen' : 'Sent'}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    padding: msg.is_read ? '1px 5px' : '0 2px',
                                    borderRadius: 999,
                                    backgroundColor: msg.is_read ? '#ffffff' : 'transparent',
                                    color: msg.is_read ? '#0095F6' : 'var(--text-muted)',
                                    boxShadow: msg.is_read ? '0 1px 2px rgba(0,0,0,0.12)' : 'none',
                                  }}
                                >
                                  <CheckCheck size={15} strokeWidth={2.6} />
                                </span>
                              )}
                              {isMine && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(msg)}
                                  title="Delete message"
                                  style={{
                                    background: 'transparent',
                                    border: 'none',
                                    padding: 0,
                                    color: 'var(--text-muted)',
                                    display: 'inline-flex',
                                  }}
                                >
                                  <Trash2 size={12} />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                  {otherTyping && (
                    <div className="chat-row theirs">
                      <Avatar
                        src={selectedUser.avatar_url}
                        name={selectedUser.nickname}
                        size={28}
                      />
                      <div className="chat-bubble" style={{ padding: '10px 14px' }}>
                        <div className="typing-dots" aria-label="typing">
                          <span className="typing-dot" />
                          <span className="typing-dot" />
                          <span className="typing-dot" />
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={bottomRef} />
                  </div>
                </div>

                {showScrollBtn && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => scrollToBottom('smooth')}
                    style={{
                      position: 'absolute',
                      bottom: 12,
                      right: 16,
                      boxShadow: 'var(--shadow-md)',
                    }}
                  >
                    <ArrowDown size={14} />{' '}
                    {unreadIncoming > 0
                      ? `${unreadIncoming} new message${unreadIncoming === 1 ? '' : 's'}`
                      : 'Scroll to bottom'}
                  </button>
                )}
              </div>

              {isBlocked ? (
                <div
                  className="space-chat-input-bar"
                  style={{ justifyContent: 'center', color: 'var(--danger)', fontSize: 13 }}
                >
                  {blockStatus.closedByMe
                    ? 'You blocked this user. Unblock to send or receive messages.'
                    : 'You cannot send messages to this user.'}
                </div>
              ) : blockedByPreFriendLimit ? (
                <div
                  className="space-chat-input-bar"
                  style={{
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 8,
                    padding: '14px 16px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 13.5,
                      color: 'var(--text-secondary)',
                    }}
                  >
                    <Lock size={14} />
                    <span>You can send more messages after your friend request is accepted.</span>
                  </div>
                  {!outgoingIds.has(selectedUser.id) && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleAddFriend}
                    >
                      <UserPlus size={14} /> Send Friend Request
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ position: 'relative' }}>
                  {!isFriend && (
                    <div
                      style={{
                        padding: '6px 14px',
                        fontSize: 12,
                        color: 'var(--text-muted)',
                        backgroundColor: 'var(--bg-subtle)',
                        borderTop: '1px solid var(--border)',
                      }}
                    >
                      You can send 1 message before your friend request is accepted.
                    </div>
                  )}
                  {gifOpen && (
                    <GifPicker
                      onClose={() => setGifOpen(false)}
                      onSelectGif={(url) => handleSend(null, `[gif]${url}`)}
                    />
                  )}
                  <form className="space-chat-input-bar" onSubmit={handleSend}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ height: 38 }}
                      onClick={() => setGifOpen((o) => !o)}
                      title="Send GIF"
                    >
                      <Image size={15} /> GIF
                    </button>
                    <textarea
                      className="form-input"
                      rows={1}
                      placeholder={`Message ${selectedUser.nickname}...`}
                      value={text}
                      onChange={(e) => {
                        const val = e.target.value;
                        setText(val);
                        notifyTyping(Boolean(val.trim()));
                      }}
                      onBlur={() => notifyTyping(false)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          notifyTyping(false);
                          handleSend();
                        }
                      }}
                      style={{ resize: 'none', minHeight: 38, maxHeight: 110 }}
                    />
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={sending || !text.trim()}
                      style={{ height: 38 }}
                    >
                      <Send size={15} /> Send
                    </button>
                  </form>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <UserProfileModal
        isOpen={profileModalOpen}
        onClose={() => setProfileModalOpen(false)}
        userId={selectedUser?.id}
      />
    </div>
  );
}
