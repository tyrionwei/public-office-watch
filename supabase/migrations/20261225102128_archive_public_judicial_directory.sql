BEGIN;

-- Public directory offers identifiers and limited court metadata, never internal
-- lead, review, source-person or raw-claim JSON. Recheck each record against
-- the same approved canonical-person projection used by the person page.
CREATE OR REPLACE FUNCTION published.judicial_directory_page(
    p_query text DEFAULT '', p_page integer DEFAULT 1, p_page_size integer DEFAULT 24
)
RETURNS TABLE (
    claim_id uuid, person_id uuid, person_name text, source_url text,
    case_number text, judgment_date text, case_stage text, observed_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
    WITH args AS (
        SELECT pg_catalog.left(pg_catalog.btrim(COALESCE(p_query,'')),120) AS q,
               LEAST(48,GREATEST(1,COALESCE(p_page_size,24))) AS size,
               LEAST(400,GREATEST(1,COALESCE(p_page,1))) AS page
    ),
    candidates AS (
        SELECT c.id, m.canonical_person_id, p.name, c.source_url,
               c.observed_at, c.claim_json
        FROM public.person_claims c
        JOIN public.person_canonical_map m ON m.person_id=c.person_id
        JOIN public.public_people_list_cached p ON p.person_id=m.canonical_person_id
        JOIN public.people person ON person.id=m.canonical_person_id AND person.is_public
        CROSS JOIN args a
        WHERE c.claim_type='legal_case'
          AND c.review_status='verified' AND c.visibility='public' AND c.is_public IS TRUE
          AND c.review_score>=70 AND c.confidence_level IN ('A','B')
          AND c.source_url ~* '^https://([a-z0-9-]+\.)*judicial\.gov\.tw([/?#]|$)'
          AND (a.q='' OR pg_catalog.strpos(pg_catalog.lower(p.name),pg_catalog.lower(a.q))>0
                OR pg_catalog.strpos(pg_catalog.lower(CASE WHEN pg_catalog.jsonb_typeof(c.claim_json->'caseNumber')='string' THEN pg_catalog.left(c.claim_json->>'caseNumber',120) ELSE '' END),pg_catalog.lower(a.q))>0)
    ),
    matched_people AS MATERIALIZED (
        SELECT DISTINCT canonical_person_id FROM candidates
    ),
    public_claims AS MATERIALIZED (
        SELECT v.* FROM matched_people p
        CROSS JOIN LATERAL published.person_claims_for(ARRAY[p.canonical_person_id]) v
    ),
    visible AS (
        SELECT DISTINCT ON (c.id) c.id, c.canonical_person_id, c.name, v.source_url,
            CASE WHEN pg_catalog.jsonb_typeof(v.claim_json->'caseNumber')='string'
                 THEN pg_catalog.left(v.claim_json->>'caseNumber',120) END AS case_number,
            CASE WHEN (v.claim_json->>'judgmentDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                 THEN v.claim_json->>'judgmentDate' END AS judgment_date,
            CASE WHEN pg_catalog.jsonb_typeof(v.claim_json->'caseStage')='string'
                 THEN pg_catalog.left(v.claim_json->>'caseStage',80) END AS case_stage,
            v.observed_at
        FROM candidates c
        CROSS JOIN args a
        JOIN public_claims v ON v.claim_id=c.id AND v.person_id=c.canonical_person_id
        WHERE TRUE
          AND v.claim_type='legal_case' AND v.source_url=c.source_url
          AND v.review_score>=70 AND v.confidence_level IN ('A','B')
          AND (a.q='' OR pg_catalog.strpos(pg_catalog.lower(c.name),pg_catalog.lower(a.q))>0
                OR pg_catalog.strpos(pg_catalog.lower(CASE WHEN pg_catalog.jsonb_typeof(v.claim_json->'caseNumber')='string' THEN pg_catalog.left(v.claim_json->>'caseNumber',120) ELSE '' END),pg_catalog.lower(a.q))>0)
        ORDER BY c.id
    )
    SELECT id, canonical_person_id, name, source_url, case_number, judgment_date, case_stage, observed_at
    FROM visible
    ORDER BY judgment_date DESC NULLS LAST, observed_at DESC NULLS LAST, id
    LIMIT (SELECT size+CASE WHEN page<400 THEN 1 ELSE 0 END FROM args)
    OFFSET (SELECT (page-1)*size FROM args);
$function$;
REVOKE ALL ON FUNCTION published.judicial_directory_page(text,integer,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION published.judicial_directory_page(text,integer,integer) TO anon, authenticated, service_role;
COMMENT ON FUNCTION published.judicial_directory_page(text,integer,integer) IS
 'Bounded read-only official court metadata from current verified public person claim projection; detail is loaded separately via person_profiles_for.';
NOTIFY pgrst, 'reload schema';
COMMIT;
