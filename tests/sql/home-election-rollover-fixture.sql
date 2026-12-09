-- Empty disposable PostgreSQL database only. No project data or credentials.
CREATE SCHEMA published;
CREATE ROLE pow_read_only_fixture;
CREATE TABLE public.regions (id text PRIMARY KEY, name text, slug text, is_public boolean);
CREATE TABLE public.races (id text PRIMARY KEY, election_id text, region_id text, race_type text,
  title text, voting_date date, status text, source_name text, source_url text, is_public boolean);
CREATE TABLE public.elections (id text PRIMARY KEY, name text, election_type text, is_public boolean);
CREATE TABLE public.race_canonical_map (race_id text, canonical_race_id text);
CREATE TABLE public.election_canonical_map (election_id text, canonical_election_id text);
CREATE TABLE public.candidates (id text, source_name text, source_url text);
CREATE TABLE public.public_person_primary_photos (person_id text, photo_url text, thumbnail_url text, attribution text, license_type text);
CREATE FUNCTION public.canonical_party_name(text) RETURNS text LANGUAGE sql IMMUTABLE AS 'SELECT $1';
CREATE TABLE published.regions (region_id text, name text, slug text, region_type text, parent_region_id text,
  official_code text, map_code text, display_order integer);
CREATE TABLE published.home_ticker (election_id text, election_name text, voting_date date, election_type text, status text);
CREATE TABLE published.home_region_summary (region_id text, region_name text, region_slug text, region_type text,
  next_election_id text, next_election_name text, next_voting_date date, upcoming_race_count integer);
CREATE TABLE published.candidate_facts (candidate_id text, person_id text, person_name text, person_party text,
  person_position text, race_id text, race_title text, election_id text, election_name text, region_id text,
  region_name text, party text, candidate_no int, registration_status text, vote_count int, vote_rate numeric,
  is_elected boolean, is_incumbent boolean, election_year int, candidacy_status text, election_result text,
  status_updated_at timestamptz, candidate_updated_at timestamptz);
CREATE TABLE published.people_directory (person_id text, current_office_label text, gender text,
  party text, list_status text, list_role text, district text);
CREATE TABLE published.person_demographics (person_id text, birth_date date);
CREATE TABLE published.current_legislator_party_summary (party_name text, legislator_count int);
CREATE TABLE published.release_state (state_key text, release_id text, published_at timestamptz);
INSERT INTO public.regions VALUES ('national', '臺灣', 'taiwan', true), ('county', '臺北市', 'taipei-city', true);
INSERT INTO published.regions VALUES ('county', '臺北市', 'taipei-city', 'municipality', null, null, null, 1);
INSERT INTO public.elections VALUES ('stale', 'Old referendum', 'referendum', true), ('future', 'New referendum', 'referendum', true),
  ('regional', 'District by-election', 'by_election', true), ('localpast', 'Old local election', 'local', true),
  ('localnext', 'Next local election', 'local', true), ('local-ref', 'County referendum', 'referendum', true);
INSERT INTO public.election_canonical_map SELECT id, id FROM public.elections;
INSERT INTO published.home_ticker
SELECT id, name, (now() AT TIME ZONE 'Asia/Taipei')::date +
  CASE id WHEN 'stale' THEN -1 WHEN 'regional' THEN 1 WHEN 'local-ref' THEN 1 ELSE 2 END, election_type, 'announced'
FROM public.elections WHERE id IN ('stale', 'regional', 'future', 'local-ref');
INSERT INTO public.races
SELECT 'stale-' || n, 'stale', 'national', 'referendum', 'Old referendum', (now() AT TIME ZONE 'Asia/Taipei')::date - 1,
  'announced', null, null, true FROM generate_series(1, 26) n;
INSERT INTO public.races VALUES
  ('new', 'future', 'national', 'referendum', 'New referendum', (now() AT TIME ZONE 'Asia/Taipei')::date + 2, 'announced', null, null, true),
  ('wrong-scope', 'regional', 'national', 'legislative_district', 'District by-election', (now() AT TIME ZONE 'Asia/Taipei')::date + 1, 'announced', null, null, true),
  ('old-local', 'localpast', 'county', 'municipality_mayor', 'Old local election', (now() AT TIME ZONE 'Asia/Taipei')::date - 1, 'announced', null, null, true),
  ('new-local', 'localnext', 'county', 'municipality_mayor', 'Next local election', (now() AT TIME ZONE 'Asia/Taipei')::date + 3, 'announced', null, null, true),
  ('county-referendum', 'local-ref', 'county', 'referendum', 'County referendum', (now() AT TIME ZONE 'Asia/Taipei')::date + 1, 'announced', null, null, true);
INSERT INTO public.race_canonical_map SELECT id, id FROM public.races;
