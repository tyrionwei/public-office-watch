import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { canonicalRaceId } from './data/raceAliases.mjs';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType, useParams } from 'react-router-dom';
import { GlobalChatWidget } from './components/GlobalChatWidget';
import { LanguageProvider, useI18n } from './i18n';
import { RouteMetadata } from './components/RouteMetadata';
import { publicDataReadyEvent, refreshConfiguredPublicDataProvider } from './lib/publicDataProviderFactory';
import { aboutPath, dataGuidancePath, electionsPath, homePath, internalFeedbackAdminPath, internalChatAdminPath, internalDataProgressPath, internalReviewQueuePath, internalUpdateAdminPath, partiesPath, peoplePath, propertyDisclosuresPath, officialLocalResultsPath, supportPath, updatesPath } from './routes/routePaths';
import { SelectedRegionProvider } from './selectedRegion';
import { ThemeProvider } from './theme';
import { VotingRegionProvider } from './votingRegion';

const HomePage = lazy(() => import('./pages/ArchiveHomePage').then((module) => ({ default: module.ArchiveHomePage })));
const ElectionExplorePage = lazy(() => import('./pages/HomePage').then((module) => ({ default: module.HomePage })));
const ArchivePledgesPage = lazy(() => import('./pages/ArchivePledgesPage').then(module => ({default:module.ArchivePledgesPage})));
const ArchiveWorkPage = lazy(() => import('./pages/ArchiveWorkPage').then(module => ({default:module.ArchiveWorkPage})));
const ArchiveLegislativeVotesPage = lazy(() => import('./pages/ArchiveLegislativeVotesPage').then(module => ({default:module.ArchiveLegislativeVotesPage})));
const ArchiveJusticePage = lazy(() => import('./pages/ArchiveJusticePage').then(module => ({default:module.ArchiveJusticePage})));
const PeoplePage = lazy(() => import('./pages/PeoplePage').then((module) => ({ default: module.PeoplePage })));
const PersonPage = lazy(() => import('./pages/PersonPage').then((module) => ({ default: module.PersonPage })));
const ElectionsPage = lazy(() => import('./pages/ElectionsPage').then((module) => ({ default: module.ElectionsPage })));
const ElectionEventPage = lazy(() => import('./pages/ElectionEventPage').then((module) => ({ default: module.ElectionEventPage })));
const RacePage = lazy(() => import('./pages/RacePage').then((module) => ({ default: module.RacePage })));
const PartiesPage = lazy(() => import('./pages/PartiesPage').then((module) => ({ default: module.PartiesPage })));
const PartyPage = lazy(() => import('./pages/PartyPage').then((module) => ({ default: module.PartyPage })));
const DataGuidancePage = lazy(() => import('./pages/DataGuidancePage').then((module) => ({ default: module.DataGuidancePage })));
const AboutPage = lazy(() => import('./pages/AboutPage').then((module) => ({ default: module.AboutPage })));
const SupportPage = lazy(() => import('./pages/SupportPage').then((module) => ({ default: module.SupportPage })));
const UpdatesPage = lazy(() => import('./pages/UpdatesPage').then((module) => ({ default: module.UpdatesPage })));
const RegionPage = lazy(() => import('./pages/RegionPage').then((module) => ({ default: module.RegionPage })));
const ElectionPage = lazy(() => import('./pages/ElectionPage').then((module) => ({ default: module.ElectionPage })));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage').then((module) => ({ default: module.NotFoundPage })));
const InternalChatAdminPage = lazy(() => import('./pages/InternalChatAdminPage').then((module) => ({ default: module.InternalChatAdminPage })));
const InternalFeedbackAdminPage = lazy(() => import('./pages/InternalFeedbackAdminPage').then((module) => ({ default: module.InternalFeedbackAdminPage })));
const InternalUpdateAdminPage = lazy(() => import('./pages/InternalUpdateAdminPage').then((module) => ({ default: module.InternalUpdateAdminPage })));

