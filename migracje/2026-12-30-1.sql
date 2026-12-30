ALTER TABLE IF EXISTS public.games
    ADD COLUMN total_rating double precision;

ALTER TABLE IF EXISTS public.games
    ADD COLUMN total_rating_count integer;
