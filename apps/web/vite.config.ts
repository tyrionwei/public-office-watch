import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { createDataProgressReader } from './build/internalDataProgress';
import { createInternalReviewGuard, internalErrorStatus, readJsonBody, validateInternalSupabaseUrl, type InternalRequest } from './build/internalReviewSecurity';
import { defineConfig, type Plugin } from 'vite';
import { releaseGazetteRaceChunksPlugin } from './build/releaseGazetteRaceChunks.ts';
import { buildProfilePropertyShards } from './build/profilePropertyShards';
import react from '@vitejs/plugin-react';
import { sites } from './build/sites-vite-plugin';
import { pwaShellVersionPlugin } from './build/pwaShellVersion.mjs';
import { participationDevProxyPlugin } from './build/participationDevProxy';
import {
  buildIdentityClaimLinkPatch,
  buildPartyCandidateReviewWrite,
  parsePartyCandidateReviewSource,
} from './build/internalPartyCandidateReview';
import {
  buildEditableProfileClaimRevision,
  canUpdateProfileField,
  claimApprovalBlockReason,
  claimReviewStatusFilters,
  grassrootsIdentityReviewBlockReason,
  isEditableProfileClaimType,
} from './build/internalClaimReview';
import { buildPlatformApprovalPatch } from './build/internalPlatformReview';
import {
  buildReviewCanonicalPersonQuery,
  buildReviewPersonContextQueries,
  canonicalPersonIdForReview,
  mapReviewBirthDates,
  mapReviewCandidates,
  mapReviewPeople,
} from './build/internalReviewPersonContext';

type EnvMap = Record<string, string>;
type JsonObject = Record<string, unknown>;
type DevRequest = InternalRequest;
type DevResponse = {
  statusCode: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};
type RestInit = {
  signal?: AbortSignal;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};
type InternalClaim = {
  id: string;
  person_id: string | null;
  candidate_id: string | null;
  claim_type: string;
  claim_value: string | null;
  claim_json: JsonObject | null;
  source_name: string | null;
  source_url: string | null;
  scoring_reasons: unknown;
};
type PersonRow = {
  id: string;
  name: string;
  gender: string | null;
  party: string | null;
  position: string | null;
  district: string | null;
  education: string | null;
  experience: string | null;
};
type PersonFeedbackRow = {
  id: string;
  person_id: string;
  feedback_kind: 'supplement_request' | 'problem_report';
  section_key: string;
  problem_type: string | null;
  message: string | null;
  evidence_url: string | null;
  review_status: string;
  submission_count: number;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};
type SkippedTarget = {
  target?: {
    personId?: string | null;
    name?: string;
    rejectedWikidataQids?: string[];
  };
  name?: string;
};
type SkippedPayload = {
  schemaVersion?: number;
  name?: string;
  updatedAt?: string;
  skippedTargets?: SkippedTarget[];
};
const wikidataSourceName = 'Wikidata 人物補充資料';
const wikidataExternalIdUnlockedClaimTypes = new Set([
  'gender',
  'birth_date',
  'education',
  'experience',
  'position',
  'office',
  'district',
  'party',
]);

