-- Separate release action. Run only after the 12/25 production deployment
-- passes smoke and the content below exactly matches the deployed release.
BEGIN;
DO $release$
DECLARE
  key constant text := 'december-2026-recount-and-legislative-by-election';
  headline constant text := '三場選舉票數更正與立委補選時程';
  description constant text := '依中選會重行審定，更新花蓮縣長、雲林縣長及臺中市議員第 4 選區票數，三場當選人未變。相關縣市的區域頁新增 2027 年 3 月 13 日立委補選資訊；正式候選人名單待公告。';
  source constant text := 'https://web.cec.gov.tw/central/article/66717';
BEGIN
  IF (now() AT TIME ZONE 'Asia/Taipei')::date < DATE '2026-12-25' THEN
    RAISE EXCEPTION 'Publication date has not arrived';
  END IF;
  INSERT INTO public.public_update_events
    (update_key, update_type, title, summary, occurred_at, published_at, review_status, visibility, is_public, entity_href, source_name, source_url)
  VALUES (key, 'site', headline, description, now(), now(), 'verified', 'public', true,
    '/elections/2026-results', '中央選舉委員會', source)
  ON CONFLICT (update_key) DO NOTHING;
  IF NOT EXISTS (SELECT 1 FROM public.public_update_events
    WHERE update_key = key AND update_type = 'site' AND title = headline AND summary = description
      AND entity_href = '/elections/2026-results' AND source_url = source
      AND review_status = 'verified' AND visibility = 'public' AND is_public)
  THEN RAISE EXCEPTION 'Unexpected update entry for this key'; END IF;
END $release$;
COMMIT;
