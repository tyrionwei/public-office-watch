-- PG17 integration fixture: run in a fresh throwaway database only.
\set ON_ERROR_STOP on
DO $$ BEGIN
  IF pg_catalog.to_regnamespace('published') IS NOT NULL OR pg_catalog.to_regclass('public.races') IS NOT NULL THEN
    RAISE EXCEPTION 'Use a new isolated database for the election-scope fixture';
  END IF;
END $$;
CREATE SCHEMA published;
CREATE TABLE public.regions(id text primary key,name text,slug text,is_public bool);
CREATE TABLE public.elections(id text primary key,name text,election_type text,is_public bool,status text,voting_date date);
CREATE TABLE public.races(id text primary key,election_id text,region_id text,race_type text,title text,voting_date date,status text,is_public bool,source_name text,source_url text);
CREATE TABLE public.referendum_questions(race_id text PRIMARY KEY,referendum_type text,result_status text,is_public bool);
CREATE VIEW public.race_canonical_map AS SELECT id AS race_id, id AS canonical_race_id FROM public.races;
CREATE VIEW public.election_canonical_map AS SELECT id AS election_id, id AS canonical_election_id FROM public.elections;
CREATE TABLE public.candidates(id text,source_name text,source_url text);
CREATE TABLE public.public_person_primary_photos(person_id text,photo_url text,thumbnail_url text,attribution text,license_type text);
CREATE FUNCTION public.canonical_party_name(text) RETURNS text LANGUAGE sql IMMUTABLE AS 'SELECT $1';
CREATE TABLE published.regions(region_id text,name text,slug text,region_type text,parent_region_id text,official_code text,map_code text,display_order integer);
CREATE TABLE published.home_region_summary(region_id text,region_name text,region_slug text,region_type text,next_election_id text,next_election_name text,next_voting_date date,upcoming_race_count int);
CREATE TABLE published.candidate_facts(candidate_id text,person_id text,person_name text,person_party text,person_position text,race_id text,race_title text,election_id text,election_name text,region_id text,region_name text,party text,candidate_no int,registration_status text,vote_count bigint,vote_rate numeric,is_elected bool,is_incumbent bool,election_year int,candidacy_status text,election_result text,status_updated_at timestamptz,candidate_updated_at timestamptz);
CREATE TABLE published.people_directory(person_id text,current_office_label text,gender text,party text,list_status text,list_role text,district text);
CREATE TABLE published.person_demographics(person_id text,birth_date date);
CREATE TABLE published.current_legislator_party_summary(party_name text,legislator_count int);
CREATE TABLE published.release_state(state_key text,release_id text,published_at timestamptz);
CREATE VIEW published.elections AS
  SELECT id AS election_id,name,election_type,voting_date,status FROM public.elections WHERE is_public;
CREATE VIEW published.home_ticker AS
  SELECT id AS election_id,name AS election_name,voting_date,election_type,status
  FROM public.elections WHERE is_public AND status IN ('announced','upcoming','active');

INSERT INTO public.regions VALUES ('TW','全國','taiwan',true),('TPE','臺北市','taipei-city',true),('TNN','臺南市','tainan-city',true);
INSERT INTO published.regions(region_id,name,slug,region_type,display_order)
  SELECT id,name,slug,CASE WHEN id='TW' THEN 'country' ELSE 'city' END,1 FROM public.regions;
INSERT INTO published.release_state VALUES ('current','fixture',now());