function parseEnvFile(filePath: string): EnvMap {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  return Object.fromEntries(
    fs
      .readFileSync(filePath, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#') && line.includes('='))
      .map((line) => {
        const index = line.indexOf('=');
        const key = line.slice(0, index).trim();
        const value = line.slice(index + 1).trim().replace(/^['"]|['"]$/g, '');
        return [key, value];
      }),
  );
}

function jsonResponse(response: DevResponse, status: number, body: unknown) {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(body));
}

function rootPath(...segments: string[]) {
  return path.resolve(__dirname, '..', '..', ...segments);
}

function normalizeTargetName(value: unknown) {
  return String(value ?? '')
    .trim()
    .replace(/[臺]/g, '台')
    .replace(/[‧·．・･•]/g, '')
    .replace(/[\s\u00A0\u3000]+/g, '');
}

function loadInternalEnv() {
  const rootEnv = parseEnvFile(rootPath('.env.local'));
  const webEnv = parseEnvFile(path.resolve(__dirname, '.env.local'));
  return {
    supabaseUrl: process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || rootEnv.SUPABASE_URL || rootEnv.VITE_SUPABASE_URL || webEnv.VITE_SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || rootEnv.SUPABASE_SERVICE_ROLE_KEY,
  };
}

async function supabaseRest(pathname: string, init: RestInit = {}) {
  const env = loadInternalEnv();

  if (!env.supabaseUrl || !env.serviceRoleKey) {
    throw new Error('Internal review API requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in local env.');
  }

  const baseUrl = validateInternalSupabaseUrl(env.supabaseUrl);
  const response = await fetch(`${baseUrl}/rest/v1/${pathname}`, {
    ...init,
    redirect: 'error',
    headers: {
      apikey: env.serviceRoleKey,
      authorization: `Bearer ${env.serviceRoleKey}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  const body = text ? JSON.parse(text) : null;

  if (!response.ok) {
    throw new Error(body?.message ?? response.statusText);
  }

  return body;
}

function readSkippedPayload(): SkippedPayload {
  const skippedPath = rootPath('data-sources', 'person-enrichment-skipped.json');
  if (!fs.existsSync(skippedPath)) {
    return { schemaVersion: 1, name: 'person-enrichment-skipped-targets', skippedTargets: [] };
  }
  return JSON.parse(fs.readFileSync(skippedPath, 'utf8'));
}

function writeSkippedRetryTarget(claim: InternalClaim, person: PersonRow | null) {
  const claimJson = claim.claim_json ?? {};
  const qid = typeof claimJson.wikidataQid === 'string' ? claimJson.wikidataQid : null;
  const personName = typeof claimJson.personName === 'string' ? claimJson.personName : person?.name;

  if (claim.source_name !== wikidataSourceName || !qid || !personName) {
    return;
  }

  const skippedPath = rootPath('data-sources', 'person-enrichment-skipped.json');
  const payload = readSkippedPayload();
  const skippedTargets = Array.isArray(payload.skippedTargets) ? payload.skippedTargets : [];
  const key = `${claim.person_id ?? 'name'}:${normalizeTargetName(personName)}`;
  const existingIndex = skippedTargets.findIndex((item) => `${item.target?.personId ?? 'name'}:${normalizeTargetName(item.target?.name ?? item.name)}` === key);
  const existing = existingIndex >= 0 ? skippedTargets[existingIndex] : null;
  const rejectedWikidataQids = Array.from(new Set([...(existing?.target?.rejectedWikidataQids ?? []), qid]));
  const next = {
    target: {
      personId: claim.person_id,
      name: personName,
      gender: person?.gender ?? 'unknown',
      party: person?.party ?? '',
      position: person?.position ?? '',
      district: person?.district ?? '',
      education: person?.education ?? '',
      experience: person?.experience ?? '',
      rejectedWikidataQids,
    },
    name: personName,
    reason: `review rejected Wikidata QID ${qid}`,
    checkedAt: new Date().toISOString(),
  };

  if (existingIndex >= 0) {
    skippedTargets[existingIndex] = next;
  } else {
    skippedTargets.push(next);
  }

  fs.writeFileSync(skippedPath, `${JSON.stringify({ ...payload, updatedAt: new Date().toISOString().slice(0, 10), skippedTargets }, null, 2)}\n`);
}

function wikidataQidForClaim(claim: InternalClaim) {
  const qidFromJson = claim.claim_json?.wikidataQid;
  if (typeof qidFromJson === 'string' && /^Q\d+$/i.test(qidFromJson)) {
    return qidFromJson.toUpperCase();
  }

  const qidFromValue = String(claim.claim_value ?? '').match(/^wikidata:(Q\d+)$/i)?.[1];
  return qidFromValue ? qidFromValue.toUpperCase() : null;
}

async function approveRelatedWikidataClaims(claim: InternalClaim, now: string) {
  const qid = wikidataQidForClaim(claim);

  if (
    claim.source_name !== wikidataSourceName ||
    claim.claim_type !== 'external_id' ||
    !claim.person_id ||
    !qid
  ) {
    return [];
  }

  const relatedClaims = await supabaseRest(
    `person_claims?select=id,claim_type,claim_json,scoring_reasons&person_id=eq.${encodeURIComponent(claim.person_id)}&source_name=eq.${encodeURIComponent(wikidataSourceName)}&review_status=in.(pending,needs_more_evidence)&limit=1000`,
  ) as InternalClaim[];
  const targets = relatedClaims.filter((relatedClaim) => (
    wikidataExternalIdUnlockedClaimTypes.has(relatedClaim.claim_type) &&
    wikidataQidForClaim(relatedClaim) === qid
  ));

  for (const target of targets) {
    const scoringReasons = Array.isArray(target.scoring_reasons) ? target.scoring_reasons : [];
    await supabaseRest(`person_claims?id=eq.${encodeURIComponent(target.id)}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        review_status: 'verified',
        visibility: 'public',
        is_public: true,
        auto_reviewed_at: now,
        scoring_version: 'internal-review-ui-external-id-cascade-v1',
        scoring_reasons: [
          ...scoringReasons,
          {
            version: 'internal-review-ui-external-id-cascade-v1',
            reason: 'low-sensitivity Wikidata claim approved after verified external_id for the same person and QID',
            reviewedAt: now,
          },
        ],
        updated_at: now,
      }),
    });
  }

  return targets.map((target) => target.id);
}

