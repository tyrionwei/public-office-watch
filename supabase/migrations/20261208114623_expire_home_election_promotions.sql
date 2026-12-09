BEGIN;

-- Filter past dates and special-election scope before bounded homepage selection.
-- Scope referendums by the official question; keep historical records and RPC permissions unchanged.
CREATE OR REPLACE FUNCTION published.home_page_for(p_region_slug text DEFAULT NULL::text)
 RETURNS TABLE(payload jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
WITH params AS (
    SELECT NULLIF(pg_catalog.btrim(p_region_slug), '') AS region_selector,
           CASE WHEN clock.taipei_now::date = DATE '2026-11-28'
                  AND clock.taipei_now::time >= TIME '16:00'
                THEN DATE '2026-11-29'
                ELSE clock.taipei_now::date
           END AS earliest_voting_date
    FROM (SELECT pg_catalog.now() AT TIME ZONE 'Asia/Taipei' AS taipei_now) clock
),
selected_region AS MATERIALIZED (
    SELECT region.*
    FROM published.regions region
    CROSS JOIN params
    WHERE pg_catalog.lower(COALESCE(params.region_selector, 'national'))
          NOT IN ('national', 'taiwan', 'region-taiwan')
      AND (
          region.slug = params.region_selector
          OR region.region_id::TEXT = params.region_selector
      )
      AND region.region_type IN ('municipality', 'county', 'city')
    ORDER BY region.display_order, region.name, region.region_id
    LIMIT 1
),
region_rows AS MATERIALIZED (
    SELECT region.*
    FROM published.regions region
    WHERE region.region_type IN ('country', 'municipality', 'county', 'city')
    ORDER BY region.display_order, region.name, region.region_id
    LIMIT 33
),
region_summary_rows AS MATERIALIZED (
    SELECT summary.*
    FROM published.home_region_summary summary
    ORDER BY summary.region_name, summary.region_id
    LIMIT 33
),
national_regions AS MATERIALIZED (
 SELECT id FROM public.regions
 WHERE is_public = TRUE AND name IN ('全國','臺灣','台灣')
),
live_referendums AS MATERIALIZED (
    SELECT race.id AS race_id, race.election_id, race.region_id, question.referendum_type
    FROM public.referendum_questions question
    JOIN public.races race ON race.id = question.race_id
    JOIN public.elections election ON election.id = race.election_id
    WHERE question.is_public = TRUE AND question.result_status = 'pending'
      AND race.race_type = 'referendum' AND race.is_public = TRUE
      AND race.status IN ('active','announced','upcoming','registration_open','candidates_announced','voting')
      AND race.voting_date >= (SELECT earliest_voting_date FROM params)
      AND election.election_type = 'referendum' AND election.is_public = TRUE
      AND election.status NOT IN ('draft','cancelled','completed')
      AND (race.region_id IS NULL OR EXISTS (
        SELECT 1 FROM public.regions region WHERE region.id = race.region_id AND region.is_public = TRUE
      ))
),
national_race_candidates AS MATERIALIZED (
 SELECT race.id AS race_id, race.election_id
 FROM public.races race
 WHERE NOT EXISTS (SELECT 1 FROM selected_region)
   AND race.is_public = TRUE
   AND race.status IN ('announced','upcoming','registration_open','candidates_announced','voting')
   AND race.race_type IN ('president','vice_president','party_list_legislator')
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
   AND race.race_type <> 'referendum'
 UNION
 SELECT live.race_id, live.election_id
 FROM live_referendums live
 WHERE NOT EXISTS (SELECT 1 FROM selected_region)
   AND live.referendum_type IN ('national','constitutional')
),
national_race_ids AS MATERIALIZED (
    SELECT candidate.race_id
    FROM national_race_candidates candidate
    JOIN public.race_canonical_map race_map
      ON race_map.race_id = candidate.race_id
     AND race_map.canonical_race_id = candidate.race_id
    JOIN public.election_canonical_map election_map
      ON election_map.election_id = candidate.election_id
     AND election_map.canonical_election_id = candidate.election_id
    JOIN public.elections election
      ON election.id = candidate.election_id
     AND election.is_public = TRUE
),
race_rows AS MATERIALIZED (
    SELECT scoped.*
    FROM (
        SELECT
            race.id AS race_id,
            election.id AS election_id,
            election.name AS election_name,
            region.id AS region_id,
            CASE WHEN race.race_type = 'referendum' THEN '全國' ELSE region.name END AS region_name,
            CASE WHEN race.race_type = 'referendum' THEN 'taiwan' ELSE region.slug END AS region_slug,
            race.race_type,
            race.title,
            race.voting_date,
            race.status,
            race.source_name,
            race.source_url
        FROM national_race_ids national
        JOIN public.races race
          ON race.id = national.race_id
        JOIN public.elections election
          ON election.id = race.election_id
         AND election.is_public = TRUE
         AND election.election_type NOT IN ('by_election', 'recall')
        LEFT JOIN public.regions region
          ON region.id = race.region_id
        WHERE NOT EXISTS (SELECT 1 FROM selected_region)
          AND race.is_public = TRUE
          AND (race.region_id IS NULL OR region.is_public = TRUE)

        UNION ALL

        SELECT
            race.id AS race_id,
            election.id AS election_id,
            election.name AS election_name,
            region.id AS region_id,
            region.name AS region_name,
            region.slug AS region_slug,
            race.race_type,
            race.title,
            race.voting_date,
            race.status,
            race.source_name,
            race.source_url
        FROM public.regions region
        JOIN public.races race ON race.region_id = region.id
        JOIN public.race_canonical_map rm ON rm.race_id = race.id
          AND rm.canonical_race_id = race.id
        JOIN public.election_canonical_map em ON em.election_id = race.election_id
          AND em.canonical_election_id = race.election_id
        JOIN public.elections election ON election.id = race.election_id
          AND election.is_public = TRUE
         AND election.election_type NOT IN ('by_election', 'recall')
        WHERE region.is_public = TRUE
          AND race.is_public = TRUE
          AND race.status IN (
              'active',
              'announced',
              'upcoming',
              'registration_open',
              'candidates_announced',
              'voting'
          )
          AND region.slug = (SELECT slug FROM selected_region)
          AND race.race_type IN (
              'municipality_mayor',
              'county_mayor',
              'local_chief',
              'city_councilor',
              'county_councilor',
              'councilor_district',
              'referendum'
          )
          AND (race.race_type <> 'referendum' OR EXISTS (
              SELECT 1 FROM live_referendums live
              WHERE live.race_id = race.id AND live.referendum_type = 'local'
          ))
    ) AS scoped
    WHERE scoped.voting_date >= (SELECT earliest_voting_date FROM params)
    ORDER BY scoped.voting_date, scoped.title, scoped.race_id
    LIMIT 25
),
candidate_people AS MATERIALIZED (
    SELECT DISTINCT candidate.person_id
    FROM race_rows race
    JOIN published.candidate_facts candidate
      ON candidate.race_id = race.race_id
      AND COALESCE(candidate.registration_status, 'unknown') NOT IN ('disqualified', 'withdrawn') AND COALESCE(candidate.candidacy_status, 'unknown') NOT IN ('withdrawn_or_disqualified')
),
former_offices AS MATERIALIZED (
    SELECT DISTINCT ON (prior.person_id)
        prior.person_id,
        CASE
            WHEN prior_race.race_type IN (
                'legislator', 'party_list_legislator',
                'legislative_district', 'indigenous'
            ) THEN '立法委員'
            WHEN prior_race.race_type IN (
                'city_councilor', 'county_councilor', 'councilor_district'
            ) THEN COALESCE(prior.region_name || '議員', '議員')
            WHEN prior_race.race_type IN (
                'municipality_mayor', 'county_mayor', 'local_chief'
            ) THEN COALESCE(prior.region_name || '長', '地方首長')
            WHEN prior_race.race_type = 'township_mayor'
                THEN '鄉鎮市長'
            WHEN prior_race.race_type IN (
                'township_representative', 'township_representative_district'
            ) THEN '鄉鎮市民代表'
            WHEN prior_race.race_type = 'village_chief'
                THEN '村里長'
            ELSE NULL
        END AS former_office_label
    FROM candidate_people target
    JOIN published.people_directory person
      ON person.person_id = target.person_id
     AND person.current_office_label IS NULL
    JOIN published.candidate_facts prior
      ON prior.person_id = target.person_id
    JOIN public.races prior_race
      ON prior_race.id = prior.race_id
     AND prior_race.is_public = TRUE
    WHERE (
        prior.is_elected = TRUE
        OR prior.election_result = 'elected'
        OR prior.registration_status = 'elected'
    )
      AND prior_race.voting_date IS NOT NULL
      AND prior_race.voting_date + INTERVAL '4 years 90 days' <= CURRENT_DATE
      AND prior_race.race_type IN (
          'legislator', 'party_list_legislator', 'legislative_district',
          'indigenous', 'city_councilor', 'county_councilor',
          'councilor_district', 'municipality_mayor', 'county_mayor',
          'local_chief', 'township_mayor', 'township_representative',
          'township_representative_district', 'village_chief'
      )
    ORDER BY
        prior.person_id,
        prior_race.voting_date DESC,
        prior.candidate_updated_at DESC NULLS LAST,
        prior.candidate_id
),
candidate_rows AS MATERIALIZED (
    SELECT
        candidate.candidate_id,
        candidate.person_id,
        candidate.person_name,
        candidate.person_party,
        candidate.person_position,
        person.current_office_label,
        former_office.former_office_label,
        candidate.race_id,
        candidate.race_title,
        candidate.election_id,
        candidate.election_name,
        candidate.region_id,
        candidate.region_name,
        candidate.party,
        candidate.candidate_no,
        candidate.registration_status,
        candidate.vote_count,
        candidate.vote_rate,
        candidate.is_elected,
        candidate.is_incumbent,
        candidate.election_year,
        candidate.candidacy_status,
        candidate.election_result,
        candidate.status_updated_at,
        candidate.candidate_updated_at,
        core.source_name,
        core.source_url,
        photo.photo_url AS primary_photo_url,
        photo.thumbnail_url AS primary_photo_thumbnail_url,
        photo.attribution AS photo_attribution,
        photo.license_type AS photo_license_type,
        person.gender,
        CASE
            WHEN demographic.birth_date IS NULL THEN NULL
            WHEN EXTRACT(YEAR FROM pg_catalog.age(
                CURRENT_DATE, demographic.birth_date
            )) < 40 THEN 'under-40'
            WHEN EXTRACT(YEAR FROM pg_catalog.age(
                CURRENT_DATE, demographic.birth_date
            )) < 50 THEN '40-49'
            WHEN EXTRACT(YEAR FROM pg_catalog.age(
                CURRENT_DATE, demographic.birth_date
            )) < 60 THEN '50-59'
            ELSE '60-plus'
        END AS age_group
    FROM race_rows race
    JOIN published.candidate_facts candidate
      ON candidate.race_id = race.race_id
      AND COALESCE(candidate.registration_status, 'unknown') NOT IN ('disqualified', 'withdrawn') AND COALESCE(candidate.candidacy_status, 'unknown') NOT IN ('withdrawn_or_disqualified')
    LEFT JOIN public.candidates core
      ON core.id = candidate.candidate_id
    LEFT JOIN public.public_person_primary_photos photo
      ON photo.person_id = candidate.person_id
    LEFT JOIN published.people_directory person
      ON person.person_id = candidate.person_id
    LEFT JOIN former_offices former_office
      ON former_office.person_id = candidate.person_id
    LEFT JOIN published.person_demographics demographic
      ON demographic.person_id = candidate.person_id
    ORDER BY
        candidate.race_id,
        candidate.candidate_no NULLS LAST,
        candidate.person_name,
        candidate.candidate_id
    LIMIT 401
),
local_seat_rows AS MATERIALIZED (
    SELECT
        public.canonical_party_name(person.party) AS party_name,
        pg_catalog.count(*)::INTEGER AS seat_count
    FROM published.people_directory person
    CROSS JOIN selected_region region
    WHERE person.list_status = 'current'
      AND person.list_role = 'councilor'
      AND (
          person.district ILIKE region.name || '%'
          OR person.district ILIKE pg_catalog.replace(region.name, '臺', '台') || '%'
      )
    GROUP BY public.canonical_party_name(person.party)
),
seat_rows AS MATERIALIZED (
    SELECT summary.party_name, summary.legislator_count AS seat_count
    FROM published.current_legislator_party_summary summary
    WHERE NOT EXISTS (SELECT 1 FROM selected_region)

    UNION ALL

    SELECT local.party_name, local.seat_count
    FROM local_seat_rows local
    WHERE EXISTS (SELECT 1 FROM selected_region)

    ORDER BY seat_count DESC, party_name
    LIMIT 21
),
release AS (
    SELECT state.release_id, state.published_at
    FROM published.release_state state
    WHERE state.state_key = 'current'
    LIMIT 1
)
SELECT pg_catalog.jsonb_build_object(
    'api_version', 1,
    'release_id', (SELECT release.release_id FROM release),
    'published_at', (SELECT release.published_at FROM release),
    'general_election_row', (
        SELECT pg_catalog.jsonb_build_object(
            'election_id', election.election_id,
            'election_name', election.name,
            'election_type', election.election_type,
            'status', election.status,
            'voting_date', election.voting_date
        )
        FROM published.elections election
        WHERE election.election_type IN ('presidential','president')
          AND election.status IN ('announced','upcoming','active','registration_open','candidates_announced','voting')
          AND pg_catalog.isfinite(election.voting_date)
          AND election.voting_date >= (SELECT earliest_voting_date FROM params)
        ORDER BY election.voting_date, election.election_id
        LIMIT 1
    ),
    'ticker_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'election_id', ticker.election_id,
                'election_name', ticker.election_name,
                'voting_date', ticker.voting_date
            )
            ORDER BY ticker.voting_date, ticker.election_id
        )
        FROM (
            SELECT home.election_id, home.election_name, home.voting_date
            FROM published.home_ticker home
            WHERE home.voting_date >= (SELECT earliest_voting_date FROM params)
              AND (
                home.election_type IN ('presidential', 'president', 'legislative', 'legislator')
                OR (home.election_type = 'local' AND home.voting_date = DATE '2026-11-28')
                OR (home.election_type = 'referendum' AND EXISTS (
                    SELECT 1
                    FROM live_referendums live
                    JOIN public.race_canonical_map rm ON rm.race_id = live.race_id AND rm.canonical_race_id = live.race_id
                    JOIN public.races race ON race.id = live.race_id
                    WHERE live.election_id = home.election_id
                      AND live.referendum_type IN ('national','constitutional') AND race.voting_date = home.voting_date
                ))
              )
            ORDER BY home.voting_date, home.election_id
            LIMIT 1
        ) ticker
    ), '[]'::JSONB),
    'region_summary_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'region_id', summary.region_id,
                'region_name', summary.region_name,
                'region_slug', summary.region_slug,
                'region_type', summary.region_type,
                'next_election_id', summary.next_election_id,
                'next_election_name', summary.next_election_name,
                'next_voting_date', summary.next_voting_date,
                'upcoming_race_count', summary.upcoming_race_count
            )
            ORDER BY summary.region_name, summary.region_id
        )
        FROM region_summary_rows summary
    ), '[]'::JSONB),
    'region_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'region_id', region.region_id,
                'name', region.name,
                'slug', region.slug,
                'region_type', region.region_type,
                'parent_region_id', region.parent_region_id,
                'official_code', region.official_code,
                'map_code', region.map_code,
                'display_order', region.display_order
            )
            ORDER BY region.display_order, region.name, region.region_id
        )
        FROM region_rows region
    ), '[]'::JSONB),
    'race_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'race_id', race.race_id,
                'election_id', race.election_id,
                'election_name', race.election_name,
                'region_id', race.region_id,
                'region_name', race.region_name,
                'region_slug', race.region_slug,
                'race_type', race.race_type,
                'title', race.title,
                'voting_date', race.voting_date,
                'status', race.status
            )
            ORDER BY race.voting_date, race.title, race.race_id
        )
        FROM race_rows race
    ), '[]'::JSONB),
    'candidate_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.to_jsonb(candidate)
            ORDER BY
                candidate.race_id,
                candidate.candidate_no NULLS LAST,
                candidate.person_name,
                candidate.candidate_id
        )
        FROM candidate_rows candidate
    ), '[]'::JSONB),
    'seat_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
                'party_name', seat.party_name,
                'seat_count', seat.seat_count
            )
            ORDER BY seat.seat_count DESC, seat.party_name
        )
        FROM seat_rows seat
    ), '[]'::JSONB)
) AS payload;
$function$
;

