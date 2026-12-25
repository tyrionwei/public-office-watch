import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n, type TranslationKey } from '../i18n';
import { platformItemsForClaim } from '../lib/candidatePlatform';
import { buildPolicyShareUrl, matchingPolicyShareAnchor, policyShareAnchorId } from '../lib/socialSharing';
import { ShareButton } from './ShareButton';
import { ReviewedPledgeEvidence, ReviewedPledgeEvidenceNote } from './ReviewedPledgeEvidence';
import { reviewedPledgeClaimMatches, reviewedPledgeDisplayMatches } from './reviewedPledgeEvidenceGate';
import {writtenLoadedShareBindingsMatch} from './reviewedPledgeWrittenSession5Gate';
import {
  fulfillmentPercent,
  loadPlatformFulfillment,
  platformFulfillmentStatuses,
  platformFulfillmentSummaryMinimumVotes,
  summarizePlatformFulfillment,
  submitPlatformFulfillmentVote,
  withdrawPlatformFulfillmentVote,
  type PlatformFulfillmentItem,
  type PlatformFulfillmentParticipation,
  type PlatformFulfillmentStatus,
} from '../lib/platformFulfillment';
import type { PublicPersonClaim } from '../types/publicViews';

type StatusPresentation = {
  label: TranslationKey;
  button: string;
  segment: string;
  dot: string;
};

const statusPresentation: Record<PlatformFulfillmentStatus, StatusPresentation> = {
  fulfilled: {
    label: 'person.fulfillment.fulfilled',
    button: 'theme-vote-fulfilled border-emerald-400/60 text-emerald-200 hover:bg-emerald-400/10',
    segment: 'bg-emerald-400',
    dot: 'bg-emerald-400',
  },
  in_progress: {
    label: 'person.fulfillment.inProgress',
    button: 'theme-vote-progress border-cyan-400/60 text-cyan-100 hover:bg-cyan-400/10',
    segment: 'bg-cyan-400',
    dot: 'bg-cyan-400',
  },
  not_fulfilled: {
    label: 'person.fulfillment.notFulfilled',
    button: 'theme-vote-unfulfilled border-rose-400/60 text-rose-200 hover:bg-rose-400/10',
    segment: 'bg-rose-400',
    dot: 'bg-rose-400',
  },
  insufficient_information: {
    label: 'person.fulfillment.insufficientInformation',
    button: 'theme-vote-unknown border-slate-400/60 text-slate-200 hover:bg-slate-300/10',
    segment: 'bg-slate-400',
    dot: 'bg-slate-400',
  },
};

type PolicyShareContext = {
  personId: string;
  personName: string;
};

function PolicyShareButton({
  targetId,
  itemKey,
  context,
  content,
  className,
}: {
  targetId: string;
  itemKey: string;
  context: PolicyShareContext;
  content: string;
  className?: string;
}) {
  const { t } = useI18n();
  const url = buildPolicyShareUrl(
    window.location.origin,
    context.personId,
    targetId,
    itemKey,
  );
  return (
    <ShareButton
      title={t('share.policyTitle', { person: context.personName })}
      text={t('share.policyText', { person: context.personName })}
      url={url}
      imageEyebrow={t('share.policyEyebrow')}
      imageBody={content}
      imageAlt={t('share.policyPreviewAlt')}
      imageFileName="policy.png"
      className={className}
    />
  );
}