async function rejectRelatedWikidataClaims(claim: InternalClaim, now: string) {
  const qid = wikidataQidForClaim(claim);

  if (claim.source_name !== wikidataSourceName || !claim.person_id || !qid) {
    return [];
  }

  const relatedClaims = await supabaseRest(
    `person_claims?select=id,claim_type,claim_json,scoring_reasons&person_id=eq.${encodeURIComponent(claim.person_id)}&source_name=eq.${encodeURIComponent(wikidataSourceName)}&review_status=in.(pending,needs_more_evidence)&limit=1000`,
  ) as InternalClaim[];
  const targets = relatedClaims.filter((relatedClaim) => relatedClaim.id !== claim.id && wikidataQidForClaim(relatedClaim) === qid);

  for (const target of targets) {
    const scoringReasons = Array.isArray(target.scoring_reasons) ? target.scoring_reasons : [];
    await supabaseRest(`person_claims?id=eq.${encodeURIComponent(target.id)}`, {
      method: 'PATCH',
      headers: { prefer: 'return=minimal' },
      body: JSON.stringify({
        review_status: 'rejected',
        visibility: 'private',
        is_public: false,
        claim_json: {
          ...(target.claim_json ?? {}),
          reviewDecision: {
            version: 'internal-review-ui-qid-reject-cascade-v1',
            decision: 'reject',
            reason: 'same Wikidata QID rejected for this person',
            reviewedAt: now,
          },
        },
        scoring_reasons: [
          ...scoringReasons,
          {
            version: 'internal-review-ui-qid-reject-cascade-v1',
            reason: 'same Wikidata QID rejected for this person',
            reviewedAt: now,
          },
        ],
        updated_at: now,
      }),
    });
  }

  return targets.map((target) => target.id);
}

async function fetchReviewPersonContextRows(personIds: string[]) {
  const people = [];
  const birthDates = [];
  const candidates = [];

  for (let index = 0; index < personIds.length; index += 100) {
    const batch = personIds.slice(index, index + 100);
    const canonicalRows = await supabaseRest(buildReviewCanonicalPersonQuery(batch));
    const contextIds = Array.from(new Set([
      ...batch,
      ...canonicalRows.map((row: { canonical_person_id: string }) => row.canonical_person_id),
    ]));
    const queries = buildReviewPersonContextQueries(contextIds);
    const [peopleBatch, birthDatesBatch, genderClaimsBatch, candidatesBatch] = await Promise.all([
      supabaseRest(queries.people),
      supabaseRest(queries.birthDates),
      supabaseRest(queries.genders),
      supabaseRest(queries.candidates),
    ]);
    people.push(...mapReviewPeople(peopleBatch, batch, canonicalRows, genderClaimsBatch));
    birthDates.push(...mapReviewBirthDates(birthDatesBatch, batch, canonicalRows));
    candidates.push(...mapReviewCandidates(candidatesBatch, batch, canonicalRows));
  }

  return { people, birthDates, candidates };
}

