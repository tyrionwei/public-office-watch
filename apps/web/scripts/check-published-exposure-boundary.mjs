import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { findDangerousBrowserRelationGrants } from './relation-privilege-policy.mjs';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(scriptDir, '..');
const repoRoot = path.resolve(webRoot, '..', '..');
const srcRoot = path.join(webRoot, 'src');
const migrationsRoot = path.join(repoRoot, 'supabase', 'migrations');
const publicAccessMigration = 'supabase/migrations/202607280004_published_public_read_access.sql';
const relationPrivilegeBaselineMigration = 'supabase/migrations/20260830144212_revoke_browser_relation_maintenance_privileges.sql';
const judicialPersonAccessMigration = 'supabase/migrations/20261225132203_judicial_people_directory_and_record_refs.sql';
const judicialPersonAccessSha256 = '8062f8de73ed0b3c3935d7f0c5d626a76c7f4ff1aebf6b224f6705688fa633d0';
const judicialPersonBrowserGrants = [
  'GRANT EXECUTE ON FUNCTION published.judicial_people_directory_page(text,integer,integer) TO anon,authenticated,service_role;',
  'GRANT EXECUTE ON FUNCTION published.judicial_person_records_for(uuid) TO anon,authenticated,service_role;',
];
const judicialSummaryAccessMigration = 'supabase/migrations/20261225155054_judicial_people_summary_snapshot.sql';
const judicialSummaryAccessSha256 = 'a2a5f209315378752de9118e726f2a654b7f9d6df8c8bb6f0d1a7396f5285947';
const judicialSummaryBrowserGrant = 'GRANT EXECUTE ON FUNCTION published.judicial_people_summary_snapshot() TO anon,authenticated,service_role;';
const judicialSummarySeedGrant = 'GRANT EXECUTE ON FUNCTION published.judicial_people_summary_snapshot() TO anon, authenticated;';
const supplementalPublicAccessMigrations = [
  'supabase/migrations/20261225102128_archive_public_judicial_directory.sql',
  'supabase/migrations/20261028080055_add_reviewed_registration_ballot_projection.sql',
  'supabase/migrations/20261017100815_add_reviewed_family_person_links.sql',
  'supabase/migrations/20261016105627_add_candidate_asset_document_links.sql',
  'supabase/migrations/20260905103228_add_registration_name_roster.sql',
  'supabase/migrations/20260904145904_add_candidate_lifecycle_events.sql',
  'supabase/migrations/20260904150704_add_polling_places.sql',
  'supabase/migrations/202607280005_published_ranked_search.sql',
  'supabase/migrations/202608010002_published_active_party_candidate_access.sql',
  'supabase/migrations/202608100014_add_election_party_performance.sql',
  'supabase/migrations/202608100015_add_election_education_distribution.sql',
  'supabase/migrations/202608100016_add_party_legal_statistics.sql',
  'supabase/migrations/202608100017_add_party_people_statistics.sql',
  'supabase/migrations/202608110003_add_national_office_holders.sql',
  'supabase/migrations/202608110006_public_update_feed.sql',
  'supabase/migrations/20260812062319_retire_legacy_public_api_views.sql',
  'supabase/migrations/20260812065629_publish_region_issue_participation_api.sql',
  'supabase/migrations/20260812070539_publish_remaining_browser_rpcs.sql',
  'supabase/migrations/20260812102110_add_referendum_history.sql',
  'supabase/migrations/20260820113507_add_party_annual_finance_reports.sql',
  'supabase/migrations/20260822042405_add_published_search_subtitles.sql',
  'supabase/migrations/20260822063207_normalize_published_search_office_aliases.sql',
  'supabase/migrations/20260824063832_add_election_race_search.sql',
  'supabase/migrations/20260825194609_home_candidate_summaries_and_function_security.sql',
  'supabase/migrations/20260826105941_fix_home_candidate_summary_query.sql',
  'supabase/migrations/20260827035539_add_home_page_payload_rpc.sql',
  'supabase/migrations/20260827042424_add_route_page_payload_rpcs.sql',
  'supabase/migrations/20260827052016_narrow_published_frontend_access.sql',
  'supabase/migrations/20260827090000_add_seo_catalog_page_rpc.sql',
  'supabase/migrations/20260827094616_use_server_issued_anonymous_participant.sql',
  'supabase/migrations/20260827170729_split_public_feedback_and_chat_realtime_reads.sql',
  'supabase/migrations/20260828065136_add_platform_fulfillment_voting.sql',
  'supabase/migrations/20260828093717_add_chat_channels.sql',
  'supabase/migrations/20260830062225_candidate_election_incumbency_labels.sql',
  'supabase/migrations/20260830184438_optimize_national_home_page_payload.sql',
  'supabase/migrations/20260831082757_add_party_list_race_page.sql',
  'supabase/migrations/20260831123349_add_party_platform_history.sql',
  'supabase/migrations/20260901063921_add_seo_share_catalog.sql',
  'supabase/migrations/20260901103420_add_party_company_contribution_counts.sql',
  'supabase/migrations/20260906090000_limit_home_page_to_displayed_local_races.sql',
  'supabase/migrations/20260906090100_prioritize_region_major_races.sql',
];
const reviewedRelations = [
  'active_party_candidates',
  'current_legislator_party_summary',
  'election_race_facets',
  'national_office_holders',
  'parties',
  'party_annual_finance_filings',
  'party_company_contribution_summaries',
  'party_finance_summaries',
  'party_officers',
  'people_directory',
  'regions',
  'update_feed',
];
const retiredFrontendRelations = [
  'candidates',
  'election_race_summaries',
  'elections',
  'home_candidate_summaries',
  'home_region_summary',
  'home_ticker',
  'party_name_aliases',
  'people',
  'person_party_affiliations',
  'races',
  'referendum_options',
  'referendum_questions',
  'referendum_region_results',
  'search_results',
];
const directlyQueriedRelations = reviewedRelations;
const reviewedAuxiliaryFunctions = [
  'registration_name_ballots_for',
  'chat_messages',
  'chat_room_directory',
  'chat_rooms',
  'chat_status',
  'get_region_issue_response',
  'get_person_feedback_own_submissions',
  'get_person_feedback_context',
  'get_platform_fulfillment_votes',
  'person_feedback_priorities',
  'platform_fulfillment_results',
  'region_issue_results',
  'seo_catalog_page',
  'seo_share_catalog_page',
  'submit_person_feedback',
  'submit_region_issue_response',
];
const reviewedFunctions = [
  'candidate_asset_documents_for',
  'candidate_lifecycle_for',
  'election_education_distribution',
  'election_index_page',
  'election_party_performance',
  'election_race_page',
  'home_page_for',
  'judicial_directory_page',
  'judicial_people_directory_page',
  'judicial_people_summary_snapshot',
  'judicial_person_records_for',
  'party_company_contribution_counts',
  'party_legal_statistics',
  'party_list_race_page_for',
  'party_people_statistics',
  'party_platform_history_for',
  'person_family_links_for',
  'person_profiles_for',
  'polling_places_for_village',
  'race_page_for',
  'region_page_for',
  'registration_names_for',
  'search_public_records',
];
const retiredFrontendFunctions = ['home_candidate_summaries_for', 'person_claims_for'];
const directlyQueriedFunctions = reviewedFunctions;
const reviewedGrantedFunctions = [...reviewedAuxiliaryFunctions, ...reviewedFunctions];
const issues = [];