function StaticPlatformItems({
  items,
  targetId,
  shareContext,
  sharedAnchor,
  reviewedEvidence = false,
  reviewedWrittenEvidence = false,
}: {
  items: string[];
  reviewedEvidence?: boolean;
  reviewedWrittenEvidence?: boolean;
  sharedAnchor: string | null;
  targetId: string;
  shareContext?: PolicyShareContext;
}) {
  return items.length > 0 ? (
    <ol className="mt-3 max-h-[34rem] list-decimal space-y-3 overflow-auto pl-5 pr-2 text-sm leading-6 text-slate-200">
      {items.map((item, index) => {
        const itemKey = `static-${index + 1}`;
        const anchor = policyShareAnchorId(targetId, itemKey);
        const selected = sharedAnchor === anchor;
        return (
          <li
            id={anchor}
            key={`${targetId}:${index}`}
            data-policy-share-target={selected ? 'true' : undefined}
            className={`scroll-mt-24 ${selected ? 'bg-accent/10 ring-1 ring-inset ring-accent/60' : ''}`}
          >
            <div className="flex items-start justify-between gap-3">
              <span data-testid="platform-promise" className="min-w-0 break-words">{item}</span>
              {shareContext ? (
                <PolicyShareButton
                  targetId={targetId}
                  itemKey={itemKey}
                  context={shareContext}
                  content={item}
                />
              ) : null}
            </div>
            {reviewedEvidence ? <ReviewedPledgeEvidence ordinal={index + 1} includeWritten={reviewedWrittenEvidence} /> : null}
          </li>
        );
      })}
    </ol>
  ) : null;
}

function PlatformFulfillmentLegend() {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-[10px] text-slate-400" aria-label={t('person.fulfillment.legend')}>
      {platformFulfillmentStatuses.map((status) => (
        <span key={status} className="inline-flex items-center gap-1">
          <span className={`h-2 w-2 ${statusPresentation[status].dot}`} aria-hidden="true" />
          {t(statusPresentation[status].label)}
        </span>
      ))}
    </div>
  );
}

function VoteButtons({
  selected,
  savingStatus,
  busy,
  enabled,
  onVote,
}: {
  selected?: PlatformFulfillmentStatus;
  savingStatus?: PlatformFulfillmentStatus;
  busy: boolean;
  enabled: boolean;
  onVote: (status: PlatformFulfillmentStatus) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="grid shrink-0 grid-cols-2 gap-1.5 sm:grid-cols-4" role="group" aria-label={t('person.fulfillment.question')}>
      {platformFulfillmentStatuses.map((status) => (
        <button
          key={status}
          type="button"
          disabled={busy || !enabled}
          aria-pressed={selected === status}
          onClick={() => onVote(status)}
          className={[
            'theme-vote-button min-h-9 border px-2 py-1 text-[11px] transition focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:cursor-wait disabled:opacity-50',
            statusPresentation[status].button,
            selected === status ? 'bg-white/10 ring-1 ring-white/30' : 'bg-bg/50',
          ].join(' ')}
        >
          {savingStatus === status
            ? t('person.fulfillment.saving')
            : t(statusPresentation[status].label)}
        </button>
      ))}
    </div>
  );
}

function ResultBar({
  item,
  countLabel,
}: {
  item: PlatformFulfillmentItem;
  countLabel?: string;
}) {
  const { t } = useI18n();
  const description = platformFulfillmentStatuses
    .map((status) => {
      const percentage = fulfillmentPercent(item.counts[status], item.totalCount);
      return `${t(statusPresentation[status].label)} ${percentage.toFixed(1)}%`;
    })
    .join('、');

  return (
    <>
      <div
        className="flex h-3 min-w-24 flex-1 overflow-hidden bg-line/35"
        role="img"
        aria-label={t('person.fulfillment.resultAria', { result: description })}
      >
        {platformFulfillmentStatuses.map((status) => {
          const percentage = fulfillmentPercent(item.counts[status], item.totalCount);
          if (percentage <= 0) return null;
          return (
            <span
              key={status}
              className={statusPresentation[status].segment}
              style={{ width: `${percentage}%` }}
              title={`${t(statusPresentation[status].label)} ${percentage.toFixed(1)}%`}
            />
          );
        })}
      </div>
      <span className="shrink-0 text-[10px] text-slate-500">
        {countLabel ?? t('person.fulfillment.voteCount', { count: item.totalCount })}
      </span>
    </>
  );
}

