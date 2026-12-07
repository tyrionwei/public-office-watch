BEGIN;

CREATE OR REPLACE FUNCTION published.candidate_asset_documents_for(p_candidate_ids uuid[])
 RETURNS TABLE(candidate_id uuid, document_id uuid, source_name text, source_url text, source_published_on date)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF cardinality(p_candidate_ids) > 128 THEN
        RAISE EXCEPTION 'At most 128 candidate IDs are allowed' USING ERRCODE = '22023';
    END IF;
    -- Keep visibility lookups anchored to the requested IDs; the published views
    -- otherwise let the planner expand the entire historical candidate/race scope.
    RETURN QUERY
    WITH subjects AS (
        SELECT c.id, false AS name_only
        FROM public.candidates c
        CROSS JOIN LATERAL (
            SELECT visible.candidate_id FROM published.candidates visible
            WHERE visible.candidate_id = c.id OFFSET 0
        ) visible
        JOIN public.races r ON r.id = c.race_id AND r.is_public
        JOIN public.elections e ON e.id = r.election_id AND e.is_public AND e.year = 2026
        WHERE c.id = ANY(p_candidate_ids) AND c.is_public
          AND c.registration_status IN ('registered', 'qualified', 'elected', 'not_elected')
          AND coalesce(c.candidacy_status, 'unknown') <> 'withdrawn_or_disqualified'
        UNION ALL
        SELECT n.id, true AS name_only
        FROM public.registration_name_roster n
        CROSS JOIN LATERAL (
            SELECT r.race_id FROM published.races r
            JOIN published.elections e ON e.election_id = r.election_id AND e.year = 2026
            WHERE r.race_id = n.race_id OFFSET 0
        ) visible_race
        WHERE n.id = ANY(p_candidate_ids) AND n.is_public
          AND n.registration_status IN ('registered', 'qualified')
          AND NOT EXISTS (
              SELECT 1 FROM public.candidates c
              CROSS JOIN LATERAL (
                  SELECT visible.candidate_id FROM published.candidates visible
                  WHERE visible.candidate_id = c.id OFFSET 0
              ) visible
              WHERE c.external_id = n.candidate_external_id
          )
    ), documents AS (
        -- Separate the two foreign keys so each branch can use its own index.
        SELECT s.id AS subject_id, event.id, event.source_name, event.source_url, event.source_published_on
        FROM subjects s JOIN public.candidate_lifecycle_events event ON event.candidate_id = s.id
        WHERE NOT s.name_only AND event.is_public AND event.event_type = 'asset_declaration_published'
        UNION ALL
        SELECT s.id, event.id, event.source_name, event.source_url, event.source_published_on
        FROM subjects s JOIN public.candidate_lifecycle_events event ON event.registration_name_id = s.id
        WHERE s.name_only AND event.is_public AND event.event_type = 'asset_declaration_published'
    )
    SELECT docs.subject_id, docs.id, docs.source_name, docs.source_url, docs.source_published_on
    FROM documents docs
    -- 客戶端接受最多 512 份；多回一列作為溢位哨兵，不能靜默截斷。
    ORDER BY docs.subject_id, docs.source_url, docs.id
    LIMIT 513;
END;
$function$;

NOTIFY pgrst, 'reload schema';

COMMIT;
