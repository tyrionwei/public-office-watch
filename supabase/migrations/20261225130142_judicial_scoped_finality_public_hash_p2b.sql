-- Schema-only reproducible DDL. Private exact approved records are adopted separately via reviewed transport.
-- This file contains no raw claim body, source snapshots, or approval data.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='120s';
DO $prior_schema$ BEGIN
 IF to_regnamespace('judicial_scope_review_private') IS NOT NULL OR (to_regprocedure('public.reviewed_protected_jsonb_eq_normalize_v1(jsonb)') IS NOT NULL OR to_regprocedure('public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer)') IS NOT NULL) OR to_regprocedure('public.reviewed_scoped_final_conviction_v1(jsonb,uuid,uuid,text,text)') IS NOT NULL OR to_regprocedure('public.reviewed_final_protected_state_v2(jsonb,uuid,uuid,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'prior judicial review schema drift'; END IF;
 IF md5(rtrim(pg_get_functiondef('published.party_legal_statistics(text)'::regprocedure),chr(10)||chr(13))) IS DISTINCT FROM 'ed0b3d8a539bb760ae257afcdb374b8b' OR md5(rtrim(pg_get_functiondef('published.judicial_directory_page(text,integer,integer)'::regprocedure),chr(10)||chr(13))) IS DISTINCT FROM 'b8b71a144a783589f3dc8b9974af85fd' THEN RAISE EXCEPTION 'prior public RPC definition drift'; END IF;
END $prior_schema$;
CREATE TEMP TABLE _schema_only_prior_acl ON COMMIT DROP AS SELECT oid,proowner,proacl,prosecdef,provolatile,proconfig FROM pg_proc WHERE oid IN ('published.party_legal_statistics(text)'::regprocedure,'published.judicial_directory_page(text,integer,integer)'::regprocedure);
-- Private approval ledger: ordinary intake/service roles cannot create or modify approvals.
CREATE SCHEMA judicial_scope_review_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA judicial_scope_review_private FROM PUBLIC, anon, authenticated, service_role;
CREATE TABLE judicial_scope_review_private.scoped_finality_approvals (
 claim_id uuid PRIMARY KEY, person_id uuid NOT NULL, source_url text NOT NULL,
 reviewed_claim jsonb NOT NULL CHECK(jsonb_typeof(reviewed_claim)='object' AND NOT reviewed_claim ? 'scopedFinalityReview'),
 review_sha256 text NOT NULL CHECK(review_sha256 ~ '^[0-9a-f]{64}$'),
 approved_at timestamptz NOT NULL DEFAULT clock_timestamp(), revoked_at timestamptz
);
ALTER TABLE judicial_scope_review_private.scoped_finality_approvals OWNER TO postgres;
ALTER TABLE judicial_scope_review_private.scoped_finality_approvals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE judicial_scope_review_private.scoped_finality_approvals FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION judicial_scope_review_private.court_date_v1(v text) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT SET search_path TO pg_catalog AS $fn$
DECLARE prefix constant text:='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id='; a text[];
BEGIN
 IF length(v)>1000 OR left(v,length(prefix))<>prefix THEN RETURN NULL; END IF;
 a:=string_to_array(substr(v,length(prefix)+1),'%2C');
 IF cardinality(a)<>6 OR a[1]!~'^[A-Z]{3,5}$' OR a[2]!~'^[0-9]{1,4}$' OR a[3]!~'^(?:[A-Za-z0-9_-]|%[0-9A-F]{2})+$' OR a[4]!~'^[0-9]+$' OR a[5]!~'^[0-9]{8}$' OR a[6]!~'^[0-9]+$' THEN RETURN NULL; END IF;
 RETURN a[5];
END $fn$;
ALTER FUNCTION judicial_scope_review_private.court_date_v1(text) OWNER TO postgres;
REVOKE ALL ON FUNCTION judicial_scope_review_private.court_date_v1(text) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION judicial_scope_review_private.is_approved_v1(j jsonb,cid uuid,pid uuid,src text) RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO pg_catalog AS $fn$
 SELECT EXISTS (SELECT 1 FROM judicial_scope_review_private.scoped_finality_approvals a
 WHERE a.claim_id=cid AND a.person_id=pid AND a.source_url=src AND a.revoked_at IS NULL AND a.reviewed_claim=j-'scopedFinalityReview'
 AND j->'scopedFinalityReview'->'reviewedClaim'=a.reviewed_claim)
$fn$;
ALTER FUNCTION judicial_scope_review_private.is_approved_v1(jsonb,uuid,uuid,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION judicial_scope_review_private.is_approved_v1(jsonb,uuid,uuid,text) FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.reviewed_scoped_final_conviction_v1(j jsonb, cid uuid, pid uuid, src text, confidence text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path TO pg_catalog AS $fn$
DECLARE m jsonb; f jsonb; s jsonb; es jsonb; e jsonb; scope_text text; d text; inst jsonb; result text; url text; ident text;
        seen text[] := ARRAY[]::text[]; urls text[]:=ARRAY[]::text[]; contexts jsonb:='{}'::jsonb;
        guilty boolean := false; unknown_scope boolean := false; primary_referenced boolean:=false;
        whitespace constant text:=chr(9)||chr(10)||chr(11)||chr(12)||chr(13)||' '||chr(12288);
BEGIN
 IF jsonb_typeof(j) IS DISTINCT FROM 'object' OR cid IS NULL OR pid IS NULL OR confidence IS DISTINCT FROM 'A' OR judicial_scope_review_private.court_date_v1(src) IS NULL THEN RETURN false; END IF;
 m:=j->'scopedFinalityReview'; f:=j->'finality'; es:=j->'evidenceSources';
 IF jsonb_typeof(m) IS DISTINCT FROM 'object' OR jsonb_typeof(f) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
 IF (SELECT count(*) FROM jsonb_object_keys(m))<>6 OR m->'version' IS DISTINCT FROM '"scoped-finality-review-v1"'::jsonb OR m->'verificationStatus' IS DISTINCT FROM '"reviewed_exact_scopes"'::jsonb
 OR m->'claimId' IS DISTINCT FROM to_jsonb(cid::text) OR m->'personId' IS DISTINCT FROM to_jsonb(pid::text) OR m->'sourceUrl' IS DISTINCT FROM to_jsonb(src)
 OR m->'reviewedClaim' IS DISTINCT FROM j-'scopedFinalityReview'
 OR j->'recordType' IS DISTINCT FROM '"criminal"'::jsonb OR j->'caseStage' IS DISTINCT FROM '"criminal_judgment"'::jsonb OR j->'legalCasePublicEligible' IS DISTINCT FROM 'true'::jsonb
 OR f->'status' IS DISTINCT FROM '"historical_judgment_verified"'::jsonb OR f->'isFinal' IS DISTINCT FROM 'null'::jsonb
 OR j ?| array['historicalDisposition','judgmentDisposition','historicalJudgmentDisposition','claimId','personId','sourceUrl','confidenceLevel','rawClaimJson'] THEN RETURN false; END IF;
 IF EXISTS (SELECT 1 FROM (VALUES(f->'scope'),(f->'basis'),(j->'caseNumber')) v(x)
 WHERE jsonb_typeof(x) IS DISTINCT FROM 'string' OR length(x#>>'{}')>1000 OR translate(x#>>'{}',whitespace,'')='') THEN RETURN false; END IF;
 IF jsonb_typeof(es) IS DISTINCT FROM 'array' OR jsonb_typeof(j->'scopedOutcomes') IS DISTINCT FROM 'array' THEN RETURN false; END IF;
 IF jsonb_array_length(es) NOT BETWEEN 1 AND 32 OR jsonb_array_length(j->'scopedOutcomes') NOT BETWEEN 2 AND 32 THEN RETURN false; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(es) LOOP
  IF jsonb_typeof(e) IS DISTINCT FROM 'object' OR jsonb_typeof(e->'url') IS DISTINCT FROM 'string' OR e->'tier' IS DISTINCT FROM '"official"'::jsonb OR e->'verificationStatus' IS DISTINCT FROM '"verified_case_source"'::jsonb THEN RETURN false; END IF;
  url:=e->>'url';
  IF length(url)>1000 OR url !~ '^https://(?:[a-z0-9-]+[.])*judicial[.]gov[.]tw/[^[:space:]]+$' OR translate(url,whitespace,'')<>url OR url=ANY(urls) THEN RETURN false; END IF;
  urls:=array_append(urls,url);
 END LOOP;
 d:=j->>'judgmentDate'; inst:=j->'judgmentInstance';
 IF jsonb_typeof(j->'judgmentDate') IS DISTINCT FROM 'string' OR d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' OR d NOT BETWEEN '1900-01-01' AND '2100-12-31'
 OR NOT pg_input_is_valid(d,'date') OR NOT (inst IN ('1'::jsonb,'2'::jsonb,'3'::jsonb) IS TRUE)
 OR judicial_scope_review_private.court_date_v1(src) IS DISTINCT FROM replace(d,'-','') OR NOT src=ANY(urls) THEN RETURN false; END IF;
 FOR s IN SELECT value FROM jsonb_array_elements(j->'scopedOutcomes') LOOP
  IF jsonb_typeof(s) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(s))<>6 OR jsonb_typeof(s->'scope') IS DISTINCT FROM 'string' OR jsonb_typeof(s->'judgmentDate') IS DISTINCT FROM 'string'
  OR jsonb_typeof(s->'sourceUrl') IS DISTINCT FROM 'string' OR jsonb_typeof(s->'result') IS DISTINCT FROM 'string' THEN RETURN false; END IF;
  scope_text:=s->>'scope'; d:=s->>'judgmentDate'; inst:=s->'judgmentInstance'; url:=s->>'sourceUrl'; result:=s->>'result';
  IF length(scope_text)>1000 OR translate(scope_text,whitespace,'')='' OR scope_text=ANY(seen) OR d !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
  OR d NOT BETWEEN '1900-01-01' AND '2100-12-31' OR NOT pg_input_is_valid(d,'date') OR NOT (inst IN ('1'::jsonb,'2'::jsonb,'3'::jsonb) IS TRUE)
  OR NOT url=ANY(urls) OR judicial_scope_review_private.court_date_v1(url) IS DISTINCT FROM replace(d,'-','') THEN RETURN false; END IF;
  ident:=d||'|'||(inst#>>'{}')::numeric::integer::text;
  IF contexts ? url AND contexts->>url IS DISTINCT FROM ident THEN RETURN false; END IF;
  contexts:=contexts||jsonb_build_object(url,ident);
  IF url=src THEN
   IF s->'judgmentDate' IS DISTINCT FROM j->'judgmentDate' OR inst IS DISTINCT FROM j->'judgmentInstance' THEN RETURN false; END IF;
   primary_referenced:=true;
  END IF;
  seen:=array_append(seen,scope_text);
  IF result IN ('guilty_final','acquitted_final') THEN
   IF s->'isFinal' IS DISTINCT FROM 'true'::jsonb THEN RETURN false; END IF;
   IF result='guilty_final' THEN guilty:=true; END IF;
  ELSE
   IF s->'isFinal' IS DISTINCT FROM 'null'::jsonb THEN RETURN false; END IF;
   IF (result IN ('guilty_appellate','acquitted_appellate') AND inst='2'::jsonb) OR (result IN ('guilty_first_instance','acquitted_first_instance') AND inst='1'::jsonb)
   THEN unknown_scope:=true; ELSIF result<>'not_separate_acquittal' THEN RETURN false; END IF;
  END IF;
 END LOOP;
 RETURN guilty AND unknown_scope AND primary_referenced;
END $fn$;
ALTER FUNCTION public.reviewed_scoped_final_conviction_v1(jsonb,uuid,uuid,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reviewed_scoped_final_conviction_v1(jsonb,uuid,uuid,text,text) FROM PUBLIC, anon, authenticated, service_role;
-- Enforce authorizations even when ordinary intake has write access to person_claims.
CREATE FUNCTION judicial_scope_review_private.guard_marker_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $fn$
DECLARE old_marked boolean:=false; new_marked boolean:=false; publicly_visible boolean:=false;
BEGIN
 IF TG_OP='DELETE' THEN
  IF OLD.claim_type='legal_case' THEN
   UPDATE judicial_scope_review_private.scoped_finality_approvals SET revoked_at=clock_timestamp() WHERE claim_id=OLD.id AND revoked_at IS NULL;
  END IF;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' AND OLD.claim_type='legal_case' AND (NEW.claim_type IS DISTINCT FROM 'legal_case' OR jsonb_typeof(NEW.claim_json) IS DISTINCT FROM 'object') THEN
  UPDATE judicial_scope_review_private.scoped_finality_approvals SET revoked_at=clock_timestamp() WHERE claim_id=OLD.id AND revoked_at IS NULL;
  RETURN NEW;
 END IF;
 IF NEW.claim_type IS DISTINCT FROM 'legal_case' OR jsonb_typeof(NEW.claim_json) IS DISTINCT FROM 'object' THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' THEN old_marked:=COALESCE(OLD.claim_type='legal_case' AND jsonb_typeof(OLD.claim_json)='object' AND OLD.claim_json ? 'scopedFinalityReview',false); END IF;
 new_marked:=COALESCE(NEW.claim_json ? 'scopedFinalityReview',false);
 publicly_visible:=COALESCE(NEW.review_status='verified' AND NEW.visibility='public' AND NEW.is_public,false);
 IF NOT publicly_visible THEN
  IF TG_OP='UPDATE' THEN
   UPDATE judicial_scope_review_private.scoped_finality_approvals SET revoked_at=clock_timestamp() WHERE claim_id=OLD.id AND revoked_at IS NULL;
  END IF;
  IF new_marked THEN NEW.claim_json:=NEW.claim_json-'scopedFinalityReview'; END IF;
  RETURN NEW;
 END IF;
 IF TG_OP='UPDATE' AND old_marked AND OLD.id IS DISTINCT FROM NEW.id THEN RAISE EXCEPTION 'marked claim identity change requires renewed review'; END IF;
 IF new_marked THEN
  PERFORM 1 FROM judicial_scope_review_private.scoped_finality_approvals WHERE claim_id=NEW.id FOR SHARE;
  IF NEW.claim_type IS DISTINCT FROM 'legal_case' OR NOT judicial_scope_review_private.is_approved_v1(NEW.claim_json,NEW.id,NEW.person_id,NEW.source_url)
   OR NOT public.reviewed_scoped_final_conviction_v1(NEW.claim_json,NEW.id,NEW.person_id,NEW.source_url,NEW.confidence_level)
   THEN RAISE EXCEPTION 'scoped finality marker lacks exact independent approval'; END IF;
 ELSIF TG_OP='UPDATE' AND old_marked AND EXISTS (SELECT 1 FROM judicial_scope_review_private.scoped_finality_approvals a WHERE a.claim_id=OLD.id AND a.revoked_at IS NULL)
 THEN RAISE EXCEPTION 'scoped finality marker removal requires review revocation or withdrawal';
 ELSIF TG_OP='UPDATE' AND NOT old_marked AND (OLD.id IS DISTINCT FROM NEW.id OR OLD.person_id IS DISTINCT FROM NEW.person_id OR OLD.source_url IS DISTINCT FROM NEW.source_url OR OLD.claim_json IS DISTINCT FROM NEW.claim_json) THEN
  UPDATE judicial_scope_review_private.scoped_finality_approvals SET revoked_at=clock_timestamp() WHERE claim_id=OLD.id AND revoked_at IS NULL; END IF;
 RETURN NEW;
END $fn$;
ALTER FUNCTION judicial_scope_review_private.guard_marker_v1() OWNER TO postgres;
REVOKE ALL ON FUNCTION judicial_scope_review_private.guard_marker_v1() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER zz_scoped_finality_review_guard BEFORE INSERT OR UPDATE OR DELETE ON public.person_claims FOR EACH ROW EXECUTE FUNCTION judicial_scope_review_private.guard_marker_v1();
-- An administrative revocation/replacement may not leave a stale public marker visible.
CREATE FUNCTION judicial_scope_review_private.guard_approval_mutation_v1() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO pg_catalog AS $fn$
DECLARE x uuid;
BEGIN
 FOR x IN SELECT DISTINCT v FROM unnest(ARRAY[OLD.claim_id,CASE WHEN TG_OP='UPDATE' THEN NEW.claim_id ELSE NULL END]) v WHERE v IS NOT NULL LOOP
  IF EXISTS(SELECT 1 FROM public.person_claims p WHERE p.id=x AND jsonb_typeof(p.claim_json)='object' AND p.claim_json ? 'scopedFinalityReview' AND p.claim_type='legal_case' AND p.review_status='verified' AND p.visibility='public' AND p.is_public
     AND NOT judicial_scope_review_private.is_approved_v1(p.claim_json,p.id,p.person_id,p.source_url))
  THEN RAISE EXCEPTION 'approval mutation would leave a stale public scoped marker'; END IF;
 END LOOP;RETURN NULL;
END $fn$;
ALTER FUNCTION judicial_scope_review_private.guard_approval_mutation_v1() OWNER TO postgres;
REVOKE ALL ON FUNCTION judicial_scope_review_private.guard_approval_mutation_v1() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER scoped_finality_approval_mutation_guard AFTER UPDATE OR DELETE ON judicial_scope_review_private.scoped_finality_approvals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION judicial_scope_review_private.guard_approval_mutation_v1();


CREATE FUNCTION public.reviewed_protected_jsonb_eq_normalize_v1(v jsonb, depth integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE STRICT SECURITY INVOKER SET search_path TO pg_catalog AS $norm$
DECLARE r jsonb;
BEGIN
 IF depth<0 OR depth>32 THEN RETURN NULL; END IF;
 IF depth=0 THEN
  IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR pg_column_size(v)>32768 THEN RETURN NULL; END IF;
  IF octet_length(convert_to(v::text,'UTF8'))>32768 THEN RETURN NULL; END IF;
 END IF;
 CASE jsonb_typeof(v)
 WHEN 'number' THEN RETURN to_jsonb(trim_scale((v#>>'{}')::numeric));
 WHEN 'array' THEN
  WITH a AS MATERIALIZED (SELECT n,public.reviewed_protected_jsonb_eq_normalize_v1(x,depth+1) AS result FROM jsonb_array_elements(v) WITH ORDINALITY f(x,n))
  SELECT CASE WHEN bool_or(a.result IS NULL) THEN NULL ELSE COALESCE(jsonb_agg(a.result ORDER BY a.n),'[]'::jsonb) END
    INTO r FROM a;
  RETURN r;
 WHEN 'object' THEN
  WITH a AS MATERIALIZED (SELECT k,public.reviewed_protected_jsonb_eq_normalize_v1(x,depth+1) AS result FROM jsonb_each(v) f(k,x))
  SELECT CASE WHEN bool_or(a.result IS NULL) THEN NULL ELSE COALESCE(jsonb_object_agg(a.k,a.result),'{}'::jsonb) END
    INTO r FROM a;
  RETURN r;
 ELSE RETURN v;
 END CASE;
END $norm$;
ALTER FUNCTION public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer) TO supabase_admin;
CREATE OR REPLACE FUNCTION public.reviewed_final_protected_state_v2(j jsonb,c uuid,p uuid,u text,t text) RETURNS smallint
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path TO ''
AS $protected$
 SELECT CASE WHEN c='7565c959-a260-5481-9f3f-d8e855c56f94'::uuid AND p='4c9ec7d4-a77a-4db4-8df1-1d4db35143a1'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='8be4057cf5e57261caf812e254c0173391de2964ec0b43740bbe93a1cbcc28bf' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='f3e3f0853b4ea5377ed9f03f46ca504b7443b145d83496b5328a90e1f78c0f6e' THEN 0
 WHEN c='7565c959-a260-5481-9f3f-d8e855c56f94'::uuid OR u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1' OR EXISTS(SELECT 1 FROM (VALUES ('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHV%2C112%2C%E9%81%B8%E4%B8%8A%2C23%2C20240306%2C1'),('臺灣高等法院臺中分院112年度選上字第23號'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDV%2C111%2C%E9%81%B8%2C5%2C20230531%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDV%2C111%2C%E9%81%B8%2C7%2C20230531%2C1')) refs(ref) WHERE u=refs.ref OR pg_catalog.jsonb_path_exists(j,'$.** ? (@ == $known)'::pg_catalog.jsonpath,pg_catalog.jsonb_build_object('known',refs.ref))) THEN -2
 WHEN c='28750fb9-8283-58e9-98a6-0125b942c11c'::uuid AND p='4c9ec7d4-a77a-4db4-8df1-1d4db35143a1'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='a4430268d7e6eb5347f304742d75eb515c8c43980ba90db94ffca2a8b51587ea' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='1ae03a74cf432ec1a2f9bde1ce9be488faf7ed332e75a24505c6fcdf28800f9d' THEN 1
 WHEN c='8e3de266-2bcf-5f12-9173-3ead1c78583e'::uuid AND p='b2ddaabe-5904-455a-9c9d-d1a43d4443a8'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='eb20539fb593510cf1c688bbbb8eaab92fc5c14d226b6e210261309442bc47d3' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='1fceba7d9b7d2aa479d368d10ff17de81b75cbb28f71e4a7367ffb3d35471361' THEN 1
 WHEN c='4800b4d2-cf80-5d24-8603-5b692171b1a7'::uuid AND p='e6b60835-41a6-4ee8-a405-4f26a0214224'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='783b45adeec43ee33248e36d108077e42389e4c9f859cd87e416b36cee396722' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='c5f4d73909f41ed3c7e7ed99d9c6b5b7d11bfd4b68091c77b8ddd5aef3ed93a4' THEN 1
 WHEN c='b02ae8c8-70e0-5fde-8e99-eaa6650df479'::uuid AND p='e32f3855-8ea0-4eb1-b0a5-145f71cb71d3'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='9f9f05ec8d5c02f71a47004d29eb36cb93160510fa7c1d1175179b0edb572213' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='c653f3d29afcdc481458d51b6ff9b99528c5706e55e5b60c7d9e57fa6476298f' THEN 1
 WHEN c IN ('28750fb9-8283-58e9-98a6-0125b942c11c'::uuid,'8e3de266-2bcf-5f12-9173-3ead1c78583e'::uuid,'4800b4d2-cf80-5d24-8603-5b692171b1a7'::uuid,'b02ae8c8-70e0-5fde-8e99-eaa6650df479'::uuid) OR u IN ('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1','https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1','https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1') OR EXISTS(SELECT 1 FROM (VALUES ('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C113%2C%E5%8F%B0%E4%B8%8A%2C2190%2C20241107%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TCHM%2C112%2C%E9%81%B8%E4%B8%8A%E8%A8%B4%2C2884%2C20240222%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=MLDM%2C111%2C%E9%81%B8%E8%A8%B4%2C6%2C20230906%2C2'),('最高法院113年度台上字第2190號'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C114%2C%E5%8F%B0%E4%B8%8A%2C1309%2C20260916%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TNHM%2C111%2C%E4%B8%8A%E8%A8%B4%2C1084%2C20241213%2C1'),('最高法院114年度台上字第1309號'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=CYDM%2C109%2C%E8%A8%B4%2C247%2C20220613%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C112%2C%E5%8F%B0%E4%B8%8A%2C5328%2C20240110%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=KSHM%2C112%2C%E4%B8%8A%E8%A8%B4%2C365%2C20231012%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=PTDM%2C111%2C%E9%87%8D%E8%A8%B4%2C7%2C20230407%2C6'),('最高法院112年度台上字第5328號')) refs(ref) WHERE u=refs.ref OR pg_catalog.jsonb_path_exists(j,'$.** ? (@ == $known)'::pg_catalog.jsonpath,pg_catalog.jsonb_build_object('known',refs.ref))) OR j#>>'{historicalDisposition,courtAction}'='defendant_appeal_dismissed_procedural' OR COALESCE(j->'scopedOutcomes' @> '[{"courtAction":"defendant_appeal_dismissed_procedural"}]'::jsonb,false) THEN -1
 WHEN c='8e165e14-68e5-5ced-af11-9d62ac2fbc65'::uuid AND p='80a2613b-cc0c-46d1-93ff-f3995d304848'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='9d1e5ac6c5839e0d5d9a3fd8d3a6f7e47e6c5af9f38fd975ecf1268200b22f0a' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='c57c90e08b74e48e6497f997839f14e22bdfc2bb66ab6fe7eac537bb7aa9ddbd' THEN 2 WHEN c='3c3ba0d1-cc2c-5660-b98a-a449ead85ba8'::uuid AND p='af17c5df-152f-4b98-b94b-a06538a42eb3'::uuid AND u='https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(t,'UTF8')),'hex')='73a031cdd92d2c228c07d8fbe2d0694746d74aeb793ea8aa435c18f0170ec19c' AND pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(public.reviewed_protected_jsonb_eq_normalize_v1(j)::text,'UTF8')),'hex')='8bcbcc10513d6a5f944a964ea9f08e812fc1a12fc68a7c98211f7fd9635d9f24' THEN 1
 WHEN c IN ('8e165e14-68e5-5ced-af11-9d62ac2fbc65'::uuid,'3c3ba0d1-cc2c-5660-b98a-a449ead85ba8'::uuid) OR u IN ('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1','https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C6','https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C7','https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C5','https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C8')
 OR EXISTS(SELECT 1 FROM (VALUES ('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPSM%2C115%2C%E5%8F%B0%E4%B8%8A%2C1904%2C20260708%2C1'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C6'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C7'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPHM%2C110%2C%E9%87%91%E4%B8%8A%E9%87%8D%E8%A8%B4%2C61%2C20251231%2C5'),('https://judgment.judicial.gov.tw/FJUD/data.aspx?ty=JD&id=TPDM%2C107%2C%E9%87%91%E9%87%8D%E8%A8%B4%2C12%2C20211027%2C8'),('最高法院115年度台上字第1904號'),('臺灣高等法院110年度金上重訴字第61號'),('臺灣臺北地方法院107年度金重訴字第12號')) refs(ref) WHERE u=refs.ref OR pg_catalog.jsonb_path_exists(j,'$.** ? (@ == $known)'::pg_catalog.jsonpath,pg_catalog.jsonb_build_object('known',refs.ref)))
 OR j ? 'historicalMixedDisposition'
 OR (j->>'caseStage'='criminal_judgment_final' AND COALESCE(j->'scopedOutcomes' @> '[{"result":"guilty_final"}]'::jsonb,false) AND
    (COALESCE(j->'scopedOutcomes' @> '[{"result":"acquitted_final"}]'::jsonb,false) OR COALESCE(j->'scopedOutcomes' @> '[{"result":"non_separate_acquittal_final"}]'::jsonb,false))) THEN -1
 ELSE 0 END::smallint;
$protected$;
ALTER FUNCTION public.reviewed_final_protected_state_v2(jsonb,uuid,uuid,text,text) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.reviewed_final_protected_state_v2(jsonb,uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.reviewed_final_protected_state_v2(jsonb,uuid,uuid,text,text) TO supabase_admin;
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
            claim.claim_json->>'caseStage' AS case_stage,
            public.reviewed_final_protected_state_v2(claim.claim_json,claim.id,claim.person_id,claim.source_url,claim.claim_value) AS final_mixed_state,
            claim.claim_json ? 'scopedFinalityReview' AS has_scoped_marker,
            (public.reviewed_scoped_final_conviction_v1(claim.claim_json,claim.id,claim.person_id,claim.source_url,claim.confidence_level) AND judicial_scope_review_private.is_approved_v1(claim.claim_json,claim.id,claim.person_id,claim.source_url)) AS reviewed_final_scope,
            (claim.claim_json#>>'{finality,status}' = 'historical_judgment_verified'
             AND claim.claim_json#>'{finality,isFinal}' = 'null'::jsonb) AS historical_finality_unknown
        FROM public.person_claims claim
        WHERE claim.claim_type = 'legal_case'
          AND pg_catalog.jsonb_typeof(claim.claim_json)='object'
          AND claim.review_status = 'verified'
          AND claim.visibility = 'public'
          AND claim.is_public
          AND public.reviewed_final_protected_state_v2(claim.claim_json,claim.id,claim.person_id,claim.source_url,claim.claim_value)<>-2
          AND (claim.claim_json->>'recordType' = 'criminal' OR public.reviewed_final_protected_state_v2(claim.claim_json,claim.id,claim.person_id,claim.source_url,claim.claim_value)<>0)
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
            record.case_stage,
            record.historical_finality_unknown,
            record.has_scoped_marker, (record.reviewed_final_scope IS TRUE AND owner.person_id IS NOT DISTINCT FROM record.person_id) AS reviewed_final_scope,
            CASE WHEN record.final_mixed_state IN (1,2) AND owner.person_id IS DISTINCT FROM record.person_id THEN -1 ELSE record.final_mixed_state END AS final_mixed_state
        FROM raw_criminal_records record
        JOIN record_owners owner USING (claim_id)
        JOIN party_people person ON person.person_id = owner.person_id
    ),
    classified_records AS (
        SELECT
            record.claim_id,
            record.person_id,
            CASE
                WHEN record.final_mixed_state=-1 THEN 'other'
                WHEN record.final_mixed_state=1 THEN 'final_conviction'
                WHEN record.final_mixed_state=2 THEN 'acquittal'
                WHEN record.reviewed_final_scope IS TRUE THEN 'final_conviction'
                WHEN record.has_scoped_marker IS TRUE THEN 'other'
                WHEN record.historical_finality_unknown IS TRUE THEN 'other'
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
CREATE OR REPLACE FUNCTION published.judicial_directory_page(p_query text DEFAULT ''::text, p_page integer DEFAULT 1, p_page_size integer DEFAULT 24)
 RETURNS TABLE(claim_id uuid, person_id uuid, person_name text, source_url text, case_number text, judgment_date text, case_stage text, observed_at timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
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
          AND pg_catalog.jsonb_typeof(c.claim_json)='object'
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
            CASE WHEN public.reviewed_final_protected_state_v2(v.claim_json,v.claim_id,v.person_id,v.source_url,v.claim_value)=-2 THEN NULL
                 WHEN public.reviewed_final_protected_state_v2(v.claim_json,v.claim_id,v.person_id,v.source_url,v.claim_value)=-1 THEN 'criminal_judgment'
                 WHEN pg_catalog.jsonb_typeof(v.claim_json->'caseStage')='string'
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
DO $final_schema$ BEGIN
 IF (SELECT count(*) FROM _schema_only_prior_acl)<>2 OR EXISTS(SELECT 1 FROM _schema_only_prior_acl a LEFT JOIN pg_proc p USING(oid) WHERE p.oid IS NULL OR (a.proowner,a.proacl,a.prosecdef,a.provolatile,a.proconfig) IS DISTINCT FROM (p.proowner,p.proacl,p.prosecdef,p.provolatile,p.proconfig)) THEN RAISE EXCEPTION 'RPC ownership/security metadata drift'; END IF;
 IF (SELECT count(*) FROM judicial_scope_review_private.scoped_finality_approvals)<>0 OR has_function_privilege('anon','public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer)','EXECUTE') OR has_function_privilege('authenticated','public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer)','EXECUTE') OR has_function_privilege('service_role','public.reviewed_protected_jsonb_eq_normalize_v1(jsonb,integer)','EXECUTE') THEN RAISE EXCEPTION 'schema only unexpected private state/access'; END IF;
END $final_schema$;
COMMIT;
