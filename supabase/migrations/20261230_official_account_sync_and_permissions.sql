-- ============================================================================
-- StudySpace Official Account Sync, Profile Editing & Space-Join Permissions
-- ============================================================================

-- 1. Unified profile update RPC (supports personal profile & Host-operated @studyspace)
CREATE OR REPLACE FUNCTION public.update_active_profile(
  p_profile_id uuid,
  p_nickname text,
  p_username text,
  p_bio text DEFAULT '',
  p_theme text DEFAULT 'light',
  p_avatar_url text DEFAULT NULL,
  p_update_avatar boolean DEFAULT false,
  p_affiliation_description text DEFAULT NULL,
  p_update_affiliation_desc boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_is_host boolean := public.is_host();
  v_studyspace_id uuid;
  v_clean_username text;
  v_clean_nickname text;
  v_clean_theme text;
  v_updated public.profiles;
BEGIN
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT id INTO v_studyspace_id
  FROM public.profiles
  WHERE lower(username) = 'studyspace'
  LIMIT 1;

  IF p_profile_id IS NULL THEN
    RAISE EXCEPTION 'Profile ID is required';
  END IF;

  IF p_profile_id <> v_caller AND NOT (v_is_host AND v_studyspace_id IS NOT NULL AND p_profile_id = v_studyspace_id) THEN
    RAISE EXCEPTION 'Not authorized to update this profile.';
  END IF;

  v_clean_nickname := trim(coalesce(p_nickname, ''));
  IF length(v_clean_nickname) = 0 THEN
    RAISE EXCEPTION 'Display name cannot be empty.';
  END IF;

  v_clean_username := lower(trim(coalesce(p_username, '')));
  IF v_clean_username !~ '^[a-z0-9_]{3,30}$' THEN
    RAISE EXCEPTION 'Username must be 3-30 characters (letters, numbers, underscores).';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(username) = v_clean_username
      AND id <> p_profile_id
  ) THEN
    RAISE EXCEPTION 'That username is already taken.';
  END IF;

  v_clean_theme := CASE WHEN lower(trim(coalesce(p_theme, 'light'))) = 'dark' THEN 'dark' ELSE 'light' END;

  UPDATE public.profiles
  SET
    nickname = v_clean_nickname,
    username = v_clean_username,
    bio = trim(coalesce(p_bio, '')),
    theme = v_clean_theme,
    avatar_url = CASE WHEN p_update_avatar THEN p_avatar_url ELSE avatar_url END,
    affiliation_description = CASE
      WHEN p_update_affiliation_desc AND v_is_host THEN nullif(trim(coalesce(p_affiliation_description, '')), '')
      ELSE affiliation_description
    END
  WHERE id = p_profile_id
  RETURNING * INTO v_updated;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profile not found.';
  END IF;

  RETURN to_jsonb(v_updated);
END;
$$;

GRANT EXECUTE ON FUNCTION public.update_active_profile(uuid, text, text, text, text, text, boolean, text, boolean) TO authenticated;


-- 2. Restrict @studyspace from joining any Space (DB trigger + RPC enforcement)
CREATE OR REPLACE FUNCTION public.prevent_studyspace_joining_spaces()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = NEW.user_id
      AND lower(username) = 'studyspace'
  ) THEN
    RAISE EXCEPTION 'The official StudySpace account cannot join Spaces.';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_studyspace_space_members ON public.space_members;
CREATE TRIGGER trg_prevent_studyspace_space_members
BEFORE INSERT ON public.space_members
FOR EACH ROW
EXECUTE FUNCTION public.prevent_studyspace_joining_spaces();

DROP TRIGGER IF EXISTS trg_prevent_studyspace_space_join_requests ON public.space_join_requests;
CREATE TRIGGER trg_prevent_studyspace_space_join_requests
BEFORE INSERT ON public.space_join_requests
FOR EACH ROW
EXECUTE FUNCTION public.prevent_studyspace_joining_spaces();

