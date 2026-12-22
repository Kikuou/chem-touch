// Acceptance scenarios of milestones M1–M5 (spec §8), on a 375px phone viewport.
// M1:
//   search "グルコース" -> open -> rotate 3D -> skeletal/all-atom switch ->
//   2D atom tap highlights 3D -> QR share -> the shared URL opens the same molecule
//   python3 -m http.server 8000 &  ;  npm run e2e
import { chromium } from 'playwright';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:8000/';
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
// the service worker is tested on its own at the end (offline use)
const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'ja-JP', serviceWorkers: 'block', acceptDownloads: true });
const errors = [];
ctx.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(e.message));
const step = (s) => console.log('✓', s);

await page.goto(BASE + '#/');
// home: 今日の授業 (none chosen yet -> pick one), 身近なもの, 基礎の復習, 道具;
// the layout stays inside the 375px screen (a short shared CSS class name
// once broke a home tile: `.pt`)
await page.waitForSelector('.hm-today');
assert.match(await page.textContent('.hm-today'), /回をえらんでください/);
await page.click('.hm-today [data-act="pick"]');
await page.waitForSelector('.sheet-backdrop .ls-list');
assert.equal(await page.locator('.sheet-backdrop [data-no]').count(), 15);
await page.click('.sheet-backdrop [data-no="7"]');
await page.waitForFunction(() => /炭素がつくる分子と官能基/.test(document.querySelector('.hm-today').textContent));
assert.equal(await page.evaluate(() => localStorage.getItem('chemtouch:lesson:today')), '7');
const homeBox = await page.evaluate(() => ({
  w: document.documentElement.scrollWidth,
  life: [...document.querySelectorAll('.hm-life a')].map((a) => Math.round(a.getBoundingClientRect().height)),
  tools: [...document.querySelectorAll('.hm-tools a')].map((a) => Math.round(a.getBoundingClientRect().width)),
  rev: document.querySelectorAll('.hm-rev a').length,
}));
assert.equal(homeBox.w, 375, 'no sideways scrolling');
assert.equal(homeBox.life.length, 4);
assert.ok(homeBox.life.every((x) => x > 60 && x < 140), `身近なもの tiles ${homeBox.life}`);
assert.ok(homeBox.tools.every((x) => x > 70), `tool tiles ${homeBox.tools}`);
assert.equal(homeBox.rev, 15);
step(`home: pick 第7回 as today's lesson; 身近なもの ${homeBox.life.join('/')}px, 15 lessons in 基礎の復習, no sideways scroll`);
await page.click('a[aria-label="分子をさがす"]');
await page.fill('.search input', 'グルコース');
await page.waitForSelector('.item');
const names = await page.locator('.item .nm').allTextContents();
assert.ok(names.includes('α-D-グルコース'), 'search result contains α-D-グルコース');
step(`search "グルコース" -> ${names.join(', ')}`);
assert.ok(await page.locator('.item .thumb.pre svg').count() >= 3, 'the list uses the pictures made at build time (thumbs.json)');

await page.locator('.item', { hasText: 'α-D-グルコース' }).click();
await page.waitForURL(/#\/compound\/alpha-d-glucose$/);
await page.waitForSelector('.v3d canvas');
await page.waitForSelector('.v2d svg');
await page.waitForTimeout(500);
step('opened #/compound/alpha-d-glucose');

const v3d = page.locator('.v3d');
const before = await v3d.screenshot();
const box = await v3d.boundingBox();
await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width / 2 + 90, box.y + box.height / 2 + 30, { steps: 8 });
await page.mouse.up();
await page.waitForTimeout(300);
const after = await v3d.screenshot();
assert.ok(!before.equals(after), '3D view changes after dragging');
step('3D rotated by dragging');

assert.equal(await page.getAttribute('.v2d svg', 'aria-label'), '骨格式');
await page.click('[data-mode="full"]');
assert.equal(await page.getAttribute('.v2d svg', 'aria-label'), '全原子表示の構造式');
const fullAtoms = await page.locator('.v2d svg ellipse.hit').count();
await page.click('[data-mode="skeletal"]');
const skelAtoms = await page.locator('.v2d svg ellipse.hit').count();
assert.equal(fullAtoms, 24);
assert.equal(skelAtoms, 12);
step(`skeletal (${skelAtoms} atoms) <-> all-atom (${fullAtoms} atoms) switch`);

const v3before = await v3d.screenshot();
const atom = page.locator('.v2d svg ellipse.atom-0');
await atom.click({ force: true });
await page.waitForSelector('.info:not([hidden])');
const info = await page.textContent('.info');
assert.match(info, /O.*酸素/);
await page.waitForTimeout(200);
assert.ok(!v3before.equals(await v3d.screenshot()), '3D highlight drawn');
step(`2D atom tap -> info "${info.trim()}" and 3D highlight`);

