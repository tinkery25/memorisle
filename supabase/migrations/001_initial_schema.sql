-- Memorisle Supabase schema
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  full_name TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Keep the application identity row and its gamification profile in sync with
-- Supabase Auth. The trigger runs as a definer so the browser never needs
-- elevated database credentials.
CREATE OR REPLACE FUNCTION public.handle_new_quizforge_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name)
  VALUES (NEW.id, NEW.email, COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name'))
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  INSERT INTO public.user_profiles (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER DEFAULT 0,
  level INTEGER DEFAULT 1,
  current_streak INTEGER DEFAULT 0,
  longest_streak INTEGER DEFAULT 0,
  last_study_date DATE,
  energy INTEGER DEFAULT 5,
  energy_last_refill TIMESTAMPTZ DEFAULT NOW(),
  gems INTEGER DEFAULT 0,
  streak_freezes_available INTEGER DEFAULT 1,
  daily_goal_minutes INTEGER DEFAULT 20,
  today_study_seconds INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS islands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  file_url TEXT,
  file_type TEXT CHECK (file_type IN ('pdf', 'image', 'handwritten')),
  extracted_text TEXT,
  extracted_text_confidence FLOAT,
  extracted_text_words JSONB,
  text_reviewed BOOLEAN DEFAULT FALSE,
  total_zones INTEGER DEFAULT 0,
  mastered_zones INTEGER DEFAULT 0,
  progress_percentage FLOAT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  island_id UUID REFERENCES islands(id) ON DELETE CASCADE,
  zone_order INTEGER NOT NULL,
  title TEXT NOT NULL,
  chunk_text TEXT NOT NULL,
  status TEXT DEFAULT 'locked' CHECK (status IN ('locked', 'available', 'in_progress', 'mastered', 'review_due')),
  unlock_threshold INTEGER DEFAULT 70,
  mastery_score FLOAT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  zone_id UUID REFERENCES zones(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  questions JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID REFERENCES quizzes(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  zone_id UUID REFERENCES zones(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  total_questions INTEGER NOT NULL,
  energy_used INTEGER NOT NULL,
  gems_earned INTEGER DEFAULT 0,
  xp_earned INTEGER DEFAULT 0,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS review_schedule (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  zone_id UUID REFERENCES zones(id) ON DELETE CASCADE,
  next_review_date DATE NOT NULL,
  interval_days INTEGER DEFAULT 1,
  ease_factor FLOAT DEFAULT 2.5,
  repetitions INTEGER DEFAULT 0,
  last_reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS gem_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('quiz_complete', 'perfect_score', 'streak_freeze', 'energy_refill', 'daily_goal')),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS islands_user_id_idx ON islands(user_id);
CREATE INDEX IF NOT EXISTS zones_island_id_order_idx ON zones(island_id, zone_order);
CREATE INDEX IF NOT EXISTS review_schedule_due_idx ON review_schedule(user_id, next_review_date);
CREATE INDEX IF NOT EXISTS quiz_attempts_user_completed_idx ON quiz_attempts(user_id, completed_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS review_schedule_user_zone_idx ON review_schedule(user_id, zone_id);

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE islands ENABLE ROW LEVEL SECURITY;
ALTER TABLE zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE quizzes ENABLE ROW LEVEL SECURITY;
ALTER TABLE quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE review_schedule ENABLE ROW LEVEL SECURITY;
ALTER TABLE gem_transactions ENABLE ROW LEVEL SECURITY;

-- This migration is also safe to retry after a partially applied run. Supabase
-- executes migration statements incrementally, so policy creation can be the
-- first failing statement when a legacy Memorisle schema already exists.
DROP POLICY IF EXISTS "Users can view own account" ON public.users;
DROP POLICY IF EXISTS "Users can insert own account" ON public.users;
DROP POLICY IF EXISTS "Users can update own account" ON public.users;
DROP POLICY IF EXISTS "Users can view own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON public.user_profiles;
DROP POLICY IF EXISTS "Users can view own islands" ON public.islands;
DROP POLICY IF EXISTS "Users can insert own islands" ON public.islands;
DROP POLICY IF EXISTS "Users can update own islands" ON public.islands;
DROP POLICY IF EXISTS "Users can delete own islands" ON public.islands;
DROP POLICY IF EXISTS "Users can view own zones" ON public.zones;
DROP POLICY IF EXISTS "Users can insert own zones" ON public.zones;
DROP POLICY IF EXISTS "Users can update own zones" ON public.zones;
DROP POLICY IF EXISTS "Users can view own quizzes" ON public.quizzes;
DROP POLICY IF EXISTS "Users can insert own quizzes" ON public.quizzes;
DROP POLICY IF EXISTS "Users can view own attempts" ON public.quiz_attempts;
DROP POLICY IF EXISTS "Users can insert own attempts" ON public.quiz_attempts;
DROP POLICY IF EXISTS "Users can view own reviews" ON public.review_schedule;
DROP POLICY IF EXISTS "Users can insert own reviews" ON public.review_schedule;
DROP POLICY IF EXISTS "Users can update own reviews" ON public.review_schedule;
DROP POLICY IF EXISTS "Users can view own gem transactions" ON public.gem_transactions;
DROP POLICY IF EXISTS "Users can insert own gem transactions" ON public.gem_transactions;
DROP POLICY IF EXISTS "Users can read their study documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload their study documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can remove their study documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can read own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own documents" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own documents" ON storage.objects;

-- The app maps the authenticated Supabase user to the matching user row.
CREATE POLICY "Users can view own account" ON users FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Users can insert own account" ON users FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update own account" ON users FOR UPDATE USING (auth.uid() = id);
CREATE POLICY "Users can view own profile" ON user_profiles FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own profile" ON user_profiles FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own profile" ON user_profiles FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can view own islands" ON islands FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own islands" ON islands FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own islands" ON islands FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own islands" ON islands FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Users can view own zones" ON zones FOR SELECT USING (
  EXISTS (SELECT 1 FROM islands WHERE islands.id = zones.island_id AND islands.user_id = auth.uid())
);

INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Users can insert own zones" ON zones FOR INSERT WITH CHECK (
  EXISTS (SELECT 1 FROM islands WHERE islands.id = zones.island_id AND islands.user_id = auth.uid())
);
CREATE POLICY "Users can update own zones" ON zones FOR UPDATE USING (
  EXISTS (SELECT 1 FROM islands WHERE islands.id = zones.island_id AND islands.user_id = auth.uid())
);
CREATE POLICY "Users can view own quizzes" ON quizzes FOR SELECT USING (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM zones
    JOIN islands ON islands.id = zones.island_id
    WHERE zones.id = quizzes.zone_id AND islands.user_id = auth.uid()
  )
);
CREATE POLICY "Users can insert own quizzes" ON quizzes FOR INSERT WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (
    SELECT 1 FROM zones
    JOIN islands ON islands.id = zones.island_id
    WHERE zones.id = quizzes.zone_id AND islands.user_id = auth.uid()
  )
);
CREATE POLICY "Users can view own attempts" ON quiz_attempts FOR SELECT USING (
  auth.uid() = user_id
  AND EXISTS (SELECT 1 FROM islands JOIN zones ON zones.island_id = islands.id WHERE zones.id = quiz_attempts.zone_id AND islands.user_id = auth.uid())
);
CREATE POLICY "Users can insert own attempts" ON quiz_attempts FOR INSERT WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (SELECT 1 FROM islands JOIN zones ON zones.island_id = islands.id WHERE zones.id = quiz_attempts.zone_id AND islands.user_id = auth.uid())
  AND EXISTS (SELECT 1 FROM quizzes WHERE quizzes.id = quiz_attempts.quiz_id AND quizzes.user_id = auth.uid())
);
CREATE POLICY "Users can view own reviews" ON review_schedule FOR SELECT USING (
  auth.uid() = user_id
  AND EXISTS (SELECT 1 FROM islands JOIN zones ON zones.island_id = islands.id WHERE zones.id = review_schedule.zone_id AND islands.user_id = auth.uid())
);
CREATE POLICY "Users can insert own reviews" ON review_schedule FOR INSERT WITH CHECK (
  auth.uid() = user_id
  AND EXISTS (SELECT 1 FROM islands JOIN zones ON zones.island_id = islands.id WHERE zones.id = review_schedule.zone_id AND islands.user_id = auth.uid())
);
CREATE POLICY "Users can update own reviews" ON review_schedule FOR UPDATE USING (
  auth.uid() = user_id
  AND EXISTS (SELECT 1 FROM islands JOIN zones ON zones.island_id = islands.id WHERE zones.id = review_schedule.zone_id AND islands.user_id = auth.uid())
);
CREATE POLICY "Users can view own gem transactions" ON gem_transactions FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own gem transactions" ON gem_transactions FOR INSERT WITH CHECK (auth.uid() = user_id);

-- Private source documents. Clients may only address paths rooted at their
-- authenticated user id, e.g. <auth.uid>/<random-file-name>.
INSERT INTO storage.buckets (id, name, public)
VALUES ('documents', 'documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

CREATE POLICY "Users can upload own documents" ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (
  bucket_id = 'documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);
CREATE POLICY "Users can read own documents" ON storage.objects
FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);
CREATE POLICY "Users can update own documents" ON storage.objects
FOR UPDATE TO authenticated
USING (
  bucket_id = 'documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
)
WITH CHECK (
  bucket_id = 'documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);
CREATE POLICY "Users can delete own documents" ON storage.objects
FOR DELETE TO authenticated
USING (
  bucket_id = 'documents'
  AND (storage.foldername(name))[1] = (SELECT auth.uid()::text)
);

DROP TRIGGER IF EXISTS on_auth_user_created_quizforge ON auth.users;
CREATE TRIGGER on_auth_user_created_quizforge
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_quizforge_user();

-- The trigger covers new accounts; this backfill makes the migration safe for
-- projects that already have Supabase Auth users.
INSERT INTO public.users (id, email, full_name)
SELECT id, email, COALESCE(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name')
FROM auth.users
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
INSERT INTO public.user_profiles (user_id)
SELECT id FROM auth.users
ON CONFLICT (user_id) DO NOTHING;