-- ============================================================================
-- STUDYSPACE — Complete Supabase PostgreSQL Schema, Functions, Triggers & RLS
-- Run this entire script in the Supabase SQL Editor (Dashboard > SQL Editor)
-- ============================================================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. TABLES
-- ============================================================================

-- User Profiles (publicly visible display info; NEVER store email here)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text UNIQUE NOT NULL CHECK (char_length(username) >= 3 AND char_length(username) <= 30 AND username ~ '^[a-zA-Z0-9_]+$'),
  nickname text NOT NULL CHECK (char_length(nickname) >= 1 AND char_length(nickname) <= 50),
  avatar_url text,
  bio text DEFAULT '',
  theme text NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  is_verified boolean NOT NULL DEFAULT false,
  is_platform_owner boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Spaces (collaborative hubs where members browse each other's shared libraries)
CREATE TABLE IF NOT EXISTS public.spaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_code text UNIQUE NOT NULL,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 100),
  description text DEFAULT '',
  banner_url text,
  chat_enabled boolean NOT NULL DEFAULT true,
  require_approval boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Space Memberships
CREATE TABLE IF NOT EXISTS public.space_members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  is_verified boolean NOT NULL DEFAULT false,
  chat_muted boolean NOT NULL DEFAULT false,
  last_chat_read_at timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (space_id, user_id)
);

-- Personal Subjects (always owned by one user; private by default)
CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 100),
  description text DEFAULT '',
  banner_url text,
  chat_enabled boolean NOT NULL DEFAULT true,
  require_approval boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Selective Subject Sharing with Spaces (no file duplication)
CREATE TABLE IF NOT EXISTS public.subject_space_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  shared_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subject_id, space_id)
);

-- Hierarchical Nested Folders inside Subjects
CREATE TABLE IF NOT EXISTS public.folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  parent_folder_id uuid REFERENCES public.folders(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 100),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Resources (uploaded files or external links)
CREATE TABLE IF NOT EXISTS public.resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject_id uuid NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
  folder_id uuid REFERENCES public.folders(id) ON DELETE CASCADE,
  file_name text NOT NULL CHECK (char_length(file_name) >= 1 AND char_length(file_name) <= 255),
  storage_path text,
  mime_type text,
  file_size bigint DEFAULT 0,
  resource_type text NOT NULL CHECK (resource_type IN ('file', 'link')),
  external_url text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Recently Accessed Resources per User
CREATE TABLE IF NOT EXISTS public.recent_access (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  resource_id uuid NOT NULL REFERENCES public.resources(id) ON DELETE CASCADE,
  accessed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, resource_id)
);

-- Friend Requests
CREATE TABLE IF NOT EXISTS public.friend_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> receiver_id),
  UNIQUE (sender_id, receiver_id)
);

-- Friendships (normalized: user_one_id < user_two_id)
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_one_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_two_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (user_one_id < user_two_id),
  UNIQUE (user_one_id, user_two_id)
);

-- Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  type text NOT NULL,
  title text NOT NULL,
  message text NOT NULL,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Space Common Folders (shared upload area inside a Space visible to all current & future members)
CREATE TABLE IF NOT EXISTS public.space_common_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  parent_folder_id uuid REFERENCES public.space_common_folders(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) >= 1 AND char_length(name) <= 100),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Space Common Resources (files & links uploaded to a Space's common folder)
CREATE TABLE IF NOT EXISTS public.space_common_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  folder_id uuid REFERENCES public.space_common_folders(id) ON DELETE CASCADE,
  uploaded_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  file_name text NOT NULL CHECK (char_length(file_name) >= 1 AND char_length(file_name) <= 255),
  storage_path text,
  mime_type text,
  file_size bigint DEFAULT 0,
  resource_type text NOT NULL CHECK (resource_type IN ('file', 'link')),
  external_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Space Blocked Users (prevents blocked users from re-joining a Space)
CREATE TABLE IF NOT EXISTS public.space_blocked_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (space_id, user_id)
);

-- Space Chat Messages (WhatsApp-style real-time Space chat)
CREATE TABLE IF NOT EXISTS public.space_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) >= 1 AND char_length(content) <= 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_space_messages_space_created ON public.space_messages(space_id, created_at ASC);

-- Direct Messages (1-on-1 WhatsApp-style chat; 1 message allowed before friend request accepted)
CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  receiver_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) >= 1 AND char_length(content) <= 2000),
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> receiver_id)
);

CREATE INDEX IF NOT EXISTS idx_direct_messages_pair ON public.direct_messages(sender_id, receiver_id, created_at ASC);

-- Direct Chat Close / Block (prevents any further DMs between two users)
CREATE TABLE IF NOT EXISTS public.direct_chat_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  blocker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  blocked_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (blocker_id, blocked_id)
);

ALTER TABLE public.direct_chat_blocks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own chat blocks"
  ON public.direct_chat_blocks FOR SELECT TO authenticated
  USING (blocker_id = auth.uid() OR blocked_id = auth.uid());

CREATE POLICY "Users can close chats"
  ON public.direct_chat_blocks FOR INSERT TO authenticated
  WITH CHECK (blocker_id = auth.uid() AND blocked_id <> auth.uid());

CREATE POLICY "Blockers can reopen chats"
  ON public.direct_chat_blocks FOR DELETE TO authenticated
  USING (blocker_id = auth.uid());

GRANT ALL PRIVILEGES ON TABLE public.direct_chat_blocks TO authenticated;

-- Persistent Google Classroom OAuth Tokens (refresh_token stored server-side)
CREATE TABLE IF NOT EXISTS public.user_google_tokens (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  refresh_token text,
  access_token text,
  expires_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.user_google_tokens ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own google tokens"
  ON public.user_google_tokens FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

GRANT ALL PRIVILEGES ON TABLE public.user_google_tokens TO authenticated, service_role;

-- Semester Exam Countdowns inside Spaces (optionally shown on Dashboard too)
CREATE TABLE IF NOT EXISTS public.space_exam_countdowns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  exam_name text NOT NULL CHECK (char_length(trim(exam_name)) >= 1 AND char_length(exam_name) <= 120),
  exam_date timestamptz NOT NULL,
  show_on_dashboard boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_space_exam_countdowns_space ON public.space_exam_countdowns(space_id, exam_date ASC);

ALTER TABLE public.space_exam_countdowns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Space members can view exam countdowns"
  ON public.space_exam_countdowns FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()) OR public.is_host());

