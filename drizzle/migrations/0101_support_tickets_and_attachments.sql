-- Support ticket numbers, statuses (new / in_progress / resolved / closed),
-- categories (bug / question / suggestion), and screenshot attachments in support_messages.

CREATE SEQUENCE IF NOT EXISTS public.support_tickets_number_seq
  START WITH 101
  INCREMENT BY 1;

ALTER TABLE public.support_tickets
  ADD COLUMN IF NOT EXISTS ticket_number bigint;

ALTER TABLE public.support_tickets
  ALTER COLUMN ticket_number SET DEFAULT nextval('public.support_tickets_number_seq');

DO $$
DECLARE
  rec record;
  max_num bigint;
BEGIN
  FOR rec IN
    SELECT id FROM public.support_tickets
    WHERE ticket_number IS NULL
    ORDER BY created_at ASC, id ASC
  LOOP
    UPDATE public.support_tickets
    SET ticket_number = nextval('public.support_tickets_number_seq')
    WHERE id = rec.id;
  END LOOP;

  SELECT COALESCE(MAX(ticket_number), 100) INTO max_num FROM public.support_tickets;
  PERFORM setval('public.support_tickets_number_seq', GREATEST(max_num, 100), true);
END $$;

ALTER TABLE public.support_tickets
  ALTER COLUMN ticket_number SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS support_tickets_number_uidx
  ON public.support_tickets (ticket_number);

-- Update status values & check constraint: new, in_progress, resolved, closed
UPDATE public.support_tickets SET status = 'new' WHERE status = 'open';
UPDATE public.support_tickets SET status = 'in_progress' WHERE status = 'escalated';

ALTER TABLE public.support_tickets
  ALTER COLUMN status SET DEFAULT 'new';

DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.support_tickets'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_status_check
  CHECK (status IN ('new', 'in_progress', 'resolved', 'closed', 'open', 'escalated'));

-- Update kind values & check constraint: bug, question, suggestion (keep feedback allowed for backwards compat)
UPDATE public.support_tickets SET kind = 'suggestion' WHERE kind = 'feedback';
UPDATE public.support_messages SET kind = 'suggestion' WHERE kind = 'feedback';

DO $$
DECLARE
  con_name text;
BEGIN
  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.support_tickets'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%kind%'
  LOOP
    EXECUTE format('ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;

  FOR con_name IN
    SELECT c.conname
    FROM pg_constraint c
    WHERE c.conrelid = 'public.support_messages'::regclass
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%kind%'
  LOOP
    EXECUTE format('ALTER TABLE public.support_messages DROP CONSTRAINT IF EXISTS %I', con_name);
  END LOOP;
END $$;

ALTER TABLE public.support_tickets
  ADD CONSTRAINT support_tickets_kind_check
  CHECK (kind IN ('question', 'suggestion', 'bug', 'feedback'));

ALTER TABLE public.support_messages
  ADD CONSTRAINT support_messages_kind_check
  CHECK (kind IN ('question', 'suggestion', 'bug', 'feedback'));

-- Screenshot attachments on support_messages
ALTER TABLE public.support_messages
  ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS support_tickets_user_updated
  ON public.support_tickets (user_id, updated_at DESC);