function ResultControls({
  item,
  visible,
  hasOwnVote,
  withdrawing,
  busy,
  votingIsOpen,
  onToggle,
  onWithdraw,
}: {
  item: PlatformFulfillmentItem;
  visible: boolean;
  hasOwnVote: boolean;
  withdrawing: boolean;
  busy: boolean;
  votingIsOpen: boolean;
  onToggle: () => void;
  onWithdraw: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex min-w-0 items-center gap-2 lg:min-w-[310px]">
      {visible ? (
        <ResultBar item={item} />
      ) : (
        <div
          className="h-3 min-w-24 flex-1 bg-line/35"
          data-testid="fulfillment-result-placeholder"
          aria-hidden="true"
        />
      )}
      {!hasOwnVote ? (
        <button
          type="button"
          onClick={onToggle}
          className="shrink-0 text-[11px] text-accent hover:text-white focus:outline-none focus:ring-2 focus:ring-accent/50"
        >
          {t(visible ? 'person.fulfillment.hideResults' : 'person.fulfillment.viewResults')}
        </button>
      ) : null}
      {hasOwnVote ? (
        <button
          type="button"
          disabled={busy || !votingIsOpen}
          onClick={onWithdraw}
          className="shrink-0 text-[11px] text-slate-400 hover:text-white focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:cursor-wait disabled:opacity-50"
        >
          {t(withdrawing ? 'person.fulfillment.withdrawing' : 'person.fulfillment.withdraw')}
        </button>
      ) : null}
    </div>
  );
}