CREATE POLICY "Space members can add exam countdowns"
  ON public.space_exam_countdowns FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Creator, space owner, or host can update exam countdowns"
  ON public.space_exam_countdowns FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_space_owner(space_id, auth.uid())
    OR public.is_host()
  );

CREATE POLICY "Creator, space owner, or host can delete exam countdowns"
  ON public.space_exam_countdowns FOR DELETE TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_space_owner(space_id, auth.uid())
    OR public.is_host()
  );

GRANT ALL PRIVILEGES ON TABLE public.space_exam_countdowns TO authenticated;

-- Space Study Schedules (any member can schedule study sessions / resource drops)
CREATE TABLE IF NOT EXISTS public.space_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) >= 1 AND char_length(title) <= 150),
  description text DEFAULT '',
  scheduled_for timestamptz NOT NULL,
  resource_url text DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_space_schedules_space ON public.space_schedules(space_id, scheduled_for ASC);

ALTER TABLE public.space_schedules ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Space members can view schedules"
  ON public.space_schedules FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()) OR public.is_host());

CREATE POLICY "Space members can create schedules"
  ON public.space_schedules FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Creator, space owner, or host can delete schedules"
  ON public.space_schedules FOR DELETE TO authenticated
  USING (
    created_by = auth.uid()
    OR public.is_space_owner(space_id, auth.uid())
    OR public.is_host()
  );

GRANT ALL PRIVILEGES ON TABLE public.space_schedules TO authenticated;

-- Space Join Requests (requires Space owner or Host approval to join)
CREATE TABLE IF NOT EXISTS public.space_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  space_id uuid NOT NULL REFERENCES public.spaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (space_id, user_id)
);

ALTER TABLE public.space_join_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Requester, space owner, or host can view join requests" ON public.space_join_requests;
CREATE POLICY "Requester, space owner, or host can view join requests"
  ON public.space_join_requests FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_space_owner(space_id, auth.uid())
    OR public.is_host()
    OR EXISTS (
      SELECT 1
      FROM public.space_members sm
      JOIN public.profiles p ON p.id = sm.user_id
      WHERE sm.space_id = space_join_requests.space_id
        AND sm.user_id = auth.uid()
        AND (sm.is_verified = true OR p.is_verified = true)
    )
  );

GRANT ALL PRIVILEGES ON TABLE public.space_join_requests TO authenticated;