-- A future nationwide question modeled on the actual #22 seed has a NULL region.
-- Several earlier false positives test that the scope isn't inferred from a missing region or country label.
WITH cases(id,region_id,scope,race_status,election_status,question_status,question_public,shift) AS (
  VALUES
    ('local-ref','TPE','local','announced','announced','pending',true,10),
    ('other-local-ref','TNN','local','announced','announced','pending',true,11),
    ('cancelled-question',NULL,'national','announced','announced','cancelled',true,1),
    ('cancelled-race',NULL,'national','cancelled','announced','pending',true,2),
    ('cancelled-election',NULL,'national','announced','cancelled','pending',true,3),
    ('private-question',NULL,'national','announced','announced','pending',false,4),
    ('local-null',NULL,'local','announced','announced','pending',true,5),
    ('local-wrong-country','TW','local','announced','announced','pending',true,6),
    ('cancelled-local','TPE','local','announced','announced','cancelled',true,7),
    ('national-ref',NULL,'national','announced','announced','pending',true,20)
), new_elections AS (
  INSERT INTO public.elections
  SELECT id||'-event',id,'referendum',true,election_status,(now() AT TIME ZONE 'Asia/Taipei')::date + shift FROM cases
  RETURNING id
), new_races AS (
  INSERT INTO public.races
  SELECT cases.id,new_elections.id,region_id,'referendum',cases.id,(now() AT TIME ZONE 'Asia/Taipei')::date + shift,race_status,true,NULL,NULL
  FROM cases JOIN new_elections ON new_elections.id = cases.id||'-event'
  RETURNING id
)
INSERT INTO public.referendum_questions
SELECT new_races.id,cases.scope,cases.question_status,cases.question_public FROM new_races JOIN cases USING(id);
INSERT INTO public.elections VALUES ('old','Past local election','local',true,'announced',DATE '2024-01-01');
INSERT INTO public.races
SELECT 'old-'||n,'old','TPE','municipality_mayor','Old mayor '||n,DATE '2024-01-01','announced',true,NULL,NULL
FROM pg_catalog.generate_series(1,26) AS s(n);

\ir ../../../supabase/migrations/20261208114623_expire_home_election_promotions.sql

DO $$
DECLARE actual jsonb;
BEGIN
  SELECT payload INTO actual FROM published.home_page_for();
  IF actual->'general_election_row' IS DISTINCT FROM 'null'::jsonb THEN
    RAISE EXCEPTION 'Absent dated presidential election must yield JSON null: %', actual;
  END IF;
  IF actual->'ticker_rows'->0->>'election_id' IS DISTINCT FROM 'national-ref-event'
     OR jsonb_array_length(actual->'race_rows') IS DISTINCT FROM 1
     OR actual->'race_rows'->0->>'race_id' IS DISTINCT FROM 'national-ref'
     OR actual->'race_rows'->0->>'region_slug' IS DISTINCT FROM 'taiwan'
     OR actual->'race_rows'->0->>'region_name' IS DISTINCT FROM '全國'
     OR actual->'race_rows'->0->>'region_id' IS NOT NULL THEN
    RAISE EXCEPTION 'National ticker/scope mismatch: %', actual;
  END IF;
  SELECT payload INTO actual FROM published.home_page_for('taipei-city');
  IF jsonb_array_length(actual->'race_rows') IS DISTINCT FROM 1
     OR actual->'race_rows'->0->>'race_id' IS DISTINCT FROM 'local-ref' THEN
    RAISE EXCEPTION 'Local homepage scope mismatch: %', actual;
  END IF;
  SELECT payload INTO actual FROM published.region_page_for('taipei-city');
  IF jsonb_array_length(actual->'race_rows') IS DISTINCT FROM 1
     OR actual->'race_rows'->0->>'race_id' IS DISTINCT FROM 'local-ref' THEN
    RAISE EXCEPTION 'Date/scope must be applied before regional 25-row limit: %', actual;
  END IF;
  SELECT payload INTO actual FROM published.region_page_for('tainan-city');
  IF jsonb_array_length(actual->'race_rows') IS DISTINCT FROM 1
     OR actual->'race_rows'->0->>'race_id' IS DISTINCT FROM 'other-local-ref' THEN
    RAISE EXCEPTION 'Out-of-county or cancelled local referendum leaked: %', actual;
  END IF;
  RAISE NOTICE 'National ticker and race scope, cancellation, regional pre-limit date and city isolation verified';
END $$;

