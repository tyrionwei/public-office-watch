begin;
insert into public.public_update_events (
  update_key, update_type, title, summary, review_status, visibility, is_public
) values (
  'december-2026-official-local-election-results', 'site', '2026 正式當選名單、政見與財產申報', '新增 2026 地方選舉正式當選名單與官方公報政見，以及候選人財產申報分類查詢。手機可查選區當選結果、比較候選人與瀏覽財產申報。花蓮縣長因重新計票暫不列入，花蓮議員照常收錄。', 'draft', 'internal', false
) on conflict (update_key) do nothing;
commit;