-- ============================================================================
-- 2. INDEXES FOR PERFORMANCE
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(lower(username));
CREATE INDEX IF NOT EXISTS idx_spaces_owner_id ON public.spaces(owner_id);
CREATE INDEX IF NOT EXISTS idx_spaces_code ON public.spaces(space_code);
CREATE INDEX IF NOT EXISTS idx_space_members_space_id ON public.space_members(space_id);
CREATE INDEX IF NOT EXISTS idx_space_members_user_id ON public.space_members(user_id);
CREATE INDEX IF NOT EXISTS idx_subjects_owner_id ON public.subjects(owner_id);
CREATE INDEX IF NOT EXISTS idx_subject_shares_subject ON public.subject_space_shares(subject_id);
CREATE INDEX IF NOT EXISTS idx_subject_shares_space ON public.subject_space_shares(space_id);
CREATE INDEX IF NOT EXISTS idx_folders_subject_parent ON public.folders(subject_id, parent_folder_id);
CREATE INDEX IF NOT EXISTS idx_resources_subject_folder ON public.resources(subject_id, folder_id);
CREATE INDEX IF NOT EXISTS idx_resources_owner_id ON public.resources(owner_id);
CREATE INDEX IF NOT EXISTS idx_recent_access_user ON public.recent_access(user_id, accessed_at DESC);
CREATE INDEX IF NOT EXISTS idx_friend_requests_receiver ON public.friend_requests(receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_requests_sender ON public.friend_requests(sender_id, status);
CREATE INDEX IF NOT EXISTS idx_friendships_users ON public.friendships(user_one_id, user_two_id);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_space_common_folders_space ON public.space_common_folders(space_id, parent_folder_id);
CREATE INDEX IF NOT EXISTS idx_space_common_resources_space ON public.space_common_resources(space_id, folder_id);

-- ============================================================================
-- 3. SECURITY DEFINER HELPER FUNCTIONS (prevent RLS infinite recursion)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_space_member(p_space_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = p_space_id AND user_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_space_owner(p_space_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.spaces
    WHERE id = p_space_id AND owner_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.is_subject_owner(p_subject_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subjects
    WHERE id = p_subject_id AND owner_id = p_user_id
  );
$$;

CREATE OR REPLACE FUNCTION public.can_access_subject(p_subject_id uuid, p_user_id uuid DEFAULT auth.uid())
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.subjects s
    WHERE s.id = p_subject_id AND s.owner_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.subject_space_shares sss
    JOIN public.space_members sm ON sm.space_id = sss.space_id
    WHERE sss.subject_id = p_subject_id AND sm.user_id = p_user_id
  );
$$;

-- ============================================================================
-- 4. RPC FUNCTIONS FOR ATOMIC & PRIVILEGED OPERATIONS
-- ============================================================================

-- Check username availability during signup/profile update
CREATE OR REPLACE FUNCTION public.check_username_available(p_username text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE lower(username) = lower(trim(p_username))
  );
$$;

-- Join a Space by Space Code (validates code, prevents duplicates, notifies owner)
CREATE OR REPLACE FUNCTION public.join_space_by_code(p_space_code text)
RETURNS public.spaces
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_space public.spaces;
  v_joiner_nickname text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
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
    RAISE EXCEPTION 'You are already a member of this Space.';
  END IF;

  INSERT INTO public.space_members (space_id, user_id, role)
  VALUES (v_space.id, v_user_id, 'member');

  SELECT nickname INTO v_joiner_nickname FROM public.profiles WHERE id = v_user_id;

  IF v_space.owner_id <> v_user_id THEN
    INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
    VALUES (
      v_space.owner_id,
      v_user_id,
      'space_member_joined',
      'New Space Member',
      coalesce(v_joiner_nickname, 'A student') || ' joined ' || v_space.name,
      '/space/' || v_space.id
    );
  END IF;

  RETURN v_space;
END;
$$;

-- Transfer Space ownership to another member
CREATE OR REPLACE FUNCTION public.transfer_space_ownership(p_space_id uuid, p_new_owner_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_space_name text;
  v_actor_nickname text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT name INTO v_space_name
  FROM public.spaces
  WHERE id = p_space_id AND owner_id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the current Space owner can transfer ownership.';
  END IF;

  IF p_new_owner_id = v_user_id THEN
    RAISE EXCEPTION 'You are already the owner.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.space_members
    WHERE space_id = p_space_id AND user_id = p_new_owner_id
  ) THEN
    RAISE EXCEPTION 'Target user must be a member of the Space.';
  END IF;

  UPDATE public.spaces SET owner_id = p_new_owner_id, updated_at = now() WHERE id = p_space_id;
  UPDATE public.space_members SET role = 'member' WHERE space_id = p_space_id AND user_id = v_user_id;
  UPDATE public.space_members SET role = 'owner' WHERE space_id = p_space_id AND user_id = p_new_owner_id;

  SELECT nickname INTO v_actor_nickname FROM public.profiles WHERE id = v_user_id;

  INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
  VALUES (
    p_new_owner_id,
    v_user_id,
    'ownership_transfer',
    'Space Ownership Transferred',
    coalesce(v_actor_nickname, 'The owner') || ' transferred ownership of ' || v_space_name || ' to you.',
    '/space/' || p_space_id
  );
END;
$$;

-- Accept a Friend Request atomically
CREATE OR REPLACE FUNCTION public.accept_friend_request(p_request_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_req public.friend_requests;
  v_receiver_nickname text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_req
  FROM public.friend_requests
  WHERE id = p_request_id AND receiver_id = v_user_id AND status = 'pending';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Friend request not found or already handled.';
  END IF;

  UPDATE public.friend_requests
  SET status = 'accepted', updated_at = now()
  WHERE id = p_request_id;

  INSERT INTO public.friendships (user_one_id, user_two_id)
  VALUES (LEAST(v_req.sender_id, v_req.receiver_id), GREATEST(v_req.sender_id, v_req.receiver_id))
  ON CONFLICT DO NOTHING;

  SELECT nickname INTO v_receiver_nickname FROM public.profiles WHERE id = v_user_id;

  INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
  VALUES (
    v_req.sender_id,
    v_user_id,
    'friend_accepted',
    'Friend Request Accepted',
    coalesce(v_receiver_nickname, 'A student') || ' accepted your friend request.',
    '/friends'
  );
END;
$$;

-- Remove a Friendship (both directions)
CREATE OR REPLACE FUNCTION public.remove_friendship(p_friend_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  DELETE FROM public.friendships
  WHERE user_one_id = LEAST(v_user_id, p_friend_id)
    AND user_two_id = GREATEST(v_user_id, p_friend_id);

  DELETE FROM public.friend_requests
  WHERE (sender_id = v_user_id AND receiver_id = p_friend_id)
     OR (sender_id = p_friend_id AND receiver_id = v_user_id);
END;
$$;

-- ============================================================================
-- 5. TRIGGERS
-- ============================================================================

-- Auto-create profile when a new auth user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username text;
  v_nickname text;
BEGIN
  v_username := coalesce(
    nullif(trim(NEW.raw_user_meta_data->>'username'), ''),
    'student_' || substr(replace(NEW.id::text, '-', ''), 1, 8)
  );
  v_nickname := coalesce(
    nullif(trim(NEW.raw_user_meta_data->>'nickname'), ''),
    v_username
  );

  INSERT INTO public.profiles (id, username, nickname, is_platform_owner)
  VALUES (
    NEW.id,
    lower(v_username),
    v_nickname,
    lower(coalesce(NEW.email, '')) = 'roopakgowravarapu@gmail.com'
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Auto-add Space owner to space_members on Space creation
CREATE OR REPLACE FUNCTION public.handle_new_space()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.space_members (space_id, user_id, role)
  VALUES (NEW.id, NEW.owner_id, 'owner')
  ON CONFLICT (space_id, user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_space_created ON public.spaces;
CREATE TRIGGER on_space_created
  AFTER INSERT ON public.spaces
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_space();

-- Auto-update updated_at timestamp
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_updated ON public.profiles;
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_spaces_updated ON public.spaces;
CREATE TRIGGER trg_spaces_updated BEFORE UPDATE ON public.spaces FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_subjects_updated ON public.subjects;
CREATE TRIGGER trg_subjects_updated BEFORE UPDATE ON public.subjects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_folders_updated ON public.folders;
CREATE TRIGGER trg_folders_updated BEFORE UPDATE ON public.folders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_resources_updated ON public.resources;
CREATE TRIGGER trg_resources_updated BEFORE UPDATE ON public.resources FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.spaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.space_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subject_space_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recent_access ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "Profiles are viewable by authenticated users"
  ON public.profiles FOR SELECT TO authenticated USING (true);

CREATE POLICY "Users can update own profile"
  ON public.profiles FOR UPDATE TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE POLICY "Users can insert own profile"
  ON public.profiles FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = id);

-- SPACES
CREATE POLICY "Members can view their spaces"
  ON public.spaces FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_space_member(id, auth.uid()));

CREATE POLICY "Authenticated users can create spaces"
  ON public.spaces FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Space owners can update their spaces"
  ON public.spaces FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Space owners can delete their spaces"
  ON public.spaces FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- SPACE MEMBERS
CREATE POLICY "Members can view fellow space members"
  ON public.space_members FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Space owners can remove members or users can leave"
  ON public.space_members FOR DELETE TO authenticated
  USING (
    (user_id = auth.uid() AND role <> 'owner')
    OR public.is_space_owner(space_id, auth.uid())
  );

-- SUBJECTS
CREATE POLICY "Users can view own or space-shared subjects"
  ON public.subjects FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.can_access_subject(id, auth.uid()));

CREATE POLICY "Users can create own subjects"
  ON public.subjects FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Users can update own subjects"
  ON public.subjects FOR UPDATE TO authenticated
  USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid());

CREATE POLICY "Users can delete own subjects"
  ON public.subjects FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- SUBJECT SPACE SHARES
CREATE POLICY "Members can view shares for accessible subjects or spaces"
  ON public.subject_space_shares FOR SELECT TO authenticated
  USING (
    shared_by = auth.uid()
    OR public.is_subject_owner(subject_id, auth.uid())
    OR public.is_space_member(space_id, auth.uid())
  );

CREATE POLICY "Subject owners can share to spaces they belong to"
  ON public.subject_space_shares FOR INSERT TO authenticated
  WITH CHECK (
    shared_by = auth.uid()
    AND public.is_subject_owner(subject_id, auth.uid())
    AND public.is_space_member(space_id, auth.uid())
  );

CREATE POLICY "Subject owners can unshare subjects"
  ON public.subject_space_shares FOR DELETE TO authenticated
  USING (public.is_subject_owner(subject_id, auth.uid()));

-- FOLDERS
CREATE POLICY "Users can view folders of accessible subjects"
  ON public.folders FOR SELECT TO authenticated
  USING (public.can_access_subject(subject_id, auth.uid()));

CREATE POLICY "Subject owners can create folders"
  ON public.folders FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.is_subject_owner(subject_id, auth.uid())
  );

CREATE POLICY "Subject owners can update folders"
  ON public.folders FOR UPDATE TO authenticated
  USING (public.is_subject_owner(subject_id, auth.uid()))
  WITH CHECK (public.is_subject_owner(subject_id, auth.uid()));

CREATE POLICY "Subject owners can delete folders"
  ON public.folders FOR DELETE TO authenticated
  USING (public.is_subject_owner(subject_id, auth.uid()));

-- RESOURCES
CREATE POLICY "Users can view resources of accessible subjects"
  ON public.resources FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.can_access_subject(subject_id, auth.uid()));

