
BEGIN;
-- An official registration record has a stable external ID. An already-reviewed
-- candidate has a different stable external ID. Keep both: a reviewed binding is
-- the only additional way a published candidate may replace the fallback row.
CREATE TABLE public.registration_candidate_bindings (
  registration_name_id uuid PRIMARY KEY REFERENCES public.registration_name_roster(id) ON DELETE RESTRICT,
  candidate_id uuid NOT NULL UNIQUE REFERENCES public.candidates(id) ON DELETE RESTRICT,
  person_id uuid NOT NULL REFERENCES public.people(id) ON DELETE RESTRICT,
  race_id uuid NOT NULL REFERENCES public.races(id) ON DELETE RESTRICT,
  reviewed_candidate_external_id text NOT NULL CHECK (length(reviewed_candidate_external_id)>0),
  reviewed_registration_external_id text NOT NULL CHECK (length(reviewed_registration_external_id)>0),
  candidate_no text NOT NULL CHECK (candidate_no ~ '^[1-9][0-9]{0,19}$'),
  vote_count integer NOT NULL CHECK (vote_count >= 0),
  roster_source_hash text NOT NULL CHECK (roster_source_hash ~ '^[a-f0-9]{64}$'),
  official_vote_source text NOT NULL CHECK (official_vote_source ~ '^https://vote[.]cec[.]gov[.]tw/2026-local/'),
  reviewed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.registration_candidate_bindings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.registration_candidate_bindings FROM PUBLIC,anon,authenticated;
CREATE VIEW public.registration_candidate_bindings_current WITH (security_barrier=true) AS
 SELECT b.registration_name_id,b.candidate_id
 FROM public.registration_candidate_bindings b
 JOIN public.registration_name_roster n ON n.id=b.registration_name_id AND n.race_id=b.race_id
 JOIN public.candidates c ON c.id=b.candidate_id AND c.race_id=b.race_id
 JOIN public.people p ON p.id=b.person_id AND p.id=c.person_id AND p.is_public
 JOIN public.person_canonical_map m ON m.person_id=p.id AND m.canonical_person_id=p.id
 WHERE n.is_public AND n.registration_status='qualified'
   AND n.source_hash=b.roster_source_hash
   AND c.external_id=b.reviewed_candidate_external_id
   AND n.candidate_external_id=b.reviewed_registration_external_id
   AND NOT EXISTS (SELECT 1 FROM public.active_identity_research_holds h WHERE h.canonical_person_id=p.id OR h.person_id=p.id)
   AND c.is_public AND c.candidacy_status='qualified' AND c.election_result='elected' AND c.is_elected IS TRUE
   AND c.candidate_no=b.candidate_no AND c.vote_count=b.vote_count
   AND c.source_url=b.official_vote_source
   AND pg_catalog.btrim(p.name)=pg_catalog.btrim(n.display_name)
   AND public.canonical_party_name(c.party) IS NOT DISTINCT FROM public.canonical_party_name(n.party);
REVOKE ALL ON TABLE public.registration_candidate_bindings_current FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.check_registration_candidate_binding() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM public.registration_candidate_bindings_current v
   WHERE v.registration_name_id=NEW.registration_name_id AND v.candidate_id=NEW.candidate_id) THEN
   RAISE EXCEPTION 'Registration candidate binding does not match reviewed published identity, race, official ballot and vote';
 END IF;
 RETURN NEW;
END;
$fn$;
REVOKE ALL ON FUNCTION public.check_registration_candidate_binding() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER check_registration_candidate_binding
 AFTER INSERT OR UPDATE ON public.registration_candidate_bindings
 DEFERRABLE INITIALLY IMMEDIATE FOR EACH ROW EXECUTE FUNCTION public.check_registration_candidate_binding();
-- Fail if deployed source functions no longer match the reviewed predicate.
DO $migration$
DECLARE
 routine regprocedure;
 definition text;
 metadata_before jsonb;
 metadata_after jsonb;
 expected_hash text;
 needle text := 'WHERE c.external_id = n.candidate_external_id';
 replacement text := 'WHERE c.race_id = n.race_id AND ((c.external_id = n.candidate_external_id AND NOT EXISTS (SELECT 1 FROM public.registration_candidate_bindings historical WHERE historical.registration_name_id = n.id)) OR EXISTS (SELECT 1 FROM public.registration_candidate_bindings_current b WHERE b.registration_name_id = n.id AND b.candidate_id = c.id))';
BEGIN
 FOREACH routine IN ARRAY ARRAY['published.registration_names_for(uuid[])'::regprocedure,
                               'published.registration_name_ballots_for(uuid[])'::regprocedure] LOOP
  definition:=pg_catalog.pg_get_functiondef(routine);
  expected_hash:=CASE routine
    WHEN 'published.registration_names_for(uuid[])'::regprocedure THEN '782ec7647dd3f803d7eae0044ec11cc9'
    WHEN 'published.registration_name_ballots_for(uuid[])'::regprocedure THEN 'ccedd5046ab33ab9f0b53f747347b9bf'
  END;
  IF pg_catalog.md5(definition) IS DISTINCT FROM expected_hash THEN
    RAISE EXCEPTION 'Registration fallback function drift: %', routine;
  END IF;
  SELECT jsonb_build_array(proowner,prosecdef,proconfig,proacl) INTO metadata_before
    FROM pg_catalog.pg_proc WHERE oid=routine;
  IF (length(definition)-length(replace(definition,needle,'')))/length(needle)<>1 THEN
   RAISE EXCEPTION 'Unexpected registration fallback function definition: %', routine;
  END IF;
  EXECUTE replace(definition,needle,replacement);
  SELECT jsonb_build_array(proowner,prosecdef,proconfig,proacl) INTO metadata_after
    FROM pg_catalog.pg_proc WHERE oid=routine;
  IF metadata_before IS DISTINCT FROM metadata_after THEN
    RAISE EXCEPTION 'Registration fallback routine security metadata changed: %', routine;
  END IF;
 END LOOP;
END;
$migration$;
NOTIFY pgrst,'reload schema';
COMMIT;
