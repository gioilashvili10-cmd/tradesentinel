-- Private bucket for profile photos and the custom app background (<uid>/avatar.*, <uid>/background/current).
-- The per-user policies on storage.objects come from earlier migrations; a fresh project only needs the bucket itself.
INSERT INTO storage.buckets (id, name, public)
VALUES ('avatars', 'avatars', false)
ON CONFLICT (id) DO NOTHING;