CREATE OR REPLACE FUNCTION published.region_page_for(p_region_slug text)
 RETURNS TABLE(payload jsonb)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
WITH params AS (
    SELECT CASE WHEN clock.taipei_now::date = DATE '2026-11-28'
                  AND clock.taipei_now::time >= TIME '16:00'
                THEN DATE '2026-11-29'
                ELSE clock.taipei_now::date
           END AS earliest_voting_date
    FROM (SELECT pg_catalog.now() AT TIME ZONE 'Asia/Taipei' AS taipei_now) clock
), release AS MATERIALIZED (
    SELECT state.release_id, state.published_at
    FROM published.release_state state
    WHERE state.state_key = 'current'
    LIMIT 1
),
selected_region AS MATERIALIZED (
    SELECT
        region.region_id,
        region.name,
        region.slug,
        region.region_type,
        region.parent_region_id,
        region.official_code,
        region.map_code,
        region.display_order
    FROM published.regions region
    WHERE region.slug = pg_catalog.btrim(p_region_slug)
    ORDER BY region.region_id
    LIMIT 1
),
summary_rows AS MATERIALIZED (
    SELECT
        summary.region_id,
        summary.region_name,
        summary.region_slug,
        summary.region_type,
        summary.next_election_id,
        summary.next_election_name,
        summary.next_voting_date,
        summary.upcoming_race_count
    FROM published.home_region_summary summary
    JOIN selected_region region ON region.region_id = summary.region_id
    ORDER BY summary.region_id
    LIMIT 1
),
child_region_rows AS MATERIALIZED (
    SELECT
        child.region_id,
        child.name,
        child.slug,
        child.region_type,
        child.parent_region_id,
        child.official_code,
        child.map_code,
        child.display_order
    FROM published.regions child
    JOIN selected_region region ON child.parent_region_id = region.region_id
    ORDER BY child.display_order, child.name, child.region_id
    LIMIT 65
),
race_rows AS MATERIALIZED (
    SELECT
        race.id AS race_id,
        election.id AS election_id,
        election.name AS election_name,
        region.id AS region_id,
        region.name AS region_name,
        region.slug AS region_slug,
        race.race_type,
        race.title,
        race.voting_date,
        race.status,
        CASE race.race_type
            WHEN 'municipality_mayor' THEN 10
            WHEN 'county_mayor' THEN 10
            WHEN 'local_chief' THEN 10
            WHEN 'city_councilor' THEN 20
            WHEN 'county_councilor' THEN 20
            WHEN 'councilor_district' THEN 20
            ELSE 30
        END AS office_priority
    FROM public.regions region
    JOIN public.races race ON race.region_id = region.id
    JOIN public.race_canonical_map rm ON rm.race_id = race.id
      AND rm.canonical_race_id = race.id
    JOIN public.election_canonical_map em ON em.election_id = race.election_id
      AND em.canonical_election_id = race.election_id
    JOIN public.elections election ON election.id = race.election_id
      AND election.is_public = TRUE
    WHERE region.slug = (SELECT slug FROM selected_region)
      AND region.is_public = TRUE
      AND race.is_public = TRUE
      AND race.voting_date >= (SELECT earliest_voting_date FROM params)
      AND (race.race_type <> 'referendum' OR (
        election.election_type = 'referendum'
        AND election.status NOT IN ('draft','cancelled','completed')
        AND EXISTS (
            SELECT 1 FROM public.referendum_questions question
            WHERE question.race_id = race.id
              AND question.is_public = TRUE AND question.referendum_type = 'local'
              AND question.result_status = 'pending'
        )
      ))
      AND race.status IN (
        'active',
        'announced',
        'upcoming',
        'registration_open',
        'candidates_announced',
        'voting'
    )
    ORDER BY race.voting_date, office_priority, race.title, race.id
    LIMIT 25
)
SELECT pg_catalog.jsonb_build_object(
    'api_version', 1,
    'release_id', (SELECT release.release_id FROM release),
    'published_at', (SELECT release.published_at FROM release),
    'region_row', (SELECT pg_catalog.to_jsonb(region) FROM selected_region region),
    'summary_row', (SELECT pg_catalog.to_jsonb(summary) FROM summary_rows summary),
    'child_region_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(child) ORDER BY child.display_order, child.name, child.region_id)
        FROM child_region_rows child
    ), '[]'::JSONB),
    'race_rows', COALESCE((
        SELECT pg_catalog.jsonb_agg(pg_catalog.to_jsonb(race) - 'office_priority' ORDER BY race.voting_date, race.office_priority, race.title, race.race_id)
        FROM race_rows race
    ), '[]'::JSONB)
) AS payload;
$function$
;

COMMIT;
