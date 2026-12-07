# 2026-12-07 POW production audit follow-up

## Change order

1. **Timeouts:** Materialize active race and election eligibility once for the party candidate view. Its security barrier, existing columns, eligibility, ordering in the caller, exact counts and grants stay as they were. Pause the education distribution chart and its automatic RPC on election overview pages. The database function and person profile education stay unchanged.
2. **Slow regional reads:** Start the regional branch of the home and region responses with public races by the matched region slug. Preserve public and canonical race/election checks, separate race-type eligibility, limits and sorting; national home selection is unchanged. Party demographics/legal statistics completed in about 0.4 seconds in a later database probe; do not change those functions, asset documents, or issue results on one slow browser sample.
3. **Mobile:** Allow single-column grids to shrink and safely truncate labels. Add independent production checks for DPP, KMT, and the 360px election index; also verify that browsing the 2022 overview does not call the paused education RPC. Existing homepage thresholds remain unchanged.

## Pre-release evidence and remaining gates

- Read-only production comparison of the old and proposed party view: 17,492 rows on each side and zero differences using EXCEPT ALL. DPP 723, KMT 1,929, TPP aliases 98; unknown party empty. The proposed read-only execution plan used the existing party index. This was not a check of the live replacement view.
- Education (diagnostic only): 19,747 candidacies, of which 19,132 (96.9%) were unknown. The proposed query produced all nine expected counts when successful but exceeded the 5-second budget in two of three read-only probes. The proposed function change is not part of this release. Revisit chart design and performance after coverage improves.
- Regional home and region RPCs: full before/after JSON matched in 32 inputs each (every stored top-level regional slug plus null and unknown). Taipei point samples varied; the optimized region query was 10–194 ms vs a 1,208 ms baseline sample, not a production SLA. Warm regional home difference did not show a reliable speedup.
- TypeScript, mock Vite build and lint passed locally. In Chrome with the built branch, 320/360/390/768/1280px did not overflow. Previewing the exact CSS class changes in a read-only production browser gave 385 → 360px in the same 360px viewport, with all 44 live election cards retained. This did not change production.
- Before any production write/merge, apply migrations in an isolated or staging environment with representative data and measure the complete authenticated-as-anon PostgREST responses, for both major parties and Taipei regional reads. Confirm the 2022 overview still opens without requesting the paused data. Re-run the real post-deploy checks only after an approved deploy.

## CI audit (still separate from live acceptance)

- The first-party build is compiled once with the mock provider and the independently approved asset-disclosure manifest pinned. The sharing, mobile, polling-place, release-data and offline browser suites use that same bundle. PR CI requests no production credentials and does not exercise writes.
- The person-claim fixture starts without the normal build config. Its two missing generated imports use empty data only in that isolated fixture; malformed claims, request retries and family relationships still run against the actual person UI. Dependencies are predeclared to avoid restarting in the middle of a test. The built bundle uses the real release plugins.
- Browser checks cover visible official policy and its source link, mobile property year/office/district filters, sort changes, categories and reopening the share link, and election-card sizing at 360 px. Existing browser gates still cover polling place/landmark notices, mobile navigation, campaign sharing, support and PWA offline recovery. Other gates retain lint, data/read contracts, published exposure, dependency audit, and election/monitor data tooling.
- Removed the credential-free invocation of the live legacy-view check: it reported a skip and exited successfully. The separately runnable check still exists; a PR run must not claim actual database permissions, migrations, payments or production response-time validation.

## Follow-up browser timing (2026-12-07)

This is a read-only baseline of the deployed build, not verification of the draft migrations. Chrome on the connected desktop, 390 px viewport, a fresh anonymous context per visit, no network or CPU throttling. Twelve pages twice, then three targeted follow-ups to permit additional known-read RPCs and confirm errors. An aborted unallowlisted request is not a production error. These are small samples, not percentiles.

| Area | Observed | Disposition |
| --- | --- | --- |
| Major party candidate lists | DPP and KMT returned 500 in 4/4 initial visits (5.35–6.25 s HTTP). KMT follow-up also returned SQLSTATE 57014. | Candidate-view fix already in this PR; repeat anonymous HTTP and visible list checks after candidate migration is validated. |
| Party people/legal stats | DPP 3.55–4.09 s; KMT 0.99 s on one visit, both requests timed out on another and returned SQLSTATE 57014 together again on the follow-up. | Not fixed by the active-candidate view change. Measure the two queries separately and together; consider loading these supplemental sections on demand or caching them. |
| 2026 race filing links | New Hsinchu City District 2 probe: candidate_asset_documents_for took 5.49 s and returned SQLSTATE 57014; registration names 2.85 s. | One affected race confirmed; inspect query and try another race before generalizing. Keep access to the original PDFs. |
| Regional and profile reads | Taipei detail 0.78–1.29 s API; proposed regional SQL is in PR but not live. One person profile took 0.58 and 3.47 s, with its slow visit reaching 4.03 s LCP. | Check same profile and another before judging recurrence. Keep home and regional work separate. |
| Static pages | First-visit same-origin JS: 2026 results ~711 KiB (417 KiB results chunk), property disclosures ~547 KiB (277 KiB page chunk), home ~450 KiB (128 KiB county map). | Not a functional failure in these local-network samples; next mobile weight targets are result-text chunks by race and progressively loading property details, keeping filter/sort semantics intact. |

The live 2022 chart request still timed out on both baseline visits; the draft browser fixture confirms that neither entry nor region changes call it. No database change is necessary to pause the chart.
