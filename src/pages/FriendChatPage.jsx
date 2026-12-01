import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { Send, Trash2, MessageSquare, UserPlus, Lock, Users, Image } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import Avatar from '../components/Avatar';
import VerifiedBadge from '../components/VerifiedBadge';
import GifPicker, { isGifMessage, getGifUrl } from '../components/GifPicker';
import UserProfileModal from '../components/UserProfileModal';
import {
  getFriendsAndRequests,
  getDirectMessages,
  sendDirectMessage,
  markDirectMessagesRead,
  deleteDirectMessage,
  sendFriendRequest,
} from '../services/socialService';

export default function FriendChatPage() {
  const { friendId } = useParams();
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [friends, setFriends] = useState([]);
  const [outgoingIds, setOutgoingIds] = useState(new Set());
  const [selectedUser, setSelectedUser] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [gifOpen, setGifOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingChat, setLoadingChat] = useState(false);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const loadContacts = useCallback(async () => {
    if (!user) return;
    setLoadingList(true);
    try {
      const data = await getFriendsAndRequests(user.id);
      setFriends(data.friends);
      setOutgoingIds(new Set(data.outgoing.map((r) => r.receiver_id)));

      if (friendId) {
        const match = data.friends.find((f) => f.id === friendId);
        if (match) {
          setSelectedUser(match);
        } else {
          // Allow 1-message pre-friend chat if navigated from search
          const { data: prof } = await supabase
            .from('profiles')
            .select('id, username, nickname, avatar_url, is_verified')
            .eq('id', friendId)
            .single();
          if (prof) setSelectedUser(prof);
        }
      } else if (data.friends.length > 0 && !selectedUser) {
        setSelectedUser(data.friends[0]);
      }
    } catch (err) {
      toast(err.message || 'Failed to load friends.', 'error');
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
      const data = await getDirectMessages(user.id, selectedUser.id);
      setMessages(data);
      await markDirectMessagesRead(user.id, selectedUser.id);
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
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (!supabase || !user || !selectedUser) return;
    const channel = supabase
      .channel(`dm-page-${user.id}-${selectedUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const row = payload.new || payload.old;
          if (
            row &&
            ((row.sender_id === user.id && row.receiver_id === selectedUser.id) ||
              (row.sender_id === selectedUser.id && row.receiver_id === user.id))
          ) {
            loadMessages();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, selectedUser, loadMessages]);

  const isFriend = Boolean(selectedUser && friends.some((f) => f.id === selectedUser.id));
  const mySentCount = messages.filter((m) => m.sender_id === user?.id).length;
  const blockedByPreFriendLimit = Boolean(selectedUser && !isFriend && mySentCount >= 1);

  const handleSend = async (e, overrideContent = null) => {
    e?.preventDefault();
    const trimmed = (overrideContent ?? text).trim();
    if (!trimmed || sending || !selectedUser || blockedByPreFriendLimit) return;

    setSending(true);
    try {
      const msg = await sendDirectMessage(selectedUser.id, trimmed);
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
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

  const sidebarUsers =
    selectedUser && !friends.some((f) => f.id === selectedUser.id)
      ? [selectedUser, ...friends]
      : friends;

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 700 }}>Friend Chat</h1>
        <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13.5 }}>
          Chat directly with your StudySpace friends.
        </p>
      </div>

      <div className="friend-chat-layout">
        {/* Left Sidebar: Friends List */}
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
              Loading friends...
            </div>
          ) : sidebarUsers.length === 0 ? (
            <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-secondary)' }}>
              <Users size={24} style={{ opacity: 0.5, marginBottom: 6 }} />
              <p style={{ margin: '0 0 10px', fontSize: 13 }}>No friends yet.</p>
              <Link to="/friends" className="btn btn-primary btn-sm">
                Add Friends
              </Link>
            </div>
          ) : (
            sidebarUsers.map((f) => {
              const active = selectedUser?.id === f.id;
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
                      <VerifiedBadge globalVerified={f.is_verified} size={13} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>@{f.username}</div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Panel: Chat Conversation */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, height: '100%' }}>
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
              <p style={{ margin: 0 }}>Select a friend on the left to start chatting.</p>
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
                      <VerifiedBadge globalVerified={selectedUser.is_verified} size={14} />
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      @{selectedUser.username} {isFriend ? '• Friends' : '• Not friends yet'}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-chat-messages" style={{ flex: 1 }}>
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
                            {!isMine && (
                              <VerifiedBadge globalVerified={selectedUser.is_verified} size={13} />
                            )}
                          </div>
                          {isGifMessage(msg.content) ? (
                            <img src={getGifUrl(msg.content)} alt="GIF" className="chat-gif" />
                          ) : (
                            <p className="chat-text">{msg.content}</p>
                          )}
                          <div className="chat-time">
                            <span>{formatTime(msg.created_at)}</span>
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
                <div ref={bottomRef} />
              </div>

              {blockedByPreFriendLimit ? (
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
                      onChange={(e) => setText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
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
