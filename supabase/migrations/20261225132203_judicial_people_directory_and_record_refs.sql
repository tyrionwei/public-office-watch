-- DRAFT. Read-only projection only; hold until current P2b schema and
-- independent exact rowset/role/source/withdrawal and pagination checks.
BEGIN;
CREATE OR REPLACE FUNCTION published.judicial_people_directory_page(
    p_query text DEFAULT '', p_page integer DEFAULT 1, p_page_size integer DEFAULT 24
)
RETURNS TABLE (
    person_id uuid, person_name text, record_count integer, matched_count integer,
    latest_judgment_date text, total_people integer, total_matching_records integer
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
WITH args AS (
    SELECT pg_catalog.left(pg_catalog.btrim(COALESCE(p_query,'')),120) AS q,
           LEAST(48,GREATEST(1,COALESCE(p_page_size,24))) AS size,
           LEAST(400,GREATEST(1,COALESCE(p_page,1))) AS page
),
-- Same public eligibility and exact canonical identity as the case directory.
-- Count claims, not distinct court cases, convictions, or underlying events.
candidates AS MATERIALIZED (
    SELECT c.id,m.canonical_person_id,p.name,c.source_url,
           (a.q='' OR pg_catalog.strpos(pg_catalog.lower(p.name),pg_catalog.lower(a.q))>0
           OR pg_catalog.strpos(pg_catalog.lower(
             CASE WHEN pg_catalog.jsonb_typeof(c.claim_json->'caseNumber')='string'
                  THEN pg_catalog.left(c.claim_json->>'caseNumber',120) ELSE '' END
           ),pg_catalog.lower(a.q))>0) AS raw_match
    FROM public.person_claims c
    JOIN public.person_canonical_map m ON m.person_id=c.person_id
    JOIN public.public_people_list_cached p ON p.person_id=m.canonical_person_id
    JOIN public.people person ON person.id=m.canonical_person_id AND person.is_public
    CROSS JOIN args a
    WHERE c.claim_type='legal_case'
      AND pg_catalog.jsonb_typeof(c.claim_json)='object'
      AND c.review_status='verified' AND c.visibility='public' AND c.is_public IS TRUE
      AND c.review_score>=70 AND c.confidence_level IN ('A','B')
      AND c.source_url ~* '^https://([a-z0-9-]+\.)*judicial\.gov\.tw([/?#]|$)'
),
matched_people AS MATERIALIZED (
    SELECT DISTINCT canonical_person_id FROM candidates WHERE raw_match
),
-- Keep singleton public RPC, not an expanded raw-claim surface.
-- The underlying RPC is itself capped; this preserves its existing scope.
public_claims AS MATERIALIZED (
    SELECT v.* FROM matched_people p
    CROSS JOIN LATERAL published.person_claims_for(ARRAY[p.canonical_person_id]) v
),
visible AS (
    SELECT DISTINCT ON (c.id) c.id,c.canonical_person_id,c.name,
        CASE WHEN (v.claim_json->>'judgmentDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN
          CASE WHEN substring(v.claim_json->>'judgmentDate',1,4)::integer BETWEEN 1 AND 9999
             AND substring(v.claim_json->>'judgmentDate',6,2)::integer BETWEEN 1 AND 12
             AND substring(v.claim_json->>'judgmentDate',9,2)::integer BETWEEN 1 AND
               CASE substring(v.claim_json->>'judgmentDate',6,2)::integer
               WHEN 2 THEN CASE WHEN mod(substring(v.claim_json->>'judgmentDate',1,4)::integer,400)=0
                   OR (mod(substring(v.claim_json->>'judgmentDate',1,4)::integer,4)=0
                   AND mod(substring(v.claim_json->>'judgmentDate',1,4)::integer,100)<>0) THEN 29 ELSE 28 END
               WHEN 4 THEN 30 WHEN 6 THEN 30 WHEN 9 THEN 30 WHEN 11 THEN 30 ELSE 31 END
             THEN v.claim_json->>'judgmentDate' END
        END AS judgment_date,
        v.observed_at,
        c.raw_match AND (a.q='' OR pg_catalog.strpos(pg_catalog.lower(c.name),pg_catalog.lower(a.q))>0
          OR pg_catalog.strpos(pg_catalog.lower(
             CASE WHEN pg_catalog.jsonb_typeof(v.claim_json->'caseNumber')='string'
                  THEN pg_catalog.left(v.claim_json->>'caseNumber',120) ELSE '' END
          ),pg_catalog.lower(a.q))>0) AS matches_query
    FROM candidates c
    CROSS JOIN args a
    JOIN public_claims v ON v.claim_id=c.id AND v.person_id=c.canonical_person_id
    WHERE v.claim_type='legal_case' AND v.source_url=c.source_url
      AND v.review_score>=70 AND v.confidence_level IN ('A','B')
    ORDER BY c.id
),
grouped AS (
    SELECT canonical_person_id,name,
           count(*)::integer AS record_count,
           (count(*) FILTER (WHERE matches_query))::integer AS matched_count,
           max(judgment_date) AS latest_judgment_date,
           max(observed_at) AS latest_observed_at
    FROM visible
    GROUP BY canonical_person_id,name
    HAVING count(*) FILTER (WHERE matches_query)>0
)
SELECT canonical_person_id,name,record_count,matched_count,latest_judgment_date,
       (count(*) OVER ())::integer AS total_people,
       (sum(matched_count) OVER ())::integer AS total_matching_records
FROM grouped
ORDER BY latest_judgment_date DESC NULLS LAST,latest_observed_at DESC NULLS LAST,canonical_person_id
LIMIT (SELECT size+CASE WHEN page<400 THEN 1 ELSE 0 END FROM args)
OFFSET (SELECT (page-1)*size FROM args);
$function$;
REVOKE ALL ON FUNCTION published.judicial_people_directory_page(text,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION published.judicial_people_directory_page(text,integer,integer) TO anon,authenticated,service_role;
COMMENT ON FUNCTION published.judicial_people_directory_page(text,integer,integer) IS
 'One public canonical person per row, grouped before pagination using the same approved official judicial projection. Counts are collected court-record claims, not convictions.';
-- The detail reference projection is exact to the grouped eligibility. A
-- second public profile fetch must match these claim/person/source references.
CREATE OR REPLACE FUNCTION published.judicial_person_records_for(p_person_id uuid)
RETURNS TABLE(claim_id uuid,person_id uuid,source_url text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
WITH requested AS MATERIALIZED (
    SELECT person.id FROM public.people person
    JOIN public.public_people_list_cached cached ON cached.person_id=person.id
    WHERE person.id=p_person_id AND person.is_public
), public_claims AS MATERIALIZED (
    SELECT v.* FROM requested p
    CROSS JOIN LATERAL published.person_claims_for(ARRAY[p.id]) v
)
SELECT DISTINCT v.claim_id,v.person_id,v.source_url
FROM public_claims v
JOIN requested p ON p.id=v.person_id
JOIN public.person_claims c ON c.id=v.claim_id AND c.source_url=v.source_url
JOIN public.person_canonical_map m ON m.person_id=c.person_id AND m.canonical_person_id=p.id
WHERE c.claim_type='legal_case' AND v.claim_type='legal_case'
  AND pg_catalog.jsonb_typeof(c.claim_json)='object'
  AND c.review_status='verified' AND c.visibility='public' AND c.is_public IS TRUE
  AND c.review_score>=70 AND c.confidence_level IN ('A','B')
  AND v.review_score>=70 AND v.confidence_level IN ('A','B')
  AND c.source_url ~* '^https://([a-z0-9-]+\.)*judicial\.gov\.tw([/?#]|$)'
ORDER BY v.claim_id,v.person_id,v.source_url
LIMIT 401;
$function$;
REVOKE ALL ON FUNCTION published.judicial_person_records_for(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION published.judicial_person_records_for(uuid) TO anon,authenticated,service_role;
COMMENT ON FUNCTION published.judicial_person_records_for(uuid) IS
 'Exact eligible public judicial claim references for the selected canonical person; intersect with current public profile and official court source before rendering details.';
NOTIFY pgrst,'reload schema';
COMMIT;
