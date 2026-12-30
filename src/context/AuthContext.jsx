import { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { supabase, isSupabaseConfigured } from '../supabase/client';
import { getLocalCached, setLocalCached, clearAllUserCaches } from '../utils/cache';
import { syncBadgeAccount } from '../utils/badgeProfiles';
import { isHostUser, getRegistrationsEnabled, hostGetStudySpaceAccount } from '../services/hostService';
import {
  isClassroomTokenExpiringSoon,
  refreshClassroomSessionViaBackend,
  consumePendingClassroomOAuthCallback,
} from '../utils/classroomSession';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState([]);
  const [studySpaceProfile, setStudySpaceProfile] = useState(null);
  const [activeAccountMode, setActiveAccountMode] = useState(() => {
    try {
      return sessionStorage.getItem('studyspace_host_account_mode') === 'studyspace'
        ? 'studyspace'
        : 'personal';
    } catch {
      return 'personal';
    }
  });

  const applyTheme = useCallback((theme) => {
    const t = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', t);
  }, []);

  const fetchProfile = useCallback(
    async (userId) => {
      if (!supabase || !userId) {
        setProfile(null);
        return null;
      }
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single();

      if (!error && data) {
        setProfile(data);
        setLocalCached(`profile:${userId}`, data);
        syncBadgeAccount(data);
        applyTheme(data.theme);
        return data;
      }
      return null;
    },
    [applyTheme]
  );

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    let mounted = true;

    supabase.auth.getSession().then(async ({ data: { session: initialSession } }) => {
      if (!mounted) return;

      let activeSession = initialSession;
      if (
        activeSession?.expires_at &&
        activeSession.expires_at * 1000 < Date.now() + 60000
      ) {
        const { data: refreshed, error: refreshErr } = await supabase.auth.refreshSession();
        if (!mounted) return;
        if (refreshErr || !refreshed?.session) {
          await supabase.auth.signOut();
          setSession(null);
          setUser(null);
          setProfile(null);
          setLoading(false);
          return;
        }
        activeSession = refreshed.session;
      }

      setSession(activeSession);
      setUser(activeSession?.user ?? null);

      if (activeSession?.user) {
        const cachedProf = getLocalCached(`profile:${activeSession.user.id}`);
        if (cachedProf) {
          setProfile(cachedProf);
          applyTheme(cachedProf.theme);
        }
        // Refresh profile in background so UI renders immediately
        fetchProfile(activeSession.user.id);
      }
      setLoading(false);
    });

    const handleVisibility = async () => {
      if (document.visibilityState !== 'visible') return;
      const { data: { session: cur } } = await supabase.auth.getSession();
      if (cur?.expires_at && cur.expires_at * 1000 < Date.now() + 60000) {
        await supabase.auth.refreshSession();
      }
      if (
        localStorage.getItem('studyspace_google_was_connected') === 'true' &&
        isClassroomTokenExpiringSoon()
      ) {
        refreshClassroomSessionViaBackend(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (!mounted) return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      setSession(newSession);
      setUser(newSession?.user ?? null);
      if (newSession?.user) {
        const cachedProf = getLocalCached(`profile:${newSession.user.id}`);
        if (cachedProf) {
          setProfile(cachedProf);
          applyTheme(cachedProf.theme);
        }
        fetchProfile(newSession.user.id);
      } else {
        setProfile(null);
        applyTheme('light');
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchProfile, applyTheme]);

  // Keep current user's profile (including Global Verified badge & nickname) synced in real time
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const channel = supabase
      .channel(`my-profile-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${user.id}` },
        (payload) => {
          if (payload.new) {
            setProfile(payload.new);
            setLocalCached(`profile:${user.id}`, payload.new);
            applyTheme(payload.new.theme);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, applyTheme]);

  // Global Supabase Realtime Presence (Host-only visibility for active user count)
  useEffect(() => {
    if (!supabase || !user?.id) {
      setOnlineUserIds([]);
      return;
    }
    const isHost = isHostUser(user);
    const presenceChannel = supabase.channel('studyspace-online-users', {
      config: { presence: { key: user.id } },
    });

    if (isHost) {
      presenceChannel.on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        setOnlineUserIds(Object.keys(state || {}));
      });
    }

    presenceChannel.subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await presenceChannel.track({
          user_id: user.id,
          online_at: new Date().toISOString(),
        });
      }
    });

    return () => {
      supabase.removeChannel(presenceChannel);
    };
  }, [user]);

  // Load official @studyspace account ONLY for Roopak (Host)
  useEffect(() => {
    if (!user || !isHostUser(user)) {
      setStudySpaceProfile(null);
      setActiveAccountMode('personal');
      return;
    }
    let active = true;
    hostGetStudySpaceAccount().then((acc) => {
      if (active && acc) {
        setStudySpaceProfile(acc);
        setLocalCached(`profile:${acc.id}`, acc);
        syncBadgeAccount(acc);
      }
    });
    return () => {
      active = false;
    };
  }, [user]);

  // Keep personal profile & @studyspace profile synchronized in realtime
  useEffect(() => {
    if (!supabase || !user?.id) return;
    const watchedIds = [user.id, studySpaceProfile?.id].filter(Boolean);
    const channel = supabase
      .channel(`auth-profile-sync-${user.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const row = payload.new;
          if (!row?.id || !watchedIds.includes(row.id)) return;
          setLocalCached(`profile:${row.id}`, row);
          syncBadgeAccount(row);
          if (row.id === user.id) {
            setProfile(row);
          }
          if (studySpaceProfile?.id && row.id === studySpaceProfile.id) {
            setStudySpaceProfile(row);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, studySpaceProfile?.id]);

  // Proactive 60-second background timer to refresh Google Classroom token 5m before expiry
  useEffect(() => {
    if (!supabase || !user?.id) return;
    consumePendingClassroomOAuthCallback();
    if (isClassroomTokenExpiringSoon()) {
      refreshClassroomSessionViaBackend(false);
    }
    const timer = setInterval(() => {
      if (
        localStorage.getItem('studyspace_google_was_connected') === 'true' &&
        isClassroomTokenExpiringSoon()
      ) {
        refreshClassroomSessionViaBackend(true);
      }
    }, 60 * 1000);
    return () => clearInterval(timer);
  }, [user?.id]);

  const signUp = useCallback(async ({ email, username, password }) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const regAllowed = await getRegistrationsEnabled().catch(() => true);
    if (!regAllowed) {
      throw new Error('Network connection error. Unable to reach the registration server.');
    }
    const cleanUsername = username.trim().toLowerCase();

    const { data: available, error: checkErr } = await supabase.rpc('check_username_available', {
      p_username: cleanUsername,
    });
    if (checkErr) throw checkErr;
    if (!available) {
      throw new Error('This username is already taken. Please choose another.');
    }

    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          username: cleanUsername,
          nickname: username.trim(),
        },
      },
    });
    if (error) throw error;
    return data;
  }, []);

  const signIn = useCallback(async ({ email, password }) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw error;
    return data;
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    clearAllUserCaches();
    try {
      sessionStorage.removeItem('studyspace_host_account_mode');
    } catch {}
    setActiveAccountMode('personal');
    setStudySpaceProfile(null);
    await supabase.auth.signOut();
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const resetPassword = useCallback(async (email) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const redirectTo = `${window.location.origin}${window.location.pathname}`;
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo,
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword) => {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw error;
    setIsPasswordRecovery(false);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.id) {
      return fetchProfile(user.id);
    }
    return null;
  }, [user, fetchProfile]);

  const refreshStudySpaceProfile = useCallback(async () => {
    if (!isHostUser(user)) return null;
    const acc = await hostGetStudySpaceAccount();
    if (acc) {
      setStudySpaceProfile(acc);
      setLocalCached(`profile:${acc.id}`, acc);
      syncBadgeAccount(acc);
      applyTheme(acc.theme);
    }
    return acc;
  }, [user, applyTheme]);

  const switchActiveAccount = useCallback(
    (mode) => {
      if (!isHostUser(user)) return;
      const next = mode === 'studyspace' ? 'studyspace' : 'personal';
      setActiveAccountMode(next);
      try {
        sessionStorage.setItem('studyspace_host_account_mode', next);
      } catch {}
    },
    [user]
  );

  const isActingAsStudySpace = Boolean(isHostUser(user) && activeAccountMode === 'studyspace');
  const activeProfile = isActingAsStudySpace && studySpaceProfile ? studySpaceProfile : profile;
  const activeProfileId = activeProfile?.id || user?.id || null;

  const refreshActiveProfile = useCallback(async () => {
    if (isActingAsStudySpace) {
      return refreshStudySpaceProfile();
    }
    return refreshProfile();
  }, [isActingAsStudySpace, refreshStudySpaceProfile, refreshProfile]);

  const updateActiveProfileState = useCallback(
    (updatedRow) => {
      if (!updatedRow?.id) return;
      setLocalCached(`profile:${updatedRow.id}`, updatedRow);
      syncBadgeAccount(updatedRow);
      if (updatedRow.id === user?.id) {
        setProfile(updatedRow);
      }
      if (studySpaceProfile?.id && updatedRow.id === studySpaceProfile.id) {
        setStudySpaceProfile(updatedRow);
      }
      if (updatedRow.theme) {
        applyTheme(updatedRow.theme);
      }
    },
    [user?.id, studySpaceProfile?.id, applyTheme]
  );

  const value = useMemo(
    () => ({
      session,
      user,
      profile,
      activeProfile,
      activeProfileId,
      studySpaceProfile,
      isActingAsStudySpace,
      switchActiveAccount,
      loading,
      signUp,
      signIn,
      signOut,
      resetPassword,
      updatePassword,
      isPasswordRecovery,
      onlineUserIds,
      onlineCount: onlineUserIds.length,
      refreshProfile,
      refreshStudySpaceProfile,
      refreshActiveProfile,
      updateActiveProfileState,
      applyTheme,
    }),
    [
      session,
      user,
      profile,
      activeProfile,
      activeProfileId,
      studySpaceProfile,
      isActingAsStudySpace,
      switchActiveAccount,
      loading,
      signUp,
      signIn,
      signOut,
      resetPassword,
      updatePassword,
      isPasswordRecovery,
      onlineUserIds,
      refreshProfile,
      refreshStudySpaceProfile,
      refreshActiveProfile,
      updateActiveProfileState,
      applyTheme,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
