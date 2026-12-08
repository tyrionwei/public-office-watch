DO $test$
DECLARE
  national jsonb;
  county jsonb;
BEGIN
  SELECT payload INTO national FROM published.home_page_for(NULL);
  SELECT payload INTO county FROM published.home_page_for('taipei-city');
  IF national #>> '{ticker_rows,0,election_id}' IS DISTINCT FROM 'future'
     OR jsonb_array_length(national -> 'ticker_rows') IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Expected one future national ticker after stale and scoped rows: %', national -> 'ticker_rows';
  END IF;
  IF national #>> '{race_rows,0,race_id}' IS DISTINCT FROM 'new'
     OR jsonb_array_length(national -> 'race_rows') IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION 'Expected the future race before the national limit: %', national -> 'race_rows';
  END IF;
  IF county #>> '{race_rows,0,race_id}' IS DISTINCT FROM 'county-referendum'
     OR county #>> '{race_rows,1,race_id}' IS DISTINCT FROM 'new-local'
     OR jsonb_array_length(county -> 'race_rows') IS DISTINCT FROM 2 THEN
    RAISE EXCEPTION 'Expected only the two future county races before the region limit: %', county -> 'race_rows';
  END IF;
  IF NOT has_function_privilege('pow_read_only_fixture', 'published.home_page_for(text)', 'EXECUTE')
     OR has_table_privilege('pow_read_only_fixture', 'published.candidate_facts', 'SELECT') THEN
    RAISE EXCEPTION 'Function replacement did not preserve test reader access boundaries';
  END IF;
END;
$test$;