const OfficialLocalResultsPage = lazy(() => import('./pages/OfficialLocalResultsPage').then(module => ({ default: module.OfficialLocalResultsPage })));

const PublicPropertyDisclosuresPage = import.meta.env.VITE_ENABLE_PUBLIC_ASSET_DISCLOSURES === 'true'
  ? lazy(() => import('./pages/PublicPropertyDisclosuresPage').then((module) => ({ default: module.PublicPropertyDisclosuresPage })))
  : null;

const InternalReviewQueuePage = import.meta.env.DEV
  ? lazy(() => import('./pages/InternalReviewQueuePage').then((module) => ({ default: module.InternalReviewQueuePage })))
  : null;
const InternalDataProgressPage = import.meta.env.DEV
  ? lazy(() => import('./pages/InternalDataProgressPage').then((module) => ({ default: module.InternalDataProgressPage })))
  : null;

function PublicDataBootstrapScreen({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const { t } = useI18n();

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#050a16] p-6 text-slate-300">
      <section className="pixel-corners w-full max-w-md border border-line/70 bg-panel p-6">
        {failed ? (
          <div className="space-y-4">
            <h1 className="font-display text-xl text-white">{t('app.loadError')}</h1>
            <button
              type="button"
              onClick={onRetry}
              className="border border-accent/60 bg-accent/10 px-4 py-2 text-sm text-accent hover:border-accent hover:text-white"
            >
              {t('app.retry')}
            </button>
          </div>
        ) : (
          <div aria-live="polite">
            <p className="font-display text-sm text-white">{t('app.loading')}</p>
            <div className="mt-4 grid gap-2" aria-hidden="true">
              <span className="h-2 animate-pulse bg-line/70" />
              <span className="h-2 w-4/5 animate-pulse bg-line/50" />
            </div>
          </div>
        )}
      </section>
    </main>
  );
}