CREATE POLICY "Subject owners can create resources"
  ON public.resources FOR INSERT TO authenticated
  WITH CHECK (
    owner_id = auth.uid()
    AND public.is_subject_owner(subject_id, auth.uid())
  );

CREATE POLICY "Resource owners can update own resources"
  ON public.resources FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() AND public.is_subject_owner(subject_id, auth.uid()))
  WITH CHECK (owner_id = auth.uid() AND public.is_subject_owner(subject_id, auth.uid()));

CREATE POLICY "Resource owners can delete own resources"
  ON public.resources FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- RECENT ACCESS
CREATE POLICY "Users manage own recent access"
  ON public.recent_access FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- FRIEND REQUESTS
CREATE POLICY "Users can view own sent or received friend requests"
  ON public.friend_requests FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Users can send friend requests"
  ON public.friend_requests FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND receiver_id <> auth.uid());

CREATE POLICY "Receivers can update friend requests"
  ON public.friend_requests FOR UPDATE TO authenticated
  USING (receiver_id = auth.uid() OR sender_id = auth.uid());

CREATE POLICY "Users can delete own friend requests"
  ON public.friend_requests FOR DELETE TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid());

-- FRIENDSHIPS
CREATE POLICY "Users can view own friendships"
  ON public.friendships FOR SELECT TO authenticated
  USING (user_one_id = auth.uid() OR user_two_id = auth.uid());

-- NOTIFICATIONS
CREATE POLICY "Users can view own notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Authenticated users can send notifications"
  ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (actor_id = auth.uid() OR actor_id IS NULL);

CREATE POLICY "Users can update own notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- SPACE COMMON FOLDERS
ALTER TABLE public.space_common_folders ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Space members can view common folders"
  ON public.space_common_folders FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Space members can create common folders"
  ON public.space_common_folders FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Creator or space owner can update common folders"
  ON public.space_common_folders FOR UPDATE TO authenticated
  USING (
    public.is_space_member(space_id, auth.uid())
    AND (created_by = auth.uid() OR public.is_space_owner(space_id, auth.uid()))
  );

CREATE POLICY "Creator or space owner can delete common folders"
  ON public.space_common_folders FOR DELETE TO authenticated
  USING (
    public.is_space_member(space_id, auth.uid())
    AND (created_by = auth.uid() OR public.is_space_owner(space_id, auth.uid()))
  );

-- SPACE COMMON RESOURCES
ALTER TABLE public.space_common_resources ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Space members can view common resources"
  ON public.space_common_resources FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Space members can upload common resources"
  ON public.space_common_resources FOR INSERT TO authenticated
  WITH CHECK (uploaded_by = auth.uid() AND public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Uploader can update own common resources"
  ON public.space_common_resources FOR UPDATE TO authenticated
  USING (uploaded_by = auth.uid() AND public.is_space_member(space_id, auth.uid()));

CREATE POLICY "Uploader or space owner can delete common resources"
  ON public.space_common_resources FOR DELETE TO authenticated
  USING (
    public.is_space_member(space_id, auth.uid())
    AND (uploaded_by = auth.uid() OR public.is_space_owner(space_id, auth.uid()))
  );

-- ============================================================================
-- 7. STORAGE BUCKETS AND POLICIES
-- ============================================================================

-- Create private bucket for study resources (PDFs, docs, slides, etc.)
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('study-resources', 'study-resources', false, 52428800) -- 50MB limit
ON CONFLICT (id) DO NOTHING;

-- Create public bucket for avatars and custom subject/space banners
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('public-media', 'public-media', true, 10485760) -- 10MB limit
ON CONFLICT (id) DO NOTHING;

-- Storage RLS for PRIVATE 'study-resources' bucket
-- Personal subject path format: {owner_id}/{subject_id}/{filename}
-- Space common path format: space-common/{space_id}/{uploader_id}/{filename}
CREATE POLICY "Study resources: owner or authorized space member can read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'study-resources'
    AND (storage.foldername(name))[1] <> 'space-common'
    AND (
      auth.uid()::text = (storage.foldername(name))[1]
      OR public.can_access_subject(((storage.foldername(name))[2])::uuid, auth.uid())
    )
  );

