BEGIN;

-- Keep the public view contract and grants. Build each eligibility set once:
-- the public race view estimates far fewer rows than it actually returns,
-- and joining its expanded plan directly caused repeated work per candidate.
CREATE OR REPLACE VIEW published.active_party_candidates
WITH (security_barrier = true) AS
WITH active_races AS MATERIALIZED (
    SELECT race_id FROM published.races
    WHERE status IN ('announced', 'upcoming', 'registration_open', 'candidates_announced', 'voting')
), active_elections AS MATERIALIZED (
    SELECT election_id FROM published.elections
    WHERE status IN ('announced', 'upcoming', 'active')
)
 SELECT candidate.candidate_id,
    candidate.person_id,
    candidate.person_name,
    candidate.person_party,
    candidate.person_position,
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
    candidate.source_name,
    candidate.source_url,
    candidate.primary_photo_url,
    candidate.primary_photo_thumbnail_url,
    candidate.photo_attribution,
    candidate.photo_license_type
   FROM published.candidates candidate
     JOIN active_races race ON race.race_id = candidate.race_id
     JOIN active_elections election ON election.election_id = candidate.election_id
  WHERE (candidate.candidacy_status = ANY (ARRAY['potential'::text, 'party_nominee'::text, 'officially_announced'::text, 'registered'::text, 'qualified'::text])) AND candidate.election_result = 'pending'::text;

-- Plan against the event's real scope, rather than a generic plan for both
-- narrow races and full national event arrays. The public result is unchanged.
-- Disable nested loops only for this routine; broad scopes otherwise rescan
-- the expanded public views. Nothing here changes other sessions or RPCs.
CREATE OR REPLACE FUNCTION published.election_education_distribution(p_event_key text, p_election_ids uuid[], p_race_types text[] DEFAULT NULL::text[], p_region_key text DEFAULT NULL::text)
 RETURNS TABLE(education_key text, candidate_count integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'published'
 SET plan_cache_mode TO 'force_custom_plan'
 SET enable_nestloop TO 'off'
AS $function$
BEGIN
    RETURN QUERY
    WITH RECURSIVE candidate_scope AS MATERIALIZED (
        SELECT
            candidate.candidate_id,
            candidate.person_id
        FROM published.candidate_facts candidate
        JOIN published.races race ON race.race_id = candidate.race_id
        WHERE p_event_key IS NOT NULL
          AND BTRIM(p_event_key) <> ''
          AND COALESCE(CARDINALITY(p_election_ids), 0) BETWEEN 1 AND 500
          AND race.event_key = BTRIM(p_event_key)
          AND candidate.election_id = ANY (p_election_ids)
      AND COALESCE(candidate.registration_status, 'unknown') NOT IN ('disqualified', 'withdrawn') AND COALESCE(candidate.candidacy_status, 'unknown') NOT IN ('withdrawn_or_disqualified')
          AND (p_race_types IS NULL OR race.race_type = ANY (p_race_types))
          AND (p_region_key IS NULL OR race.region_key = p_region_key)
    ),
    scope_people AS (
        SELECT DISTINCT person_id
        FROM candidate_scope
        WHERE person_id IS NOT NULL
    ),
    member_ids(canonical_person_id, source_person_id, path, depth) AS (
        SELECT
            scope.person_id,
            scope.person_id,
            ARRAY[scope.person_id],
            0
        FROM scope_people scope

        UNION ALL

        SELECT
            member.canonical_person_id,
            decision.duplicate_person_id,
            member.path || decision.duplicate_person_id,
            member.depth + 1
        FROM member_ids member
        JOIN public.person_merge_decisions decision
          ON decision.canonical_person_id = member.source_person_id
         AND decision.status = 'verified'
        WHERE member.depth < 20
          AND NOT decision.duplicate_person_id = ANY (member.path)
    ),
    claim_education AS (
        SELECT
            member.canonical_person_id AS person_id,
            STRING_AGG(DISTINCT NULLIF(BTRIM(claim.claim_value), ''), '；') AS education
        FROM member_ids member
        JOIN public.person_claims claim
          ON claim.person_id = member.source_person_id
         AND claim.claim_type = 'education'
         AND claim.review_status = 'verified'
         AND claim.visibility = 'public'
         AND claim.is_public
         AND NULLIF(BTRIM(claim.claim_value), '') IS NOT NULL
        GROUP BY member.canonical_person_id
    ),
    normalized_education AS (
        SELECT
            scope.candidate_id,
            LOWER(REGEXP_REPLACE(
                COALESCE(
                    NULLIF(BTRIM(person.education), ''),
                    claim.education,
                    ''
                ),
                '[[:space:];；,，、()（）\[\]．._-]+',
                '',
                'g'
            )) AS education
        FROM candidate_scope scope
        LEFT JOIN published.people person ON person.person_id = scope.person_id
        LEFT JOIN claim_education claim ON claim.person_id = scope.person_id
    ),
    classified AS (
        SELECT CASE
            WHEN education = '' THEN 'unknown'
            WHEN education ~ '高中職?以下' THEN 'secondary_or_below'
            WHEN education IN ('其他', '不詳', '未知', '無資料') THEN 'other'
            WHEN education IN ('大專', '大專學歷') THEN 'tertiary_unspecified'
            WHEN education ~ '博士|phd|doctorate' THEN 'doctorate'
            WHEN education ~ '碩士|研究所|master|emba|mba' THEN 'master'
            WHEN education ~ '大學|學院|學士|學系|university|college|bachelor' THEN 'university'
            WHEN education ~ '專科|工專|商專|醫專|護專|警專|五專|二專' THEN 'junior_college'
            WHEN education ~ '高中|高職|高級中學|職校' THEN 'high_school'
            WHEN education ~ '國中|國民中學|初中|國小|國民小學|小學' THEN 'secondary_or_below'
            ELSE 'other'
        END AS education_key
        FROM normalized_education
    )
    SELECT
        classified.education_key,
        COUNT(*)::INTEGER AS candidate_count
    FROM classified
    GROUP BY classified.education_key
    ORDER BY CASE classified.education_key
        WHEN 'doctorate' THEN 10
        WHEN 'master' THEN 20
        WHEN 'university' THEN 30
        WHEN 'tertiary_unspecified' THEN 40
        WHEN 'junior_college' THEN 50
        WHEN 'high_school' THEN 60
        WHEN 'secondary_or_below' THEN 70
        WHEN 'other' THEN 80
        ELSE 90
    END
    LIMIT 9;
END;
$function$;

NOTIFY pgrst, 'reload schema';

COMMIT;
