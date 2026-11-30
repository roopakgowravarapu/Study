import { useState, useEffect, useRef, useCallback } from 'react';
import { Send, Trash2, MessageSquare } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { supabase } from '../supabase/client';
import Avatar from './Avatar';
import VerifiedBadge from './VerifiedBadge';
import {
  getSpaceMessages,
  sendSpaceMessage,
  deleteSpaceMessage,
  markSpaceChatRead,
} from '../services/spacesService';
import { isHostUser } from '../services/hostService';

export default function SpaceChat({ spaceId, isSpaceOwner, chatEnabled = true, onRead }) {
  const { user } = useAuth();
  const { toast } = useToast();

  const [messages, setMessages] = useState([]);
  const [spaceVerifiedIds, setSpaceVerifiedIds] = useState(new Set());
  const [text, setText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef(null);

  const scrollToBottom = () => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  const loadMessages = useCallback(async () => {
    try {
      const [data, membersRes] = await Promise.all([
        getSpaceMessages(spaceId),
        supabase
          .from('space_members')
          .select('user_id, is_verified')
          .eq('space_id', spaceId)
          .eq('is_verified', true),
      ]);
      setMessages(data);
      setSpaceVerifiedIds(new Set((membersRes.data || []).map((m) => m.user_id)));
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
    scrollToBottom();
  }, [messages.length]);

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

  const handleSend = async (e) => {
    e?.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;

    setSending(true);
    try {
      const msg = await sendSpaceMessage({
        spaceId,
        senderId: user.id,
        content: trimmed,
      });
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
      <div className="space-chat-messages">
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
                      globalVerified={msg.sender?.is_verified}
                      spaceVerified={spaceVerifiedIds.has(msg.sender_id)}
                      size={13}
                    />
                    <span className="chat-sender-id">@{senderId}</span>
                  </div>
                  <p className="chat-text">{msg.content}</p>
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
        <div ref={bottomRef} />
      </div>

      {chatEnabled ? (
        <form className="space-chat-input-bar" onSubmit={handleSend}>
          <textarea
            className="form-input"
            rows={1}
            placeholder="Type a message to the Space... (Enter to send)"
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
      ) : (
        <div
          className="space-chat-input-bar"
          style={{ justifyContent: 'center', color: 'var(--text-muted)', fontSize: 13 }}
        >
          Space Chat has been disabled by the Space owner.
        </div>
      )}
    </div>
  );
}