function formatEligibilityDate(value: string | null, locale: string) {
  if (!value) return null;
  const date = new Date(value + 'T00:00:00Z');
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

type PlatformFulfillmentListProps = {
  claim: PublicPersonClaim;
  viewedPersonId?: string;
  title: string;
  shareContext?: PolicyShareContext;
} | {
  targetId: string;
  staticItems?: string[];
  title: string;
  votingBlockedReason?: 'party_threshold';
  shareContext?: PolicyShareContext;
};

export function PlatformFulfillmentList(props: PlatformFulfillmentListProps) {
  const targetId = 'targetId' in props ? props.targetId : props.claim.claim_id;
  return <TargetPlatformFulfillmentList key={targetId} {...props} />;
}

// Loaded results, controls and ongoing operations belong to one target lifetime.
function TargetPlatformFulfillmentList(props: PlatformFulfillmentListProps) {
  const { title, shareContext } = props;
  const targetId = 'targetId' in props ? props.targetId : props.claim.claim_id;
  const staticItems = 'targetId' in props
    ? props.staticItems ?? []
    : platformItemsForClaim(props.claim);
  const reviewedEvidence = 'claim' in props && reviewedPledgeClaimMatches(props.claim, staticItems)
    && (!shareContext || shareContext.personId === props.claim.person_id);
  const reviewedWrittenEvidence = reviewedEvidence && !('targetId' in props) && 'claim' in props && props.viewedPersonId === props.claim.person_id && shareContext?.personId === props.viewedPersonId;
  const claimHasOriginalText = 'claim' in props && Boolean((
    typeof props.claim.claim_json.platformText === 'string'
      ? props.claim.claim_json.platformText
      : props.claim.claim_value
  )?.trim());
  const votingBlockedReason = 'targetId' in props
    ? props.votingBlockedReason
    : undefined;
  const { t, language } = useI18n();
  const activeRef = useRef(false);
  const operationInFlightRef = useRef(false);
  const [participation, setParticipation] = useState<PlatformFulfillmentParticipation | null>(null);
  const [loading, setLoading] = useState(true);
  const [sharedAnchor, setSharedAnchor] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [visibleResultKeys, setVisibleResultKeys] = useState<Set<string>>(() => new Set());
  const [savingVote, setSavingVote] = useState<{
    itemKey: string;
    status: PlatformFulfillmentStatus;
  } | null>(null);
  const [withdrawingKey, setWithdrawingKey] = useState<string | null>(null);
  const [error, setError] = useState<{
    itemKey: string;
    kind: 'submit' | 'withdraw';
  } | null>(null);

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setParticipation(null);
    setLoadFailed(false);
    setError(null);
    setVisibleResultKeys(new Set());
    void loadPlatformFulfillment(targetId)
      .then((result) => {
        if (active) setParticipation(result);
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        setLoadFailed(true);
        if (import.meta.env.DEV) {
          console.warn('Failed to load platform fulfilment voting', loadError);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [targetId, loadAttempt]);

  useEffect(() => {
    const update = () => setSharedAnchor(matchingPolicyShareAnchor(window.location.search, window.location.hash, targetId));
    update();
    window.addEventListener('hashchange', update);
    window.addEventListener('popstate', update);
    return () => {
      window.removeEventListener('hashchange', update);
      window.removeEventListener('popstate', update);
    };
  }, [targetId]);

  useEffect(() => {
    if (loading || !sharedAnchor) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(sharedAnchor);
      if (target?.dataset.policyShareTarget === 'true') target.scrollIntoView({ block: 'center' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, sharedAnchor]);

  const items = useMemo(() => participation?.items ?? [], [participation]);
  const overallSummary = useMemo(() => summarizePlatformFulfillment(items), [items]);
  const reviewedLoadedEvidence = !loading && reviewedEvidence && participation?.claimId === targetId
    && reviewedPledgeDisplayMatches(items.map(item => item.promiseText));
  const reviewedLoadedWrittenEvidence = reviewedLoadedEvidence && reviewedWrittenEvidence && writtenLoadedShareBindingsMatch(targetId,items);
  const votingIsOpen = participation?.votingIsOpen === true && !votingBlockedReason;
  const overallResult: PlatformFulfillmentItem = {
    itemKey: 'overall',
    displayOrder: 0,
    promiseText: '',
    counts: overallSummary.counts,
    totalCount: overallSummary.totalCount,
  };

  const openDate = formatEligibilityDate(
    participation?.votingOpensOn ?? null,
    language,
  );

  async function handleVote(
    itemKey: string,
    status: PlatformFulfillmentStatus,
    currentStatus?: PlatformFulfillmentStatus,
  ) {
    if (!activeRef.current || operationInFlightRef.current || !votingIsOpen || status === currentStatus) return;
    operationInFlightRef.current = true;
    setSavingVote({ itemKey, status });
    setError(null);
    try {
      await submitPlatformFulfillmentVote(targetId, itemKey, status);
      if (!activeRef.current) return;
      const refreshed = await loadPlatformFulfillment(targetId);
      if (!activeRef.current) return;
      setParticipation(refreshed);
    } catch (submitError: unknown) {
      if (!activeRef.current) return;
      if (import.meta.env.DEV) {
        console.warn('Failed to submit platform fulfilment vote', submitError);
      }
      setError({ itemKey, kind: 'submit' });
    } finally {
      operationInFlightRef.current = false;
      if (activeRef.current) setSavingVote(null);
    }
  }

  async function handleWithdraw(itemKey: string) {
    if (!activeRef.current || operationInFlightRef.current || !votingIsOpen) return;
    operationInFlightRef.current = true;
    setWithdrawingKey(itemKey);
    setError(null);
    try {
      await withdrawPlatformFulfillmentVote(targetId, itemKey);
      if (!activeRef.current) return;
      const refreshed = await loadPlatformFulfillment(targetId);
      if (!activeRef.current) return;
      setParticipation(refreshed);
      setVisibleResultKeys((current) => {
        const next = new Set(current);
        next.delete(itemKey);
        return next;
      });
    } catch (withdrawError: unknown) {
      if (!activeRef.current) return;
      if (import.meta.env.DEV) {
        console.warn('Failed to withdraw platform fulfilment vote', withdrawError);
      }
      setError({ itemKey, kind: 'withdraw' });
    } finally {
      operationInFlightRef.current = false;
      if (activeRef.current) setWithdrawingKey(null);
    }
  }

  function toggleResult(itemKey: string) {
    setVisibleResultKeys((current) => {
      const next = new Set(current);
      if (next.has(itemKey)) next.delete(itemKey);
      else next.add(itemKey);
      return next;
    });
  }

  const allResultsVisible = items.length > 0
    && items.every((item) => visibleResultKeys.has(item.itemKey));

  function toggleAllResults() {
    if (allResultsVisible) {
      setVisibleResultKeys(new Set());
      return;
    }
    setVisibleResultKeys(new Set(items.map((item) => item.itemKey)));
  }

  if (!participation?.available) {
    return (
      <>
        <h3 data-platform-target={targetId} data-platform-state={loading ? 'loading' : loadFailed ? 'error' : 'unavailable'} className="text-sm font-semibold text-white">{title}</h3>
        <StaticPlatformItems
          items={staticItems}
          targetId={targetId}
          sharedAnchor={sharedAnchor}
          shareContext={loading ? undefined : shareContext}
          reviewedEvidence={!loading && reviewedEvidence}
          reviewedWrittenEvidence={!loading && reviewedWrittenEvidence}
        />
        {!loading && reviewedEvidence ? <ReviewedPledgeEvidenceNote includeWritten={reviewedWrittenEvidence} /> : null}
        {loading ? <p className="mt-2 text-[10px] text-slate-500">{t('person.fulfillment.loading')}</p> : null}
        {!loading && !loadFailed && 'claim' in props ? (
          <p className="mt-3 text-sm leading-6 text-slate-400" data-testid="platform-content-state">
            {staticItems.length > 0
              ? t('person.platform.itemsPendingVote')
              : t(claimHasOriginalText ? 'person.platform.reviewPending' : 'person.noContent')}
          </p>
        ) : null}
        {loadFailed ? (
          <div className="mt-2 text-xs text-rose-300" role="alert">
            <p>{t('person.fulfillment.loadError')}</p>
            <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)} className="mt-2 min-h-11 text-accent underline underline-offset-4">
              {t('app.retry')}
            </button>
          </div>
        ) : null}
      </>
    );
  }

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h3 data-platform-target={targetId} data-platform-state={loading ? 'loading' : 'available'} className="text-sm font-semibold text-white">{title}</h3>
        {votingIsOpen ? (
          <div className="flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={toggleAllResults}
              className="text-[11px] text-accent hover:text-white focus:outline-none focus:ring-2 focus:ring-accent/50"
            >
              {t(allResultsVisible
                ? 'person.fulfillment.hideAllResults'
                : 'person.fulfillment.viewAllResults')}
            </button>
            <PlatformFulfillmentLegend />
          </div>
        ) : null}
      </div>
      <div className="mt-3 border-b border-line/60 pb-2">
        {votingIsOpen ? (
          <section
            className="mt-3 border border-line/70 bg-bg/35 p-3"
            data-testid="fulfillment-overall-summary"
          >
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs font-semibold text-slate-200">{t('person.fulfillment.overallDistribution')}</p>
              <span className="text-[10px] text-slate-500">{t('person.fulfillment.summaryProgress', { qualified: overallSummary.qualifyingItemCount, total: overallSummary.itemCount })}</span>
            </div>
            {overallSummary.ready ? (
              <div className="mt-2 flex min-w-0 items-center gap-2">
                <ResultBar item={overallResult} countLabel={t('person.fulfillment.summaryVoteCount', { count: overallSummary.totalVoteCount })} />
              </div>
            ) : (
              <p className="mt-2 text-[11px] leading-5 text-slate-400">{t('person.fulfillment.summaryPending', { count: platformFulfillmentSummaryMinimumVotes })}</p>
            )}
          </section>
        ) : null}
        {votingIsOpen ? (
          <p className="text-[10px] leading-4 text-slate-500">{t('person.fulfillment.disclaimer')}</p>
        ) : null}
        <div
          className="mt-1 flex flex-wrap items-start justify-between gap-x-4 gap-y-1"
          data-testid="fulfillment-voting-schedule"
        >
          <p className="text-[10px] leading-4 text-slate-400">
            {t('person.fulfillment.votingRule')}
          </p>
          {votingBlockedReason === 'party_threshold' ? (
            <p className="text-[10px] leading-4 text-amber-200" data-testid="party-threshold-voting-locked">
              {t('person.fulfillment.partyThresholdLocked')}
            </p>
          ) : openDate ? (
            <p className={`text-[10px] leading-4 ${
              votingIsOpen ? 'text-slate-500' : 'text-amber-200'
            }`}>
              {t(
                votingIsOpen
                  ? 'person.fulfillment.votingDates'
                  : 'person.fulfillment.votingDatesLocked',
                { openDate },
              )}
            </p>
          ) : (
            <p className="text-[10px] leading-4 text-amber-200">
              {t('person.fulfillment.votingDateMissing')}
            </p>
          )}
        </div>
      </div>
      {reviewedLoadedEvidence ? <ReviewedPledgeEvidenceNote includeWritten={reviewedLoadedWrittenEvidence} /> : null}
      <ol className="mt-2 max-h-[34rem] list-decimal divide-y divide-line/50 overflow-auto pl-5 pr-2 text-sm text-slate-200">
        {items.map((item, index) => {
          const ownVote = participation.ownVotes[item.itemKey];
          const itemSavingVote = savingVote?.itemKey === item.itemKey
            ? savingVote.status
            : undefined;
          const withdrawing = withdrawingKey === item.itemKey;
          const anchor = policyShareAnchorId(targetId, item.itemKey);
          const selected = sharedAnchor === anchor;
          return (
            <li
              id={anchor}
              key={item.itemKey}
              data-policy-share-target={selected ? 'true' : undefined}
              className={`scroll-mt-24 py-3 pl-1 ${selected ? 'bg-accent/10 ring-1 ring-inset ring-accent/60' : ''}`}
            >
              <div className={votingIsOpen
                ? 'grid gap-2 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start'
                : ''}
              >
                <div className={votingIsOpen
                  ? 'flex min-w-0 items-start justify-between gap-3'
                  : 'grid min-w-0 gap-2'}
                >
                  <p className="min-w-0 flex-1 leading-6" data-testid="platform-promise">{item.promiseText}</p>
                  {shareContext ? (
                    <PolicyShareButton
                      targetId={targetId}
                      itemKey={item.itemKey}
                      context={shareContext}
                      content={item.promiseText}
                      className={votingIsOpen ? undefined : 'justify-self-end'}
                    />
                  ) : null}
                </div>
                {votingIsOpen ? (
                  <div className="grid gap-2">
                    <VoteButtons
                      selected={ownVote}
                      savingStatus={itemSavingVote}
                      busy={Boolean(savingVote || withdrawingKey)}
                      enabled={votingIsOpen}
                      onVote={(status) => void handleVote(item.itemKey, status, ownVote)}
                    />
                    <ResultControls
                      item={item}
                      visible={Boolean(ownVote) || visibleResultKeys.has(item.itemKey)}
                      hasOwnVote={Boolean(ownVote)}
                      withdrawing={withdrawing}
                      busy={Boolean(savingVote || withdrawingKey)}
                      votingIsOpen={votingIsOpen}
                      onToggle={() => toggleResult(item.itemKey)}
                      onWithdraw={() => void handleWithdraw(item.itemKey)}
                    />
                  </div>
                ) : null}
              </div>
              {reviewedLoadedEvidence ? <ReviewedPledgeEvidence ordinal={index + 1} includeWritten={reviewedLoadedWrittenEvidence} /> : null}
              {error?.itemKey === item.itemKey ? (
                <p className="mt-1 text-xs text-rose-300" role="alert">
                  {t(error.kind === 'withdraw'
                    ? 'person.fulfillment.withdrawError'
                    : 'person.fulfillment.submitError')}
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </>
  );
}