await page.click('.subbar [data-act="share"]');
await page.waitForSelector('.sheet .qr svg');
const url = (await page.textContent('.sheet .url')).trim();
assert.match(url, /#\/compound\/alpha-d-glucose$/);
step(`QR share sheet -> ${url}`);
await page.click('[data-act="present"]');
await page.waitForSelector('.present .qr svg');
await page.keyboard.press('Escape');
step('projector QR view');

const other = await ctx.newPage();
await other.goto(url);
await other.waitForSelector('.mol-title h2');
assert.equal((await other.textContent('.mol-title h2')).trim(), 'α-D-グルコース');
await other.waitForSelector('.v3d canvas');
step('shared URL opens the same molecule in a new tab');

await other.goto(BASE + '#/view?smiles=' + encodeURIComponent('OC[C@H]1O[C@H](O)[C@H](O)[C@@H](O)[C@@H]1O'));
await other.waitForSelector('.match .info');
assert.match(await other.textContent('.match'), /α-D-グルコース/);
await other.waitForSelector('.v3d canvas');
step('#/view?smiles=... recognises the library compound and shows 3D');

// every library molecule can be drawn in 2D, all-atom and skeletal
// (RDKit throws while tidying some one-heavy-atom molecules such as water)
const draw2d = await page.evaluate(async () => {
  const { Structure2D } = await import('./js/mol/structure2d.js');
  const list = (await (await fetch('data/compounds.json')).json()).compounds.filter((c) => c.kind !== 'crystal');
  const box = document.createElement('div');
  const bad = [];
  for (const c of list) {
    const s = new Structure2D(box, {});
    try {
      await s.setMolecule({ molblock: await (await fetch('data/' + c.sdf)).text() });
      s.setMode('full');
      if (s.canSkeletal) s.setMode('skeletal');
      if (!box.querySelector('svg')) bad.push(c.id);
    } catch (e) {
      bad.push(c.id);
    }
    s.destroy?.();
  }
  return { n: list.length, bad };
});
assert.deepEqual(draw2d.bad, [], `2D drawing failed: ${draw2d.bad.join(', ')}`);
step(`all ${draw2d.n} library molecules draw a 2D structure (all-atom and skeletal)`);

// ---- M2 acceptance: compare oleic vs elaidic acid with synced rotation,
// DHA n-3 position in colour, functional groups, quiz, series
const m2 = await ctx.newPage();
await m2.goto(BASE + '#/compare/oleic-elaidic');
await m2.waitForSelector('.cmp-3d canvas');
await m2.waitForTimeout(800);
const cmpNames = await m2.locator('.cmp-name').allTextContents();
assert.deepEqual(cmpNames.map((t) => t.trim()), ['オレイン酸', 'エライジン酸']);
const cbox = await m2.locator('.cmp-3d').first().boundingBox();
await m2.mouse.move(cbox.x + cbox.width / 2, cbox.y + cbox.height / 2);
await m2.mouse.down();
await m2.mouse.move(cbox.x + cbox.width / 2 + 70, cbox.y + cbox.height / 2 + 25, { steps: 8 });
await m2.mouse.up();
await m2.waitForTimeout(300);
const views = await m2.evaluate(() => [...document.querySelectorAll('.cmp-3d')].map((e) => e.__viewer3d.viewer.getView().slice(4)));
assert.ok(Math.abs(views[0][3]) < 0.999, 'left molecule rotated');
assert.deepEqual(views[0].map((v) => v.toFixed(4)), views[1].map((v) => v.toFixed(4)), 'right follows left');
step('compare: oleic vs elaidic acid rotate together');

await m2.goto(BASE + '#/compare/alanine-enantiomers');
await m2.waitForSelector('.cmp-mirror');
await m2.waitForTimeout(800);
const mv = await m2.evaluate(() => [...document.querySelectorAll('.cmp-3d')].map((e) => e.__viewer3d.viewer.getView().slice(4)));
assert.ok(Math.abs(mv[0][1] + mv[1][1]) < 1e-6 && Math.abs(mv[0][0] - mv[1][0]) < 1e-6, 'mirror rotation');
step('compare: L/D-alanine shown as mirror images');

await m2.goto(BASE + '#/compound/dha');
await m2.waitForSelector('.fa-card svg');
assert.match(await m2.textContent('.fa-card'), /n-3/);
await m2.waitForSelector('.v3d canvas');
await m2.click('[data-fa3d]');
await m2.waitForTimeout(300);
const groups = await m2.evaluate(() => document.querySelector('.v3d').__viewer3d.groups.map((g) => g.label));
assert.ok(groups.includes('n-3'), 'n-3 marked in 3D');
step('DHA: n-3 position coloured in the chart and in 3D');

await m2.goto(BASE + '#/compound/aspartame');
await m2.waitForSelector('.fg button');
await m2.click('[data-act="fg"]');
await m2.waitForTimeout(300);
const fg = await m2.evaluate(() => document.querySelector('.v3d').__viewer3d.groups.length);
assert.ok(fg >= 5, 'functional groups highlighted');
step(`functional groups highlighted (${fg} groups on aspartame)`);

await m2.goto(BASE + '#/quiz?id=ethanol');
await m2.waitForSelector('.quiz-text');
await m2.waitForSelector('.v2d svg');
await m2.waitForTimeout(500);
// the O of ethanol: find it from the drawn label
const oIdx = await m2.evaluate(() => {
  const svg = document.querySelector('.v2d svg');
  const e = [...svg.querySelectorAll('ellipse.hit')].find((el) => {
    const i = el.getAttribute('class').match(/atom-(\d+)/)[1];
    // heteroatom labels are drawn as paths whose class is exactly "atom-N"
    return [...svg.querySelectorAll('path')].some((p) => p.getAttribute('class') === `atom-${i}`);
  });
  return e.getAttribute('class').match(/atom-(\d+)/)[1];
});
// keep the atom away from the fixed bottom navigation before tapping
await m2.evaluate(() => document.querySelector('.v2d').scrollIntoView({ block: 'center' }));
await m2.locator(`.v2d svg ellipse.atom-${oIdx}`).click({ force: true });
assert.match(await m2.textContent('.quiz-result'), /正解/);
step('quiz: tapping the O of ethanol answers "hydroxy group"');

await m2.goto(BASE + '#/series?s=alkane');
await m2.waitForSelector('.series-svg');
await m2.locator('#n-slider').fill('4');
await m2.waitForTimeout(400);
assert.match(await m2.textContent('.series-name'), /ペンタン/);
step('series: slider changes the molecule');

// ---- M3 acceptance: assemble oleic acid (C18, cis double bond at 9),
// show it in 3D and share it; my molecules; 3D for a new molecule; free drawing
await m2.goto(BASE + '#/');
await m2.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('chemtouch:build') || k === 'chemtouch:mymols').forEach((k) => localStorage.removeItem(k)));
await m2.goto(BASE + '#/build?mode=assemble');
await m2.waitForSelector('.chain-ed');
await m2.locator('.build-slider').fill('18');
await m2.click('[data-end="cooh"]');
await m2.click('[data-tool="cis"]');
const bond9 = m2.locator('[data-bond="9"]');
await bond9.scrollIntoViewIfNeeded();
const b9 = await bond9.boundingBox();
await m2.touchscreen.tap(b9.x + b9.width / 2, b9.y + b9.height / 2);
assert.equal((await m2.textContent('.build-name h2')).trim(), 'cis-9-オクタデセン酸');
await m2.waitForSelector('.build-match .match-hit');
assert.match(await m2.textContent('.build-match .match-hit'), /オレイン酸/);
assert.match(m2.url(), /n=18&end=cooh&b=9c/);
step('build: C18 + -COOH + cis double bond at C9 -> "cis-9-オクタデセン酸" = オレイン酸');

// the valence rule: C=O on a carbon of the double bond is refused
await m2.click('[data-tool="oxo"]');
await m2.locator('[data-atom="9"]').click({ force: true });
assert.match(await m2.textContent('.toast'), /5本以上/);
step('build: a fifth bond on carbon is refused with an explanation');