-- Office category breaks ties only within the same polling day. Reverse title
-- order to ensure a date/title-only JSON aggregation also fails this check.
INSERT INTO public.elections
SELECT 'future-local','Future local election','local',true,'announced',voting_date + 1
FROM public.races WHERE id='local-ref';
INSERT INTO public.races
SELECT 'later-council-'||n,'future-local','TPE','city_councilor','Later council '||n,voting_date,'announced',true,NULL,NULL
FROM pg_catalog.generate_series(1,25) AS s(n)
CROSS JOIN public.elections WHERE id='future-local';
INSERT INTO public.races
SELECT offices.id,'future-local','TPE',offices.race_type,offices.title,race.voting_date,'announced',true,NULL,NULL
FROM public.races race CROSS JOIN (VALUES
  ('same-day-mayor','municipality_mayor','ZZZ mayor'),
  ('same-day-council','city_councilor','YYY council')
) AS offices(id,race_type,title)
WHERE race.id='local-ref';

DO $$
DECLARE actual jsonb;
BEGIN
  SELECT payload INTO actual FROM published.region_page_for('taipei-city');
  IF jsonb_array_length(actual->'race_rows') IS DISTINCT FROM 25
     OR actual->'race_rows'->0->>'race_id' IS DISTINCT FROM 'same-day-mayor'
     OR actual->'race_rows'->1->>'race_id' IS DISTINCT FROM 'same-day-council'
     OR actual->'race_rows'->2->>'race_id' IS DISTINCT FROM 'local-ref'
     OR (actual->'race_rows'->0) ? 'office_priority' THEN
    RAISE EXCEPTION 'Date must win the 25-row cap; office priority must break same-day ties without changing the payload: %', actual;
  END IF;
  RAISE NOTICE 'Earlier referendum survived 25 later council races; same-day mayor/council/referendum priority and payload verified';
END $$;

-- An election-level date is usable even without an official published race row.
INSERT INTO public.elections
SELECT e.id,e.name,e.type,e.public,e.status,(now() AT TIME ZONE 'Asia/Taipei')::date + e.delta
FROM (VALUES
  ('presidential-cancelled','Cancelled presidential election','presidential',true,'cancelled',1),
  ('presidential-private','Private presidential election','presidential',false,'announced',2),
  ('presidential-past','Past presidential election','presidential',true,'announced',-1),
  ('presidential-draft','Draft presidential election','presidential',true,'draft',3),
  ('legislative-sooner','Sooner legislative election','legislative',true,'announced',4),
  ('presidential-no-race','Public presidential election','president',true,'announced',30),
  ('presidential-later','Later public presidential election','presidential',true,'upcoming',60)
) AS e(id,name,type,public,status,delta);
INSERT INTO public.elections VALUES
  ('presidential-undated','Undated presidential election','presidential',true,'announced',NULL),
  ('presidential-infinite','Out-of-range presidential election','presidential',true,'announced','infinity'::date);

DO $$
DECLARE actual jsonb;
DECLARE expected jsonb;
BEGIN
  expected := jsonb_build_object(
    'election_id','presidential-no-race',
    'election_name','Public presidential election',
    'election_type','president',
    'status','announced',
    'voting_date',(now() AT TIME ZONE 'Asia/Taipei')::date + 30
  );
  SELECT payload INTO actual FROM published.home_page_for();
  IF actual->'general_election_row' IS DISTINCT FROM expected
     OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(actual->'race_rows') entries(entry) WHERE entry->>'race_id' = 'national-ref')
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(actual->'race_rows') entries(entry) WHERE entry->>'election_id' = 'presidential-no-race')
     OR (SELECT payload->'general_election_row' FROM published.home_page_for('taipei-city')) IS DISTINCT FROM expected THEN
    RAISE EXCEPTION 'Home must carry the first valid public presidential announcement independently of race rows: %', actual;
  END IF;
  RAISE NOTICE 'Dated presidential election with no race returned nationally and regionally; cancelled/private/expired/draft/undated rows ignored';
END $$;