CREATE POLICY "Space common resources: members can read"
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'study-resources'
    AND (storage.foldername(name))[1] = 'space-common'
    AND public.is_space_member(((storage.foldername(name))[2])::uuid, auth.uid())
  );

CREATE POLICY "Space common resources: members can upload"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'study-resources'
    AND (storage.foldername(name))[1] = 'space-common'
    AND public.is_space_member(((storage.foldername(name))[2])::uuid, auth.uid())
    AND auth.uid()::text = (storage.foldername(name))[3]
  );

CREATE POLICY "Space common resources: uploader or space owner can delete"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'study-resources'
    AND (storage.foldername(name))[1] = 'space-common'
    AND (
      auth.uid()::text = (storage.foldername(name))[3]
      OR public.is_space_owner(((storage.foldername(name))[2])::uuid, auth.uid())
    )
  );

CREATE POLICY "Study resources: owner can upload to own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'study-resources'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Study resources: owner can update own files"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'study-resources'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Study resources: owner can delete own files"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'study-resources'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- Storage RLS for 'public-media' bucket (avatars & banners)
CREATE POLICY "Public media: anyone can view"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'public-media');

CREATE POLICY "Public media: authenticated users upload to own folder"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'public-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Public media: owner can update own media"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'public-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Public media: owner can delete own media"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'public-media'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

-- ============================================================================
-- 8. TABLE, SEQUENCE & FUNCTION GRANTS (required alongside RLS policies)
-- ============================================================================

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated;

-- ============================================================================
-- 9. INVITE PREVIEW & HOST MODE (roopakgowravarapu@gmail.com)
-- ============================================================================

ALTER TABLE public.space_blocked_users ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Host or space owner can view blocked users"
  ON public.space_blocked_users FOR SELECT TO authenticated
  USING (
    lower(coalesce(auth.jwt() ->> 'email', '')) = 'roopakgowravarapu@gmail.com'
    OR public.is_space_owner(space_id, auth.uid())
  );