function read(relativePath) {
  return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(fullPath) : [fullPath];
  });
}

function addIssue(rule, details) {
  issues.push({ rule, details });
}

const config = read('supabase/config.toml');
const apiSchemas = config.match(/\[api\][\s\S]*?schemas\s*=\s*\[([^\]]*)\]/)?.[1] ?? '';
if (!/['"]published['"]/.test(apiSchemas)) {
  addIssue('local-published-schema-exposure-missing', 'Local config must expose published for browser validation. Production exposure is managed separately.');
}

const providerFactory = read('apps/web/src/lib/publicDataProviderFactory.ts');
if (!providerFactory.includes("import('./configuredPublishedPublicDataProvider')")) {
  addIssue('published-provider-assembly-missing', 'The runtime factory does not register the reviewed local published provider assembly.');
}
if (!/import\.meta\.env\.VITE_ENABLE_PUBLISHED_PROVIDER\s*===\s*['"]true['"]/.test(providerFactory)) {
  addIssue('published-provider-guard-missing', 'The published provider must require VITE_ENABLE_PUBLISHED_PROVIDER=true.');
}
if (providerFactory.includes("import('./supabasePublicDataProvider')")) {
  addIssue('legacy-public-provider-enabled', 'The runtime factory must not load the legacy public-schema provider.');
}

const envExample = read('apps/web/.env.example');
if (!/VITE_PUBLIC_DATA_PROVIDER\s*=\s*published/.test(envExample)
    || !/VITE_ENABLE_PUBLISHED_PROVIDER\s*=\s*true/.test(envExample)) {
  addIssue('published-mode-must-be-default', 'The example environment must use the reviewed published provider.');
}
if (/VITE_ENABLE_SUPABASE_PROVIDER/.test(envExample)) {
  addIssue('legacy-public-provider-flag-forbidden', 'The retired public-schema provider flag must not be present.');
}

const localSeed = read('supabase/seed.sql');
const normalizedSeed = localSeed.replace(/\s+/g, ' ');
if (normalizedSeed.split(judicialSummarySeedGrant).length !== 2 || /GRANT EXECUTE ON FUNCTION published\.judicial_people_summary_snapshot\([^;]* TO [^;]*(?:PUBLIC|anon|authenticated)/i.test(normalizedSeed.replace(judicialSummarySeedGrant, ''))) {
  addIssue('reviewed-judicial-summary-seed-grant-drift', 'Seed must grant only the exact reviewed summary signature to the two browser roles.');
}
if (!/GRANT USAGE ON SCHEMA published TO anon, authenticated/i.test(localSeed)) {
  addIssue('local-published-schema-grant-missing', 'The local seed must grant published schema usage to browser roles.');
}
if (/GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*published/i.test(localSeed) || /published\.promote/i.test(localSeed)) {
  addIssue('unsafe-local-published-grant', 'The local seed may grant only reviewed reads and read functions, never writes or promote.');
}
for (const relation of reviewedRelations) {
  if (!localSeed.includes(`published.${relation}`)) {
    addIssue('local-relation-grant-missing', `supabase/seed.sql does not grant the reviewed ${relation} relation.`);
  }
}
for (const functionName of reviewedGrantedFunctions) {
  if (!localSeed.includes(`published.${functionName}`)) {
    addIssue('local-function-grant-missing', `supabase/seed.sql does not grant the reviewed ${functionName} function.`);
  }
}

const boundaryTightening = read('supabase/migrations/20260827052016_narrow_published_frontend_access.sql');
for (const relation of retiredFrontendRelations) {
  if (!boundaryTightening.includes('published.' + relation)) {
    addIssue('retired-relation-revoke-missing', 'The P2 migration does not revoke ' + relation + '.');
  }
}
for (const functionName of retiredFrontendFunctions) {
  if (!boundaryTightening.includes('published.' + functionName)) {
    addIssue('retired-function-revoke-missing', 'The P2 migration does not revoke ' + functionName + '.');
  }
}
if (!/REVOKE ALL ON TABLE[\s\S]*FROM PUBLIC, anon, authenticated;/u.test(boundaryTightening)) {
  addIssue('retired-relation-revoke-block-missing', 'The P2 migration must revoke retired relations from browser roles.');
}
if ((boundaryTightening.match(/REVOKE ALL ON FUNCTION published\./gu) ?? []).length !== retiredFrontendFunctions.length) {
  addIssue('retired-function-revoke-block-missing', 'The P2 migration must revoke retired functions from browser roles.');
}

const productionGrant = [publicAccessMigration, ...supplementalPublicAccessMigrations, judicialPersonAccessMigration, judicialSummaryAccessMigration]
  .map(read)
  .join('\n');
if (!/GRANT USAGE ON SCHEMA published TO anon, authenticated/i.test(productionGrant)) {
  addIssue('production-published-schema-grant-missing', `${publicAccessMigration} must grant schema usage to browser roles.`);
}
if (!/ALTER ROLE authenticator\s+SET pgrst\.db_schemas = ['"]public, graphql_public, published['"]/i.test(productionGrant)) {
  addIssue('production-published-schema-exposure-missing', `${publicAccessMigration} must expose only the approved Data API schemas.`);
}
if (
  /GRANT\s+(?:ALL|INSERT|UPDATE|DELETE)[^;]*published/i.test(productionGrant)
  || /GRANT\s+EXECUTE\s+ON\s+FUNCTION\s+published\.promote\([^;]*\)\s+TO\s+[^;]*(?:PUBLIC|anon|authenticated)/i.test(productionGrant)
) {
  addIssue('unsafe-production-published-grant', `${publicAccessMigration} may grant only reviewed reads and read functions.`);
}
for (const relation of reviewedRelations) {
  if (!productionGrant.includes(`published.${relation}`)) {
    addIssue('production-relation-grant-missing', `${publicAccessMigration} does not grant the reviewed ${relation} relation.`);
  }
}
for (const functionName of reviewedGrantedFunctions) {
  if (!productionGrant.includes(`published.${functionName}`)) {
    addIssue('production-function-grant-missing', `${publicAccessMigration} does not grant the reviewed ${functionName} function.`);
  }
}

for (const migrationPath of walk(migrationsRoot).filter((filePath) => filePath.endsWith('.sql'))) {
  const rawSql = fs.readFileSync(migrationPath, 'utf8');
  const sql = rawSql.replace(/\s+/g, ' ');
  const relativePath = path.relative(repoRoot, migrationPath).replaceAll(path.sep, '/');

  if (relativePath.localeCompare(relationPrivilegeBaselineMigration) > 0) {
    for (const finding of findDangerousBrowserRelationGrants(rawSql)) {
      addIssue(
        'dangerous-browser-relation-grant-forbidden',
        `${relativePath} grants ${finding.privileges.join(', ')} to ${finding.roles.join(', ')}.`,
      );
    }
  }

  if (
    relativePath === publicAccessMigration
    || supplementalPublicAccessMigrations.includes(relativePath)
  ) continue;

  if (/GRANT USAGE ON SCHEMA published TO [^;]*(?:PUBLIC|anon|authenticated)/i.test(sql)) {
    addIssue('frontend-schema-usage-grant-forbidden', `${relativePath} grants published schema usage to a frontend role.`);
  }

  if (/GRANT SELECT ON (?:ALL TABLES IN SCHEMA published|published\.[^;]+) TO [^;]*(?:PUBLIC|anon|authenticated)/i.test(sql)) {
    addIssue('frontend-table-select-grant-forbidden', `${relativePath} grants published relation access before exposure approval.`);
  }

  if (/ALTER DEFAULT PRIVILEGES[^;]*IN SCHEMA published[^;]*GRANT (?:SELECT|ALL)[^;]* TO [^;]*(?:PUBLIC|anon|authenticated)/i.test(sql)) {
    addIssue('frontend-default-privilege-forbidden', `${relativePath} grants future published relations to a frontend role.`);
  }

  let checkedFunctionGrants = sql;
  if (relativePath === judicialPersonAccessMigration) {
    // This exact reviewed migration grants only these two public-safe read RPCs.
    // Keep all other schema, relation, default and function checks active.
    const digest = createHash('sha256').update(rawSql.replace(/\r\n/g, '\n')).digest('hex');
    const exactGrants = judicialPersonBrowserGrants.every((grant) => sql.split(grant).length === 2);
    if (digest !== judicialPersonAccessSha256 || !exactGrants) {
      addIssue('reviewed-judicial-person-grant-drift', relativePath + ' no longer matches the reviewed migration and exact browser grants.');
    } else {
      for (const grant of judicialPersonBrowserGrants) checkedFunctionGrants = checkedFunctionGrants.replace(grant, '');
    }
  }
  if (relativePath === judicialSummaryAccessMigration) {
    // Permit only the exact single reviewed signature from the exact reviewed file.
    // All relation/schema/default privilege and other function checks still run.
    const digest = createHash('sha256').update(rawSql.replace(/\r\n/g, '\n')).digest('hex');
    if (digest !== judicialSummaryAccessSha256 || sql.split(judicialSummaryBrowserGrant).length !== 2) {
      addIssue('reviewed-judicial-summary-grant-drift', relativePath + ' no longer matches the reviewed migration and exact browser grant.');
    } else {
      checkedFunctionGrants = checkedFunctionGrants.replace(judicialSummaryBrowserGrant, '');
    }
  }
  if (/GRANT EXECUTE ON FUNCTION published\.[^;]+ TO [^;]*(?:PUBLIC|anon|authenticated)/i.test(checkedFunctionGrants)) {
    addIssue('frontend-function-execute-grant-forbidden', `${relativePath} grants a published function to a frontend role.`);
  }
}

const adapterPath = path.join(srcRoot, 'lib', 'publishedReadAdapter.ts');
const bridgePath = path.join(srcRoot, 'lib', 'publishedPublicDataBridge.ts');
const providerPath = path.join(srcRoot, 'lib', 'publishedPublicDataProvider.ts');
const configuredProviderPath = path.join(srcRoot, 'lib', 'configuredPublishedPublicDataProvider.ts');
const factoryPath = path.join(srcRoot, 'lib', 'publicDataProviderFactory.ts');
const adapterSource = fs.readFileSync(adapterPath, 'utf8');
const adapterRelations = Array.from(new Set(
  Array.from(adapterSource.matchAll(/\.from<[^>]+>\('([^']+)'\)/g), (match) => match[1]),
)).sort();
const adapterFunctions = Array.from(new Set(
  Array.from(adapterSource.matchAll(/\.rpc(?:<[^>]+>)?\(\s*'([^']+)'/g), (match) => match[1]),
)).sort();

if (JSON.stringify(adapterRelations) !== JSON.stringify(directlyQueriedRelations)) {
  addIssue(
    'adapter-relation-allowlist-mismatch',
    `Expected ${directlyQueriedRelations.join(', ')}, found ${adapterRelations.join(', ') || 'none'}.`,
  );
}

if (JSON.stringify(adapterFunctions) !== JSON.stringify(directlyQueriedFunctions)) {
  addIssue(
    'adapter-function-allowlist-mismatch',
    `Expected ${directlyQueriedFunctions.join(', ')}, found ${adapterFunctions.join(', ') || 'none'}.`,
  );
}

for (const filePath of walk(srcRoot).filter((entry) => /\.(?:ts|tsx)$/.test(entry))) {
  if ([adapterPath, bridgePath, providerPath, configuredProviderPath, factoryPath].includes(filePath)) continue;
  const source = fs.readFileSync(filePath, 'utf8');
  if (
    source.includes('publishedReadAdapter')
    || source.includes('publishedPublicDataBridge')
    || source.includes('publishedPublicDataProvider')
    || source.includes('configuredPublishedPublicDataProvider')
  ) {
    addIssue(
      'private-published-path-imported-outside-assembly',
      path.relative(webRoot, filePath).replaceAll(path.sep, '/'),
    );
  }
}

if (issues.length > 0) {
  console.error('Published exposure boundary check failed.');
  for (const issue of issues) {
    console.error(`- [${issue.rule}] ${issue.details}`);
  }
  process.exit(1);
}

console.log(`Published exposure boundary check OK. Production and local browser access are limited to the reviewed relations: ${reviewedRelations.join(', ')}; functions: ${reviewedGrantedFunctions.join(', ')}.`);
