import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { supabase } from '../supabase/client';
import { useAuth } from '../context/AuthContext';
import { isGifMessage } from './GifPicker';

export default function ChatPopupNotifier() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [popups, setPopups] = useState([]);

  const pushPopup = useCallback((popup) => {
    const id = `${Date.now()}-${Math.random()}`;
    setPopups((prev) => [...prev, { ...popup, id }]);
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 2800);
  }, []);

  useEffect(() => {
    if (!supabase || !user) return;

    const dmChannel = supabase
      .channel(`popup-dm-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'direct_messages',
          filter: `receiver_id=eq.${user.id}`,
        },
        async (payload) => {
          const msg = payload.new;
          if (!msg || msg.sender_id === user.id) return;
          const { data: sender } = await supabase
            .from('profiles')
            .select('nickname, username')
            .eq('id', msg.sender_id)
            .single();
          pushPopup({
            title: sender?.nickname || sender?.username || 'Friend',
            subtitle: 'Friend Chat',
            text: isGifMessage(msg.content) ? 'Sent a GIF' : msg.content,
            link: `/chat/${msg.sender_id}`,
          });
        }
      )
      .subscribe();

    const spaceChannel = supabase
      .channel(`popup-space-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'space_messages',
        },
        async (payload) => {
          const msg = payload.new;
          if (!msg || msg.sender_id === user.id) return;

          const [{ data: sender }, { data: space }] = await Promise.all([
            supabase.from('profiles').select('nickname, username').eq('id', msg.sender_id).single(),
            supabase.from('spaces').select('name').eq('id', msg.space_id).single(),
          ]);

          pushPopup({
            title: sender?.nickname || sender?.username || 'Member',
            subtitle: space?.name || 'Space Chat',
            text: isGifMessage(msg.content) ? 'Sent a GIF' : msg.content,
            link: `/space/${msg.space_id}`,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(dmChannel);
      supabase.removeChannel(spaceChannel);
    };
  }, [user, pushPopup]);

  if (popups.length === 0) return null;

  return (
    <div className="chat-popup-stack" aria-live="polite">
      {popups.map((p) => (
        <div
          key={p.id}
          className="chat-popup-card"
          onClick={() => {
            setPopups((prev) => prev.filter((item) => item.id !== p.id));
            navigate(p.link);
          }}
        >
          <div className="chat-popup-icon">
            <MessageSquare size={15} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <strong style={{ fontSize: 13 }}>{p.title}</strong>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>• {p.subtitle}</span>
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: 'var(--text-secondary)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {p.text}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
