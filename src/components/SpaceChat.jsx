import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, Trash2, MessageSquare, Users, Image } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';
import { renderChatText } from '../utils/chatLinks';
import GifPicker, { isGifMessage, getGifUrl } from './GifPicker';
import {
  getSpaceMessages,
  getSpaceMembers,
  sendSpaceMessage,
  deleteSpaceMessage,
  markSpaceChatRead,
} from '../services/spacesService';
import { isHostUser } from '../services/hostService';

export default function SpaceChat({ spaceId, spaceName, isSpaceOwner, chatEnabled = true, onRead }) {
  const { user, profile } = useAuth();
  const { toast } = useToast();

  const [messages, setMessages] = useState([]);
  const [members, setMembers] = useState([]);
  const [spaceVerifiedIds, setSpaceVerifiedIds] = useState(new Set());
  const [isMyChatMuted, setIsMyChatMuted] = useState(false);
  const [text, setText] = useState('');
  const [mentionQuery, setMentionQuery] = useState(null); // string after '@' or null
  const [gifOpen, setGifOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [typingUsers, setTypingUsers] = useState({});
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const messagesBoxRef = useRef(null);
  const initialScrolledRef = useRef(false);
  const typingChannelRef = useRef(null);
  const lastTypingSentRef = useRef(0);
  const typingTimersRef = useRef({});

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

  const loadMessages = useCallback(async () => {
    try {
      const [data, spaceMembers] = await Promise.all([
        getSpaceMessages(spaceId),
        getSpaceMembers(spaceId),
      ]);
      setMessages(data);
      setMembers(spaceMembers);
      setSpaceVerifiedIds(
        new Set(spaceMembers.filter((m) => m.is_verified).map((m) => m.user_id))
      );
      const me = spaceMembers.find((m) => m.user_id === user?.id);
      setIsMyChatMuted(Boolean(me?.chat_muted));
      await markSpaceChatRead(spaceId).catch(() => {});
      onRead?.();
    } catch (err) {
      toast(err.message || 'Failed to load chat.', 'error');
    } finally {
      setLoading(false);
    }
  }, [spaceId, toast, onRead]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (loading) return;
    if (!initialScrolledRef.current) {
      initialScrolledRef.current = true;
      scrollToBottom(true);
      setTimeout(() => scrollToBottom(true), 60);
    } else {
      scrollToBottom(false);
    }
  }, [messages.length, loading, scrollToBottom]);

  useEffect(() => {
    if (!supabase || !spaceId) return;

    const channel = supabase
      .channel(`space-chat-${spaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'space_messages',
          filter: `space_id=eq.${spaceId}`,
        },
        () => {
          loadMessages();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [spaceId, loadMessages]);

  useEffect(() => {
    setTypingUsers({});
    if (!supabase || !spaceId || !user) return;
    const ch = supabase
      .channel(`typing-space-${spaceId}`)
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        if (!payload?.user_id || payload.user_id === user.id) return;
        const uid = payload.user_id;
        if (typingTimersRef.current[uid]) clearTimeout(typingTimersRef.current[uid]);
        if (payload.typing) {
          setTypingUsers((prev) => ({ ...prev, [uid]: payload.nickname || 'Someone' }));
          typingTimersRef.current[uid] = setTimeout(() => {
            setTypingUsers((prev) => {
              const next = { ...prev };
              delete next[uid];
              return next;
            });
          }, 3500);
        } else {
          setTypingUsers((prev) => {
            const next = { ...prev };
            delete next[uid];
            return next;
          });
        }
      })
      .subscribe();
    typingChannelRef.current = ch;
    return () => {
      Object.values(typingTimersRef.current).forEach(clearTimeout);
      typingTimersRef.current = {};
      typingChannelRef.current = null;
      supabase.removeChannel(ch);
    };
  }, [spaceId, user]);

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
        payload: {
          user_id: user.id,
          nickname: profile?.nickname || profile?.username || 'Member',
          typing: isTyping,
        },
      }).catch(() => {});
    },
    [user, profile]
  );

  const handleTextChange = (val) => {
    setText(val);
    notifyTyping(Boolean(val.trim()));
    const match = val.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
    setMentionQuery(match ? match[1].toLowerCase() : null);
  };

  const insertMention = (handle) => {
    const updated = text.replace(/(?:^|\s)@([a-zA-Z0-9_]*)$/, (full) => {
      const leadingSpace = full.startsWith(' ') ? ' ' : '';
      return `${leadingSpace}@${handle} `;
    });
    setText(updated);
    setMentionQuery(null);
    inputRef.current?.focus();
  };

  const mentionSuggestions =
    mentionQuery === null
      ? []
      : [
          ...('all'.includes(mentionQuery)
            ? [{ id: 'all', username: 'all', nickname: 'Everyone in this Space', isAll: true }]
            : []),
          ...members
            .filter(
              (m) =>
                m.user_id !== user?.id &&
                ((m.profile?.username || '').toLowerCase().includes(mentionQuery) ||
                  (m.profile?.nickname || '').toLowerCase().includes(mentionQuery))
            )
            .map((m) => ({
              id: m.user_id,
              username: m.profile?.username,
              nickname: m.profile?.nickname,
              avatar_url: m.profile?.avatar_url,
              profile: m.profile,
              globalVerified: m.profile?.is_verified,
              spaceVerified: m.is_verified,
            })),
        ].slice(0, 6);

  const renderMessageContent = (content) =>
    renderChatText(content, { highlightMentions: true });

  const handleSend = async (e, overrideContent = null) => {
    e?.preventDefault();
    const trimmed = (overrideContent ?? text).trim();
    if (!trimmed || sending) return;

    setSending(true);
    try {
      const msg = await sendSpaceMessage({
        spaceId,
        senderId: user.id,
        content: trimmed,
      });
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (!overrideContent) {
        setText('');
        setMentionQuery(null);
        notifyTyping(false);
      }
      setGifOpen(false);
    } catch (err) {
      toast(err.message || 'Could not send message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (msg) => {
    try {
      await deleteSpaceMessage(msg.id);
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    } catch (err) {
      toast(err.message || 'Could not delete message.', 'error');
    }
  };

  const formatTime = (iso) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const isHost = isHostUser(user);

  return (
    <div className="space-chat-shell">
      <div ref={messagesBoxRef} className="space-chat-messages">
        {loading ? (
          <div style={{ color: 'var(--text-muted)', textAlign: 'center', marginTop: 40 }}>
            Loading messages...
          </div>
        ) : messages.length === 0 ? (
          <div style={{ textAlign: 'center', marginTop: 60, color: 'var(--text-secondary)' }}>
            <MessageSquare size={28} style={{ opacity: 0.5, marginBottom: 8 }} />
            <p style={{ margin: 0 }}>
              No messages yet. Say hello to everyone in this Space!
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = msg.sender_id === user?.id;
            const canDelete = isMine || isSpaceOwner || isHost;
            const senderName = msg.sender?.nickname || msg.sender?.username || 'Student';
            const senderId = msg.sender?.username || msg.sender_id?.slice(0, 8);

            return (
              <div key={msg.id} className={`chat-row ${isMine ? 'mine' : 'theirs'}`}>
                {!isMine && (
                  <Avatar src={msg.sender?.avatar_url} name={senderName} size={30} />
                )}
                <div className="chat-bubble">
                  <div className="chat-sender-meta">
                    <span className="chat-sender-name">
                      {isMine ? `${senderName} (You)` : senderName}
                    </span>
                    <VerifiedBadge
                      profile={msg.sender}
                      spaceVerified={spaceVerifiedIds.has(msg.sender_id)}
                      size={13}
                    />
                    <span className="chat-sender-id">@{senderId}</span>
                  </div>
                  {isGifMessage(msg.content) ? (
                    <img src={getGifUrl(msg.content)} alt="GIF" className="chat-gif" />
                  ) : (
                    <p className="chat-text">{renderMessageContent(msg.content)}</p>
                  )}
                  <div className="chat-time">
                    <span>{formatTime(msg.created_at)}</span>
                    {canDelete && (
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
        {Object.keys(typingUsers).length > 0 && (
          <div className="chat-row theirs">
            <div className="chat-bubble" style={{ padding: '8px 14px' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)', marginBottom: 2 }}>
                {Object.values(typingUsers).slice(0, 2).join(', ')}{' '}
                {Object.keys(typingUsers).length === 1 ? 'is' : 'are'} typing
              </div>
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

      {!chatEnabled ? (
        <div
          className="space-chat-input-bar"
          style={{ justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}
        >
          Space Chat has been disabled by the Space owner.
        </div>
      ) : isMyChatMuted ? (
        <div
          className="space-chat-input-bar"
          style={{ justifyContent: 'center', color: 'var(--danger)', fontSize: 13 }}
        >
          Your chat access has been closed by the Space owner.
        </div>
      ) : (
        <div style={{ position: 'relative' }}>
          {mentionSuggestions.length > 0 && (
            <div
              style={{
                position: 'absolute',
                bottom: '100%',
                left: 14,
                right: 14,
                maxWidth: 360,
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-md)',
                boxShadow: 'var(--shadow-lg)',
                padding: 4,
                zIndex: 20,
              }}
            >
              {mentionSuggestions.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className="dropdown-item"
                  onClick={() => insertMention(s.username)}
                >
                  {s.isAll ? (
                    <Users size={16} color="var(--accent)" />
                  ) : (
                    <Avatar src={s.avatar_url} name={s.nickname} size={22} />
                  )}
                  <span style={{ fontWeight: 600 }}>@{s.username}</span>
                  {!s.isAll && (
                    <VerifiedBadge
                      profile={s.profile}
                      globalVerified={s.globalVerified}
                      spaceVerified={s.spaceVerified}
                      size={13}
                    />
                  )}
                  <span style={{ color: 'var(--text-muted)', fontSize: 12, marginLeft: 'auto' }}>
                    {s.nickname}
                  </span>
                </button>
              ))}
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
              ref={inputRef}
              className="form-input"
              rows={1}
              placeholder="Message the Space... Type @ to mention a member or @all"
              value={text}
              onChange={(e) => handleTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  if (mentionSuggestions.length > 0) {
                    insertMention(mentionSuggestions[0].username);
                  } else {
                    handleSend();
                  }
                } else if (e.key === 'Escape') {
                  setMentionQuery(null);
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
    </div>
  );
}
