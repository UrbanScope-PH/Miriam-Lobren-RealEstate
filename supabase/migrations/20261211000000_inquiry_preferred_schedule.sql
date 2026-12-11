ALTER TABLE public.inquiries
    ADD COLUMN IF NOT EXISTS preferred_date date,
    ADD COLUMN IF NOT EXISTS preferred_slot text;