DROP FUNCTION IF EXISTS public.request_join_space_by_code(text);
CREATE OR REPLACE FUNCTION public.request_join_space_by_code(
  p_space_code text,
  p_as_studyspace boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_space public.spaces;
  v_requester_nickname text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_as_studyspace OR EXISTS (
    SELECT 1 FROM public.profiles WHERE id = v_user_id AND lower(username) = 'studyspace'
  ) THEN
    RAISE EXCEPTION 'The official StudySpace account cannot join Spaces.';
  END IF;

  SELECT * INTO v_space
  FROM public.spaces
  WHERE upper(space_code) = upper(trim(p_space_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Space not found. Please verify the Space ID.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.space_blocked_users
    WHERE space_id = v_space.id AND user_id = v_user_id
  ) THEN
    RAISE EXCEPTION 'You are blocked from joining this Space.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = v_space.id AND user_id = v_user_id
  ) THEN
    RETURN jsonb_build_object('status', 'joined', 'space', row_to_json(v_space));
  END IF;

  IF public.is_host() OR NOT v_space.require_approval THEN
    INSERT INTO public.space_members (space_id, user_id, role)
    VALUES (v_space.id, v_user_id, 'member')
    ON CONFLICT (space_id, user_id) DO NOTHING;

    SELECT nickname INTO v_requester_nickname FROM public.profiles WHERE id = v_user_id;
    IF v_space.owner_id <> v_user_id THEN
      INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
      VALUES (
        v_space.owner_id,
        v_user_id,
        'space_member_joined',
        'New Space Member',
        coalesce(v_requester_nickname, 'A student') || ' joined ' || v_space.name,
        '/space/' || v_space.id
      );
    END IF;

    RETURN jsonb_build_object('status', 'joined', 'space', row_to_json(v_space));
  END IF;

  INSERT INTO public.space_join_requests (space_id, user_id, status)
  VALUES (v_space.id, v_user_id, 'pending')
  ON CONFLICT (space_id, user_id) DO UPDATE SET status = 'pending', created_at = now();

  SELECT nickname INTO v_requester_nickname FROM public.profiles WHERE id = v_user_id;

  INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
  VALUES (
    v_space.owner_id,
    v_user_id,
    'space_join_request',
    'New Space Join Request',
    coalesce(v_requester_nickname, 'A student') || ' requested to join ' || v_space.name,
    '/space/' || v_space.id
  );

  RETURN jsonb_build_object('status', 'pending', 'space', row_to_json(v_space));
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_join_space_by_code(text, boolean) TO authenticated;


-- 3. Account-scoped DM & Notifications RPCs for @studyspace (Host-only)
CREATE OR REPLACE FUNCTION public._resolve_acting_profile_id(p_as_studyspace boolean DEFAULT false)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid := auth.uid();
  v_ss_id uuid;
BEGIN
  IF v_caller IS NULL THEN
    RETURN NULL;
  END IF;
  IF coalesce(p_as_studyspace, false) THEN
    IF NOT public.is_host() THEN
      RAISE EXCEPTION 'Only the platform host can act as @studyspace.';
    END IF;
    SELECT id INTO v_ss_id FROM public.profiles WHERE lower(username) = 'studyspace' LIMIT 1;
    IF v_ss_id IS NOT NULL THEN
      RETURN v_ss_id;
    END IF;
  END IF;
  RETURN v_caller;
END;
$$;

DROP FUNCTION IF EXISTS public.get_dm_conversations();
CREATE OR REPLACE FUNCTION public.get_dm_conversations(p_as_studyspace boolean DEFAULT false)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH actor AS (
    SELECT public._resolve_acting_profile_id(p_as_studyspace) AS uid
  ),
  partners AS (
    SELECT
      CASE WHEN dm.sender_id = a.uid THEN dm.receiver_id ELSE dm.sender_id END AS partner_id,
      max(dm.created_at) AS last_message_at,
      count(*) FILTER (WHERE dm.receiver_id = a.uid AND dm.is_read = false)::int AS unread_count
    FROM public.direct_messages dm
    CROSS JOIN actor a
    WHERE a.uid IS NOT NULL AND (dm.sender_id = a.uid OR dm.receiver_id = a.uid)
    GROUP BY partner_id
  )
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'nickname', p.nickname,
    'avatar_url', p.avatar_url,
    'is_verified', p.is_verified,
    'is_gold_verified', p.is_gold_verified,
    'verified_note', p.verified_note,
    'verification_type', p.verification_type,
    'verification_description', p.verification_description,
    'affiliated_by', p.affiliated_by,
    'affiliation_type', p.affiliation_type,
    'affiliation_description', p.affiliation_description,
    'last_message_at', pt.last_message_at,
    'unread_count', pt.unread_count
  ) ORDER BY pt.last_message_at DESC), '[]'::jsonb)
  FROM partners pt
  JOIN public.profiles p ON p.id = pt.partner_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_dm_conversations(boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_direct_messages_for_account(
  p_partner_id uuid,
  p_before timestamptz DEFAULT NULL,
  p_limit integer DEFAULT 40,
  p_as_studyspace boolean DEFAULT false
)
RETURNS SETOF public.direct_messages
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
BEGIN
  v_actor_id := public._resolve_acting_profile_id(p_as_studyspace);
  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  RETURN QUERY
  SELECT dm.*
  FROM public.direct_messages dm
  WHERE (
      (dm.sender_id = v_actor_id AND dm.receiver_id = p_partner_id)
      OR
      (dm.sender_id = p_partner_id AND dm.receiver_id = v_actor_id)
    )
    AND (p_before IS NULL OR dm.created_at < p_before)
  ORDER BY dm.created_at DESC
  LIMIT greatest(1, least(coalesce(p_limit, 40), 100));
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_direct_messages_for_account(uuid, timestamptz, integer, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_direct_messages_read_for_account(
  p_partner_id uuid,
  p_as_studyspace boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
BEGIN
  v_actor_id := public._resolve_acting_profile_id(p_as_studyspace);
  IF v_actor_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.direct_messages
  SET is_read = true
  WHERE sender_id = p_partner_id
    AND receiver_id = v_actor_id
    AND is_read = false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_direct_messages_read_for_account(uuid, boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_account_notifications(
  p_as_studyspace boolean DEFAULT false,
  p_limit integer DEFAULT 60
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
BEGIN
  v_actor_id := public._resolve_acting_profile_id(p_as_studyspace);
  IF v_actor_id IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN coalesce((
    SELECT jsonb_agg(row_to_json(n_row))
    FROM (
      SELECT
        n.*,
        CASE WHEN a.id IS NOT NULL THEN jsonb_build_object(
          'id', a.id,
          'nickname', a.nickname,
          'username', a.username,
          'avatar_url', a.avatar_url
        ) ELSE NULL END AS actor
      FROM public.notifications n
      LEFT JOIN public.profiles a ON a.id = n.actor_id
      WHERE n.user_id = v_actor_id
      ORDER BY n.created_at DESC
      LIMIT greatest(1, least(coalesce(p_limit, 60), 120))
    ) n_row
  ), '[]'::jsonb);
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_account_notifications(boolean, integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.mark_account_notifications_read(
  p_as_studyspace boolean DEFAULT false,
  p_notification_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_id uuid;
BEGIN
  v_actor_id := public._resolve_acting_profile_id(p_as_studyspace);
  IF v_actor_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.notifications
  SET is_read = true
  WHERE user_id = v_actor_id
    AND (p_notification_id IS NULL OR id = p_notification_id)
    AND is_read = false;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_account_notifications_read(boolean, uuid) TO authenticated;

-- 4. Allow Platform Host to manage @studyspace media in public-media storage
DROP POLICY IF EXISTS "Public media: host can manage studyspace folder" ON storage.objects;
CREATE POLICY "Public media: host can manage studyspace folder"
  ON storage.objects FOR ALL TO authenticated
  USING (
    bucket_id = 'public-media'
    AND public.is_host()
    AND (storage.foldername(name))[1] = (
      SELECT id::text FROM public.profiles WHERE lower(username) = 'studyspace' LIMIT 1
    )
  )
  WITH CHECK (
    bucket_id = 'public-media'
    AND public.is_host()
    AND (storage.foldername(name))[1] = (
      SELECT id::text FROM public.profiles WHERE lower(username) = 'studyspace' LIMIT 1
    )
  );

-- Refresh PostgREST schema cache immediately
NOTIFY pgrst, 'reload schema';
