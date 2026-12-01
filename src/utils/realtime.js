import { useEffect, useRef } from 'react';
import { supabase } from '../supabase/client';

/**
 * Subscribes to one or more Supabase postgres_changes listeners with coalesced
 * background refresh, automatic visibility/online re-sync fallback, and clean teardown.
 */
export function useRealtimeTables(channelName, subscriptions, onSync, enabled = true, debounceMs = 120) {
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  const subsKey = JSON.stringify(
    (subscriptions || []).map((s) => `${s.table}:${s.event || '*'}:${s.filter || ''}`)
  );

  useEffect(() => {
    if (!enabled || !supabase || !channelName) return;

    let timer = null;
    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        onSyncRef.current?.();
      }, debounceMs);
    };

    let channel = supabase.channel(channelName);
    for (const sub of subscriptions || []) {
      const cfg = {
        event: sub.event || '*',
        schema: 'public',
        table: sub.table,
      };
      if (sub.filter) cfg.filter = sub.filter;
      channel = channel.on('postgres_changes', cfg, (payload) => {
        if (sub.onEvent) {
          sub.onEvent(payload);
        } else {
          scheduleSync();
        }
      });
    }
    channel.subscribe();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        scheduleSync();
      }
    };
    const handleOnline = () => scheduleSync();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, subsKey, enabled, debounceMs]);
}