function RouteScrollRestoration() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positionsRef = useRef(new Map<string, number>());
  const previousPathnameRef = useRef(location.pathname);
  const urlKey = `${location.pathname}${location.search}`;

  useEffect(() => {
    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useEffect(() => {
    const savePosition = () => {
      positionsRef.current.set(location.key, window.scrollY);
      positionsRef.current.set(urlKey, window.scrollY);
    };
    window.addEventListener('scroll', savePosition, { passive: true });
    return () => window.removeEventListener('scroll', savePosition);
  }, [location.key, urlKey]);

  useEffect(() => {
    const pathnameChanged = previousPathnameRef.current !== location.pathname;
    const target = navigationType === 'POP'
      ? positionsRef.current.get(location.key) ?? positionsRef.current.get(urlKey) ?? 0
      : pathnameChanged ? 0 : null;
    previousPathnameRef.current = location.pathname;
    if (target === null) return;

    let frame = 0;
    let attempts = 0;
    const restore = () => {
      window.scrollTo(0, target);
      attempts += 1;
      if (attempts < 60 && Math.abs(window.scrollY - target) > 1) {
        frame = window.requestAnimationFrame(restore);
      }
    };
    frame = window.requestAnimationFrame(restore);
    return () => window.cancelAnimationFrame(frame);
  }, [location.key, location.pathname, navigationType, urlKey]);

  return null;
}

function AppRoutes({
  publicDataStatus,
  onRetry,
}: {
  publicDataStatus: 'loading' | 'ready' | 'error';
  onRetry: () => void;
}) {
  const location = useLocation();
  const isInternalAdminRoute = location.pathname === internalChatAdminPath()
    || location.pathname === internalUpdateAdminPath()
    || location.pathname === internalFeedbackAdminPath();

  if (publicDataStatus !== 'ready' && !isInternalAdminRoute) {
    return <PublicDataBootstrapScreen failed={publicDataStatus === 'error'} onRetry={onRetry} />;
  }

  return (
    <>
      <RouteMetadata />
      <Suspense fallback={<div className="min-h-screen bg-[#050a16]" />}>
        <Routes>
          <Route path={homePath()} element={<HomePage />} />
          <Route path={peoplePath()} element={<PeoplePage />} />
          <Route path="/people/:personId" element={<PersonPage />} />
          <Route path={electionsPath()} element={<ElectionsPage />} />
          <Route path="/elections/explore" element={<ElectionExplorePage />} />
          <Route path="/pledges" element={<ArchivePledgesPage />} />
          <Route path="/legislative-work" element={<ArchiveWorkPage />} />
          <Route path="/legislative-work/votes" element={<ArchiveLegislativeVotesPage />} />
          <Route path="/justice" element={<ArchiveJusticePage />} />
          <Route path="/elections/events/:eventKey" element={<ElectionEventPage />} />
          {PublicPropertyDisclosuresPage ? <Route path={propertyDisclosuresPath()} element={<PublicPropertyDisclosuresPage />} /> : null}
          <Route path="/elections/races/:raceId" element={<CanonicalRaceRoute />} />
          <Route path={partiesPath()} element={<PartiesPage />} />
          <Route path="/parties/:partySlug" element={<PartyPage />} />
          <Route path={dataGuidancePath()} element={<DataGuidancePage />} />
          <Route path={aboutPath()} element={<AboutPage />} />
          <Route path={supportPath()} element={<SupportPage />} />
          <Route path={updatesPath()} element={<UpdatesPage />} />
          <Route path="/regions/:regionId" element={<RegionPage />} />
          <Route path={officialLocalResultsPath} element={<OfficialLocalResultsPage />} />
          <Route path="/elections/:electionId" element={<ElectionPage />} />
          <Route path={internalChatAdminPath()} element={<InternalChatAdminPage />} />
          <Route path={internalFeedbackAdminPath()} element={<InternalFeedbackAdminPage />} />
          <Route path={internalUpdateAdminPath()} element={<InternalUpdateAdminPage />} />
          {InternalReviewQueuePage ? <Route path={internalReviewQueuePath()} element={<InternalReviewQueuePage />} /> : null}
          {InternalDataProgressPage ? <Route path={internalDataProgressPath()} element={<InternalDataProgressPage />} /> : null}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
      {publicDataStatus === 'ready' && !isInternalAdminRoute ? <GlobalChatWidget suppressAutoNudge={location.pathname === homePath()} /> : null}
    </>
  );
}

function App() {
  const [, setPublicDataVersion] = useState(0);
  const [publicDataStatus, setPublicDataStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [refreshAttempt, setRefreshAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setPublicDataStatus('loading');
    const handlePublicDataReady = () => setPublicDataVersion((version) => version + 1);
    window.addEventListener(publicDataReadyEvent, handlePublicDataReady);

    void refreshConfiguredPublicDataProvider()
      .then(() => {
        if (!active) return;
        setPublicDataStatus('ready');
        setPublicDataVersion((version) => version + 1);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setPublicDataStatus('error');
        if (import.meta.env.DEV) {
          console.warn('Failed to refresh public data snapshot', error);
        }
      });

    return () => {
      active = false;
      window.removeEventListener(publicDataReadyEvent, handlePublicDataReady);
    };
  }, [refreshAttempt]);

  return (
    <ThemeProvider>
      <BrowserRouter>
        <RouteScrollRestoration />
        <LanguageProvider>
          <VotingRegionProvider>
            <SelectedRegionProvider>
              <AppRoutes
                publicDataStatus={publicDataStatus}
                onRetry={() => setRefreshAttempt((attempt) => attempt + 1)}
              />
            </SelectedRegionProvider>
          </VotingRegionProvider>
        </LanguageProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}

export default App;

function CanonicalRaceRoute() {
  const { raceId } = useParams();
  const { search, hash } = useLocation();
  const canonical = raceId ? canonicalRaceId(raceId) : null;
  return canonical && canonical !== raceId
    ? <Navigate to={{ pathname: '/elections/races/' + canonical, search, hash }} replace />
    : <RacePage />;
}
