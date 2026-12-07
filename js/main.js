// Entry point: route table and bottom navigation.
//
// Module boundaries (see docs/architecture.md):
//   js/core/   router, data loading, search, sharing — shared by everything
//   js/mol/    molecule viewers (3D/2D), RDKit loader — M1–M3
//   js/views/  one file per screen
//   js/periodic/  periodic table, electron configuration, bonds — M4
//                 (uses only js/core/, never js/mol/)
import { route, startRouter, parseHash } from './core/router.js';
import { hydrateIcons } from './core/icons.js';
import { initPresent, syncPresentFromUrl } from './core/present.js';
import { renderHome } from './views/home.js';
import { renderLibrary } from './views/library.js';
import { renderCompound, renderView } from './views/compound.js';
import { renderScan } from './views/scan.js';
import { renderCompare } from './views/compare.js';
import { renderQuiz } from './views/quiz.js';
import { renderSeries } from './views/series.js';
import { renderBuild, renderBuildSub } from './views/build.js';
import { renderMore } from './views/more.js';
import { renderLessons, renderLesson, renderAsk, renderEnd, renderNotes, renderPractice } from './views/lesson.js';
import { renderCard } from './views/card.js';
import { renderLife } from './views/life.js';
import { renderLab } from './views/lab.js';
import { renderTeach } from './views/teach.js';
import { renderCheck, renderGlossary } from './views/check.js';
import { renderPeriodic } from './periodic/table.js';
import { renderElement } from './periodic/detail.js';
import { renderElectron, renderElectronHome } from './periodic/electron.js';
import { renderBond } from './periodic/bond.js';
import { notFound } from './views/placeholder.js';

route('/', renderHome, { tab: 'home' });
route('/library', renderLibrary, { tab: 'library', title: '分子をさがす' });
route('/compound/:id', renderCompound, { tab: 'library', title: '分子' });
route('/view', renderView, { tab: 'library', title: '共有された分子' });
route('/scan', renderScan, { tab: 'home', title: 'QRコードを読み取る' });
route('/more', renderMore, { tab: 'more', title: 'その他' });
route('/lessons', renderLessons, { tab: 'home', title: '基礎の復習' });
route('/lesson/:no', renderLesson, { tab: 'home', title: '授業' });
route('/lesson/:no/ask', renderAsk, { tab: 'home', title: 'いっせい問題' });
route('/lesson/:no/end', renderEnd, { tab: 'home', title: 'おわりの3問' });
route('/lesson/:no/notes', renderNotes, { tab: 'home', title: 'きょうのノート' });
route('/lesson/:no/practice', renderPractice, { tab: 'home', title: '練習問題' });
route('/card', renderCard, { tab: 'home', title: '色カード' });
route('/life', renderLife, { tab: 'library', title: '身近なもの' });
route('/lab/:id', renderLab, { tab: 'home', title: '教材' });
route('/teach', renderTeach, { tab: 'more', title: '授業をつくる' });
route('/check', renderCheck, { tab: 'check', title: 'たしかめる' });
route('/glossary', renderGlossary, { tab: 'check', title: '用語集' });

// --- M2: compare (A-13 – A-16)
route('/compare', renderCompare, { tab: 'home', title: 'くらべる' });
route('/compare/:preset', renderCompare, { tab: 'home', title: 'くらべる' });
// --- M2: functional-group quiz (A-17)
route('/quiz', renderQuiz, { tab: 'check', title: '官能基クイズ' });
// --- M2: homologous series (B-3)
route('/series', renderSeries, { tab: 'more', title: '同族体シリーズ' });
// --- M3: molecule builder (C)
route('/build', renderBuild, { tab: 'build', title: 'つくる' });
route('/build/:sub', renderBuildSub, { tab: 'build', title: 'つくる' });
// --- M4: periodic table (F), electron configuration (E), bonds (E-6)
route('/periodic', renderPeriodic, { tab: 'periodic', title: '周期表' });
route('/periodic/:sym', renderElement, { tab: 'periodic', title: '元素' });
route('/electron', renderElectronHome, { tab: 'periodic', title: '電子配置' });
route('/electron/:sym', renderElectron, { tab: 'periodic', title: '電子配置' });
route('/bond', renderBond, { tab: 'periodic', title: '電子と結合' });

route('/404', notFound, {});

hydrateIcons(document.querySelector('.nav'));
initPresent();
const tabs = [...document.querySelectorAll('.nav a')];
startRouter(document.getElementById('app'), {
  onRouteChange({ tab }) {
    syncPresentFromUrl(parseHash().query);
    tabs.forEach((a) => {
      if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  },
});

// Offline use (PWA): register the service worker, then hand it the files
// this first visit already loaded so they are cached too.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').then(async () => {
      const reg = await navigator.serviceWorker.ready;
      const urls = performance.getEntriesByType('resource').map((e) => e.name).filter((u) => u.startsWith(location.origin));
      reg.active?.postMessage({ type: 'cache', urls: [location.href.split('#')[0], ...urls] });
    }).catch(() => {});
  });
}
