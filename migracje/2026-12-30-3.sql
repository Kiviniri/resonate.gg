ALTER TABLE IF EXISTS public.profiles DROP COLUMN IF EXISTS languages;

ALTER TABLE IF EXISTS public.profiles DROP COLUMN IF EXISTS platforms;

CREATE TABLE public.profile_languages
(
    id serial NOT NULL,
    profile_id uuid NOT NULL,
    language_id integer NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT profile_fk FOREIGN KEY (profile_id)
        REFERENCES public.profiles (user_id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
        NOT VALID,
    CONSTRAINT language_fk FOREIGN KEY (language_id)
        REFERENCES public.languages (id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
        NOT VALID
);

CREATE TABLE public.profile_platforms
(
    id serial NOT NULL,
    profile_id uuid NOT NULL,
    platform_id integer NOT NULL,
    PRIMARY KEY (id),
    CONSTRAINT profile_fk FOREIGN KEY (profile_id)
        REFERENCES public.profiles (user_id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
        NOT VALID,
    CONSTRAINT platform_fk FOREIGN KEY (platform_id)
        REFERENCES public.platforms (id) MATCH SIMPLE
        ON UPDATE NO ACTION
        ON DELETE NO ACTION
        NOT VALID
);

