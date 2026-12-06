-- Run only after production smoke and separate publication approval.
begin;
do $$
begin
  if not exists (
    select 1 from public.public_update_events
    where update_key = 'december-2026-official-local-election-results' and title = '2026 正式當選名單、政見與財產申報' and summary = '新增 2026 地方選舉正式當選名單與官方公報政見，以及候選人財產申報分類查詢。手機可查選區當選結果、比較候選人與瀏覽財產申報。花蓮縣長因重新計票暫不列入，花蓮議員照常收錄。'
      and review_status = 'draft' and visibility = 'internal' and not is_public
  ) then raise exception 'Expected draft release announcement is missing or changed'; end if;
end
$$;
update public.public_update_events
set review_status = 'verified', visibility = 'public', is_public = true,
    occurred_at = now(), published_at = now(), updated_at = now()
where update_key = 'december-2026-official-local-election-results' and review_status = 'draft' and visibility = 'internal' and not is_public;
commit;
