-- Allow 'Archived' property status for non-destructive listing archiving
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'properties_status_check'
          AND conrelid = 'public.properties'::regclass
    ) THEN
        ALTER TABLE public.properties DROP CONSTRAINT properties_status_check;
    END IF;
END $$;

ALTER TABLE public.properties
    ADD CONSTRAINT properties_status_check
    CHECK (status IN ('Available', 'Reserved', 'Sold', 'Under Review', 'Archived'));
