-- Read-only summary snapshot: same reviewed public claims and judicial references; no data changes.
-- Existing person-claim RPC eligibility is the authority. The raw candidate list only discovers
-- potential canonical IDs and bounds work; no raw claim fields are returned.
BEGIN;
SET LOCAL lock_timeout='5s';
CREATE FUNCTION published.judicial_people_summary_snapshot()
RETURNS TABLE(payload jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  result jsonb;
  discovered_count integer;
  visible_count integer;
  distinct_claim_count integer;
BEGIN
  -- One set-based canonical/raw-source lookup, not a global canonical-view scan
  -- inside each person's judicial reference RPC. Same exact raw discovery gate.
  WITH candidates AS MATERIALIZED (
    SELECT DISTINCT c.id AS claim_id,m.canonical_person_id AS person_id,c.source_url
    FROM public.person_claims c
    JOIN public.person_canonical_map m ON m.person_id=c.person_id
    JOIN public.public_people_list_cached p ON p.person_id=m.canonical_person_id
    JOIN public.people person ON person.id=m.canonical_person_id AND person.is_public
    WHERE c.claim_type='legal_case' AND pg_catalog.jsonb_typeof(c.claim_json)='object'
      AND c.review_status='verified' AND c.visibility='public' AND c.is_public IS TRUE
      AND c.review_score>=70 AND c.confidence_level IN ('A','B')
      AND c.source_url ~* '^https://([a-z0-9-]+\.)*judicial\.gov\.tw([/?#]|$)'
  ), requested AS MATERIALIZED (
    SELECT DISTINCT person_id AS id FROM candidates ORDER BY person_id LIMIT 501
  ), discovery AS MATERIALIZED (
    SELECT pg_catalog.count(*)::integer AS n FROM requested
  ), bounded_people AS MATERIALIZED (
    SELECT id FROM requested WHERE (SELECT n FROM discovery)<=500
  ), public_claims AS MATERIALIZED (
    -- Force exactly one singleton public profile projection per canonical person.
    -- Preserve its per-person 401-row ceiling, ordering and public-profile policy.
    SELECT v.claim_id,v.person_id,v.claim_type,v.claim_value,v.claim_json,
           v.source_url,v.review_score,v.confidence_level
    FROM bounded_people p CROSS JOIN LATERAL published.person_claims_for(ARRAY[p.id]) v
    WHERE v.person_id=p.id AND v.claim_type='legal_case'
      AND v.review_score>=70 AND v.confidence_level IN ('A','B')
  ), claims AS MATERIALIZED (
    -- Exact same raw claim ID / canonical person / source intersection.
    SELECT DISTINCT v.* FROM public_claims v
    JOIN candidates c ON c.claim_id=v.claim_id AND c.person_id=v.person_id AND c.source_url=v.source_url
    LIMIT 2001
  ), claim_limits AS MATERIALIZED (
    SELECT pg_catalog.count(*)::integer AS n,pg_catalog.count(DISTINCT claim_id)::integer AS distinct_n,
      COALESCE(pg_catalog.sum(pg_catalog.octet_length(claim_json::text)
        +pg_catalog.octet_length(COALESCE(pg_catalog.to_jsonb(claim_value)::text,'null'))
        +pg_catalog.octet_length(source_url)),0) AS minimum_bytes
    FROM claims
  ), grouped AS (
    SELECT p.person_id,p.name,p.party,p.district,
       pg_catalog.count(*)::integer AS record_count,
       pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
         'claim_id',c.claim_id,'person_id',c.person_id,'claim_type',c.claim_type,
         'claim_value',c.claim_value,'claim_json',c.claim_json,'source_url',c.source_url,
         'review_score',c.review_score,'confidence_level',c.confidence_level
       ) ORDER BY c.claim_id) AS records
    FROM claims c JOIN public.public_people_list_cached p ON p.person_id=c.person_id
    CROSS JOIN claim_limits bounds
    WHERE bounds.n<=2000 AND bounds.minimum_bytes<=8000000
      AND NOT EXISTS (SELECT 1 FROM claims r GROUP BY r.person_id HAVING pg_catalog.count(*)>400)
    GROUP BY p.person_id,p.name,p.party,p.district
  )
  SELECT pg_catalog.jsonb_build_object(
    'people',COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'person_id',g.person_id,'person_name',g.name,'party',g.party,'district',g.district,
      'record_count',g.record_count,'records',g.records
    ) ORDER BY g.person_id),'[]'::jsonb),
    'total_people',pg_catalog.count(*)::integer,
    'total_records',COALESCE(pg_catalog.sum(g.record_count),0)::integer
  ), (SELECT n FROM discovery), (SELECT n FROM claim_limits), (SELECT distinct_n FROM claim_limits)
  INTO result, discovered_count, visible_count, distinct_claim_count FROM grouped g;
  IF discovered_count>500 OR visible_count<>distinct_claim_count
     OR visible_count<>(result->>'total_records')::integer OR visible_count>2000
     OR EXISTS(SELECT 1 FROM pg_catalog.jsonb_array_elements(result->'people') p WHERE (p->>'record_count')::integer>400)
     OR pg_catalog.octet_length(result::text)>8000000 THEN
    RAISE EXCEPTION 'Judicial summary capacity or reference mismatch';
  END IF;
  RETURN QUERY SELECT result;
END;
$function$;
REVOKE ALL ON FUNCTION published.judicial_people_summary_snapshot() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION published.judicial_people_summary_snapshot() TO anon,authenticated,service_role;
COMMENT ON FUNCTION published.judicial_people_summary_snapshot() IS
'Bounded complete current public judicial record snapshot, one canonical person per entry. Only fields already supplied by public person claims and public people list; count records, not cases or convictions. No historical party/location inference.';
NOTIFY pgrst,'reload schema';
COMMIT;
