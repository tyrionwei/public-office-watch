-- Run separately on the reviewed production snapshot, with release approval.
-- Does not delete races, change candidate rows or promote published data.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TEMP TABLE _reviewed_race_aliases (
  seed uuid PRIMARY KEY, target uuid NOT NULL UNIQUE, official_title text NOT NULL, cec_url text NOT NULL
) ON COMMIT DROP;
INSERT INTO _reviewed_race_aliases VALUES
 ('1c6564c7-cef2-49ce-8594-e54014cb6084', '41bdb8ee-0dc9-4d01-a081-bef1d164630b',
  '新竹市第7選舉區山地原住民議員選舉', 'https://vote.cec.gov.tw/2026-local/zh-TW/T3/10018070000000000.html'),
 ('50eaec58-4a8b-48b8-9f9e-83137e41c067', 'd1e169bc-fd46-4869-8f8d-3ef3360ae2f0',
  '彰化縣第10選舉區山地原住民議員選舉', 'https://vote.cec.gov.tw/2026-local/zh-TW/T3/10007100000000000.html');

DO $verify$
BEGIN
  PERFORM id FROM public.races
   WHERE id IN (SELECT seed FROM _reviewed_race_aliases UNION SELECT target FROM _reviewed_race_aliases)
   ORDER BY id FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM _reviewed_race_aliases r
    LEFT JOIN public.races a ON a.id = r.seed
    LEFT JOIN public.races b ON b.id = r.target
    WHERE a.id IS NULL OR b.id IS NULL
      OR a.is_public IS DISTINCT FROM true OR b.is_public IS DISTINCT FROM true
      OR a.voting_date IS DISTINCT FROM DATE '2026-11-28' OR b.voting_date IS DISTINCT FROM DATE '2026-11-28'
      OR a.region_id IS NULL OR a.region_id IS DISTINCT FROM b.region_id
      OR a.title IS DISTINCT FROM r.official_title OR b.title IS DISTINCT FROM r.official_title
      OR EXISTS (SELECT 1 FROM public.candidates c WHERE c.race_id = r.seed)
      OR NOT EXISTS (SELECT 1 FROM public.candidates c WHERE c.race_id = r.target AND c.is_public = true)
      OR EXISTS (
        SELECT 1 FROM public.race_merge_decisions m
        WHERE m.status IN ('suggested', 'verified')
          AND (m.duplicate_race_id = r.target OR m.canonical_race_id = r.seed
            OR (m.duplicate_race_id = r.seed AND
              (m.canonical_race_id <> r.target OR m.status <> 'verified' OR m.relation_type <> 'same_race')))
      )
  ) THEN RAISE EXCEPTION '2026 race alias baseline has changed; review before adopting'; END IF;
END
$verify$;

INSERT INTO public.race_merge_decisions
 (duplicate_race_id, canonical_race_id, relation_type, status, confidence_level, reason, evidence_json, reviewed_by, reviewed_at)
SELECT seed, target, 'same_race', 'verified', 'A', '同日同區官方結果；舊公開種子無候選，保留正式結果頁。',
  jsonb_build_object('release', '2026-12-08-council-race-aliases', 'officialTitle', official_title, 'cecUrl', cec_url),
  '2026-12-08-release-review', now()
FROM _reviewed_race_aliases input
WHERE NOT EXISTS (SELECT 1 FROM public.race_merge_decisions m
                  WHERE m.duplicate_race_id = input.seed AND m.status IN ('suggested', 'verified'));

DO $verify$
BEGIN
  IF EXISTS (SELECT 1 FROM _reviewed_race_aliases r
    LEFT JOIN public.race_canonical_map m ON m.race_id = r.seed
    WHERE m.canonical_race_id IS DISTINCT FROM r.target)
  THEN RAISE EXCEPTION 'Verified alias not visible in canonical map'; END IF;
END
$verify$;
COMMIT;
