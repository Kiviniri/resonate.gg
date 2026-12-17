CREATE TABLE IF NOT EXISTS public.report_reasons
(
    id serial PRIMARY KEY,
    reason text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.report_statuses
(
    id serial PRIMARY KEY,
    status text NOT NULL
);

CREATE TABLE IF NOT EXISTS public.reports
(
    id uuid,
    reporter_id uuid,
    reported_user_id uuid,
    reason integer,
    status integer,
    created_at time with time zone DEFAULT now(),
    reviewed_at time with time zone,
    CONSTRAINT "reason-fk" FOREIGN KEY (reason)
        REFERENCES public.report_reasons (id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
        NOT VALID,
    CONSTRAINT "status-fk" FOREIGN KEY (status)
        REFERENCES public.report_statuses (id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
        NOT VALID
);

INSERT INTO public.report_statuses VALUES (1, 'reviewed');
INSERT INTO public.report_statuses VALUES (2, 'open');
INSERT INTO public.report_statuses VALUES (3, 'dismissed');

INSERT INTO public.report_reasons VALUES (1, 'harassment');
INSERT INTO public.report_reasons VALUES (2, 'spam');
INSERT INTO public.report_reasons VALUES (3, 'inappropriate_content');
INSERT INTO public.report_reasons VALUES (4, 'other');

ALTER TABLE IF EXISTS public.profiles DROP COLUMN IF EXISTS age;

ALTER TABLE IF EXISTS public.profiles
    ADD COLUMN birth_date date NOT NULL;

ALTER TABLE IF EXISTS public.profiles
    ADD COLUMN last_seen_at timestamp with time zone;

ALTER TABLE IF EXISTS public.profiles
    ADD COLUMN only_backlog boolean NOT NULL DEFAULT FALSE;

ALTER TABLE IF EXISTS public.users
    ADD COLUMN terms_accepted_at boolean NOT NULL DEFAULT FALSE;