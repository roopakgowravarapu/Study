import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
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
import GifPicker, { isGifMessage, getGifUrl } from '../components/GifPicker';
import UserProfileModal from '../components/UserProfileModal';
import { renderChatText } from '../utils/chatLinks';
import {
  getFriendsAndRequests,
  getDmConversations,
  getDirectMessages,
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
  const { user, profile } = useAuth();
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
  const [sending, setSending] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const bottomRef = useRef(null);
  const messagesBoxRef = useRef(null);
  const typingChannelRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const typingClearTimerRef = useRef(null);
  const lastInitialScrollRef = useRef('');

  const scrollToBottom = useCallback((instant = false) => {
    requestAnimationFrame(() => {
      const box = messagesBoxRef.current;
      if (box) {
        if (instant) {
          box.scrollTop = box.scrollHeight;
        } else {
          box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
        }
      } else {
        bottomRef.current?.scrollIntoView({ behavior: instant ? 'auto' : 'smooth' });
      }
    });
  }, []);

  const loadContacts = useCallback(async () => {
    if (!user) return;
    setLoadingList(true);
    try {
      const [data, dms] = await Promise.all([
        getFriendsAndRequests(user.id),
        getDmConversations().catch(() => []),
      ]);
      setFriends(data.friends);
      setDmPartners(dms);
      setOutgoingIds(new Set(data.outgoing.map((r) => r.receiver_id)));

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
  }, [user, friendId, toast]);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  const loadMessages = useCallback(async () => {
    if (!user || !selectedUser) return;
    try {
      const [data, blk] = await Promise.all([
        getDirectMessages(user.id, selectedUser.id),
        getChatBlockStatus(user.id, selectedUser.id).catch(() => ({
          closedByMe: false,
          closedByOther: false,
        })),
      ]);
      setMessages(data);
      setBlockStatus(blk);
      await markDirectMessagesRead(user.id, selectedUser.id);
      setDmPartners((prev) =>
        prev.map((p) => (p.id === selectedUser.id ? { ...p, unread_count: 0 } : p))
      );
    } catch (err) {
      toast(err.message || 'Failed to load messages.', 'error');
    } finally {
      setLoadingChat(false);
    }
  }, [user, selectedUser, toast]);

  useEffect(() => {
    if (selectedUser) {
      setLoadingChat(true);
      loadMessages();
    } else {
      setMessages([]);
    }
  }, [selectedUser, loadMessages]);

  useEffect(() => {
    if (!selectedUser || loadingChat) return;
    const isInitialForChat = lastInitialScrollRef.current !== selectedUser.id;
    if (isInitialForChat) {
      lastInitialScrollRef.current = selectedUser.id;
      scrollToBottom(true);
      setTimeout(() => scrollToBottom(true), 60);
    } else {
      scrollToBottom(false);
    }
  }, [messages.length, selectedUser, loadingChat, scrollToBottom]);

  // Typing indicator broadcast channel for active DM
  useEffect(() => {
    setOtherTyping(false);
    if (!supabase || !user || !selectedUser) return;
    const roomId = [user.id, selectedUser.id].sort().join('-');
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
  }, [user, selectedUser]);

  const notifyTyping = useCallback(
    (isTyping) => {
      const ch = typingChannelRef.current;
      if (!ch || !user) return;
      const now = Date.now();
      if (isTyping && now - lastTypingSentRef.current < 1200) return;
      lastTypingSentRef.current = isTyping ? now : 0;
      ch.send({
        type: 'broadcast',
        event: 'typing',
        payload: { user_id: user.id, typing: isTyping },
      }).catch(() => {});
    },
    [user]
  );

  // Listen for incoming DMs from anyone so new message requests appear in sidebar immediately
  useEffect(() => {
    if (!supabase || !user) return;
    const channel = supabase
      .channel(`dm-page-${user.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const row = payload.new || payload.old;
          if (!row) return;
          if (row.sender_id !== user.id && row.receiver_id !== user.id) return;

          if (
            selectedUser &&
            ((row.sender_id === user.id && row.receiver_id === selectedUser.id) ||
              (row.sender_id === selectedUser.id && row.receiver_id === user.id))
          ) {
            if (payload.eventType === 'UPDATE' && payload.new) {
              setMessages((prev) =>
                prev.map((m) => (m.id === payload.new.id ? { ...m, ...payload.new } : m))
              );
            } else {
              loadMessages();
              if (payload.eventType === 'INSERT' && selectedUser) {
                bumpConversationToTop(selectedUser, row.created_at || new Date().toISOString());
              }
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
  }, [user, selectedUser, loadMessages, loadContacts]);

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
  const mySentCount = messages.filter((m) => m.sender_id === user?.id).length;
  const isBlocked = blockStatus.closedByMe || blockStatus.closedByOther;
  const blockedByPreFriendLimit = Boolean(selectedUser && !isFriend && mySentCount >= 1);

  const bumpConversationToTop = useCallback((partner, isoTime) => {
    setDmPartners((prev) => {
      const existing = prev.find((p) => p.id === partner.id);
      const updated = existing
        ? { ...existing, last_message_at: isoTime }
        : { ...partner, unread_count: 0, last_message_at: isoTime };
      return [updated, ...prev.filter((p) => p.id !== partner.id)];
    });
  }, []);

  const handleSend = async (e, overrideContent = null) => {
    e?.preventDefault();
    const trimmed = (overrideContent ?? text).trim();
    if (!trimmed || sending || !selectedUser || blockedByPreFriendLimit || isBlocked) return;

    setSending(true);
    try {
      const msg = await sendDirectMessage(selectedUser.id, trimmed);
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      bumpConversationToTop(selectedUser, msg.created_at || new Date().toISOString());
      if (!overrideContent) setText('');
      setGifOpen(false);
    } catch (err) {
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
    <div>
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700 }}>Friend Chat</h1>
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
            <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: 13 }}>
              Loading chats...
            </div>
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
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
                    setShowScrollBtn(!nearBottom);
                  }}
                >
                  {loadingChat ? (
                    <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: 40 }}>
                      Loading messages...
                    </div>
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
                      const isMine = msg.sender_id === user?.id;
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

                {showScrollBtn && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={scrollToBottom}
                    style={{
                      position: 'absolute',
                      bottom: 12,
                      right: 16,
                      boxShadow: 'var(--shadow-md)',
                    }}
                  >
                    <ArrowDown size={14} /> Scroll to bottom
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
