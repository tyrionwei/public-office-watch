BEGIN;

-- Read party membership and current status from the directory projection
-- used by published.people, without expanding its candidacy/region joins.
-- Limit official education verification to claims attached to those members.
-- Canonical identity, public/verified policy, age and legal semantics stay intact.

CREATE OR REPLACE FUNCTION published.party_legal_statistics(p_party_name text)
 RETURNS TABLE(party_name text, total_people integer, final_conviction_people integer, non_final_people integer, other_record_people integer, acquittal_only_people integer, no_confirmed_record_people integer, confirmed_record_people integer, record_count integer, final_conviction_records integer, non_final_records integer, other_records integer, acquittal_records integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'published'
AS $function$
    WITH RECURSIVE normalized_party AS (
        SELECT public.canonical_party_name(NULLIF(BTRIM(p_party_name), '')) AS party_name
    ),
    party_people AS MATERIALIZED (
        SELECT person.person_id
        FROM public.public_people_list_cached person
        CROSS JOIN normalized_party party
        WHERE party.party_name IS NOT NULL
          AND NULLIF(BTRIM(person.party), '') = party.party_name
    ),
    raw_criminal_records AS MATERIALIZED (
        SELECT
            claim.id AS claim_id,
            claim.person_id,
            claim.claim_json->>'caseStage' AS case_stage
        FROM public.person_claims claim
        WHERE claim.claim_type = 'legal_case'
          AND claim.review_status = 'verified'
          AND claim.visibility = 'public'
          AND claim.is_public
          AND claim.claim_json->>'recordType' = 'criminal'
    ),
    record_owner_walk(claim_id, current_person_id, path, depth) AS (
        SELECT
            record.claim_id,
            record.person_id,
            ARRAY[record.person_id],
            0
        FROM raw_criminal_records record

        UNION ALL

        SELECT
            owner.claim_id,
            decision.canonical_person_id,
            owner.path || decision.canonical_person_id,
            owner.depth + 1
        FROM record_owner_walk owner
        JOIN public.person_merge_decisions decision
          ON decision.duplicate_person_id = owner.current_person_id
         AND decision.status = 'verified'
        WHERE owner.depth < 20
          AND NOT decision.canonical_person_id = ANY (owner.path)
    ),
    record_owners AS (
        SELECT DISTINCT ON (owner.claim_id)
            owner.claim_id,
            owner.current_person_id AS person_id
        FROM record_owner_walk owner
        ORDER BY owner.claim_id, owner.depth DESC
    ),
    criminal_records AS MATERIALIZED (
        SELECT
            record.claim_id,
            owner.person_id,
            record.case_stage
        FROM raw_criminal_records record
        JOIN record_owners owner USING (claim_id)
        JOIN party_people person ON person.person_id = owner.person_id
    ),
    classified_records AS (
        SELECT
            record.claim_id,
            record.person_id,
            CASE
                WHEN record.case_stage IN (
                    'criminal_judgment_final',
                    'historical_criminal_judgment_final',
                    'historical_self_reported_conviction'
                ) THEN 'final_conviction'
                WHEN record.case_stage IN (
                    'criminal_judgment_non_final',
                    'criminal_judgment_first_instance',
                    'criminal_judgment_appellate_non_final',
                    'acquitted_non_final'
                ) THEN 'non_final'
                WHEN record.case_stage IN (
                    'acquitted_final',
                    'criminal_acquittal_final',
                    'non_prosecution'
                ) THEN 'acquittal'
                ELSE 'other'
            END AS category
        FROM criminal_records record
    ),
    person_categories AS (
        SELECT
            record.person_id,
            CASE
                WHEN BOOL_OR(record.category = 'final_conviction') THEN 'final_conviction'
                WHEN BOOL_OR(record.category = 'non_final') THEN 'non_final'
                WHEN BOOL_OR(record.category = 'other') THEN 'other'
                ELSE 'acquittal'
            END AS category
        FROM classified_records record
        GROUP BY record.person_id
    ),
    person_totals AS (
        SELECT
            COUNT(*)::INTEGER AS total_people,
            COUNT(*) FILTER (WHERE category.category = 'final_conviction')::INTEGER AS final_conviction_people,
            COUNT(*) FILTER (WHERE category.category = 'non_final')::INTEGER AS non_final_people,
            COUNT(*) FILTER (WHERE category.category = 'other')::INTEGER AS other_record_people,
            COUNT(*) FILTER (WHERE category.category = 'acquittal')::INTEGER AS acquittal_only_people,
            COUNT(*) FILTER (WHERE category.category IS NULL)::INTEGER AS no_confirmed_record_people,
            COUNT(*) FILTER (WHERE category.category IS NOT NULL)::INTEGER AS confirmed_record_people
        FROM party_people person
        LEFT JOIN person_categories category ON category.person_id = person.person_id
    ),
    record_totals AS (
        SELECT
            COUNT(*)::INTEGER AS record_count,
            COUNT(*) FILTER (WHERE category = 'final_conviction')::INTEGER AS final_conviction_records,
            COUNT(*) FILTER (WHERE category = 'non_final')::INTEGER AS non_final_records,
            COUNT(*) FILTER (WHERE category = 'other')::INTEGER AS other_records,
            COUNT(*) FILTER (WHERE category = 'acquittal')::INTEGER AS acquittal_records
        FROM classified_records
    )
    SELECT
        party.party_name,
        people.total_people,
        people.final_conviction_people,
        people.non_final_people,
        people.other_record_people,
        people.acquittal_only_people,
        people.no_confirmed_record_people,
        people.confirmed_record_people,
        records.record_count,
        records.final_conviction_records,
        records.non_final_records,
        records.other_records,
        records.acquittal_records
    FROM normalized_party party
    CROSS JOIN person_totals people
    CROSS JOIN record_totals records;
$function$;

CREATE OR REPLACE FUNCTION published.party_people_statistics(p_party_name text)
 RETURNS TABLE(party_name text, dimension_key text, bucket_key text, people_count integer, total_people integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'published'
AS $function$
    WITH normalized_party AS (
        SELECT public.canonical_party_name(NULLIF(BTRIM(p_party_name), '')) AS party_name
    ),

    party_people_base AS MATERIALIZED (
        SELECT person.person_id, person.gender, person.list_status
        FROM public.public_people_list_cached person
        CROSS JOIN normalized_party party
        WHERE party.party_name IS NOT NULL
          AND NULLIF(BTRIM(person.party), '') = party.party_name
    ),
    scoped_education_claims AS MATERIALIZED (
        SELECT map.canonical_person_id AS person_id, claim.person_id AS source_person_id,
               claim.claim_type, claim.claim_value, claim.claim_json, claim.source_url
        FROM public.person_canonical_map map
        JOIN party_people_base person ON person.person_id = map.canonical_person_id
        JOIN public.person_claims claim ON claim.person_id = map.person_id
        WHERE claim.claim_type = 'education'
          AND claim.review_status = 'verified'
          AND claim.visibility = 'public'
          AND claim.is_public
    ),
    education_values AS (
        SELECT claim.person_id,
               STRING_AGG(DISTINCT NULLIF(BTRIM(COALESCE(claim.claim_value, claim.claim_json->>'value')), ''), E'\n'
                 ORDER BY NULLIF(BTRIM(COALESCE(claim.claim_value, claim.claim_json->>'value')), '')) AS education
        FROM scoped_education_claims claim
        WHERE public.official_profile_claim_allowed(claim.claim_type, claim.claim_value, claim.claim_json, claim.source_person_id, claim.source_url)
        GROUP BY claim.person_id
    ),
    party_people AS MATERIALIZED (
        SELECT person.person_id, person.gender, education.education, person.list_status
        FROM party_people_base person
        LEFT JOIN education_values education ON education.person_id = person.person_id
    ),
    current_party_officers AS MATERIALIZED (
        SELECT DISTINCT officer.person_id
        FROM published.party_officers officer
        CROSS JOIN normalized_party party
        WHERE officer.party_name = party.party_name
    ),
    resolved_birth_dates AS (
        SELECT person_id, birth_date
        FROM published.person_demographics
    ),
    normalized_people AS MATERIALIZED (
        SELECT
            person.person_id,
            CASE
                WHEN person.gender = 'male' THEN 'male'
                WHEN person.gender = 'female' THEN 'female'
                ELSE 'unknown'
            END AS gender_key,
            CASE
                WHEN person.education IS NULL OR BTRIM(person.education) = '' THEN 'unknown'
                WHEN LOWER(REGEXP_REPLACE(person.education, '[[:space:];；,，、()（）\[\]．._-]+', '', 'g')) ~ '高中職?以下' THEN 'secondary_or_below'
                WHEN LOWER(REGEXP_REPLACE(person.education, '[[:space:];；,，、()（）\[\]．._-]+', '', 'g')) IN ('其他', '不詳', '未知', '無資料') THEN 'other'
                WHEN LOWER(REGEXP_REPLACE(person.education, '[[:space:];；,，、()（）\[\]．._-]+', '', 'g')) IN ('大專', '大專學歷') THEN 'tertiary_unspecified'
                WHEN LOWER(person.education) ~ 'phd|doctorate' OR person.education ~ '博士' THEN 'doctorate'
                WHEN LOWER(person.education) ~ 'master|emba|mba' OR person.education ~ '碩士|研究所' THEN 'master'
                WHEN LOWER(person.education) ~ 'university|college|bachelor' OR person.education ~ '大學|學院|學士|學系' THEN 'university'
                WHEN person.education ~ '專科|工專|商專|醫專|護專|警專|五專|二專' THEN 'junior_college'
                WHEN person.education ~ '高中|高職|高級中學|職校' THEN 'high_school'
                WHEN person.education ~ '國中|國民中學|初中|國小|國民小學|小學' THEN 'secondary_or_below'
                ELSE 'other'
            END AS education_key,
            CASE
                WHEN birth.birth_date IS NULL THEN 'unknown'
                WHEN DATE_PART('year', AGE(CURRENT_DATE, birth.birth_date)) >= 0
                 AND DATE_PART('year', AGE(CURRENT_DATE, birth.birth_date)) < 40
                    THEN 'under_40'
                WHEN DATE_PART('year', AGE(CURRENT_DATE, birth.birth_date)) < 50 THEN '40_49'
                WHEN DATE_PART('year', AGE(CURRENT_DATE, birth.birth_date)) < 60 THEN '50_59'
                WHEN DATE_PART('year', AGE(CURRENT_DATE, birth.birth_date)) <= 120 THEN '60_plus'
                ELSE 'unknown'
            END AS age_key,
            (
                person.list_status = 'current'
                OR officer.person_id IS NOT NULL
            ) AS is_current
        FROM party_people person
        LEFT JOIN resolved_birth_dates birth ON birth.person_id = person.person_id
        LEFT JOIN current_party_officers officer ON officer.person_id = person.person_id
    ),
    totals AS (
        SELECT
            COUNT(*)::INTEGER AS total_people,
            COUNT(*) FILTER (WHERE is_current)::INTEGER AS current_people,
            COUNT(*) FILTER (WHERE NOT is_current)::INTEGER AS not_current_people,
            COUNT(*) FILTER (WHERE gender_key = 'male')::INTEGER AS male_people,
            COUNT(*) FILTER (WHERE gender_key = 'female')::INTEGER AS female_people,
            COUNT(*) FILTER (WHERE gender_key = 'unknown')::INTEGER AS unknown_gender_people,
            COUNT(*) FILTER (WHERE age_key = 'under_40')::INTEGER AS under_40_people,
            COUNT(*) FILTER (WHERE age_key = '40_49')::INTEGER AS age_40_49_people,
            COUNT(*) FILTER (WHERE age_key = '50_59')::INTEGER AS age_50_59_people,
            COUNT(*) FILTER (WHERE age_key = '60_plus')::INTEGER AS age_60_plus_people,
            COUNT(*) FILTER (WHERE age_key = 'unknown')::INTEGER AS unknown_age_people,
            COUNT(*) FILTER (WHERE education_key = 'doctorate')::INTEGER AS doctorate_people,
            COUNT(*) FILTER (WHERE education_key = 'master')::INTEGER AS master_people,
            COUNT(*) FILTER (WHERE education_key = 'university')::INTEGER AS university_people,
            COUNT(*) FILTER (WHERE education_key = 'tertiary_unspecified')::INTEGER AS tertiary_unspecified_people,
            COUNT(*) FILTER (WHERE education_key = 'junior_college')::INTEGER AS junior_college_people,
            COUNT(*) FILTER (WHERE education_key = 'high_school')::INTEGER AS high_school_people,
            COUNT(*) FILTER (WHERE education_key = 'secondary_or_below')::INTEGER AS secondary_or_below_people,
            COUNT(*) FILTER (WHERE education_key = 'other')::INTEGER AS other_education_people,
            COUNT(*) FILTER (WHERE education_key = 'unknown')::INTEGER AS unknown_education_people
        FROM normalized_people
    )
    SELECT
        party.party_name,
        bucket.dimension_key,
        bucket.bucket_key,
        bucket.people_count,
        totals.total_people
    FROM normalized_party party
    CROSS JOIN totals
    CROSS JOIN LATERAL (
        VALUES
            ('current_status', 'current', totals.current_people),
            ('current_status', 'not_current', totals.not_current_people),
            ('gender', 'male', totals.male_people),
            ('gender', 'female', totals.female_people),
            ('gender', 'unknown', totals.unknown_gender_people),
            ('age', 'under_40', totals.under_40_people),
            ('age', '40_49', totals.age_40_49_people),
            ('age', '50_59', totals.age_50_59_people),
            ('age', '60_plus', totals.age_60_plus_people),
            ('age', 'unknown', totals.unknown_age_people),
            ('education', 'doctorate', totals.doctorate_people),
            ('education', 'master', totals.master_people),
            ('education', 'university', totals.university_people),
            ('education', 'tertiary_unspecified', totals.tertiary_unspecified_people),
            ('education', 'junior_college', totals.junior_college_people),
            ('education', 'high_school', totals.high_school_people),
            ('education', 'secondary_or_below', totals.secondary_or_below_people),
            ('education', 'other', totals.other_education_people),
            ('education', 'unknown', totals.unknown_education_people)
    ) AS bucket(dimension_key, bucket_key, people_count);
$function$;

NOTIFY pgrst, 'reload schema';

COMMIT;
