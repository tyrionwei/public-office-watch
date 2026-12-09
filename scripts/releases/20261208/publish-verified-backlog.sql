-- Separate production action only after approval. No upcoming/deferred release is posted here.
-- On 12/6 UTC the first deployment of PR 65 reached the Worker but failed smoke.
-- Run 47697479915 was the first accepted release containing PRs 65 and 66.
BEGIN;
DO $reviewed$
DECLARE
  old public.public_update_events%ROWTYPE;
BEGIN
  SELECT * INTO old FROM public.public_update_events
   WHERE update_key = 'december-2026-official-local-election-results' FOR UPDATE;
  IF NOT FOUND OR old.update_type IS DISTINCT FROM 'site' OR old.title IS DISTINCT FROM '2026 正式當選名單、政見與財產申報'
    OR old.summary IS DISTINCT FROM '新增 2026 地方選舉正式當選名單與官方公報政見，以及候選人財產申報分類查詢。手機可查選區當選結果、比較候選人與瀏覽財產申報。花蓮縣長因重新計票暫不列入，花蓮議員照常收錄。'
    OR NOT ((old.review_status = 'draft' AND old.visibility = 'internal' AND NOT old.is_public)
         OR (old.review_status = 'verified' AND old.visibility = 'public' AND old.is_public))
  THEN RAISE EXCEPTION 'December election update draft missing or differs from reviewed record'; END IF;
END
$reviewed$;

UPDATE public.public_update_events
SET review_status = 'verified', visibility = 'public', is_public = true,
    occurred_at = timestamptz '2026-12-06 20:31:06+00', published_at = now(), updated_at = now(),
    entity_href = '/elections/2026-results', source_name = '正式部署與驗收',
    source_url = 'https://github.com/tyrionwei/public-office-watch/actions/runs/47697479915'
WHERE update_key = 'december-2026-official-local-election-results'
  AND review_status = 'draft' AND visibility = 'internal' AND NOT is_public;

INSERT INTO public.public_update_events
 (update_key, update_type, title, summary, occurred_at, published_at, review_status, visibility, is_public, source_name, source_url)
VALUES ('verified-december-2026-home-and-query-performance', 'site', '首頁與資料查詢效能調整',
 '優化首頁和政黨統計查詢，加快選區候選人財產申報文件載入；暫停歷史選舉總覽的候選人學歷分布，人物頁的學歷仍可查詢。',
 timestamptz '2026-12-07 07:20:30+00', now(), 'verified', 'public', true, '正式部署與驗收',
 'https://github.com/tyrionwei/public-office-watch/actions/runs/47770344505')
ON CONFLICT (update_key) DO NOTHING;

DO $verify$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.public_update_events
    WHERE update_key = 'december-2026-official-local-election-results'
      AND update_type = 'site' AND review_status = 'verified' AND visibility = 'public' AND is_public
      AND entity_href = '/elections/2026-results' AND source_name = '正式部署與驗收'
      AND source_url = 'https://github.com/tyrionwei/public-office-watch/actions/runs/47697479915'
      AND occurred_at = timestamptz '2026-12-06 20:31:06+00' AND published_at BETWEEN occurred_at AND now())
    OR NOT EXISTS (SELECT 1 FROM public.public_update_events
    WHERE update_key = 'verified-december-2026-home-and-query-performance'
      AND update_type = 'site' AND review_status = 'verified' AND visibility = 'public' AND is_public
      AND entity_href IS NULL AND source_name = '正式部署與驗收'
      AND source_url = 'https://github.com/tyrionwei/public-office-watch/actions/runs/47770344505'
      AND occurred_at = timestamptz '2026-12-07 07:20:30+00' AND published_at BETWEEN occurred_at AND now()
      AND title = '首頁與資料查詢效能調整'
      AND summary = '優化首頁和政黨統計查詢，加快選區候選人財產申報文件載入；暫停歷史選舉總覽的候選人學歷分布，人物頁的學歷仍可查詢。')
  THEN RAISE EXCEPTION 'Published backlog differs from the two reviewed release entries'; END IF;
END
$verify$;
COMMIT;
