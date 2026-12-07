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

NOTIFY pgrst, 'reload schema';

COMMIT;
