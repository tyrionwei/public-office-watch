BEGIN;

-- Preserve the live function outside this fragment, including later
-- candidate eligibility filters, signature and privileges.
DO $migration$
DECLARE
    definition TEXT := pg_catalog.pg_get_functiondef('published.home_page_for(text)'::regprocedure);
    old_fragment CONSTANT TEXT := $old$national_race_candidates AS MATERIALIZED (
    SELECT race.id AS race_id, race.election_id
    FROM public.races race
    LEFT JOIN public.regions region
      ON region.id = race.region_id
    WHERE NOT EXISTS (SELECT 1 FROM selected_region)
      AND race.is_public = TRUE
      AND (race.region_id IS NULL OR region.is_public = TRUE)
      AND race.status IN (
          'announced',
          'upcoming',
          'registration_open',
          'candidates_announced',
          'voting'
      )
      AND (
          race.race_type IN (
              'president',
              'vice_president',
              'party_list_legislator',
              'referendum'
          )
          OR region.name IN ('全國', '臺灣', '台灣')
      )
),
$old$;
    new_fragment CONSTANT TEXT := $new$national_regions AS MATERIALIZED (
 SELECT id FROM public.regions
 WHERE is_public = TRUE AND name IN ('全國','臺灣','台灣')
), national_race_candidates AS MATERIALIZED (
 SELECT race.id AS race_id, race.election_id
 FROM public.races race
 WHERE NOT EXISTS (SELECT 1 FROM selected_region)
   AND race.is_public = TRUE
   AND race.status IN ('announced','upcoming','registration_open','candidates_announced','voting')
   AND race.race_type IN ('president','vice_president','party_list_legislator','referendum')
   AND (race.region_id IS NULL OR EXISTS (
     SELECT 1 FROM public.regions region WHERE region.id = race.region_id AND region.is_public = TRUE
   ))
 UNION
 SELECT race.id AS race_id, race.election_id
 FROM national_regions region
 JOIN public.races race ON race.region_id = region.id
 WHERE NOT EXISTS (SELECT 1 FROM selected_region)
   AND race.is_public = TRUE
   AND race.status IN ('announced','upcoming','registration_open','candidates_announced','voting')
),
$new$;
BEGIN
    IF (length(definition) - length(replace(definition, old_fragment, '')))
        / length(old_fragment) <> 1 THEN
        RAISE EXCEPTION 'Unexpected national home_page_for query boundary';
    END IF;
    EXECUTE replace(definition, old_fragment, new_fragment);
END;
$migration$;

COMMIT;
