-- ============================================================================
-- X-Style Verification & Affiliation System Migration (Safe & Idempotent)
-- ============================================================================

-- 1. Add structured verification & affiliation columns on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS verification_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS verification_description text,
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS affiliation_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS affiliated_account_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS affiliation_description text,
  ADD COLUMN IF NOT EXISTS affiliated_at timestamptz;

-- Enforce valid enum values
DO $$
BEGIN
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_verification_type_check
    CHECK (verification_type IN ('none', 'blue', 'gold'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_affiliation_type_check
    CHECK (affiliation_type IN ('none', 'studyspace', 'account'));
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Backfill existing accounts safely (retain Gold if both Blue & Gold were set)
UPDATE public.profiles
SET
  verification_type = CASE
    WHEN is_gold_verified THEN 'gold'
    WHEN is_verified THEN 'blue'
    ELSE 'none'
  END,
  is_verified = CASE
    WHEN is_gold_verified THEN false
    ELSE is_verified
  END,
  verification_description = coalesce(verification_description, verified_note),
  verified_at = CASE
    WHEN (is_gold_verified OR is_verified) AND verified_at IS NULL THEN coalesce(updated_at, now())
    ELSE verified_at
  END,
  affiliation_type = CASE
    WHEN affiliation_type <> 'none' THEN affiliation_type
    WHEN (is_gold_verified OR is_verified) AND lower(coalesce(affiliated_by, 'studyspace')) = 'studyspace' THEN 'studyspace'
    ELSE 'none'
  END,
  affiliation_description = coalesce(
    affiliation_description,
    CASE
      WHEN (is_gold_verified OR is_verified) AND lower(coalesce(affiliated_by, 'studyspace')) = 'studyspace'
        THEN 'This account is officially affiliated with StudySpace.'
      ELSE NULL
    END
  ),
  affiliated_at = CASE
    WHEN (is_gold_verified OR is_verified) AND affiliated_at IS NULL THEN coalesce(updated_at, now())
    ELSE affiliated_at
  END;

-- 3. Configure @roopak Official Founder Account
UPDATE public.profiles
SET
  nickname = 'Roopak',
  verification_type = 'gold',
  is_gold_verified = true,
  is_verified = false,
  verification_description = 'This is the official account of the founder and owner of StudySpace.',
  verified_note = 'This is the official account of the founder and owner of StudySpace.',
  verified_at = coalesce(verified_at, now()),
  affiliation_type = 'studyspace',
  affiliated_account_id = NULL,
  affiliated_by = 'StudySpace',
  affiliation_description = 'This account is officially affiliated with StudySpace.',
  affiliated_at = coalesce(affiliated_at, now()),
  updated_at = now()
WHERE lower(username) = 'roopak';

-- 4. Server-side RLS / Trigger Guard: Prevent non-hosts from modifying badge/affiliation columns
CREATE OR REPLACE FUNCTION public.protect_profile_badge_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow privileged SQL / SECURITY DEFINER RPCs (when auth.uid() is null or host)
  IF auth.uid() IS NOT NULL AND NOT public.is_host() THEN
    IF NEW.is_verified IS DISTINCT FROM OLD.is_verified
       OR NEW.is_gold_verified IS DISTINCT FROM OLD.is_gold_verified
       OR NEW.is_platform_owner IS DISTINCT FROM OLD.is_platform_owner
       OR NEW.verification_type IS DISTINCT FROM OLD.verification_type
       OR NEW.verification_description IS DISTINCT FROM OLD.verification_description
       OR NEW.verified_by IS DISTINCT FROM OLD.verified_by
       OR NEW.verified_at IS DISTINCT FROM OLD.verified_at
       OR NEW.verified_note IS DISTINCT FROM OLD.verified_note
       OR NEW.affiliation_type IS DISTINCT FROM OLD.affiliation_type
       OR NEW.affiliated_account_id IS DISTINCT FROM OLD.affiliated_account_id
       OR NEW.affiliation_description IS DISTINCT FROM OLD.affiliation_description
       OR NEW.affiliated_at IS DISTINCT FROM OLD.affiliated_at
       OR NEW.affiliated_by IS DISTINCT FROM OLD.affiliated_by
    THEN
      RAISE EXCEPTION 'Unauthorized: only the Host can modify verification or affiliation fields.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_badge_fields ON public.profiles;
CREATE TRIGGER trg_protect_profile_badge_fields
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_badge_fields();

-- 5. Atomic Host RPC for independent X-style Verification & Affiliation updates
CREATE OR REPLACE FUNCTION public.host_set_user_badge_v2(
  p_user_id uuid,
  p_verification_type text DEFAULT 'none',
  p_verification_description text DEFAULT NULL,
  p_affiliation_type text DEFAULT 'none',
  p_affiliated_account_id uuid DEFAULT NULL,
  p_affiliation_description text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ver text := lower(coalesce(nullif(trim(p_verification_type), ''), 'none'));
  v_aff text := lower(coalesce(nullif(trim(p_affiliation_type), ''), 'none'));
  v_aff_label text := 'StudySpace';
  v_target_exists boolean := false;
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  IF v_ver NOT IN ('none', 'blue', 'gold') THEN
    RAISE EXCEPTION 'Invalid verification type: %', v_ver;
  END IF;

  IF v_aff NOT IN ('none', 'studyspace', 'account') THEN
    RAISE EXCEPTION 'Invalid affiliation type: %', v_aff;
  END IF;

  IF v_aff = 'account' THEN
    IF p_affiliated_account_id IS NULL THEN
      RAISE EXCEPTION 'An existing account must be selected for account affiliation.';
    END IF;
    SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id = p_affiliated_account_id) INTO v_target_exists;
    IF NOT v_target_exists THEN
      RAISE EXCEPTION 'Selected affiliated account does not exist.';
    END IF;
    SELECT coalesce(nullif(trim(nickname), ''), '@' || username)
    INTO v_aff_label
    FROM public.profiles
    WHERE id = p_affiliated_account_id;
  ELSIF v_aff = 'none' THEN
    v_aff_label := 'StudySpace';
  END IF;

  UPDATE public.profiles
  SET
    verification_type = v_ver,
    is_verified = (v_ver = 'blue'),
    is_gold_verified = (v_ver = 'gold'),
    verification_description = nullif(trim(p_verification_description), ''),
    verified_note = nullif(trim(p_verification_description), ''),
    verified_by = CASE WHEN v_ver = 'none' THEN NULL ELSE auth.uid() END,
    verified_at = CASE
      WHEN v_ver = 'none' THEN NULL
      WHEN verification_type IS DISTINCT FROM v_ver OR verified_at IS NULL THEN now()
      ELSE verified_at
    END,
    affiliation_type = v_aff,
    affiliated_account_id = CASE WHEN v_aff = 'account' THEN p_affiliated_account_id ELSE NULL END,
    affiliated_by = v_aff_label,
    affiliation_description = CASE
      WHEN v_aff = 'none' THEN NULL
      ELSE nullif(trim(p_affiliation_description), '')
    END,
    affiliated_at = CASE
      WHEN v_aff = 'none' THEN NULL
      WHEN affiliation_type IS DISTINCT FROM v_aff
        OR (v_aff = 'account' AND affiliated_account_id IS DISTINCT FROM p_affiliated_account_id)
        OR affiliated_at IS NULL
      THEN now()
      ELSE affiliated_at
    END,
    updated_at = now()
  WHERE id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.host_set_user_badge_v2(uuid, text, text, text, uuid, text) TO authenticated;

-- 6. Update host_get_dashboard_data to return full badge & affiliation columns
CREATE OR REPLACE FUNCTION public.host_get_dashboard_data()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_users jsonb;
  v_spaces jsonb;
  v_blocked jsonb;
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  SELECT coalesce(jsonb_agg(row_to_json(u) ORDER BY u.created_at DESC), '[]'::jsonb)
  INTO v_users
  FROM (
    SELECT
      p.id,
      p.username,
      p.nickname,
      p.avatar_url,
      p.is_verified,
      p.is_gold_verified,
      p.verified_note,
      p.affiliated_by,
      p.verification_type,
      p.verification_description,
      p.verified_by,
      p.verified_at,
      p.affiliation_type,
      p.affiliated_account_id,
      p.affiliation_description,
      p.affiliated_at,
      p.created_at,
      au.email
    FROM public.profiles p
    JOIN auth.users au ON au.id = p.id
  ) u;

  SELECT coalesce(jsonb_agg(row_to_json(s) ORDER BY s.created_at DESC), '[]'::jsonb)
  INTO v_spaces
  FROM (
    SELECT
      sp.id,
      sp.name,
      sp.space_code,
      sp.owner_id,
      sp.created_at,
      op.nickname AS owner_nickname,
      (
        SELECT coalesce(jsonb_agg(jsonb_build_object(
          'user_id', sm.user_id,
          'role', sm.role,
          'is_verified', sm.is_verified,
          'global_verified', mp.is_verified,
          'username', mp.username,
          'nickname', mp.nickname
        )), '[]'::jsonb)
        FROM public.space_members sm
        JOIN public.profiles mp ON mp.id = sm.user_id
        WHERE sm.space_id = sp.id
      ) AS members
    FROM public.spaces sp
    JOIN public.profiles op ON op.id = sp.owner_id
  ) s;

  SELECT coalesce(jsonb_agg(row_to_json(b) ORDER BY b.created_at DESC), '[]'::jsonb)
  INTO v_blocked
  FROM (
    SELECT
      sb.id,
      sb.space_id,
      sb.user_id,
      sb.created_at,
      sp.name AS space_name,
      p.username,
      p.nickname
    FROM public.space_blocked_users sb
    JOIN public.spaces sp ON sp.id = sb.space_id
    JOIN public.profiles p ON p.id = sb.user_id
  ) b;

  RETURN jsonb_build_object(
    'users', v_users,
    'spaces', v_spaces,
    'blocked', v_blocked
  );
END;
$$;
