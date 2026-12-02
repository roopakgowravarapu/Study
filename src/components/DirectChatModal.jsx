import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, Trash2, MessageSquare, UserPlus, Lock, CheckCheck, Phone, Video } from 'lucide-react';
import Modal from './Modal';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useCall } from '../context/CallContext';
import { renderChatText } from '../utils/chatLinks';
import { supabase } from '../supabase/client';
import {
  getDirectMessages,
  sendDirectMessage,
  markDirectMessagesRead,
  deleteDirectMessage,
} from '../services/socialService';

export default function DirectChatModal({
  isOpen,
  onClose,
  targetUser,
  isFriend,
  hasSentRequest,
  onSendFriendRequest,
}) {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const { startCall } = useCall();

  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const bottomRef = useRef(null);
  const messagesBoxRef = useRef(null);
  const typingChannelRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const typingClearTimerRef = useRef(null);
  const initialScrolledRef = useRef(false);

  const loadMessages = useCallback(async () => {
    if (!isOpen || !user || !targetUser) return;
    try {
      const data = await getDirectMessages(user.id, targetUser.id);
      setMessages(data);
      await markDirectMessagesRead(user.id, targetUser.id);
    } catch (err) {
      toast(err.message || 'Failed to load messages.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isOpen, user, targetUser, toast]);

  useEffect(() => {
    if (isOpen) {
      initialScrolledRef.current = false;
      setLoading(true);
      loadMessages();
    } else {
      setOtherTyping(false);
    }
  }, [isOpen, loadMessages]);

  useEffect(() => {
    if (!isOpen || loading) return;
    requestAnimationFrame(() => {
      const box = messagesBoxRef.current;
      if (box) {
        if (!initialScrolledRef.current) {
          initialScrolledRef.current = true;
          box.scrollTop = box.scrollHeight;
          setTimeout(() => {
            if (messagesBoxRef.current) {
              messagesBoxRef.current.scrollTop = messagesBoxRef.current.scrollHeight;
            }
          }, 60);
        } else {
          box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
        }
      } else {
        bottomRef.current?.scrollIntoView({ behavior: 'auto' });
      }
    });
  }, [messages.length, isOpen, loading]);

  useEffect(() => {
    setOtherTyping(false);
    if (!isOpen || !supabase || !user || !targetUser) return;
    const roomId = [user.id, targetUser.id].sort().join('-');
    const ch = supabase
      .channel(`typing-dm-${roomId}`)
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (payload?.user_id !== targetUser.id) return;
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
  }, [isOpen, user, targetUser]);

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

  useEffect(() => {
    if (!isOpen || !supabase || !user || !targetUser) return;
    const channel = supabase
      .channel(`dm-${user.id}-${targetUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'direct_messages' },
        (payload) => {
          const row = payload.new || payload.old;
          if (
            row &&
            ((row.sender_id === user.id && row.receiver_id === targetUser.id) ||
              (row.sender_id === targetUser.id && row.receiver_id === user.id))
          ) {
            if (payload.eventType === 'UPDATE' && payload.new) {
              setMessages((prev) =>
                prev.map((m) => (m.id === payload.new.id ? { ...m, ...payload.new } : m))
              );
            } else {
              loadMessages();
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isOpen, user, targetUser, loadMessages]);

  if (!targetUser) return null;

  const mySentCount = messages.filter((m) => m.sender_id === user?.id).length;
  const blockedByPreFriendLimit = !isFriend && mySentCount >= 1;

  const handleSend = async (e) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || blockedByPreFriendLimit) return;

    setSending(true);
    try {
      const msg = await sendDirectMessage(targetUser.id, trimmed);
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setText('');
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

  const formatTime = (iso) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidth={540}
      title={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Avatar src={targetUser.avatar_url} name={targetUser.nickname} size={30} />
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 15 }}>
              <span>{targetUser.nickname}</span>
              <VerifiedBadge profile={targetUser} size={14} />
            </div>
            <div style={{ fontSize: 12, color: otherTyping ? 'var(--accent)' : 'var(--text-muted)', fontWeight: otherTyping ? 600 : 400 }}>
              {otherTyping ? 'typing...' : `@${targetUser.username}`}
            </div>
          </div>
          {isFriend && (
            <div style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => startCall(targetUser, 'audio')}
                title="Voice Call"
              >
                <Phone size={14} />
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => startCall(targetUser, 'video')}
                title="Video Call"
              >
                <Video size={14} />
              </button>
            </div>
          )}
        </div>
      }
    >
      <div className="space-chat-shell" style={{ height: 420 }}>
        <div ref={messagesBoxRef} className="space-chat-messages">
          {loading ? (
            <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: 40 }}>
              Loading conversation...
            </div>
          ) : messages.length === 0 ? (
            <div style={{ textAlign: 'center', marginTop: 40, color: 'var(--text-secondary)' }}>
              <MessageSquare size={26} style={{ opacity: 0.5, marginBottom: 8 }} />
              <p style={{ margin: 0, fontSize: 13.5 }}>
                {isFriend
                  ? `Start chatting with ${targetUser.nickname}!`
                  : `Send 1 message to say hello to ${targetUser.nickname}.`}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.sender_id === user?.id;
              return (
                <div key={msg.id} className={`chat-row ${isMine ? 'mine' : 'theirs'}`}>
                  {!isMine && (
                    <Avatar src={targetUser.avatar_url} name={targetUser.nickname} size={28} />
                  )}
                  <div className="chat-bubble">
                    <div className="chat-sender-meta">
                      <span className="chat-sender-name">
                        {isMine ? 'You' : targetUser.nickname}
                      </span>
                      <VerifiedBadge profile={isMine ? profile : targetUser} size={13} />
                    </div>
                    <p className="chat-text">{renderChatText(msg.content)}</p>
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
              <Avatar src={targetUser.avatar_url} name={targetUser.nickname} size={28} />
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

        {blockedByPreFriendLimit ? (
          <div
            className="space-chat-input-bar"
            style={{
              flexDirection: 'column',
              alignItems: 'center',
              gap: 8,
              padding: '12px 16px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                color: 'var(--text-secondary)',
              }}
            >
              <Lock size={14} />
              <span>You can send more messages after your friend request is accepted.</span>
            </div>
            {!hasSentRequest && onSendFriendRequest && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onSendFriendRequest(targetUser)}
              >
                <UserPlus size={14} /> Send Friend Request
              </button>
            )}
          </div>
        ) : (
          <div>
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
            <form className="space-chat-input-bar" onSubmit={handleSend}>
              <textarea
                className="form-input"
                rows={1}
                placeholder={`Message ${targetUser.nickname}...`}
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
                style={{ resize: 'none', minHeight: 38, maxHeight: 96 }}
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
      </div>
    </Modal>
  );
}
