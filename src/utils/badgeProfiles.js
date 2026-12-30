import { useEffect, useState } from 'react';
import { supabase } from '../supabase/client';

const accountCache = new Map();
const inFlight = new Map();
const listeners = new Set();
let realtimeInitialized = false;

function notifyListeners(updatedId) {
  for (const cb of listeners) {
    cb(updatedId);
  }
}

export function syncBadgeAccount(row) {
  if (!row?.id) return;
  const summary = {
    id: row.id,
    username: row.username,
    nickname: row.nickname,
    avatar_url: row.avatar_url,
  };
  accountCache.set(row.id, summary);
  if (row.username) {
    accountCache.set(`user:${row.username.toLowerCase()}`, summary);
  }
  notifyListeners(row.id);
}

function ensureRealtimeSync() {
  if (realtimeInitialized || !supabase) return;
  realtimeInitialized = true;
  supabase
    .channel('badge-affiliated-profiles')
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'profiles' },
      (payload) => {
        const row = payload.new;
        if (!row?.id) return;
        const summary = {
          id: row.id,
          username: row.username,
          nickname: row.nickname,
          avatar_url: row.avatar_url,
        };
        if (accountCache.has(row.id)) {
          accountCache.set(row.id, summary);
        }
        if (row.username && accountCache.has(`user:${row.username.toLowerCase()}`)) {
          accountCache.set(`user:${row.username.toLowerCase()}`, summary);
        }
        notifyListeners(row.id);
      }
    )
    .subscribe();
}

export async function fetchBadgeAccount({ accountId = null, username = '' } = {}) {
  if (!supabase) return null;
  ensureRealtimeSync();

  const key = accountId || (username ? `user:${username.toLowerCase()}` : '');
  if (!key) return null;
  if (accountCache.has(key)) return accountCache.get(key);
  if (inFlight.has(key)) return inFlight.get(key);

  const promise = (async () => {
    try {
      let query = supabase
        .from('profiles')
        .select('id, username, nickname, avatar_url')
        .limit(1);
      query = accountId
        ? query.eq('id', accountId)
        : query.ilike('username', username);
      const { data, error } = await query.maybeSingle();
      if (error || !data) {
        accountCache.set(key, null);
        return null;
      }
      accountCache.set(data.id, data);
      if (data.username) {
        accountCache.set(`user:${data.username.toLowerCase()}`, data);
      }
      return data;
    } catch {
      return null;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
}

export function useAffiliatedAccount(accountId, fallbackUsername = '') {
  const key = accountId || (fallbackUsername ? `user:${fallbackUsername.toLowerCase()}` : '');
  const [account, setAccount] = useState(() => (key ? accountCache.get(key) ?? null : null));

  useEffect(() => {
    if (!key) {
      setAccount(null);
      return;
    }
    let mounted = true;
    if (accountCache.has(key)) {
      setAccount(accountCache.get(key));
    } else {
      fetchBadgeAccount({ accountId, username: fallbackUsername }).then((res) => {
        if (mounted) setAccount(res);
      });
    }

    const onUpdate = () => {
      if (!mounted) return;
      if (accountCache.has(key)) {
        setAccount(accountCache.get(key));
      } else {
        fetchBadgeAccount({ accountId, username: fallbackUsername }).then((res) => {
          if (mounted) setAccount(res);
        });
      }
    };
    listeners.add(onUpdate);
    return () => {
      mounted = false;
      listeners.delete(onUpdate);
    };
  }, [key, accountId, fallbackUsername]);

  return account;
}