await m2.click('[data-act="save"]');
await m2.fill('.sheet input', '自作のオレイン酸');
await m2.click('.sheet button[type="submit"]');
await m2.click('[data-act="view"]');
await m2.waitForURL(/#\/view\?/);
await m2.waitForSelector('.v3d canvas');
assert.match(await m2.textContent('.match'), /オレイン酸/);
step('build -> 3D view (library 3D model of oleic acid)');

await m2.click('[data-act="share2"]');
const builtUrl = (await m2.textContent('.sheet .url')).trim();
await m2.keyboard.press('Escape');
const m3 = await ctx.newPage();
await m3.goto(builtUrl);
await m3.waitForSelector('.v3d canvas');
assert.match(await m3.textContent('.match'), /オレイン酸/);
await m3.close();
step(`shared URL of the built molecule opens it: ${builtUrl.replace(/^.*#/, '#')}`);

await m2.goto(BASE + '#/build?mode=mine');
await m2.waitForSelector('.mine');
assert.match(await m2.textContent('.mine .nm'), /自作のオレイン酸/);
step('my molecules: the saved molecule is listed');

await m2.goto(BASE + '#/view?from=build&smiles=' + encodeURIComponent('C/C=C/C(C)=O'));
await m2.waitForSelector('.v3d canvas', { timeout: 60000 });
assert.equal(await m2.isVisible('.gen-credit'), true);
step('3D model computed in the browser for a molecule outside the library (stereo checked)');

await m2.goto(BASE + '#/build?mode=draw');
await m2.waitForSelector('.ocl-host canvas, .ocl-host [data-openchemlib-canvas-editor]');
await m2.fill('.smiles-in', 'OCC');
await m2.click('.smiles-row button');
await m2.waitForFunction(() => /C2H6O/.test(document.querySelector('.build-facts').textContent));
const ed = await m2.locator('.ocl-host').boundingBox();
await m2.touchscreen.tap(ed.x + ed.width * 0.75, ed.y + ed.height * 0.2);
await m2.waitForFunction(() => /C4H/.test(document.querySelector('.build-facts').textContent), null, { timeout: 5000 });
step(`free drawing: SMILES input and drawing by touch (${(await m2.textContent('.build-facts')).trim()})`);

// molecule page: name + reading, 「ひとことで言うと」 above the 3D model,
// くわしいデータ folded; SMILES / InChIKey only with くわしい表示 (その他)
await m2.goto(BASE + '#/compound/lactic-acid');
await m2.waitForSelector('.cp-note');
assert.match(await m2.textContent('.mol-title'), /にゅうさん/);
assert.equal(await m2.evaluate(() => !!(document.querySelector('.cp-note').compareDocumentPosition(document.querySelector('.molpanel')) & Node.DOCUMENT_POSITION_FOLLOWING)), true, 'ひとこと comes before the 3D model');
assert.match(await m2.textContent('.cp-note h2'), /ひとことで言うと/);
assert.equal(await m2.isVisible('.cp-data .facts'), false, 'くわしいデータ is folded');
await m2.click('.cp-data summary');
let facts = await m2.textContent('.cp-data .facts');
assert.match(facts, /英語名Lactic acid/);
assert.match(facts, /PubChem CID/);
assert.doesNotMatch(facts, /SMILES|InChIKey/);
await m2.goto(BASE + '#/more');
await m2.click('[data-detail="1"]');
assert.equal(await m2.evaluate(() => localStorage.getItem('chemtouch:detail')), '1');
await m2.goto(BASE + '#/compound/lactic-acid');
await m2.waitForSelector('.cp-data');
facts = await m2.textContent('.cp-data .facts');
assert.match(facts, /SMILES/);
assert.match(facts, /InChIKey/);
await m2.goto(BASE + '#/more');
await m2.click('[data-detail="0"]');
assert.equal(await m2.evaluate(() => localStorage.getItem('chemtouch:detail')), null);
step('molecule page: 乳酸（にゅうさん）, ひとことで言うと first, くわしいデータ folded; SMILES / InChIKey with くわしい表示 from その他');

// ---- つくる (reworked): top page, 書き方くらべ, なぞって描く, 書きかえ練習
await m2.evaluate(() => Object.keys(localStorage).filter((k) => /^chemtouch:(sketch|practice|notation)/.test(k)).forEach((k) => localStorage.removeItem(k)));
await m2.goto(BASE + '#/build');
assert.equal(await m2.locator('.bt-card').count(), 2, '書き方くらべ and なぞって描く (書きかえ練習 only with くわしい表示)');
await m2.click('.bt-card.hero');
await m2.waitForURL(/#\/build\/notation/);
await m2.waitForSelector('.nt-big svg');
assert.equal((await m2.textContent('.nt-name')).trim(), '構造式');
await m2.locator('.nt-slider').fill('3');
assert.equal((await m2.textContent('.nt-name')).trim(), '骨格構造式');
assert.match(m2.url(), /step=3/);
await m2.click('[data-step="2"]');
assert.equal((await m2.textContent('.nt-name')).trim(), '簡略構造式');
assert.match(await m2.textContent('[data-k="rational"]'), /CH3COOH/);
// tap the O of OH in the 示性式: the same atom lights up in the 簡略構造式
const oh = m2.locator('[data-k="rational"] .nt-a', { hasText: 'OH' });
const ohAtom = (await oh.getAttribute('data-a')).split(' ')[0];
await oh.click();
assert.equal(await m2.locator(`.nt-big .nt-a.on[data-a~="${ohAtom}"]`).count(), 1);
step('書き方くらべ: slider 構造式 -> 骨格構造式, tapping OH in the 示性式 highlights it in the 簡略構造式');

// なぞって描く (#/build/draw): trace a chain, drop -OH from the shelf, tap a
// bond, long-press menu, armed part + tap, the 戻す key on the shelf
await m2.evaluate(() => localStorage.removeItem('chemtouch:sketch:last'));
await m2.goto(BASE + '#/build/draw');
await m2.waitForSelector('svg.sk .sk-empty');
assert.deepEqual(await m2.locator('.sks-bar .sks-key small').allTextContents(), ['にする', 'にする', 'つける', 'つける', 'つける', '消す', '戻す', 'ほか'], 'parts shelf');
const cdp = await m2.context().newCDPSession(m2);
const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const sheetHas = (re) => m2.waitForFunction((src) => new RegExp(src).test(document.querySelector('.sks-sheet').textContent), re.source, { timeout: 10000 });
const pb = await m2.locator('svg.sk').boundingBox();
const py = pb.y + pb.height / 2;
await touch('touchStart', [{ x: pb.x + 60, y: py }]);
for (let i = 1; i <= 12; i++) await touch('touchMove', [{ x: pb.x + 60 + 175 * i / 12, y: py }]);
await touch('touchEnd', []);
await sheetHas(/ペンタン/);
assert.equal(await m2.evaluate(() => [scrollY, document.documentElement.classList.contains('sks-lock')].join()), '0,true', 'the page does not scroll');
const penNode = async (i) => { const bb = await m2.locator('svg.sk .sk-node').nth(i).boundingBox(); return { x: bb.x + bb.width / 2, y: bb.y + bb.height / 2 }; };
const ohKey = await m2.locator('[data-part="OH"]').boundingBox();
const end4 = await penNode(4);
await m2.mouse.move(ohKey.x + ohKey.width / 2, ohKey.y + ohKey.height / 2);
await m2.mouse.down();
await m2.mouse.move(end4.x, end4.y + 56, { steps: 10 });
await m2.mouse.up();
await sheetHas(/1-ペンタノール/);
const [q0, q1] = [await penNode(0), await penNode(1)];
const tapBond01 = () => m2.touchscreen.tap((q0.x + q1.x) / 2, (q0.y + q1.y) / 2);
await tapBond01();
await sheetHas(/C5H10O/);
const q2 = await penNode(2);
await touch('touchStart', [q2]);
await m2.waitForTimeout(650);
await touch('touchEnd', []);
await m2.waitForSelector('.sks-menu:not([hidden])');
assert.equal(await m2.locator('.sks-menu [data-act="m-bo3"]').count(), 0, 'no 三重 in the menu without くわしい表示');
await m2.click('.sks-menu [data-act="m-remove"]');
await m2.waitForFunction(() => /2つ以上|読み取れ|C2H/.test(document.querySelector('.sks-sheet').textContent) || document.querySelectorAll('svg.sk .sk-node').length === 5, null, { timeout: 10000 });
await m2.click('.sks-bar [data-act="undo"]'); // 戻す on the shelf
await sheetHas(/C5H10O/);
await m2.click('[data-part="=O"]');
assert.match(await m2.textContent('.sks-hint'), /=O がつきます/);
const q3 = await penNode(3);
await m2.touchscreen.tap(q3.x, q3.y);
await sheetHas(/C5H8O2/);
step('なぞって描く: trace -> ペンタン, drop -OH -> 1-ペンタノール, tap a bond -> C=C, long-press menu 消す + 戻す, armed =O + tap');

// bond taps: single <-> double without くわしい表示; with it, up to triple
await m2.click('[data-part="=O"]'); // put the armed part away
await tapBond01();
await sheetHas(/C5H10O2/);
await tapBond01();
await sheetHas(/C5H8O2/);
await tapBond01();
await sheetHas(/C5H10O2/);
assert.doesNotMatch(await m2.textContent('.sks-hint'), /三重/);
await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await tapBond01();
await tapBond01();
await sheetHas(/C5H6O2/);
await m2.keyboard.press('Control+z');
await sheetHas(/C5H8O2/);
await m2.evaluate(() => localStorage.removeItem('chemtouch:detail'));
step('bond taps: 単 -> 二重 -> 単 by default; 単 -> 二重 -> 三重 with くわしい表示; Ctrl+Z');

// pinch zooms; 構造式 (H も) with "H を補う"; すべて消す with an undo toast
const zoom0 = await m2.getAttribute('svg.sk > g', 'transform');
const c0 = { x: 187, y: 300 };
await touch('touchStart', [{ x: c0.x - 30, y: c0.y, id: 1 }, { x: c0.x + 30, y: c0.y, id: 2 }]);
for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: c0.x - 30 - 10 * i, y: c0.y, id: 1 }, { x: c0.x + 30 + 10 * i, y: c0.y, id: 2 }]);
await touch('touchEnd', []);
assert.notEqual(await m2.getAttribute('svg.sk > g', 'transform'), zoom0, 'pinch changes the zoom');
await m2.click('[data-act="mode-full"]');
await m2.waitForSelector('.sks-addh:not([hidden])');
const lackH = +(await m2.textContent('.sks-addh .sks-badge'));
assert.equal(lackH, 8, 'C5H8O2 needs 8 H');
await m2.click('.sks-addh');
assert.equal(await m2.isVisible('.sks-addh'), false);
assert.equal(await m2.locator('svg.sk .sk-l.sk-H').count(), 8);
await m2.click('[data-act="mode-skeletal"]');
assert.equal(await m2.locator('svg.sk .sk-l.sk-H').count(), 0);
await m2.click('[data-act="clear"]');
await m2.waitForSelector('.sks-toast:not([hidden])');
assert.equal(await m2.locator('svg.sk .sk-node').count(), 0);
await m2.click('.sks-toast [data-act="restore"]');
await sheetHas(/C5H8O2/);
step('なぞって描く: pinch zoom, 構造式 mode shows "H を補う 8" and adds them, back to 骨格構造式; すべて消す -> 元に戻す');

