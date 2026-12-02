import { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare, UserPlus, Check, X } from 'lucide-react';
import { supabase } from '../supabase/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { respondSpaceJoinRequest } from '../services/spacesService';
import { isGifMessage } from './GifPicker';
import VerifiedBadge from './VerifiedBadge';
import {
  playMessageChime,
  requestBrowserNotificationPermission,
  showBrowserNotification,
  unlockCallAudio,
} from '../utils/callSounds';

export default function ChatPopupNotifier() {
  const { user, profile } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [popups, setPopups] = useState([]);
  const prevGlobalVerifiedRef = useRef(Boolean(profile?.is_verified));
  const spaceVerifiedRef = useRef(new Set());

  useEffect(() => {
    prevGlobalVerifiedRef.current = Boolean(profile?.is_verified);
  }, [profile?.is_verified]);

  useEffect(() => {
    const onInteract = () => {
      unlockCallAudio();
      requestBrowserNotificationPermission();
    };
    window.addEventListener('pointerdown', onInteract, { once: true });
    return () => window.removeEventListener('pointerdown', onInteract);
  }, []);

  const pushPopup = useCallback((popup) => {
    const id = `${Date.now()}-${Math.random()}`;
    setPopups((prev) => [...prev, { ...popup, id }]);
    if (popup.kind === 'chat' || popup.kind === 'join-request') {
      playMessageChime();
      if (document.hidden) {
        showBrowserNotification({
          title: `${popup.title} • ${popup.subtitle}`,
          body: popup.text,
          tag: `msg-${popup.link}`,
          onClick: () => navigate(popup.link),
        });
      }
    }
    setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, popup.durationMs || 3000);
  }, [navigate]);

  useEffect(() => {
    if (!supabase || !user) return;

    // Seed current space verified state so we only pop up on newly awarded badges
    supabase
      .from('space_members')
      .select('space_id, is_verified')
      .eq('user_id', user.id)
      .eq('is_verified', true)
      .then(({ data }) => {
        spaceVerifiedRef.current = new Set((data || []).map((r) => r.space_id));
      });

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
            kind: 'chat',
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
            kind: 'chat',
            title: sender?.nickname || sender?.username || 'Member',
            subtitle: space?.name || 'Space Chat',
            text: isGifMessage(msg.content) ? 'Sent a GIF' : msg.content,
            link: `/space/${msg.space_id}`,
          });
        }
      )
      .subscribe();

    const badgeChannel = supabase
      .channel(`popup-verified-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'profiles',
          filter: `id=eq.${user.id}`,
        },
        (payload) => {
          const wasVerified = prevGlobalVerifiedRef.current;
          const nowVerified = Boolean(payload.new?.is_verified);
          prevGlobalVerifiedRef.current = nowVerified;
          if (!wasVerified && nowVerified) {
            pushPopup({
              kind: 'verified-global',
              title: 'Successfully Verified!',
              subtitle: 'StudySpace Global Badge',
              text: 'You have been awarded the Global Verified badge.',
              link: '/profile',
              durationMs: 4500,
            });
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'space_members',
          filter: `user_id=eq.${user.id}`,
        },
        async (payload) => {
          const row = payload.new;
          if (!row) return;
          const wasVerified = spaceVerifiedRef.current.has(row.space_id);
          if (row.is_verified && !wasVerified) {
            spaceVerifiedRef.current.add(row.space_id);
            const { data: sp } = await supabase
              .from('spaces')
              .select('name')
              .eq('id', row.space_id)
              .single();
            pushPopup({
              kind: 'verified-space',
              title: 'Successfully Verified!',
              subtitle: sp?.name || 'Space Badge',
              text: `You received the Verified badge in ${sp?.name || 'this Space'}.`,
              link: `/space/${row.space_id}`,
              durationMs: 4500,
            });
          } else if (!row.is_verified && wasVerified) {
            spaceVerifiedRef.current.delete(row.space_id);
          }
        }
      )
      .subscribe();

    const joinReqChannel = supabase
      .channel(`popup-join-req-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'space_join_requests',
        },
        async (payload) => {
          const req = payload.new;
          if (!req || req.user_id === user.id) return;
          const [{ data: requester }, { data: sp }] = await Promise.all([
            supabase.from('profiles').select('nickname, username').eq('id', req.user_id).single(),
            supabase.from('spaces').select('name').eq('id', req.space_id).single(),
          ]);
          pushPopup({
            kind: 'join-request',
            requestId: req.id,
            spaceId: req.space_id,
            title: requester?.nickname || requester?.username || 'Student',
            subtitle: sp?.name || 'Space Join Request',
            text: `Requested to join ${sp?.name || 'your Space'}`,
            link: `/space/${req.space_id}`,
            durationMs: 12000,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(dmChannel);
      supabase.removeChannel(spaceChannel);
      supabase.removeChannel(badgeChannel);
      supabase.removeChannel(joinReqChannel);
    };
  }, [user, pushPopup]);

  const handleJoinReqAction = async (e, popup, accept) => {
    e.stopPropagation();
    setPopups((prev) => prev.filter((item) => item.id !== popup.id));
    try {
      await respondSpaceJoinRequest(popup.requestId, accept);
      toast(
        accept
          ? `Accepted ${popup.title} into ${popup.subtitle}.`
          : `Declined ${popup.title}'s request.`,
        accept ? 'success' : 'info'
      );
    } catch (err) {
      toast(err.message || 'Could not process join request.', 'error');
    }
  };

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
            {p.kind === 'verified-global' ? (
              <VerifiedBadge globalVerified size={18} />
            ) : p.kind === 'verified-space' ? (
              <VerifiedBadge spaceVerified size={18} />
            ) : p.kind === 'join-request' ? (
              <UserPlus size={15} />
            ) : (
              <MessageSquare size={15} />
            )}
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
            {p.kind === 'join-request' && (
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={(e) => handleJoinReqAction(e, p, true)}
                >
                  <Check size={12} /> Accept
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={(e) => handleJoinReqAction(e, p, false)}
                >
                  <X size={12} /> Decline
                </button>
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