-- Space invite preview (returns basic Space info before joining)
CREATE OR REPLACE FUNCTION public.get_space_invite_preview(p_space_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_space public.spaces;
  v_owner_nickname text;
  v_member_count int;
  v_already_member boolean := false;
  v_is_blocked boolean := false;
BEGIN
  SELECT * INTO v_space
  FROM public.spaces
  WHERE upper(space_code) = upper(trim(p_space_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Space not found or the invitation link is invalid.';
  END IF;

  SELECT nickname INTO v_owner_nickname FROM public.profiles WHERE id = v_space.owner_id;
  SELECT count(*)::int INTO v_member_count FROM public.space_members WHERE space_id = v_space.id;

  IF v_user_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.space_members WHERE space_id = v_space.id AND user_id = v_user_id
    ) INTO v_already_member;

    SELECT EXISTS(
      SELECT 1 FROM public.space_blocked_users WHERE space_id = v_space.id AND user_id = v_user_id
    ) INTO v_is_blocked;
  END IF;

  RETURN jsonb_build_object(
    'id', v_space.id,
    'name', v_space.name,
    'description', v_space.description,
    'space_code', v_space.space_code,
    'banner_url', v_space.banner_url,
    'owner_nickname', coalesce(v_owner_nickname, 'Host'),
    'member_count', v_member_count,
    'already_member', v_already_member,
    'is_blocked', v_is_blocked
  );
END;
$$;

-- Host verification helper
CREATE OR REPLACE FUNCTION public.is_host()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(coalesce(auth.jwt() ->> 'email', '')) = 'roopakgowravarapu@gmail.com';
$$;

-- Host: fetch all users, spaces, memberships, and blocked users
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
    SELECT p.id, p.username, p.nickname, p.avatar_url, p.is_verified, p.is_gold_verified, p.verified_note, p.affiliated_by, p.created_at, au.email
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
    LEFT JOIN public.profiles op ON op.id = sp.owner_id
  ) s;

  SELECT coalesce(jsonb_agg(row_to_json(b) ORDER BY b.created_at DESC), '[]'::jsonb)
  INTO v_blocked
  FROM (
    SELECT sb.id, sb.space_id, sb.user_id, sb.created_at,
           sp.name AS space_name, p.username, p.nickname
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

-- Host: rename any user
CREATE OR REPLACE FUNCTION public.host_rename_user(p_user_id uuid, p_nickname text, p_username text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  UPDATE public.profiles
  SET nickname = trim(p_nickname),
      username = lower(trim(p_username)),
      updated_at = now()
  WHERE id = p_user_id;
END;
$$;

-- Host: delete any user (except host itself)
CREATE OR REPLACE FUNCTION public.host_delete_user(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot delete the Host account.';
  END IF;

  DELETE FROM auth.users WHERE id = p_user_id;
END;
$$;

-- Host: block user from a Space (removes membership, unshares their subjects from that space, blocks rejoin)
CREATE OR REPLACE FUNCTION public.host_block_user_from_space(p_space_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_space_name text;
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  IF p_user_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot block the Host.';
  END IF;

  SELECT name INTO v_space_name FROM public.spaces WHERE id = p_space_id;

  INSERT INTO public.space_blocked_users (space_id, user_id, blocked_by)
  VALUES (p_space_id, p_user_id, auth.uid())
  ON CONFLICT (space_id, user_id) DO NOTHING;

  DELETE FROM public.space_members
  WHERE space_id = p_space_id AND user_id = p_user_id;

  DELETE FROM public.subject_space_shares
  WHERE space_id = p_space_id AND shared_by = p_user_id;

  INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
  VALUES (
    p_user_id,
    auth.uid(),
    'member_blocked',
    'Blocked from Space',
    'You were removed and blocked from ' || coalesce(v_space_name, 'a Space') || ' by the Host.',
    '/dashboard'
  );
END;
$$;

-- Host: unblock user from a Space
CREATE OR REPLACE FUNCTION public.host_unblock_user_from_space(p_space_id uuid, p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  DELETE FROM public.space_blocked_users
  WHERE space_id = p_space_id AND user_id = p_user_id;
END;
$$;

-- Host: delete any Space
CREATE OR REPLACE FUNCTION public.host_delete_space(p_space_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  DELETE FROM public.spaces WHERE id = p_space_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_space_invite_preview(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_host() TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_get_dashboard_data() TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_rename_user(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_delete_user(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_block_user_from_space(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_unblock_user_from_space(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_delete_space(uuid) TO authenticated;

-- ============================================================================
-- 10. SPACE CHAT RLS & REALTIME
-- ============================================================================

ALTER TABLE public.space_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Space members can view chat messages"
  ON public.space_messages FOR SELECT TO authenticated
  USING (public.is_space_member(space_id, auth.uid()) OR public.is_host());

CREATE POLICY "Space members can send chat messages"
  ON public.space_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND public.is_space_member(space_id, auth.uid())
    AND EXISTS (SELECT 1 FROM public.spaces WHERE id = space_id AND chat_enabled = true)
    AND NOT EXISTS (
      SELECT 1 FROM public.space_members
      WHERE space_id = space_messages.space_id AND user_id = auth.uid() AND chat_muted = true
    )
  );

CREATE POLICY "Sender, space owner, or host can delete chat messages"
  ON public.space_messages FOR DELETE TO authenticated
  USING (
    sender_id = auth.uid()
    OR public.is_space_owner(space_id, auth.uid())
    OR public.is_host()
  );

GRANT ALL PRIVILEGES ON TABLE public.space_messages TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.space_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Host: toggle global verified badge on a user
CREATE OR REPLACE FUNCTION public.host_set_user_verified(p_user_id uuid, p_verified boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  UPDATE public.profiles
  SET is_verified = p_verified, updated_at = now()
  WHERE id = p_user_id;
END;
$$;

-- Host: toggle Space-only verified badge on a member
CREATE OR REPLACE FUNCTION public.host_set_space_member_verified(p_space_id uuid, p_user_id uuid, p_verified boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  UPDATE public.space_members
  SET is_verified = p_verified
  WHERE space_id = p_space_id AND user_id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.host_set_user_verified(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.host_set_space_member_verified(uuid, uuid, boolean) TO authenticated;

-- Mark Space Chat as read for current user
CREATE OR REPLACE FUNCTION public.mark_space_chat_read(p_space_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.space_members
  SET last_chat_read_at = now()
  WHERE space_id = p_space_id AND user_id = auth.uid();
END;
$$;

-- Get unread Space Chat counts for current user across all joined Spaces
CREATE OR REPLACE FUNCTION public.get_my_space_unread_counts()
RETURNS TABLE(space_id uuid, unread_count bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    sm.space_id,
    count(msg.id)::bigint AS unread_count
  FROM public.space_members sm
  JOIN public.spaces sp ON sp.id = sm.space_id
  LEFT JOIN public.space_messages msg
    ON msg.space_id = sm.space_id
    AND msg.sender_id <> auth.uid()
    AND msg.created_at > sm.last_chat_read_at
  WHERE sm.user_id = auth.uid()
    AND sp.chat_enabled = true
  GROUP BY sm.space_id;
$$;

GRANT EXECUTE ON FUNCTION public.mark_space_chat_read(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_space_unread_counts() TO authenticated;

-- Update invite preview to include pending join request status
CREATE OR REPLACE FUNCTION public.get_space_invite_preview(p_space_code text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_space public.spaces;
  v_owner_nickname text;
  v_member_count int;
  v_already_member boolean := false;
  v_is_blocked boolean := false;
  v_already_requested boolean := false;
BEGIN
  SELECT * INTO v_space
  FROM public.spaces
  WHERE upper(space_code) = upper(trim(p_space_code));

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Space not found or the invitation link is invalid.';
  END IF;

  SELECT nickname INTO v_owner_nickname FROM public.profiles WHERE id = v_space.owner_id;
  SELECT count(*)::int INTO v_member_count FROM public.space_members WHERE space_id = v_space.id;

  IF v_user_id IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.space_members WHERE space_id = v_space.id AND user_id = v_user_id
    ) INTO v_already_member;

    SELECT EXISTS(
      SELECT 1 FROM public.space_blocked_users WHERE space_id = v_space.id AND user_id = v_user_id
    ) INTO v_is_blocked;

    SELECT EXISTS(
      SELECT 1 FROM public.space_join_requests WHERE space_id = v_space.id AND user_id = v_user_id AND status = 'pending'
    ) INTO v_already_requested;
  END IF;

  RETURN jsonb_build_object(
    'id', v_space.id,
    'name', v_space.name,
    'description', v_space.description,
    'space_code', v_space.space_code,
    'banner_url', v_space.banner_url,
    'owner_nickname', coalesce(v_owner_nickname, 'Host'),
    'member_count', v_member_count,
    'already_member', v_already_member,
    'is_blocked', v_is_blocked,
    'already_requested', v_already_requested
  );
END;
$$;

-- Request to join a Space by code (Host enters immediately; others wait for Space owner/Host approval)
CREATE OR REPLACE FUNCTION public.request_join_space_by_code(p_space_code text)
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

  -- Platform Host or Auto-Join Spaces join directly without waiting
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

-- Space Owner or Platform Host accepts or declines a join request
CREATE OR REPLACE FUNCTION public.respond_space_join_request(p_request_id uuid, p_accept boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.space_join_requests;
  v_space_name text;
BEGIN
  SELECT * INTO v_req FROM public.space_join_requests WHERE id = p_request_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Join request not found or already handled.';
  END IF;

  IF NOT (
    public.is_space_owner(v_req.space_id, auth.uid())
    OR public.is_host()
    OR EXISTS (
      SELECT 1
      FROM public.space_members sm
      JOIN public.profiles p ON p.id = sm.user_id
      WHERE sm.space_id = v_req.space_id
        AND sm.user_id = auth.uid()
        AND (sm.is_verified = true OR p.is_verified = true)
    )
  ) THEN
    RAISE EXCEPTION 'Only the Space owner, Host, or verified members can approve or decline requests.';
  END IF;

  SELECT name INTO v_space_name FROM public.spaces WHERE id = v_req.space_id;

  IF p_accept THEN
    INSERT INTO public.space_members (space_id, user_id, role)
    VALUES (v_req.space_id, v_req.user_id, 'member')
    ON CONFLICT (space_id, user_id) DO NOTHING;

    DELETE FROM public.space_join_requests WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
    VALUES (
      v_req.user_id,
      auth.uid(),
      'space_join_accepted',
      'Space Request Accepted',
      'Your request to join ' || coalesce(v_space_name, 'the Space') || ' was accepted!',
      '/space/' || v_req.space_id
    );
  ELSE
    DELETE FROM public.space_join_requests WHERE id = p_request_id;

    INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
    VALUES (
      v_req.user_id,
      auth.uid(),
      'space_join_declined',
      'Space Request Declined',
      'Your request to join ' || coalesce(v_space_name, 'the Space') || ' was declined.',
      '/dashboard'
    );
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.request_join_space_by_code(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.respond_space_join_request(uuid, boolean) TO authenticated;

-- ============================================================================
-- 11. DIRECT MESSAGES (1-on-1 Chat with 1-Message Pre-Friend Limit)
-- ============================================================================

ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own direct messages"
  ON public.direct_messages FOR SELECT TO authenticated
  USING (sender_id = auth.uid() OR receiver_id = auth.uid());

CREATE POLICY "Receivers can mark direct messages read"
  ON public.direct_messages FOR UPDATE TO authenticated
  USING (receiver_id = auth.uid()) WITH CHECK (receiver_id = auth.uid());

CREATE POLICY "Senders can delete their own direct messages"
  ON public.direct_messages FOR DELETE TO authenticated
  USING (sender_id = auth.uid());

GRANT ALL PRIVILEGES ON TABLE public.direct_messages TO authenticated;

CREATE OR REPLACE FUNCTION public.are_friends(p_user_a uuid, p_user_b uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.friendships
    WHERE user_one_id = LEAST(p_user_a, p_user_b)
      AND user_two_id = GREATEST(p_user_a, p_user_b)
  );
$$;

CREATE OR REPLACE FUNCTION public.send_direct_message(p_receiver_id uuid, p_content text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_id uuid := auth.uid();
  v_is_friend boolean;
  v_sent_count int;
  v_msg public.direct_messages;
  v_sender_nickname text;
BEGIN
  IF v_sender_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF p_receiver_id = v_sender_id THEN
    RAISE EXCEPTION 'You cannot message yourself.';
  END IF;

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

  INSERT INTO public.direct_messages (sender_id, receiver_id, content)
  VALUES (v_sender_id, p_receiver_id, trim(p_content))
  RETURNING * INTO v_msg;

  RETURN row_to_json(v_msg)::jsonb;
END;
$$;

GRANT EXECUTE ON FUNCTION public.are_friends(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_direct_message(uuid, text) TO authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_messages;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.space_members;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- Space Owner: add a friend directly to the Space
CREATE OR REPLACE FUNCTION public.owner_add_friend_to_space(p_space_id uuid, p_friend_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_space_name text;
  v_owner_nickname text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF NOT (public.is_space_owner(p_space_id, v_user_id) OR public.is_host()) THEN
    RAISE EXCEPTION 'Only the Space owner can add friends directly.';
  END IF;

  IF NOT (public.are_friends(v_user_id, p_friend_id) OR public.is_host()) THEN
    RAISE EXCEPTION 'You can only add your friends directly to this Space.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.space_blocked_users
    WHERE space_id = p_space_id AND user_id = p_friend_id
  ) THEN
    RAISE EXCEPTION 'This user is blocked from this Space.';
  END IF;

  SELECT name INTO v_space_name FROM public.spaces WHERE id = p_space_id;
  SELECT nickname INTO v_owner_nickname FROM public.profiles WHERE id = v_user_id;

  INSERT INTO public.space_members (space_id, user_id, role)
  VALUES (p_space_id, p_friend_id, 'member')
  ON CONFLICT (space_id, user_id) DO NOTHING;

  DELETE FROM public.space_join_requests
  WHERE space_id = p_space_id AND user_id = p_friend_id;

  INSERT INTO public.notifications (user_id, actor_id, type, title, message, link)
  VALUES (
    p_friend_id,
    v_user_id,
    'space_added',
    'Added to Space',
    coalesce(v_owner_nickname, 'A friend') || ' added you to ' || coalesce(v_space_name, 'a Space') || '.',
    '/space/' || p_space_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.owner_add_friend_to_space(uuid, uuid) TO authenticated;

-- Space Owner or Host: mute/close or unmute/open Space Chat for a single member
CREATE OR REPLACE FUNCTION public.set_space_member_chat_muted(p_space_id uuid, p_user_id uuid, p_muted boolean)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.is_space_owner(p_space_id, auth.uid()) OR public.is_host()) THEN
    RAISE EXCEPTION 'Only the Space owner or Host can manage member chat access.';
  END IF;

  UPDATE public.space_members
  SET chat_muted = p_muted
  WHERE space_id = p_space_id AND user_id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.set_space_member_chat_muted(uuid, uuid, boolean) TO authenticated;

-- Public profile + friends list for viewing a friend's profile (never exposes email)
CREATE OR REPLACE FUNCTION public.get_user_public_profile(p_target_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile jsonb;
  v_friends jsonb;
  v_spaces_count int;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT jsonb_build_object(
    'id', p.id,
    'username', p.username,
    'nickname', p.nickname,
    'avatar_url', p.avatar_url,
    'bio', p.bio,
    'is_verified', p.is_verified,
    'created_at', p.created_at
  )
  INTO v_profile
  FROM public.profiles p
  WHERE p.id = p_target_user_id;

  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'User not found.';
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', fp.id,
    'username', fp.username,
    'nickname', fp.nickname,
    'avatar_url', fp.avatar_url,
    'is_verified', fp.is_verified
  )), '[]'::jsonb)
  INTO v_friends
  FROM public.friendships f
  JOIN public.profiles fp
    ON fp.id = CASE WHEN f.user_one_id = p_target_user_id THEN f.user_two_id ELSE f.user_one_id END
  WHERE f.user_one_id = p_target_user_id OR f.user_two_id = p_target_user_id;

  SELECT count(*)::int INTO v_spaces_count
  FROM public.space_members
  WHERE user_id = p_target_user_id;

  RETURN jsonb_build_object(
    'profile', v_profile,
    'friends', v_friends,
    'spaces_count', v_spaces_count
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_user_public_profile(uuid) TO authenticated;

-- List all DM conversation partners (including non-friends who sent 1 intro message)
CREATE OR REPLACE FUNCTION public.get_dm_conversations()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH partners AS (
    SELECT
      CASE WHEN sender_id = auth.uid() THEN receiver_id ELSE sender_id END AS partner_id,
      max(created_at) AS last_message_at,
      count(*) FILTER (WHERE receiver_id = auth.uid() AND is_read = false)::int AS unread_count
    FROM public.direct_messages
    WHERE sender_id = auth.uid() OR receiver_id = auth.uid()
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
    'affiliated_by', p.affiliated_by,
    'last_message_at', pt.last_message_at,
    'unread_count', pt.unread_count
  ) ORDER BY pt.last_message_at DESC), '[]'::jsonb)
  FROM partners pt
  JOIN public.profiles p ON p.id = pt.partner_id;
$$;

GRANT EXECUTE ON FUNCTION public.get_dm_conversations() TO authenticated;

-- ============================================================================
-- 8. REALTIME PUBLICATION & REPLICA IDENTITY FOR LIVE UPDATES
-- ============================================================================
ALTER TABLE public.direct_messages REPLICA IDENTITY FULL;
ALTER TABLE public.space_join_requests REPLICA IDENTITY FULL;
ALTER TABLE public.space_members REPLICA IDENTITY FULL;
ALTER TABLE public.spaces REPLICA IDENTITY FULL;
ALTER TABLE public.notifications REPLICA IDENTITY FULL;
ALTER TABLE public.friend_requests REPLICA IDENTITY FULL;
ALTER TABLE public.friendships REPLICA IDENTITY FULL;
ALTER TABLE public.subjects REPLICA IDENTITY FULL;
ALTER TABLE public.subject_space_shares REPLICA IDENTITY FULL;
ALTER TABLE public.folders REPLICA IDENTITY FULL;
ALTER TABLE public.resources REPLICA IDENTITY FULL;
ALTER TABLE public.space_common_folders REPLICA IDENTITY FULL;
ALTER TABLE public.space_common_resources REPLICA IDENTITY FULL;
ALTER TABLE public.space_exam_countdowns REPLICA IDENTITY FULL;
ALTER TABLE public.space_schedules REPLICA IDENTITY FULL;

DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'space_join_requests',
    'spaces',
    'notifications',
    'friend_requests',
    'friendships',
    'subjects',
    'subject_space_shares',
    'folders',
    'resources',
    'space_common_folders',
    'space_common_resources',
    'space_exam_countdowns',
    'space_schedules'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    EXCEPTION
      WHEN duplicate_object THEN NULL;
    END;
  END LOOP;
END $$;

-- ============================================================================
-- 9. SITE SETTINGS / MAINTENANCE MODE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.site_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read site settings" ON public.site_settings;
CREATE POLICY "Anyone can read site settings"
  ON public.site_settings FOR SELECT TO anon, authenticated
  USING (true);

GRANT SELECT ON TABLE public.site_settings TO anon, authenticated;
GRANT ALL PRIVILEGES ON TABLE public.site_settings TO authenticated, service_role;

ALTER TABLE public.site_settings REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.site_settings;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.host_set_maintenance_mode(p_enabled boolean, p_message text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_val jsonb;
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Only the Host can toggle maintenance mode.';
  END IF;

  v_val := jsonb_build_object(
    'enabled', coalesce(p_enabled, false),
    'message', coalesce(nullif(trim(p_message), ''), 'The server is currently under maintenance. Please check back shortly.')
  );

  INSERT INTO public.site_settings (key, value, updated_at)
  VALUES ('maintenance_mode', v_val, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  RETURN v_val;
END;
$$;

GRANT EXECUTE ON FUNCTION public.host_set_maintenance_mode(boolean, text) TO authenticated;

-- Gold tick & custom affiliation fields on profiles
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS is_gold_verified boolean NOT NULL DEFAULT false;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS verified_note text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS affiliated_by text NOT NULL DEFAULT 'StudySpace';

CREATE OR REPLACE FUNCTION public.host_set_user_badge(
  p_user_id uuid,
  p_global_verified boolean,
  p_gold_verified boolean,
  p_verified_note text DEFAULT NULL,
  p_affiliated_by text DEFAULT 'StudySpace'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Unauthorized: Host privileges required.';
  END IF;

  UPDATE public.profiles
  SET
    is_verified = coalesce(p_global_verified, false),
    is_gold_verified = coalesce(p_gold_verified, false),
    verified_note = nullif(trim(p_verified_note), ''),
    affiliated_by = coalesce(nullif(trim(p_affiliated_by), ''), 'StudySpace'),
    updated_at = now()
  WHERE id = p_user_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.host_set_user_badge(uuid, boolean, boolean, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.host_set_registrations_enabled(p_enabled boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_val jsonb;
BEGIN
  IF NOT public.is_host() THEN
    RAISE EXCEPTION 'Only the Host can toggle registrations.';
  END IF;

  v_val := jsonb_build_object('enabled', coalesce(p_enabled, true));

  INSERT INTO public.site_settings (key, value, updated_at)
  VALUES ('registrations_enabled', v_val, now())
  ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  RETURN v_val;
END;
$$;

GRANT EXECUTE ON FUNCTION public.host_set_registrations_enabled(boolean) TO authenticated;