function internalReviewApiPlugin(): Plugin {
  return {
    name: 'internal-review-api',
    apply: 'serve',
    configureServer(server) {
      const guard = createInternalReviewGuard();
      const readProgress = createDataProgressReader(rootPath(), (query, profile = 'public') => supabaseRest(query, { headers: { 'accept-profile': profile }, signal: AbortSignal.timeout(30_000) }));
      server.middlewares.use('/internal-api', (request, response, next) => guard(request as DevRequest, response, next));
      server.middlewares.use('/internal-api/data-progress', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'GET') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }
        try {
          validateInternalSupabaseUrl(loadInternalEnv().supabaseUrl || '');
          const params = new URL(devRequest.url || '/', 'http://localhost').searchParams;
          jsonResponse(response, 200, await readProgress(params));
        } catch {
          jsonResponse(response, 503, { error: '無法讀取進度，請確認完整本機 Supabase 環境與資料格式。' });
        }
      });
      server.middlewares.use('/internal-api/review-claims', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'GET') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }

        try {
          const requestUrl = new URL(devRequest.url ?? '/', 'http://localhost');
          const sourceName = requestUrl.searchParams.get('sourceName')?.trim();
          const claimType = requestUrl.searchParams.get('claimType')?.trim();
          const reviewStatus = requestUrl.searchParams.get('reviewStatus')?.trim();
          const personName = requestUrl.searchParams
            .get('personName')
            ?.trim()
            .replace(/[*,().]/g, '')
            .slice(0, 50);
          const statusFilters = claimReviewStatusFilters(reviewStatus);

          if (!statusFilters) {
            jsonResponse(response, 400, { error: 'Unsupported review status.' });
            return;
          }

          const params = new URLSearchParams({
            select: 'claim_id,person_id,source_person_id,candidate_id,raw_name,claim_type,claim_value,claim_json,confidence_level,review_score,review_status,visibility,source_name,source_url,scoring_reasons,updated_at',
            order: 'review_score.desc,updated_at.desc',
            limit: claimType === 'platform' ? '500' : '200',
          });
          if (sourceName) params.set('source_name', `eq.${sourceName}`);
          if (claimType) params.set('claim_type', `eq.${claimType}`);
          for (const [key, value] of Object.entries(statusFilters)) params.set(key, value);

          const claims = await supabaseRest(`person_claim_review_queue?${params.toString()}`) as { claim_id: string }[];
          if (!personName) {
            jsonResponse(response, 200, { claims });
            return;
          }

          const personParams = new URLSearchParams(params.toString());
          personParams.set('canonical_person_name', `ilike.*${personName}*`);
          personParams.set('limit', '50');
          const personClaims = await supabaseRest(
            `person_claim_review_queue?${personParams.toString()}`,
          ) as { claim_id: string }[];
          const claimsById = new Map(claims.map((claim) => [claim.claim_id, claim]));
          for (const claim of personClaims) claimsById.set(claim.claim_id, claim);

          jsonResponse(response, 200, { claims: Array.from(claimsById.values()) });
        } catch (error) {
          jsonResponse(response, internalErrorStatus(error), { error: error instanceof Error ? error.message : 'Unknown error.' });
        }
      });

      server.middlewares.use('/internal-api/review-person-contexts', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'POST') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }

        try {
          const body = await readJsonBody(devRequest) as { personIds?: unknown };
          const personIds = Array.isArray(body.personIds)
            ? Array.from(new Set(body.personIds.filter((id): id is string => typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id))))
            : [];
          if (personIds.length > 500) {
            jsonResponse(response, 400, { error: 'At most 500 person ids are allowed.' });
            return;
          }

          jsonResponse(response, 200, await fetchReviewPersonContextRows(personIds));
        } catch (error) {
          jsonResponse(response, internalErrorStatus(error), { error: error instanceof Error ? error.message : 'Unknown error.' });
        }
      });

      server.middlewares.use('/internal-api/review-identities', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'GET') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }

        try {
          const items = await supabaseRest(
            'person_identity_review_queue?select=source_person_id,source_person_key,source_type,source_name,source_url,raw_name,gender,party,position,district,election_year,birth_date_text,confidence_suggestion,candidate_count,best_match_score,review_status,candidates,updated_at&order=best_match_score.desc,updated_at.desc&limit=200',
          );
          jsonResponse(response, 200, { items });
        } catch (error) {
          jsonResponse(response, internalErrorStatus(error), { error: error instanceof Error ? error.message : 'Unknown error.' });
        }
      });

      server.middlewares.use('/internal-api/review-claim', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'POST') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }

        try {
          const body = await readJsonBody(devRequest) as {
            claimId?: string;
            action?: string;
            platformText?: string;
            claimValue?: string;
          };
          const claimId = body.claimId?.trim();
          const action = body.action;

          if (!claimId || (action !== 'approve' && action !== 'reject')) {
            jsonResponse(response, 400, { error: 'claimId and action=approve|reject are required.' });
            return;
          }

          const claims = await supabaseRest(
            `person_claims?select=id,person_id,candidate_id,claim_type,claim_value,claim_json,source_name,source_url,scoring_reasons&id=eq.${encodeURIComponent(claimId)}&limit=1`,
          ) as InternalClaim[];
          const claim = claims[0];

          if (!claim) {
            jsonResponse(response, 404, { error: 'Claim not found.' });
            return;
          }

          if (action === 'approve') {
            const blockReason = claimApprovalBlockReason(claim);
            if (blockReason) {
              jsonResponse(response, 409, { error: blockReason });
              return;
            }
          }

          const canonicalRows = claim.person_id
            ? await supabaseRest(buildReviewCanonicalPersonQuery([claim.person_id]))
            : [];
          const reviewPersonId = claim.person_id
            ? canonicalPersonIdForReview(claim.person_id, canonicalRows)
            : null;
          const people = reviewPersonId
            ? await supabaseRest(
              `people?select=id,name,gender,party,position,district,education,experience&id=eq.${encodeURIComponent(reviewPersonId)}&limit=1`,
            ) as PersonRow[]
            : [];
          const person = people[0] ?? null;
          const now = new Date().toISOString();
          const scoringReasons = Array.isArray(claim.scoring_reasons) ? claim.scoring_reasons : [];
          let profileRevision = null;
          try {
            profileRevision = action === 'approve'
              ? buildEditableProfileClaimRevision(claim, body.claimValue, now)
              : null;
          } catch (error) {
            jsonResponse(response, 400, {
              error: error instanceof Error ? error.message : '學歷或經歷內容格式不正確。',
            });
            return;
          }
          const claimForRelatedReview = profileRevision ? { ...claim, claim_value: profileRevision.value, claim_json: profileRevision.claimJson } : claim;
          const decisionReason = {
            version: 'internal-review-ui-v1',
            decision: action,
            reviewedAt: now,
          };
          const patch = action === 'approve' && claim.claim_type === 'platform'
            ? buildPlatformApprovalPatch(claim, body.platformText ?? '', now)
            : action === 'approve'
            ? {
                review_status: 'verified',
                visibility: 'public',
                is_public: true,
                auto_reviewed_at: now,
                ...(profileRevision ? {
                  claim_value: profileRevision.value,
                  claim_json: profileRevision.claimJson,
                } : {}),
                scoring_reasons: [
                  ...scoringReasons,
                  ...(profileRevision?.changed ? [{
                    version: 'internal-review-ui-profile-edit-v1',
                    reason: 'reviewer corrected profile text before approval',
                    reviewedAt: now,
                  }] : []),
                  decisionReason,
                ],
                updated_at: now,
              }
            : {
                review_status: 'rejected',
                visibility: 'private',
                is_public: false,
                claim_json: {
                  ...(claim.claim_json ?? {}),
                  reviewDecision: decisionReason,
                },
                scoring_reasons: [...scoringReasons, decisionReason],
                updated_at: now,
              };

          await supabaseRest(`person_claims?id=eq.${encodeURIComponent(claimId)}`, {
            method: 'PATCH',
            headers: { prefer: 'return=minimal' },
            body: JSON.stringify(patch),
          });

          let personFieldUpdated = false;
          let personFieldPreserved = false;
          if (action === 'approve' && profileRevision && person && isEditableProfileClaimType(claim.claim_type)) {
            const profileField = claim.claim_type as 'education' | 'experience';
            if (canUpdateProfileField(person[profileField], claim.claim_value)) {
              await supabaseRest(`people?id=eq.${encodeURIComponent(person.id)}`, {
                method: 'PATCH',
                headers: { prefer: 'return=minimal' },
                body: JSON.stringify({ [profileField]: profileRevision.value, updated_at: now }),
              });
              personFieldUpdated = true;
            } else {
              personFieldPreserved = true;
            }
          }

          const relatedClaimIds = action === 'approve'
            ? await approveRelatedWikidataClaims(claimForRelatedReview, now)
            : await rejectRelatedWikidataClaims(claim, now);

          if (personFieldUpdated) {
            await supabaseRest('rpc/refresh_public_people_list_cached', {
              method: 'POST',
              body: JSON.stringify({}),
            });
          }

          if (action === 'reject') {
            writeSkippedRetryTarget(claim, person);
          }

          jsonResponse(response, 200, {
            status: 'ok',
            action,
            relatedUpdated: relatedClaimIds.length,
            relatedClaimIds,
            claimValueChanged: profileRevision?.changed === true,
            personFieldUpdated,
            personFieldPreserved,
          });
        } catch (error) {
          jsonResponse(response, internalErrorStatus(error), { error: error instanceof Error ? error.message : 'Unknown error.' });
        }
      });
      server.middlewares.use('/internal-api/person-feedback', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'GET') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }

        try {
          const submissions = await supabaseRest(
            'person_feedback_submissions?select=id,person_id,feedback_kind,section_key,problem_type,message,evidence_url,review_status,submission_count,review_note,reviewed_by,reviewed_at,created_at,updated_at&order=updated_at.desc&limit=500',
          ) as PersonFeedbackRow[];
          const personIds = Array.from(new Set(submissions.map((submission) => submission.person_id)));
          const people = personIds.length > 0
            ? await supabaseRest(
              `people?select=id,name,party,position,district&id=in.(${personIds.map(encodeURIComponent).join(',')})`,
            ) as PersonRow[]
            : [];
          const peopleById = new Map(people.map((person) => [person.id, person]));

          jsonResponse(response, 200, {
            items: submissions.map((submission) => ({
              ...submission,
              person: peopleById.get(submission.person_id) ?? null,
            })),
          });
        } catch (error) {
          jsonResponse(response, internalErrorStatus(error), { error: error instanceof Error ? error.message : 'Unknown error.' });
        }
      });

      // Retired: all feedback decisions must use the versioned admin transaction.
      server.middlewares.use('/internal-api/review-person-feedback', (_request, response) => {
        jsonResponse(response, 410, { error: 'Feedback review moved to /internal/feedback-admin.' });
      });

      server.middlewares.use('/internal-api/review-identity-match', async (request, response) => {
        const devRequest = request as DevRequest;
        if (devRequest.method !== 'POST') {
          jsonResponse(response, 405, { error: 'Method not allowed.' });
          return;
        }

        try {
          const body = await readJsonBody(devRequest) as { sourcePersonId?: string; candidatePersonId?: string; action?: string };
          const sourcePersonId = body.sourcePersonId?.trim();
          const candidatePersonId = body.candidatePersonId?.trim();
          const action = body.action;

          const validAction = action === 'approve' || action === 'reject' || action === 'create';
          if (!sourcePersonId || !validAction || (action !== 'create' && !candidatePersonId)) {
            jsonResponse(response, 400, { error: 'sourcePersonId and action=approve|reject|create are required; candidatePersonId is required unless action=create.' });
            return;
          }

          const sourcePeople = await supabaseRest(
            'source_people?select=id,source_person_key,source_type,normalized_role,raw_name,alias,gender,party,position,district,election_year,source_name,source_url,source_payload&id=eq.' + encodeURIComponent(sourcePersonId) + '&limit=1',
          ) as {
            id: string;
            source_person_key: string;
            source_type: string;
            normalized_role: string | null;
            raw_name: string;
            alias: string | null;
            gender: string | null;
            party: string | null;
            position: string | null;
            district: string | null;
            election_year: number | null;
            source_name: string;
            source_url: string | null;
            source_payload: JsonObject | null;
          }[];
          const sourcePerson = sourcePeople[0];
          if (!sourcePerson) {
            jsonResponse(response, 404, { error: 'Source person not found.' });
            return;
          }

          // Check the stored source and actual target race before any identity/people write.
          // Rejection remains available; grassroots approval goes through the reviewed writer.
          if (action !== 'reject') {
            const targetRace = sourcePerson.source_payload?.targetRace as { id?: string } | undefined;
            let targetRaceType: string | null | undefined;
            if (targetRace?.id) {
              const targetRaces = await supabaseRest('races?select=race_type&id=eq.' + encodeURIComponent(targetRace.id) + '&limit=1') as { race_type: string }[];
              targetRaceType = targetRaces[0]?.race_type ?? null;
            }
            const blocked = grassrootsIdentityReviewBlockReason(sourcePerson, targetRaceType);
            if (blocked) {
              jsonResponse(response, 409, { error: blocked });
              return;
            }
          }
          const now = new Date().toISOString();
          const partyCandidateSource = parsePartyCandidateReviewSource(sourcePerson);
          let candidatePerson: { id: string; name: string; party: string | null; position: string | null; district: string | null };

          if (action === 'create') {
            const createdPeople = await supabaseRest('people?on_conflict=external_id', {
              method: 'POST',
              headers: { prefer: 'resolution=merge-duplicates,return=representation' },
              body: JSON.stringify({
                external_id: 'internal-review-source-' + sourcePerson.id,
                name: sourcePerson.raw_name,
                alias: sourcePerson.alias,
                gender: sourcePerson.gender ?? 'unknown',
                party: sourcePerson.party || null,
                position: sourcePerson.position,
                election_year: sourcePerson.election_year,
                district: sourcePerson.district,
                source_url: sourcePerson.source_url,
                is_public: partyCandidateSource === null,
                updated_at: now,
              }),
            }) as { id: string; name: string; party: string | null; position: string | null; district: string | null }[];
            candidatePerson = createdPeople[0];
          } else {
            const people = await supabaseRest(
              'people?select=id,name,party,position,district&id=eq.' + encodeURIComponent(candidatePersonId as string) + '&limit=1',
            ) as { id: string; name: string; party: string | null; position: string | null; district: string | null }[];
            candidatePerson = people[0];
          }

          if (!candidatePerson) {
            jsonResponse(response, 404, { error: action === 'create' ? 'New person could not be created.' : 'Candidate person not found.' });
            return;
          }

          const approved = action !== 'reject';
          await supabaseRest('person_identity_matches?on_conflict=source_person_id,person_id', {
            method: 'POST',
            headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
            body: JSON.stringify({
              source_person_id: sourcePersonId,
              person_id: candidatePerson.id,
              match_status: approved ? 'auto_matched' : 'rejected_match',
              score: approved ? 100 : 0,
              match_method: 'manual_internal_review',
              match_reason: action === 'create'
                ? 'created from official source via internal identity review queue'
                : approved
                  ? 'confirmed via internal identity review queue'
                  : 'rejected via internal identity review queue',
              evidence_json: {
                version: 'internal-identity-review-ui-v1',
                action,
                sourcePerson: {
                  id: sourcePerson.id,
                  sourcePersonKey: sourcePerson.source_person_key,
                  name: sourcePerson.raw_name,
                  sourceName: sourcePerson.source_name,
                  position: sourcePerson.position,
                  district: sourcePerson.district,
                },
                candidatePerson: {
                  id: candidatePerson.id,
                  name: candidatePerson.name,
                  party: candidatePerson.party,
                  position: candidatePerson.position,
                  district: candidatePerson.district,
                },
              },
              reviewed_by: 'local_internal_review',
              reviewed_at: now,
              updated_at: now,
            }),
          });

          if (approved) {
            const partyCandidateWrite = buildPartyCandidateReviewWrite(sourcePerson, candidatePerson.id, now);
            if (partyCandidateWrite) {
              await supabaseRest('candidates?on_conflict=external_id', {
                method: 'POST',
                headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
                body: JSON.stringify(partyCandidateWrite.candidate),
              });
              await supabaseRest('source_people?id=eq.' + encodeURIComponent(sourcePersonId), {
                method: 'PATCH',
                headers: { prefer: 'return=minimal' },
                body: JSON.stringify(partyCandidateWrite.sourcePatch),
              });
              await supabaseRest('person_claims?source_person_id=eq.' + encodeURIComponent(sourcePersonId), {
                method: 'PATCH',
                headers: { prefer: 'return=minimal' },
                body: JSON.stringify(partyCandidateWrite.claimPatch),
              });
            } else {
              await supabaseRest('source_people?id=eq.' + encodeURIComponent(sourcePersonId), {
                method: 'PATCH',
                headers: { prefer: 'return=minimal' },
                body: JSON.stringify({ is_public: true, updated_at: now }),
              });
              await supabaseRest('person_claims?source_person_id=eq.' + encodeURIComponent(sourcePersonId), {
                method: 'PATCH',
                headers: { prefer: 'return=minimal' },
                body: JSON.stringify(buildIdentityClaimLinkPatch(candidatePerson.id, now)),
              });
            }
          }

          jsonResponse(response, 200, { status: 'ok', action });
        } catch (error) {
          jsonResponse(response, internalErrorStatus(error), { error: error instanceof Error ? error.message : 'Unknown error.' });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  let publicAssetDisclosuresValidated = false;
  let profileAssets: ReturnType<typeof buildProfilePropertyShards> | undefined;
  const profileVirtualId = 'virtual:pow-property-profiles';
  return ({
  ...(mode === 'local-election-review' ? { server: { host: '127.0.0.1' } } : {}),
  plugins: [{
    name: 'exclude-local-data-progress',
    transformIndexHtml: {
      order: 'post',
      handler(html, context) {
        return context.server || !publicAssetDisclosuresValidated
          ? html
          : { html, tags: [{ tag: 'meta', attrs: { name: 'pow-public-asset-disclosures', content: '2026' }, injectTo: 'head' }] };
      },
    },
    resolveId(source) {
      if (source === profileVirtualId || source.startsWith(profileVirtualId + '/')) return '\0' + source;
    },
    load(id) {
      const virtualId = '\0' + profileVirtualId;
      if (id === virtualId) {
        const people = JSON.stringify(Array.from(profileAssets?.people ?? []));
        const loaders = Array.from(profileAssets?.shards.keys() ?? [], (bucket) =>
          JSON.stringify(bucket) + ': () => import(' + JSON.stringify(profileVirtualId + '/' + bucket) + ')').join(',');
        return 'const people = new Map(' + people + '); const loaders = {' + loaders + '};'
          + 'export function loadPropertyProfile(id) { const bucket = people.get(id);'
          + 'return bucket === undefined ? undefined : loaders[bucket]().then((module) => module.default); }';
      }
      if (id.startsWith(virtualId + '/')) {
        const shard = profileAssets?.shards.get(id.slice(virtualId.length + 1));
        if (shard) return 'export default ' + JSON.stringify(shard) + ';';
      }
    },
    configResolved(config) {
      if (config.env.VITE_ENABLE_PUBLIC_ASSET_DISCLOSURES !== 'true') return;
      const sha256 = (contents: Uint8Array) => createHash('sha256').update(contents).digest('hex');
      const readFile = (filename: string) => fs.readFileSync(path.resolve(config.root, 'src/release-data', filename));
      const expectedManifestHash = config.env.VITE_PUBLIC_ASSET_DISCLOSURES_MANIFEST_SHA256;
      const requiresPin = config.command === 'build' || expectedManifestHash !== undefined;
      if (requiresPin && !/^[0-9a-f]{64}$/.test(expectedManifestHash ?? '')) {
        throw new Error('Public asset disclosures require an explicitly pinned approval manifest SHA-256.');
      }
      const manifestBytes = readFile('property-manifest.json');
      if (requiresPin && sha256(manifestBytes) !== expectedManifestHash) throw new Error('Public asset disclosure manifest SHA-256 mismatch.');
      const manifest = JSON.parse(manifestBytes.toString('utf8'));
      if (manifest.schemaVersion !== 1 || manifest.year !== 2026 || !manifest.files || !manifest.counts) {
        throw new Error('Unsupported public asset disclosure manifest.');
      }
      const files = new Map<string, unknown[]>();
      for (const [filename, count] of [
        ['property-index.json', manifest.counts.candidates],
        ['property-categories.json', manifest.counts.summaries],
      ] as const) {
        const bytes = readFile(filename);
        if (sha256(bytes) !== manifest.files[filename]) throw new Error('Public asset disclosure SHA-256 mismatch: ' + filename);
        const rows = JSON.parse(bytes.toString('utf8'));
        if (!Array.isArray(rows) || rows.length === 0 || rows.length !== count) {
          throw new Error('Public asset disclosure counts mismatch: ' + filename);
        }
        files.set(filename, rows);
      }
      profileAssets = buildProfilePropertyShards(
        files.get('property-index.json') as Parameters<typeof buildProfilePropertyShards>[0],
        files.get('property-categories.json') as Parameters<typeof buildProfilePropertyShards>[1],
      );
      publicAssetDisclosuresValidated = config.command === 'build';
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue;
        const forbidden = Object.keys(output.modules).find(id =>
          /\/(?:pages\/InternalDataProgressPage|lib\/internalDataProgress|build\/internalDataProgress)\.[cm]?[jt]sx?(?:\?|$)/.test(id.replaceAll('\\', '/')));
        const localElectionReview = Object.keys(output.modules).some(id => /\/(?:pages\/Local(?:ElectionResults|PropertyDisclosures)Page\.[cm]?[jt]sx?|local-review\/)/.test(id.replaceAll('\\', '/')));
        if (localElectionReview) this.error('Local election review source included in build.');
        if (forbidden) this.error(`Local data-progress module included in build: ${forbidden}`);
      }
    },
  }, releaseGazetteRaceChunksPlugin(), react(), sites(), pwaShellVersionPlugin(), ...(mode === 'local-election-review' ? [] : [participationDevProxyPlugin(), internalReviewApiPlugin()])],
  });
});
