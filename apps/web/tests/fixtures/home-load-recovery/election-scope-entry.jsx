import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { HomePage } from '../../../src/pages/HomePage';
import { ElectionsPage } from '../../../src/pages/ElectionsPage';

const taipei = { id: 'taipei-city', publicRegionId: 'taipei-city', label: '臺北市', level: 'county_city', parentId: null };
const national = {
  id: 'national-referendum-23', electionId: 'national-referendum',
  title: '全國性公民投票第23案', region: '全國', regionId: 'taiwan',
  date: '2027-03-20', status: 'announced', raceType: 'referendum', partyTag: 'unknown', partyLabel: '未知',
};
const local = {
  ...national, id: 'taipei-referendum-1', electionId: 'local-referendum',
  title: '臺北市地方公民投票第1案', region: '臺北市', regionId: 'taipei-city',
};
const presidential = {
  ...national, id: 'presidential-race', title: '2028 總統副總統選舉', raceType: 'president', date: '2028-01-15',
};
const mayor = { ...local, id: 'taipei-mayor', electionId: 'local-office', title: '臺北市長選舉', raceType: 'municipality_mayor', date: '2027-12-01' };
const params = new URLSearchParams(window.location.search);
const presidentialStatus = params.get('presidential');
const presidentialElection = {
  election_id: 'general-2028', name: '2028 總統副總統選舉', year: 2028, election_type: 'presidential',
  voting_date: '2028-01-15', status: presidentialStatus,
};
function snapshot(race, generalElection = null) {
  return {
    ticker: race ? { title: race.title, date: race.date, electionId: race.electionId } : { title: '', date: '', electionId: null },
    generalElection,
    regions: [], stageRegions: [taipei], stageRegionSummaries: [],
    upcomingRaces: race === national ? [presidential, national] : race === local && params.has('mixed') ? [mayor, local] : race ? [race] : [], candidateSummaries: [], seatDistribution: [], dataPrinciples: [],
  };
}
window.__electionScopeProvider = {
  getHomePageData: () => snapshot(),
  loadHomePageData: async (region) => presidentialStatus ? snapshot(null, presidentialElection)
    : snapshot(region === 'taipei-city' ? local : national),
  loadRaceDetail: async () => ({ referendumQuestion: null }),
  loadElectionIndex: async () => ({
    elections: [presidentialElection],
    raceSummaries: [],
  }),
};
const { pathname, search } = window.location;
createRoot(document.getElementById('root')).render(
  <MemoryRouter initialEntries={[pathname + search]}>
    {pathname === '/elections' ? <ElectionsPage /> : <HomePage />}
  </MemoryRouter>,
);
