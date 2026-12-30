-- ============================================================================
-- Official @studyspace Organization Account & Host-Only Account Switcher
-- ============================================================================

-- 1. Create or update the official @studyspace account in auth.users & public.profiles
DO $$
DECLARE
  v_ss_id uuid;
BEGIN
  SELECT id INTO v_ss_id
  FROM public.profiles
  WHERE lower(username) = 'studyspace'
  LIMIT 1;

  IF v_ss_id IS NULL THEN
    SELECT id INTO v_ss_id
    FROM auth.users
    WHERE lower(email) = 'official@studyspace.app'
    LIMIT 1;
  END IF;

  IF v_ss_id IS NULL THEN
    v_ss_id := gen_random_uuid();
    INSERT INTO auth.users (
      id,
      instance_id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    )
    VALUES (
      v_ss_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'official@studyspace.app',
      '',
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"username":"studyspace","nickname":"StudySpace"}'::jsonb,
      now(),
      now()
    );
  END IF;

  INSERT INTO public.profiles (
    id,
    username,
    nickname,
    avatar_url,
    bio,
    is_platform_owner,
    is_verified,
    is_gold_verified,
    verification_type,
    verification_description,
    verified_note,
    verified_at,
    affiliation_type,
    affiliated_by,
    updated_at
  )
  VALUES (
    v_ss_id,
    'studyspace',
    'StudySpace',
    'https://roopakgowravarapu.github.io/Study/studyspace-logo.svg',
    'Official StudySpace Organization Account.',
    true,
    false,
    true,
    'gold',
    'This is the official StudySpace organization account.',
    'This is the official StudySpace organization account.',
    now(),
    'none',
    'StudySpace',
    now()
  )
  ON CONFLICT (id) DO UPDATE SET
    username = 'studyspace',
    nickname = 'StudySpace',
    avatar_url = coalesce(nullif(public.profiles.avatar_url, ''), 'https://roopakgowravarapu.github.io/Study/studyspace-logo.svg'),
    is_platform_owner = true,
    is_verified = false,
    is_gold_verified = true,
    verification_type = 'gold',
    verification_description = 'This is the official StudySpace organization account.',
    verified_note = 'This is the official StudySpace organization account.',
    verified_at = coalesce(public.profiles.verified_at, now()),
    updated_at = now();
END $$;

-- 2. Host-only RPC to fetch @studyspace profile for account switching
CREATE OR REPLACE FUNCTION public.host_get_studyspace_account()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prof public.profiles;
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: only Roopak (Host) can access the StudySpace account.';
  END IF;

  SELECT * INTO v_prof
  FROM public.profiles
  WHERE lower(username) = 'studyspace'
  LIMIT 1;

  IF v_prof.id IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN row_to_json(v_prof)::jsonb;
END;
$$;

GRANT EXECUTE ON FUNCTION public.host_get_studyspace_account() TO authenticated;

-- 3. Allow Host to send DMs as @studyspace when switched into StudySpace mode
DROP FUNCTION IF EXISTS public.send_direct_message(uuid, text);
CREATE OR REPLACE FUNCTION public.send_direct_message(
  p_receiver_id uuid,
  p_content text,
  p_as_studyspace boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_id uuid := auth.uid();
  v_is_official boolean := false;
  v_is_friend boolean;
  v_sent_count int;
  v_msg public.direct_messages;
BEGIN
  IF v_sender_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF coalesce(p_as_studyspace, false) THEN
    IF NOT public.is_host() THEN
      RAISE EXCEPTION 'Unauthorized: only Host can send messages as StudySpace.';
    END IF;
    SELECT id INTO v_sender_id
    FROM public.profiles
    WHERE lower(username) = 'studyspace'
    LIMIT 1;
    IF v_sender_id IS NULL THEN
      RAISE EXCEPTION 'Official StudySpace account not found.';
    END IF;
    v_is_official := true;
  END IF;

  IF p_receiver_id = v_sender_id THEN
    RAISE EXCEPTION 'You cannot message yourself.';
  END IF;

  IF NOT v_is_official THEN
    IF EXISTS (
      SELECT 1 FROM public.direct_chat_blocks
      WHERE (blocker_id = v_sender_id AND blocked_id = p_receiver_id)
         OR (blocker_id = p_receiver_id AND blocked_id = v_sender_id)
    ) THEN
      RAISE EXCEPTION 'This chat is closed. No new messages can be sent.';
    END IF;

    v_is_friend := public.are_friends(v_sender_id, p_receiver_id);

    IF NOT v_is_friend THEN
      SELECT count(*)::int INTO v_sent_count
      FROM public.direct_messages
      WHERE sender_id = v_sender_id AND receiver_id = p_receiver_id;

      IF v_sent_count >= 1 THEN
        RAISE EXCEPTION 'You can send more messages after your friend request is accepted.';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.direct_messages (sender_id, receiver_id, content)
  VALUES (v_sender_id, p_receiver_id, trim(p_content))
  RETURNING * INTO v_msg;

  RETURN row_to_json(v_msg)::jsonb;
END;
$$;

GRANT EXECUTE ON FUNCTION public.send_direct_message(uuid, text, boolean) TO authenticated;
