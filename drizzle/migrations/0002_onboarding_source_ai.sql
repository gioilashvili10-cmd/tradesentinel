-- "How did you discover REALM?" gets one more answer: AI.
ALTER TABLE public.user_onboarding DROP CONSTRAINT IF EXISTS user_onboarding_discovery_source_check;--> statement-breakpoint
ALTER TABLE public.user_onboarding ADD CONSTRAINT user_onboarding_discovery_source_check
  CHECK (discovery_source IN ('youtube','tiktok','instagram','x','google','ai','friend','community','other'));