// ほか: SMILES input and the advanced editor only with くわしい表示; the
// sheet closes when the page is left with the back button
await m2.click('.sks-bar [data-act="more"]');
await m2.waitForSelector('.sheet-backdrop');
let more = await m2.textContent('.sheet-backdrop');
assert.match(more, /ベンゼン環/);
assert.doesNotMatch(more, /SMILES|上級エディタ|前の描き方|炭素鎖から始める/);
await m2.click('.sheet-backdrop [data-m="close"]');
await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await m2.click('.sks-bar [data-act="more"]');
more = await m2.textContent('.sheet-backdrop');
assert.match(more, /SMILES で入力/);
assert.match(more, /上級エディタ/);
assert.match(more, /炭素鎖から始める/);
await m2.evaluate(() => localStorage.removeItem('chemtouch:detail'));
await m2.goBack();
await m2.waitForFunction(() => !/#\/build\/draw/.test(location.hash));
assert.equal(await m2.locator('.sheet-backdrop').count(), 0, 'the ほか sheet closes on back');
await m2.goto(BASE + '#/build/draw2');
await m2.waitForSelector('.sks-bar [data-part="OH"]');
step('ほか: SMILES / 上級エディタ / 炭素鎖から始める only with くわしい表示, closes on back; the old #/build/draw2 opens the same screen');

// 書きかえ練習 えらぶ: answer the right option for every question
await m2.goto(BASE + '#/build/practice?mode=choose&focus=ethanol');
await m2.waitForSelector('.pr-setup');
await m2.click('[data-act="start"]');
await m2.waitForSelector('.pr-opt');
assert.ok(await m2.locator('.pr-opt').count() >= 3, 'at least 3 options');
await m2.locator('.pr-opt').first().click();
assert.equal(await m2.locator('.pr-opt.ok').count(), 1);
await m2.waitForSelector('.pr-explain');
assert.match(await m2.textContent('.pr-explain'), /エタノール/);
await m2.click('[data-act="next"]');
await m2.waitForFunction(() => /2 \/ /.test(document.querySelector('.pr-top')?.textContent || ''));
step('書きかえ練習 えらぶ: answered, the right option and the explanation are shown, next question');

// 並べる: ethanol from the 構造式 etc. -> C2H5 OH; a wrong block line is explained
await m2.goto(BASE + '#/build/practice?mode=blocks&focus=ethanol');
await m2.waitForSelector('.pr-setup');
await m2.click('[data-act="start"]');
await m2.waitForSelector('.pr-key');
for (const b of ['CH3', 'CH3', 'OH']) await m2.click(`.pr-key[data-b="${b}"]`);
await m2.click('[data-act="check"]');
assert.match(await m2.textContent('.pr-result'), /5 本|たりません|本/);
for (let k = 0; k < 3; k++) await m2.click('[data-act="bs"]');
for (const b of ['OH', 'CH2', 'CH3']) await m2.click(`.pr-key[data-b="${b}"]`);
await m2.click('[data-act="check"]');
await m2.waitForSelector('.pr-result .quiz-ok');
step('書きかえ練習 並べる: CH3 CH3 OH refused with the bond count, HO-CH2-CH3 accepted as エタノール');

// 描く: draw methanol on the same なぞって描く screen (tap, then -OH)
await m2.goto(BASE + '#/build/practice?mode=draw&focus=methanol');
await m2.waitForSelector('.pr-setup');
await m2.click('[data-act="start"]');
await m2.waitForSelector('.sks-layer svg.sk .sk-empty');
const lb = await m2.locator('.sks-layer svg.sk').boundingBox();
await m2.touchscreen.tap(lb.x + lb.width / 2, lb.y + lb.height / 2); // a tap on the empty canvas: one carbon
await m2.waitForSelector('.sks-layer svg.sk .sk-node');
await m2.click('.sks-layer [data-part="OH"]');
const mc = await m2.locator('.sks-layer svg.sk .sk-node').first().boundingBox();
await m2.touchscreen.tap(mc.x + mc.width / 2, mc.y + mc.height / 2);
await m2.click('.sks-layer [data-act="primary"]');
await m2.waitForSelector('.pr-result .quiz-ok');
assert.equal(await m2.isVisible('.sks-layer'), false);
step('書きかえ練習 描く: methanol drawn on the full-screen drawing is accepted');

// ---- 授業 (docs/plan.md 提案5・11): lesson page from the plan, ?today=1,
// colour card, おわりの3問 with できた印, いっせい問題 for the projector, 身近なもの
await m2.goto(BASE + '#/lesson/7');
await m2.waitForSelector('.ls-flow');
assert.equal(await m2.locator('.ls-flow > a').count(), 4);
assert.match(await m2.getAttribute('.ls-flow > a >> nth=0', 'href'), /#\/build\/notation\?id=acetic-acid/);
assert.equal(await m2.locator('[href*="/lesson/7/ask"]').count(), 0, 'no teacher button for students');
await m2.click('.ls-flow > a >> nth=3');
await m2.waitForURL(/#\/compare\/oleic-elaidic$/);
await m2.goto(BASE + '#/lesson/1');
await m2.waitForSelector('.ls-flow');
assert.equal(await m2.locator('.ls-flow > a').count(), await m2.locator('.ls-flow > *').count(), 'every part opens a screen');
await m2.goto(BASE + '#/lesson/3?today=1');
await m2.waitForSelector('.ls-flow');
assert.equal(await m2.evaluate(() => localStorage.getItem('chemtouch:lesson:today')), '3');
assert.doesNotMatch(m2.url(), /today=1/);
step('lesson page: 第7回 has 4 parts in order (書き方くらべ … くらべる opens oleic/elaidic); every part of 第1回 opens a screen; ?today=1 sets today');

await m2.goto(BASE + '#/card');
await m2.waitForSelector('.cc-grid');
assert.equal(await m2.evaluate(() => getComputedStyle(document.querySelector('.nav')).display), 'none');
const ccB = await m2.locator('.cc-grid [data-key="B"]').boundingBox();
await m2.touchscreen.tap(ccB.x + ccB.width / 2, ccB.y + ccB.height / 2);
await m2.waitForSelector('.cc-up');
const up = await m2.evaluate(() => { const b = document.querySelector('.cc-up'); const r = b.getBoundingClientRect(); return [getComputedStyle(b).backgroundColor, b.querySelector('.cc-l').textContent, Math.round(r.width), Math.round(r.height)].join(); });
assert.equal(up, 'rgb(0, 114, 178),B,375,812', 'the whole screen is blue with a B');
await m2.touchscreen.tap(187, 400);
await m2.waitForSelector('.cc-grid');
step('colour card: tap B -> the whole screen turns blue with "B ▲", a tap chooses again; no tab bar');

const answers = await m2.evaluate(async () => Object.fromEntries((await (await fetch('data/questions.json')).json()).questions.map((q) => [q.id, q.answer])));
await m2.goto(BASE + '#/lesson/7/end');
for (const id of ['q7-a', 'q7-b', 'q7-c']) {
  await m2.click(`.ls-q-o [data-k="${answers[id]}"]`);
  assert.match(await m2.textContent('.ls-q-ex'), /せいかい/);
  await m2.click('[data-act="next"]');
}
await m2.waitForSelector('.ls-res');
assert.match(await m2.textContent('.ls-res-big'), /3/);
assert.deepEqual(await m2.evaluate(() => JSON.parse(localStorage.getItem('chemtouch:lesson:done'))['7']), { score: 3, total: 3 });
await m2.goto(BASE + '#/lessons');
await m2.waitForSelector('.ls-list');
assert.match(await m2.textContent('.ls-list > a >> nth=6'), /✓ 3\/3/);
step('おわりの3問: 3 right answers -> 3/3, kept on this device; 基礎の復習 shows ✓ on 第7回');

await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await m2.goto(BASE + '#/lesson/7');
await m2.click('[href*="/lesson/7/ask?set=cc"]');
await m2.waitForSelector('.ls-ask-o');
assert.equal(await m2.locator('.ls-ask-o > div').count(), 4);
assert.equal(await m2.evaluate(() => getComputedStyle(document.querySelector('.nav')).display), 'none');
await m2.click('[data-act="show"]');
assert.equal(await m2.locator('.ls-ask-o > div.ok').count(), 1);
const cc7 = await m2.evaluate(async () => (await (await fetch('data/plans/2027.json')).json()).lessons.find((l) => l.no === 7).colorcards[0]);
assert.equal(await m2.locator('.ls-ask-o > div.ok').evaluate((d) => [...d.parentNode.children].indexOf(d)), answers[cc7]);
await m2.click('[data-act="next"]');
assert.match(m2.url(), /i=1/);
assert.equal(await m2.locator('.ls-ask-o > div.ok').count(), 0, 'the next question starts hidden');
await m2.evaluate(() => localStorage.removeItem('chemtouch:detail'));
step('いっせい問題 (teacher): 4 coloured choices, 答えを見せる marks the right one, next question');

// 第2回: 前回の復習 (A/B), きょうのノート (tap a blank), 練習問題 (retry the wrong ones)
await m2.evaluate(() => ['lesson:notes', 'lesson:practice'].forEach((k) => localStorage.removeItem('chemtouch:' + k)));
await m2.goto(BASE + '#/lesson/2');
await m2.waitForSelector('.ls-flow');
assert.deepEqual(await m2.locator('.ls-sec').allTextContents(), ['前回の復習', 'きょうのノート', 'きょうの流れ', 'いっせい問題', 'おわりの3問', '練習問題']);
assert.equal(await m2.locator('.ls-box >> nth=0 >> .ls-ccrow i').count(), 2);
await m2.click('a[href="#/card?n=2"]');
await m2.waitForSelector('.cc-grid.cc-two');
assert.deepEqual(await m2.locator('.cc-grid button').evaluateAll((bs) => bs.map((b) => b.dataset.key)), ['A', 'B']);
await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await m2.goto(BASE + '#/lesson/2/ask?set=review');
await m2.waitForSelector('.ls-ask-o');
assert.equal(await m2.locator('.ls-ask-o > div').count(), 2);
assert.match(await m2.textContent('.ls-ask-k'), /前回の復習 1 \/ 3/);
await m2.evaluate(() => localStorage.removeItem('chemtouch:detail'));
step('第2回: 前回の復習 is an A/B colour card (2 big buttons; 2 choices on the projector); sections in order');

await m2.goto(BASE + '#/lesson/2/notes');
await m2.waitForSelector('.ln-b');
const nBl = await m2.locator('.ln-b').count();
assert.ok(nBl >= 18, `blanks: ${nBl}`);
assert.equal(await m2.locator('.ln-b >> nth=0').evaluate((b) => getComputedStyle(b.querySelector('span')).visibility), 'hidden');
const bl0 = await m2.locator('.ln-b >> nth=0').boundingBox();
assert.ok(bl0.height >= 34, 'a blank is big enough for a finger');
await m2.touchscreen.tap(bl0.x + bl0.width / 2, bl0.y + bl0.height / 2);
await m2.waitForSelector('.ln-b.on');
assert.equal(await m2.textContent('.ln-b.on'), '原子');
assert.equal(await m2.textContent('.ln-cnt'), `1 / ${nBl}`);
await m2.reload();
await m2.waitForSelector('.ln-b.on');
assert.equal(await m2.locator('.ln-b.on').count(), 1, 'the open blank is kept on this device');
await m2.click('[data-act="all"]');
assert.equal(await m2.locator('.ln-b.on').count(), nBl);
await m2.click('[data-act="none"]');
assert.equal(await m2.locator('.ln-b.on').count(), 0);
assert.equal(await m2.evaluate(() => document.documentElement.scrollWidth), 375, 'no sideways scroll');
await m2.evaluate(() => window.scrollTo(0, 1500));
await m2.waitForTimeout(200);
const barTop = await m2.evaluate(() => [document.querySelector('.ln-bar').getBoundingClientRect().top, document.querySelector('.subbar').getBoundingClientRect().bottom]);
assert.ok(barTop[0] >= barTop[1] - 1, `the count bar stays visible under the title bar ${barTop}`);
step(`きょうのノート: ${nBl} blanks; a tap shows 「原子」, kept after reload; 全部ひらく / 全部かくす`);

await m2.goto(BASE + '#/lesson/2/practice');
const pids = await m2.evaluate(async () => (await (await fetch('data/plans/2027.json')).json()).lessons.find((l) => l.no === 2).practice);
assert.equal(pids.length, 10);
for (const [k, id] of pids.entries()) {
  await m2.waitForSelector('.ls-q-o [data-k]');
  const wrongK = (answers[id] + 1) % 4;
  await m2.click(`.ls-q-o [data-k="${k < 2 ? wrongK : answers[id]}"]`);
  await m2.click('[data-act="next"]');
}
await m2.waitForSelector('.ls-res');
assert.match(await m2.textContent('.ls-res-big'), /^8/);
assert.deepEqual(await m2.evaluate(() => JSON.parse(localStorage.getItem('chemtouch:lesson:practice'))['2']), { score: 8, total: 10, wrong: pids.slice(0, 2) });
// a wrong one opens to show the right answer and the explanation
await m2.click('.qz-res li.ng >> nth=0 >> summary');
assert.match(await m2.textContent('.qz-res details[open] .qz-res-ex'), /答え/);
// 前回まちがえた問題 from the lesson page (another day)
await m2.goto(BASE + '#/lesson/2');
await m2.waitForSelector('.ls-jump');
assert.match(await m2.textContent('.ls-jump'), /練習問題✓ 8\/10/);
await m2.click('a[href="#/lesson/2/practice?only=wrong"]');
await m2.waitForSelector('.ls-q-o [data-k]');
assert.match(await m2.textContent('.ls-q-p'), /まちがえた問題[\s\S]*1 \/ 2/);
assert.equal(await m2.evaluate(() => getComputedStyle(document.querySelector('.nav')).display), 'none', 'no tab bar while answering');
assert.equal(await m2.getAttribute('.qz-bar', 'aria-valuenow'), '0');
await m2.goto(BASE + '#/lesson/2/practice');
for (const [k, id] of pids.entries()) {
  await m2.waitForSelector('.ls-q-o [data-k]');
  const wrongK = (answers[id] + 1) % 4;
  await m2.click(`.ls-q-o [data-k="${k < 2 ? wrongK : answers[id]}"]`);
  await m2.click('[data-act="next"]');
}
await m2.waitForSelector('.ls-res');
await m2.click('[data-act="wrong"]');
for (const id of pids.slice(0, 2)) {
  await m2.waitForSelector('.ls-q-o [data-k]');
  assert.match(await m2.textContent('.ls-q-p'), /まちがえた問題/);
  await m2.click(`.ls-q-o [data-k="${answers[id]}"]`);
  await m2.click('[data-act="next"]');
}
await m2.waitForSelector('.ls-res');
assert.match(await m2.textContent('.ls-res-big'), /^2/);
assert.equal(await m2.locator('[data-act="wrong"]').count(), 0);
assert.deepEqual(await m2.evaluate(() => JSON.parse(localStorage.getItem('chemtouch:lesson:practice'))['2']), { score: 8, total: 10, wrong: [] }, 'a retry does not change the result, and forgets the ones now right');
await m2.goto(BASE + '#/lesson/2');
await m2.waitForSelector('.ls-flow');
assert.equal(await m2.locator('a[href$="practice?only=wrong"]').count(), 0);
assert.notEqual(await m2.evaluate(() => getComputedStyle(document.querySelector('.nav')).display), 'none', 'the tab bar is back after the questions');
await m2.goto(BASE + '#/lessons');
await m2.waitForSelector('.ls-list');
assert.match(await m2.textContent('.ls-list > a >> nth=1'), /練 8\/10/);
step('練習問題: 10 questions, 2 wrong -> 8/10 kept (a wrong one opens with its answer); 前回まちがえた2問 from the lesson page, no tab bar; the 2 wrong ones again -> 2/2; 目次 shows 練 8/10');

// 授業をつくる (teacher, behind くわしい表示): edit a draft, try it on this device
await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await m2.goto(BASE + '#/more');
await m2.click('a[href="#/teach"]');
await m2.waitForSelector('.ls-list [data-open="7"]');
await m2.click('[data-open="7"]');
await m2.waitForSelector('.tc-parts');
const partsBefore = await m2.locator('.tc-parts .tc-row').count();
m2.once('dialog', (d) => d.accept('果物の香りはエステル'));
await m2.click('[data-act="addcard"]');
await m2.waitForFunction((n) => document.querySelectorAll('.tc-parts .tc-row').length === n + 1, partsBefore);
await m2.click('[data-act="addpart"]');
await m2.fill('[data-search]', 'エタノール');
await m2.click('.tc-found [data-pick="compound:ethanol"]');
await m2.waitForFunction((n) => document.querySelectorAll('.tc-parts .tc-row').length === n + 2, partsBefore);
// スライド: a OneDrive link shown from a date (here one in the future)
const slideUrl = 'https://example.sharepoint.com/:p:/g/personal/teacher/lesson07';
await m2.fill('[data-s="url"]', 'http://not-https');
await m2.press('[data-s="url"]', 'Tab');
assert.equal(await m2.inputValue('[data-s="url"]'), '');
await m2.fill('[data-s="url"]', slideUrl);
await m2.press('[data-s="url"]', 'Tab');
await m2.fill('[data-s="from"]', '2099-10-06');
await m2.press('[data-s="from"]', 'Tab');
await m2.click('[data-act="back"]');
await m2.click('[data-act="use"]');
await m2.goto(BASE + '#/');
await m2.waitForSelector('.hm-draft');
await m2.goto(BASE + '#/lesson/7');
await m2.waitForSelector('.ls-flow');
assert.equal(await m2.locator('.ls-flow > *').count(), partsBefore + 2);
assert.match(await m2.textContent('.ls-flow'), /果物の香りはエステル/);
// the teacher (くわしい表示) sees the slides button before the date, students see the date
assert.equal(await m2.getAttribute('.ls-slides a', 'href'), slideUrl);
assert.match(await m2.textContent('.ls-slides'), /10月6日 から出ます（まだ出ていません）/);
await m2.evaluate(() => localStorage.removeItem('chemtouch:detail'));
await m2.reload();
await m2.waitForSelector('.ls-slides');
assert.equal(await m2.locator('.ls-slides a').count(), 0);
assert.match(await m2.textContent('.ls-slides'), /10月6日（第7回の授業）から見られます/);
await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await m2.goto(BASE + '#/teach');
const [dl] = await Promise.all([m2.waitForEvent('download'), m2.click('[data-act="export"]')]);
assert.equal(dl.suggestedFilename(), '2027.json');
const exported = JSON.parse(await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8'));
assert.equal(exported.lessons.find((l) => l.no === 7).parts.length, partsBefore + 2);
assert.deepEqual(exported.lessons.find((l) => l.no === 7).slides, { url: slideUrl, from: '2099-10-06' });
await m2.evaluate(() => ['detail', 'teach:use', 'teach:draft'].forEach((k) => localStorage.removeItem('chemtouch:' + k)));
step('授業をつくる: add a topic card, ethanol and a slides link (from a date) to 第7回, try the draft (teacher sees the button, students the date), export 2027.json');

await m2.goto(BASE + '#/life');
await m2.waitForSelector('.lf-grid');
assert.equal(await m2.locator('.lf-g').count(), 4);
assert.equal(await m2.locator('a.lf-g').count(), 3, 'くらし is not ready yet');
await m2.click('a.lf-g >> nth=0');
await m2.waitForURL(/#\/library\?life=food/);
await m2.waitForSelector('.results .list .item');
assert.equal((await m2.textContent('.subbar h1')).trim(), '食品');
assert.equal(await m2.locator('.chips-row .chip').count(), 7);
assert.equal((await m2.textContent('.results .subhead')).trim(), '糖質');
step('身近なもの: 4 groups (くらし 準備中); 食品 lists its categories, 糖質 first');

// compounds kept for the naming practice (data/hidden_compounds.json) are
// found only with くわしい表示; their pages still open
await m2.goto(BASE + '#/library?q=' + encodeURIComponent('ヘキシン'));
await m2.waitForSelector('.results .empty');
await m2.evaluate(() => localStorage.setItem('chemtouch:detail', '1'));
await m2.goto(BASE + '#/');
await m2.goto(BASE + '#/library?q=' + encodeURIComponent('ヘキシン'));
await m2.waitForSelector('.results .item');
await m2.evaluate(() => localStorage.removeItem('chemtouch:detail'));
await m2.goto(BASE + '#/compound/3-hexyne');
await m2.waitForSelector('.mol-title h2');
assert.match(await m2.textContent('.mol-title h2'), /3-ヘキシン/);
await m2.goto(BASE + '#/build');
await m2.waitForSelector('.build-top');
assert.equal(await m2.locator('.build-top a[href="#/build/practice"]').count(), 0, '書きかえ練習 only with くわしい表示');
step('くわしい表示: naming-practice compounds and 書きかえ練習 are hidden without it; their pages still open');

// ---- hands-on materials (docs/plan.md 提案9・10)
// 温度と三態: the temperatures come from PubChem (data/states.json); this
// test uses its own fixed values so it does not depend on that file
const fx = (value) => ({ value, source: 'test', raw: '' });
await m2.route('**/data/states.json', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ substances: [
  { id: 'water', name: '水', kind: 'melt-boil', mp: fx(0), bp: fx(100), sublimes: null },
  { id: 'ethanol', name: 'エタノール', kind: 'melt-boil', mp: fx(-114.1), bp: fx(78.2), sublimes: null },
  { id: 'carbon-dioxide', name: '二酸化炭素', kind: 'sublime', mp: null, bp: null, sublimes: fx(-78.5) }] }) }));
await m2.goto(BASE + '#/lab/states');
await m2.waitForSelector('.lb-range');
assert.equal((await m2.textContent('.lb-chip')).trim(), '液体（水）');
assert.equal(await m2.locator('.lb-mols > g').count(), 40);
const t0 = await m2.getAttribute('.lb-mols > g >> nth=0', 'transform');
await m2.waitForTimeout(400);
assert.notEqual(await m2.getAttribute('.lb-mols > g >> nth=0', 'transform'), t0, 'the molecules move');
await m2.locator('.lb-range').fill('-20');
assert.equal((await m2.textContent('.lb-chip')).trim(), '固体（氷）');
await m2.locator('.lb-range').fill('120');
assert.equal((await m2.textContent('.lb-chip')).trim(), '気体（水蒸気）');
await m2.click('[data-s="ethanol"]');
assert.equal((await m2.textContent('.lb-chip')).trim(), '液体');
await m2.click('[data-s="carbon-dioxide"]');
assert.equal((await m2.textContent('.lb-chip')).trim(), '気体');
await m2.locator('.lb-range').fill('-100');
assert.equal((await m2.textContent('.lb-chip')).trim(), '固体（ドライアイス）');
assert.match(await m2.textContent('.lb-foot'), /昇華/);
await m2.unroute('**/data/states.json');
step('温度と三態: water liquid at 25 ℃, ice at −20 ℃, steam at 120 ℃; ethanol; CO₂ gas at 25 ℃ and dry ice at −100 ℃ (sublimes); molecules move');

await m2.goto(BASE + '#/lab/formula?g=1');
await m2.waitForSelector('.fp-pal');
await m2.click('.fp-pal [data-add="Mg2+"]');
await m2.click('.fp-pal [data-add="Cl-"]');
assert.match(await m2.textContent('.fp-meter .t'), /\+1/);
assert.match(await m2.textContent('.lb-say'), /たりない/);
await m2.click('.fp-pal [data-add="Cl-"]');
assert.equal((await m2.textContent('.fp-f')).trim(), 'MgCl₂');
assert.match(await m2.textContent('.fp-done'), /塩化マグネシウム.*つりあった/);
await m2.click('.fp-tray [data-out="0"]');
assert.equal(await m2.locator('.fp-done').count(), 0);
await m2.click('[data-g="free"]');
for (const id of ['Ca2+', 'OH-', 'OH-']) await m2.click(`.fp-pal [data-add="${id}"]`);
assert.equal((await m2.textContent('.fp-f')).trim(), 'Ca(OH)₂');
step('組成式パズル: Mg²⁺ + Cl⁻ -> "+1, たりない"; + Cl⁻ -> MgCl₂ 塩化マグネシウム; free: Ca(OH)₂');

await m2.goto(BASE + '#/lab/ph');
await m2.waitForSelector('.ph-range');
assert.match(await m2.textContent('.ph-times'), /中性/);
await m2.locator('.ph-range').fill('2');
assert.match(await m2.textContent('.ph-times'), /10万 倍/);
assert.equal(await m2.locator('.ph-ladder i').count(), 5);
await m2.click('.ph-mark >> text=血液');
assert.equal((await m2.textContent('.lb-big')).trim(), 'pH 7.4');
assert.ok(await m2.locator('.ph-src a').count() >= 4, 'every example has a source');
step('pH ものさし: pH 2 = 中性の 10万倍 (5 steps of ×10); tap 血液 -> pH 7.4; sources listed');

await m2.goto(BASE + '#/lab/concentration'); // the old URL goes to the mass-percent practice
await m2.waitForURL(/#\/lab\/calc\?k=mass-percent/);
await m2.waitForSelector('[data-pick]');
assert.equal((await m2.textContent('.subbar h1')).trim(), '計算練習：質量パーセント濃度');
assert.equal(await m2.evaluate(() => getComputedStyle(document.querySelector('.nav')).display), 'none');
await m2.click('[data-pick] >> text=/^.5 %$/');
assert.match(await m2.textContent('.ls-q-ex'), /せいかい/);
await m2.click('[data-act="to2"]');
await m2.click('[data-key="4"]');
await m2.click('[data-key="ok"]');
assert.match(await m2.textContent('.cp-msg'), /ちがいます/);
await m2.click('[data-key="⌫"]');
await m2.click('[data-key="5"]');
await m2.click('[data-key="ok"]');
await m2.click('[data-key="5"]');
await m2.click('[data-key="ok"]');
await m2.click('[data-act="to3"]');
const [w3, s3] = (await m2.textContent('.cp-q')).match(/水 (\d+) g に \S+ (\d+) g/).slice(1).map(Number);
await m2.click('[data-key="1"]');
await m2.click('[data-key="ok"]');
assert.equal(await m2.locator('.cp-hint li.on').count(), 1, 'a wrong answer shows the first step');
await m2.click('[data-act="hint"]');
assert.equal(await m2.locator('.cp-hint li.on').count(), 2);
await m2.click('[data-key="⌫"]');
for (const k of String(Math.round((s3 / (s3 + w3)) * 1000) / 10)) await m2.click(`[data-key="${k}"]`);
await m2.click('[data-key="ok"]');
assert.match(await m2.textContent('.ls-q-ex'), /せいかい/);
step(`計算練習：濃度: 見当 5 % -> 穴うめ (95 + 5, 5 %) -> 自分で計算 ${s3} g / ${w3} g: wrong shows steps, right accepted; number pad only, no tab bar`);

// another kind of the same engine: 分子量 of water, blanks 2, 1, 18
await m2.goto(BASE + '#/lab/calc?k=molar-mass');
await m2.waitForSelector('[data-pick]');
await m2.click('[data-pick] >> text=/^.18 $/');
await m2.click('[data-act="to2"]');
for (const v of ['2', '1', '18']) {
  for (const k of v) await m2.click(`[data-key="${k}"]`);
  await m2.click('[data-key="ok"]');
}
assert.match(await m2.textContent('.cp-msg'), /せいかい/);
assert.equal(await m2.locator('.cp-eq u.ok').count(), 3);
step('計算練習：分子量 (same engine): H₂O ≈ 18; blanks 1.0 × 2 ＋ 16 × 1 ＝ 18');

// the other materials of the plan (one screen = one idea)
await m2.goto(BASE + '#/lab/sort');
await m2.waitForSelector('.so-list');
await m2.click('[data-k="0"][data-b="0"]'); // 水（純水）-> 純物質
await m2.click('[data-k="1"][data-b="0"]'); // 空気 -> 純物質 (wrong)
assert.equal(await m2.locator('.so-item.ok').count(), 1);
assert.equal(await m2.locator('.so-item.ng').count(), 1);
await m2.goto(BASE + '#/lab/balance?r=0');
await m2.waitForSelector('.rb-eq');
await m2.click('[data-c="0"][data-d="1"]'); // 2H2
await m2.click('[data-c="2"][data-d="1"]'); // 2H2O
assert.equal(await m2.locator('.rb-eq.ok').count(), 1, '2H2 + O2 -> 2H2O is balanced');
await m2.goto(BASE + '#/lab/titration');
await m2.waitForSelector('.ti-range');
await m2.locator('.ti-range').fill('20');
assert.match(await m2.textContent('.lb-big'), /pH 7/);
await m2.goto(BASE + '#/lab/mwcount');
await m2.waitForSelector('.mw-tiles');
for (const el of ['H', 'O']) await m2.click(`[data-el="${el}"]`);
assert.match(await m2.textContent('.mw-sum'), /18/);
await m2.goto(BASE + '#/lab/molscale');
await m2.waitForSelector('.ms-range');
await m2.locator('.ms-range').fill('2');
assert.match(await m2.textContent('.ms-facts'), /36 g/);
await m2.goto(BASE + '#/lab/dissolve');
await m2.waitForSelector('.dv-eq');
assert.match(await m2.textContent('.lb-big'), /9.1 %/);
for (const id of ['attract', 'metal', 'redox', 'review']) {
  await m2.goto(BASE + `#/lab/${id}`);
  await m2.waitForSelector('.content > *');
}
await m2.click('[data-k="0"]');
assert.equal(await m2.locator('.ls-q-ex').count(), 1);
await m2.goto(BASE + '#/lesson/1');
await m2.waitForSelector('.ls-flow');
assert.equal(await m2.locator('.ls-flow > .ls-off').count(), 0, 'no 準備中 parts left in the plan');
step('materials: なかまわけ, 反応式の天びん (2H₂ + O₂ → 2H₂O), 滴定 (20 mL -> pH 7), 分子量 18, 2 mol of water = 36 g, 9.1 %, and the particle / quiz screens open');

// たしかめる tab, できた印 of the calculation practice (solved above), 用語集
await m2.goto(BASE + '#/check');
await m2.waitForSelector('.ck-meter');
assert.equal(await m2.locator('.nav a').count(), 6);
assert.equal(await m2.getAttribute('.nav a[data-tab="check"]', 'aria-current'), 'page');
assert.match(await m2.textContent('.ck-meter'), /計算練習[\s\S]*[12] \/ 8/);
assert.ok(await m2.locator('.menu a[href="#/lab/calc?k=mass-percent"] .ls-ok').count() === 1, '✓ on the solved kind');
const linked = await m2.evaluate(async () => {
  const g = await import('/js/lesson/glossary.js');
  await g.glossary();
  const d = document.createElement('div');
  d.innerHTML = g.linkTerms('二酸化炭素が酸化される。原子量と原子。');
  return [...d.querySelectorAll('.gl-term')].map((b) => b.textContent);
});
assert.deepEqual(linked, ['酸化', '原子量', '原子'], '酸化 is not found inside 二酸化炭素; the longest word wins');
await m2.goto(BASE + '#/compound/water');
await m2.waitForSelector('.cp-note .gl-term');
await m2.click('.cp-note .gl-term >> nth=0');
await m2.waitForSelector('.gl-sheet');
assert.match(await m2.textContent('.gl-sheet'), /共有結合/);
await m2.click('.gl-sheet [data-x="close"]');
await m2.goto(BASE + '#/glossary?q=' + encodeURIComponent('中和'));
await m2.waitForSelector('.gl-item');
assert.equal(await m2.locator('.gl-item.on').count(), 1);
step('たしかめる: 6th tab, ✓ for the solved calculation; 用語集: 酸化 not inside 二酸化炭素, a tap on 分子 explains it, search');

// ---- M4 acceptance: build the electron configuration of Na, give an
// electron to Cl, go to the NaCl crystal; periodic table, detail, Lewis formulas
await m2.goto(BASE + '#/periodic');
await m2.waitForSelector('.pt-el');
assert.equal(await m2.locator('.pt-el').count(), 118);
await m2.click('[data-view="en"]');
assert.match(await m2.textContent('a.pt-el[href="#/periodic/F"]'), /3\.98/);
await m2.click('[data-filter="mineral"]');
assert.equal(await m2.locator('.pt-el:not(.dim)').count(), 16);
step('periodic table: 118 elements, electronegativity heat map (F 3.98), 16 nutrition minerals');

await m2.goto(BASE + '#/periodic/Fe');
await m2.waitForSelector('.el-hero');
assert.match(await m2.textContent('.mineral'), /鉄欠乏性貧血/);
assert.match(await m2.textContent('.content'), /ヘム/);
step('element detail: Fe shows mineral information and the compound heme');

await m2.goto(BASE + '#/electron/Na');
await m2.waitForSelector('.e-svg svg');
// a wrong answer first: everything on the K shell is refused at 3
for (let i = 0; i < 3; i++) await m2.click('[data-add="0"]');
assert.match(await m2.textContent('.toast'), /最大 2 個/);
for (let i = 0; i < 8; i++) await m2.click('[data-add="1"]');
await m2.click('[data-act="check"]');
assert.match(await m2.textContent('.e-result'), /残っています/);
// the last electron by tapping the M shell ring
const ringM = m2.locator('.ring-hit[data-ring="2"]');
const rb = await ringM.boundingBox();
await m2.touchscreen.tap(rb.x + rb.width / 2, rb.y + 2);
await m2.click('[data-act="check"]');
assert.match(await m2.textContent('.e-result'), /正解/);
assert.match(await m2.textContent('.e-result'), /価電子1 個/);
step('electron builder: Na = K2 L8 M1 (capacity and missing electrons explained)');

await m2.click('[data-act="lose"]');
assert.match(await m2.textContent('.e-result'), /ネオン（Ne）と同じ電子配置/);
step('ionisation: Na -> Na+ has the electron arrangement of Ne');

await m2.click('a.bridge');
await m2.waitForURL(/#\/bond\?type=ionic/);
await m2.click('[data-act="give"]');
await m2.waitForSelector('[data-act="crystal"]:not([hidden])');
assert.match(await m2.textContent('.bond-labels'), /Ar と同じ/);
await m2.click('[data-act="crystal"]');
await m2.waitForURL(/#\/compound\/nacl-crystal/);
await m2.waitForSelector('.v3d canvas');
step('Na gives its electron to Cl (Na+ / Cl-) -> NaCl crystal in 3D');

await m2.goto(BASE + '#/bond?type=covalent&m=nh3');
await m2.waitForSelector('.lewis');
assert.equal(await m2.locator('.lewis .lp-shared').count(), 6);
assert.equal(await m2.locator('.lewis .lp-lone').count(), 2);
step('covalent: NH3 electron-dot formula with 3 shared pairs and 1 lone pair');

// ---- M5: teacher presentation mode and offline use
await m2.goto(BASE + '?present=1#/compound/water');
await m2.waitForSelector('.v3d canvas');
assert.equal(await m2.evaluate(() => document.documentElement.classList.contains('presenting')), true);
assert.equal(await m2.isVisible('.nav'), false);
await m2.waitForFunction(() => document.querySelector('[data-act="spin"]')?.getAttribute('aria-pressed') === 'true');
await m2.click('.present-bar [data-act="qr"]');
await m2.waitForSelector('.present .qr svg');
await m2.keyboard.press('Escape');
await m2.click('.present-bar [data-act="exit"]');
assert.equal(await m2.isVisible('.nav'), true);
step('presentation mode: ?present=1 -> large view, auto rotation, big QR, exit button');
await m2.close(); // stop the rotating 3D view (software WebGL in CI is CPU heavy)

const off = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: 'ja-JP' });
const op = await off.newPage();
op.on('pageerror', (e) => errors.push(e.message));
await op.goto(BASE + '#/compound/water');
await op.waitForSelector('.v3d canvas');
await op.evaluate(() => navigator.serviceWorker.ready);
await op.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
await op.reload(); // controlled by the worker now; RDKit etc. pass through it
await op.waitForSelector('.v3d canvas');
await op.waitForTimeout(1500); // let the worker finish caching
await off.setOffline(true);
await op.goto(BASE + '#/compound/water');
await op.reload();
await op.waitForSelector('.v3d canvas', { timeout: 20000 });
assert.match(await op.textContent('.mol-title h2'), /水/);
step('offline: a page opened once loads again without network (service worker)');
await off.close();

assert.deepEqual(errors, [], 'no page errors');
step('no JavaScript errors');
await browser.close();
