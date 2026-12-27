/*
 * Does the tracker actually work?
 *
 * Drives the real page: picks a set, marks figures, records a code, reloads to
 * prove the progress survived, then kills the server and reopens it offline —
 * which is the state a phone is in halfway down a shop aisle.
 *
 *   node tests\collect.cjs "<edge path>"
 */
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const BROWSER = process.argv[2];
const SITE_PORT = 8795;
const CDP_PORT = 9266;
const PUBLISHED_AT = '/collect/';
const ROOT = path.join(__dirname, '..');

let fails = 0;
function check(name, cond, extra) {
  console.log((cond ? '  ok   ' : '  FAIL ') + name + (extra ? '\n         ' + extra : ''));
  if (!cond) fails += 1;
}

const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

function serve() {
  const server = http.createServer((req, res) => {
    const p = decodeURIComponent(req.url.split('?')[0]);
    if (!p.startsWith(PUBLISHED_AT)) { res.writeHead(404).end('outside the published path'); return; }
    const rel = p.slice(PUBLISHED_AT.length) || 'index.html';
    const file = path.join(ROOT, rel);
    if (!file.startsWith(ROOT)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404).end('not found'); return; }
      // From the resolved FILE, not the URL: "/collect/" has no extension, so
      // deriving it from the path serves index.html as octet-stream and the
      // browser downloads it instead of rendering it.
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(buf);
    });
  });
  return new Promise((r) => server.listen(SITE_PORT, '127.0.0.1', () => r(server)));
}

const getJson = (p) => new Promise((resolve, reject) => {
  http.get({ host: '127.0.0.1', port: CDP_PORT, path: p }, (res) => {
    let b = ''; res.on('data', (c) => { b += c; });
    res.on('end', () => { try { resolve(JSON.parse(b)); } catch (e) { reject(e); } });
  }).on('error', reject);
});

/*
 * Edge opens its own pages — a profile-sync notice, a first-run tab — and they
 * are `type: "page"` too. Attaching to the first one found means driving that
 * instead, and a privileged edge:// target silently refuses to navigate to
 * http, so the run looks fine while testing nothing.
 */
function pickPage(targets) {
  const pages = (targets || []).filter((t) => t.type === 'page');
  return pages.find((t) => t.url === 'about:blank')
    || pages.find((t) => !/^(edge|chrome|devtools):/i.test(t.url))
    || pages[0];
}

function rpc(ws, id, method, params) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout on ' + method)), 45000);
    const onMessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.id !== id) return;
      clearTimeout(timer); ws.removeEventListener('message', onMessage);
      if (msg.error) reject(new Error(method + ': ' + JSON.stringify(msg.error)));
      else resolve(msg.result);
    };
    ws.addEventListener('message', onMessage);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function main() {
  if (!BROWSER) throw new Error('usage: node tests/collect.cjs <browser>');
  const server = await serve();
  const base = `http://127.0.0.1:${SITE_PORT}${PUBLISHED_AT}`;
  const profile = path.join(os.tmpdir(), 'collect-' + Date.now());
  const proc = spawn(BROWSER, [
    '--headless=new', `--remote-debugging-port=${CDP_PORT}`, '--remote-allow-origins=*',
    '--disable-gpu', '--no-first-run', '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: 'ignore' });

  let ws;
  try {
    let targets;
    for (let i = 0; i < 40; i += 1) {
      try { targets = await getJson('/json/list'); break; } catch { await new Promise((r) => setTimeout(r, 500)); }
    }
    ws = await new Promise((resolve, reject) => {
      const target = pickPage(targets);
      if (!target) { reject(new Error('no page target')); return; }
      const s = new WebSocket(target.webSocketDebuggerUrl);
      s.onopen = () => resolve(s); s.onerror = () => reject(new Error('ws failed'));
    });
    let id = 1;

    const problems = [];
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      if (msg.method === 'Runtime.exceptionThrown') {
        problems.push(msg.params.exceptionDetails.exception?.description || 'exception');
      }
      if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
        problems.push(msg.params.entry.text + ' ' + (msg.params.entry.url || ''));
      }
    });

    const evalJs = async (expression) => {
      const r = await rpc(ws, id++, 'Runtime.evaluate', {
        expression, awaitPromise: true, returnByValue: true,
      });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || 'threw');
      return r.result.value;
    };
    const waitFor = async (expression, label, timeoutMs = 10000) => {
      const deadline = Date.now() + timeoutMs;
      while (Date.now() < deadline) {
        if (await evalJs(expression)) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      throw new Error(`timed out waiting for ${label}`);
    };

    await rpc(ws, id++, 'Runtime.enable', {});
    await rpc(ws, id++, 'Log.enable', {});
    await rpc(ws, id++, 'Page.enable', {});
    await rpc(ws, id++, 'Emulation.setDeviceMetricsOverride', {
      width: 390, height: 844, deviceScaleFactor: 2, mobile: true,
    });
    await rpc(ws, id++, 'Page.navigate', { url: base });
    await waitFor(
      'window.__collect && window.__collect.state.index.length > 0',
      'collection picker',
    );

    /* ------------------------------------------------------------- picker */

    console.log('--- choosing a set ---');
    check('the browser is actually on the tracker',
      String(await evalJs('location.href')).startsWith(base), await evalJs('location.href'));

    const picker = JSON.parse(await evalJs(`JSON.stringify({
      sets: [...document.querySelectorAll('.set-card h2')].map(h => h.textContent),
      counts: [...document.querySelectorAll('.set-card-count')].map(c => c.textContent),
      smallStarsIcons: [...document.querySelectorAll('.set-card')]
        .filter(card => /Small Stars Series/.test(card.querySelector('h2').textContent))
        .map(card => ({
          name: card.querySelector('h2').textContent,
          color: card.querySelector('.set-badge').style.getPropertyValue('--set-icon-color'),
          backpack: Boolean(card.querySelector('.backpack-icon')),
        })),
    })`));
    // Read the expected count off the index rather than pinning a number, so
    // adding a series does not fail a test that is not about counting.
    const index = JSON.parse(
      fs.readFileSync(path.join(__dirname, '..', 'sets', 'index.json'), 'utf8')
    );
    check(`all ${index.length} sets are offered`,
      picker.sets.length === index.length, JSON.stringify(picker.sets));
    // Each card's total comes from its own set, not from a shared assumption:
    // Galaxy Peek has 25 figures a series and Galactic Cruisers has 10, and a
    // hardcoded "0/25" quietly asserted every product line is the same shape.
    const wantCounts = index.map((m) => `0/${m.total}`);
    check('and each shows how far along it is',
      JSON.stringify(picker.counts) === JSON.stringify(wantCounts),
      `${JSON.stringify(picker.counts)} want ${JSON.stringify(wantCounts)}`);
    check('the Small Stars cards use blue, green and purple backpack icons',
      JSON.stringify(picker.smallStarsIcons) === JSON.stringify([
        { name: 'Small Stars Series 1', color: '#2e9de6', backpack: true },
        { name: 'Small Stars Series 2', color: '#63c947', backpack: true },
        { name: 'Small Stars Series 3', color: '#8d58d6', backpack: true },
      ]), JSON.stringify(picker.smallStarsIcons));

    /* -------------------------------------------------- figure name lookup */

    console.log('\n--- looking up a figure by name ---');
    const searchName = async (query) => {
      await evalJs(`(() => {
        const el = document.getElementById('figure-search-input');
        el.value = ${JSON.stringify(query)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return 1;
      })()`);
      if (query) {
        await waitFor(
          "document.querySelectorAll('.search-hit').length > 0 || /No figures match/.test(document.getElementById('figure-search-result').textContent)",
          `figure search for "${query}"`,
        );
      } else {
        await new Promise((r) => setTimeout(r, 100));
      }
      return JSON.parse(await evalJs(`JSON.stringify({
        summary: (document.querySelector('.figure-search-count') || document.querySelector('#figure-search-result .finder-verdict') || {}).textContent || '',
        hits: [...document.querySelectorAll('.search-hit')].map(el => ({
          set: el.dataset.set,
          figure: el.dataset.figure,
          name: (el.querySelector('.search-hit-name') || {}).textContent || '',
          rarity: (el.querySelector('.search-hit-rarity') || {}).textContent || '',
          series: (el.querySelector('.search-hit-series') || {}).textContent || '',
          have: el.classList.contains('have'),
        })),
      })`));
    };

    const boba = await searchName('Boba Fett');
    check('searching by name finds matching figures across sets',
      boba.hits.length >= 2, JSON.stringify(boba.hits));
    const bobaS2 = boba.hits.find((h) => h.set === 'sw-galaxy-peek-s2');
    check('showing both the series and the rarity',
      Boolean(bobaS2) && /Galaxy Peek Series 2/.test(bobaS2.series) && bobaS2.rarity === 'Ultra Rare',
      JSON.stringify(bobaS2));

    const r2 = await searchName('r2d2');
    check('punctuation and hyphens do not stop a lookup',
      r2.hits.some((h) => h.name === 'R2-D2' && /Galaxy Peek Series 1/.test(h.series) && h.rarity === 'Common'),
      JSON.stringify(r2.hits.slice(0, 4)));

    const woody = await searchName('Woody');
    check('sets with no recorded rarity say so rather than guessing',
      woody.hits.some((h) => h.set === 'ts-rerelease' && h.rarity === 'Rarity not listed'),
      JSON.stringify(woody.hits.slice(0, 4)));

    const nobody = await searchName('zzzz-not-a-figure');
    check('a name that is not in any set says so clearly',
      nobody.hits.length === 0 && /No figures match/.test(nobody.summary),
      JSON.stringify(nobody));

    // Clicking a search hit opens that set and pops open that figure's sheet.
    await searchName('Boba Fett');
    await evalJs("document.querySelector('.search-hit[data-set=\"sw-galaxy-peek-s2\"]').click(); 1");
    await waitFor(
      "!document.getElementById('sheet').hidden && document.getElementById('sheet-name').textContent === 'Boba Fett'",
      'Boba Fett sheet from search hit',
    );
    const fromSearch = JSON.parse(await evalJs(`JSON.stringify({
      setId: (window.__collect.state.set || {}).id || null,
      name: document.getElementById('sheet-name').textContent,
      rarity: document.getElementById('sheet-rarity').textContent,
    })`));
    check('tapping a search result opens that set and that figure card',
      fromSearch.setId === 'sw-galaxy-peek-s2' && fromSearch.name === 'Boba Fett' && fromSearch.rarity === 'Ultra Rare',
      JSON.stringify(fromSearch));

    // Return to the picker and clear the search box before the collection tests.
    await evalJs("location.hash = ''; 1");
    await waitFor("!document.getElementById('picker').hidden", 'return to picker');
    await evalJs("document.getElementById('figure-search-clear').click(); 1");
    await new Promise((r) => setTimeout(r, 150));
    const cleared = await evalJs("document.getElementById('figure-search-result').textContent");
    check('clearing the search empties the results', cleared === '', cleared);

    /* --------------------------------------------------------- collection */

    console.log('\n--- opening Series 2 ---');
    await evalJs("location.hash = '#set=sw-galaxy-peek-s2'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'sw-galaxy-peek-s2'",
      'Galaxy Peek Series 2',
    );

    const grid = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      subtitle: document.getElementById('subtitle').textContent,
      figures: document.querySelectorAll('.fig').length,
      progress: document.getElementById('progress-text').textContent,
      sourced: document.getElementById('sourced').textContent.slice(0, 60),
      unverifiedMarks: document.querySelectorAll('.fig.unverified').length,
      names: [...document.querySelectorAll('.fig-name')].map(n => n.textContent),
      tiles: [...document.querySelectorAll('.fig-art')].map(n => n.textContent),
      faces: [...document.querySelectorAll('.fig')].map(c => [
        (c.querySelector('.fig-art') || {}).textContent || '',
        (c.querySelector('.fig-name') || {}).textContent || '',
        (c.querySelector('.fig-qual') || {}).textContent || '',
      ].join('|')),
      // textContent still holds text that CSS has clipped away, so the chips
      // are measured rather than read: a chip that rendered to nothing would
      // look fine to any check based on markup alone.
      quals: [...document.querySelectorAll('.fig-qual')]
        .map(n => ({ text: n.textContent, h: n.getBoundingClientRect().height })),
    })`));
    check('the right set opened', /Series 2/.test(grid.title), grid.title);
    check('the red capsule is named, so it is findable on a shelf',
      /Red Death Star/i.test(grid.subtitle), grid.subtitle);
    check('all 25 figures are on screen', grid.figures === 25, 'figures=' + grid.figures);
    check('progress starts at nothing', /0 of 25/.test(grid.progress), grid.progress);
    check('the roster says where it came from', grid.sourced.length > 20, grid.sourced);
    check('the two uncertain entries are marked as uncertain',
      grid.unverifiedMarks === 2, 'marked=' + grid.unverifiedMarks);

    /*
     * With no bundled artwork, the letters on a tile are the only thing
     * separating one unfound figure from another. Series 2 shipped two cards
     * both reading "AS" over "Anakin Skywalker…", which told a child that two
     * different figures were the same one.
     *
     * This reads the rendered DOM rather than the naming rule, because the
     * rule can be perfect and still not be the thing on screen.
     */
    const dupTiles = grid.tiles.filter((t, i) => grid.tiles.indexOf(t) !== i);
    check('no two tiles in the set show the same letters',
      dupTiles.length === 0, 'repeated: ' + JSON.stringify([...new Set(dupTiles)]));
    check('and no tile is blank or a stray bracket',
      grid.tiles.every((t) => /^[A-Z0-9]{2,4}$/.test(t)),
      JSON.stringify(grid.tiles.filter((t) => !/^[A-Z0-9]{2,4}$/.test(t))));

    const dupFaces = grid.faces.filter((f, i) => grid.faces.indexOf(f) !== i);
    check('no two whole cards read identically',
      dupFaces.length === 0, 'repeated: ' + JSON.stringify([...new Set(dupFaces)]));

    const anakins = grid.faces.filter((f) => /Anakin Skywalker/.test(f));
    check('the two Anakins are told apart on the card itself',
      anakins.length === 2 && anakins[0] !== anakins[1], JSON.stringify(anakins));
    check('and the thing telling them apart is actually drawn, not just present',
      grid.quals.length === 2 && grid.quals.every((q) => q.text && q.h > 4),
      JSON.stringify(grid.quals));

    // The research turned up AI summaries that confidently put Series 1's
    // ultra-rares in Series 2. If that ever creeps in, this catches it.
    const wrongSeries = ['Greedo', 'BB-8', 'Hera Syndulla', 'Chopper']
      .filter((n) => grid.names.some((g) => g.includes(n)));
    check('no Series 1 figures have leaked into Series 2',
      wrongSeries.length === 0, 'found: ' + wrongSeries.join(', '));
    check('the ultra rares are the Series 2 ones',
      ['Queen Amidala', 'Wrecker', 'Cad Bane', 'Boba Fett', 'Captain Phasma']
        .every((n) => grid.names.includes(n)),
      JSON.stringify(grid.names.slice(20)));

    /* ------------------------------------------- two routes racing */

    console.log('\n--- switching sets faster than they load ---');
    /*
     * Deterministic, not timing-dependent: the slow set's read is held open
     * while a second set is opened on top of it. Whichever finishes last, the
     * one the child actually asked for has to be the one on screen.
     *
     * This is a real bug that shipped and was caught offline, where the gap
     * between starting a read and finishing it is seconds wide.
     */
    await evalJs(`(() => {
      window.__realFetch = window.fetch;
      window.fetch = (u, o) => (/s1\\.json/.test(String(u))
        ? new Promise((res) => setTimeout(() => res(window.__realFetch(u, o)), 900))
        : window.__realFetch(u, o));
      return 1;
    })()`);
    await evalJs("location.hash = ''; 1");
    await new Promise((r) => setTimeout(r, 250));
    await evalJs("location.hash = '#set=sw-galaxy-peek-s1'; 1");
    await new Promise((r) => setTimeout(r, 120));
    await evalJs("location.hash = '#set=sw-galaxy-peek-s3'; 1");
    await new Promise((r) => setTimeout(r, 1800));
    const raced = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      stateSet: (window.__collect.state.set || {}).id || null,
      first: (document.querySelector('.fig-name') || {}).textContent || null,
    })`));
    check('the set asked for last is the one shown',
      raced.stateSet === 'sw-galaxy-peek-s3' && /Series 3/.test(raced.title),
      JSON.stringify(raced));
    check('and its figures match its title, not the abandoned set',
      raced.first === 'Yoda', 'first figure: ' + raced.first);
    await evalJs('window.fetch = window.__realFetch; 1');
    // Put Series 2 back, since the checks that follow are written against it.
    await evalJs("location.hash = '#set=sw-galaxy-peek-s2'; 1");
    for (let i = 0; i < 20; i += 1) {
      const ready = await evalJs(
        "String((window.__collect.state.set || {}).id === 'sw-galaxy-peek-s2')");
      if (ready === 'true') break;
      await new Promise((r) => setTimeout(r, 100));
    }

    /* ------------------------------------------------- the capsule finder */

    console.log('\n--- the capsule finder ---');
    const typeCode = async (code) => {
      await evalJs(`(() => {
        const el = document.getElementById('code-input');
        el.value = ${JSON.stringify(code)};
        el.dispatchEvent(new Event('input', { bubbles: true }));
        return 1;
      })()`);
      await new Promise((r) => setTimeout(r, 220));
      return JSON.parse(await evalJs(`JSON.stringify({
        verdict: (document.querySelector('.finder-verdict') || {}).textContent || '',
        cls: (document.querySelector('.finder-verdict') || {}).className || '',
        chips: [...document.querySelectorAll('.chip-name')].map(c => c.textContent),
        want: document.querySelectorAll('.chip.want').length,
        have: document.querySelectorAll('.chip.have').length,
      })`));
    };

    const finderShown = await evalJs("String(!document.getElementById('finder').hidden)");
    check('the finder is offered when the set has codes', finderShown === 'true');

    // A001 is the first Series 2 capsule in the community sheet.
    const a001 = await typeCode('A001');
    check('a known code names its four figures',
      a001.chips.length === 4, JSON.stringify(a001.chips));
    check('and they are the four the sheet records',
      ['Anakin Skywalker (young)', 'Anakin Skywalker (Padawan)',
        'Clone Captain Rex', 'Queen Amidala'].every((n) => a001.chips.includes(n)),
      JSON.stringify(a001.chips));
    check('with a verdict about what is still missing',
      /still need/.test(a001.verdict) && /want/.test(a001.cls), a001.verdict);

    // Lower case, spaces and a stray dash must all reach the same capsule, or
    // a six-year-old typing carefully still gets told "unknown".
    const messy = await typeCode(' a-0 0 1 ');
    check('a messily typed code finds the same capsule',
      JSON.stringify(messy.chips) === JSON.stringify(a001.chips), JSON.stringify(messy.chips));

    // Collectors write the same bag as B13 and B013, so the spelling we happen
    // to hold is not the spelling on the bag in his hand.
    const unpadded = await typeCode('A1');
    check('a code typed without its leading zeros finds the same capsule',
      JSON.stringify(unpadded.chips) === JSON.stringify(a001.chips),
      JSON.stringify(unpadded.chips));

    const nonsense = await typeCode('ZZ999');
    check('an unrecorded code says so rather than guessing',
      /do not know/i.test(nonsense.verdict) && nonsense.chips.length === 0,
      nonsense.verdict);

    // Ticking a figure has to change the verdict, or the finder contradicts
    // the grid behind it.
    await evalJs("window.__collect.setHave('queen-amidala', true); 1");
    await new Promise((r) => setTimeout(r, 250));
    const afterTick = await typeCode('A001');
    check('the verdict drops as figures are found',
      afterTick.have === 1 && afterTick.want === 3, JSON.stringify(afterTick));
    await evalJs("window.__collect.setHave('queen-amidala', false); 1");
    await new Promise((r) => setTimeout(r, 250));
    await typeCode('');

    /* --------------------------------------------- putting a mistake right */

    console.log('\n--- undoing a mistake ---');
    // Auto-answer the confirmation, and count that it was actually asked.
    await evalJs(`(() => {
      window.__confirms = [];
      window.__answer = true;
      window.confirm = (message) => { window.__confirms.push(message); return window.__answer; };
      return 1;
    })()`);

    const beforeMistake = await evalJs(
      "String(!!(JSON.parse(localStorage.getItem('collect.progress.sw-galaxy-peek-s2')||'{}')['captain-rex']||{}).have)"
    );
    await evalJs("window.__collect.setHave('captain-rex', true); 1");
    await new Promise((r) => setTimeout(r, 250));

    const logged = JSON.parse(await evalJs(`JSON.stringify({
      rows: [...document.querySelectorAll('#undo-list .undo-row .undo-what')].map(e => e.textContent),
      closed: !document.getElementById('undo-panel').open,
      have: !!(JSON.parse(localStorage.getItem('collect.progress.sw-galaxy-peek-s2')||'{}')['captain-rex']||{}).have,
    })`));
    check('a mis-tap is recorded so it can be taken back',
      logged.rows.some((r) => /Marked Clone Captain Rex as found/.test(r)), JSON.stringify(logged.rows.slice(0, 3)));
    check('and the panel stays shut until it is wanted', logged.closed === true);
    check('the tick really happened', logged.have === true && beforeMistake === 'false');

    // Refusing the confirmation must change nothing at all.
    await evalJs('window.__answer = false; 1');
    await evalJs("document.querySelector('#undo-list .undo-go').click(); 1");
    await new Promise((r) => setTimeout(r, 300));
    const refused = JSON.parse(await evalJs(`JSON.stringify({
      have: !!(JSON.parse(localStorage.getItem('collect.progress.sw-galaxy-peek-s2')||'{}')['captain-rex']||{}).have,
      rows: document.querySelectorAll('#undo-list .undo-row').length,
      asked: window.__confirms.length,
    })`));
    check('saying no to the confirmation leaves the find alone',
      refused.have === true && refused.rows > 0, JSON.stringify(refused));
    check('and it did ask before touching anything', refused.asked === 1);

    // Now accept it.
    await evalJs('window.__answer = true; 1');
    await evalJs("document.querySelector('#undo-list .undo-go').click(); 1");
    await new Promise((r) => setTimeout(r, 350));
    const undone = JSON.parse(await evalJs(`JSON.stringify({
      have: !!(JSON.parse(localStorage.getItem('collect.progress.sw-galaxy-peek-s2')||'{}')['captain-rex']||{}).have,
      stamped: (JSON.parse(localStorage.getItem('collect.progress.sw-galaxy-peek-s2')||'{}')['captain-rex']||{}).updatedAt || 0,
      tile: [...document.querySelectorAll('.fig')].filter(f => /found/.test(f.className)).length,
      rows: [...document.querySelectorAll('#undo-list .undo-row .undo-what')].map(e => e.textContent),
    })`));
    check('confirming puts the find back', undone.have === false, JSON.stringify(undone));
    check('the reversal is stamped, so it wins over the mistake elsewhere',
      undone.stamped > 0, String(undone.stamped));
    check('and the reversal is itself listed, so it too can be taken back',
      undone.rows.some((r) => /Marked Clone Captain Rex as not found/.test(r)),
      JSON.stringify(undone.rows.slice(0, 3)));

    await evalJs(`(() => {
      localStorage.removeItem('collect.history.sw-galaxy-peek-s2');
      window.confirm = window.__realConfirm || window.confirm;
      return 1;
    })()`);
    await evalJs("window.__collect.setHave('captain-rex', false); 1");
    await new Promise((r) => setTimeout(r, 200));

    /* ------------------------------------------------------------ finding */

    console.log('\n--- finding one ---');
    await evalJs("document.querySelectorAll('.fig')[20].click(); 1");
    await new Promise((r) => setTimeout(r, 400));
    const sheet = JSON.parse(await evalJs(`JSON.stringify({
      open: !document.getElementById('sheet').hidden,
      name: document.getElementById('sheet-name').textContent,
      rarity: document.getElementById('sheet-rarity').textContent,
      number: document.getElementById('sheet-number').textContent,
      codeNote: document.getElementById('code-note').textContent.slice(0, 40),
    })`));
    check('tapping a figure opens its card', sheet.open === true);
    check('showing the ultra rare it is', sheet.name === 'Queen Amidala' && /Ultra/.test(sheet.rarity),
      JSON.stringify(sheet));
    check('and its checklist number', /21/.test(sheet.number), sheet.number);

    /*
     * Every capsule containing this figure is listed, with no truncation.
     * A capped list quietly answers "no" for the codes it hides, which is
     * exactly wrong when it is being checked against a capsule in hand.
     *
     * Checked against the worst case in the set rather than a convenient one:
     * Anakin (Padawan) is in 45 capsules across all 12 batches, so if the
     * layout survives him it survives anyone.
     */
    await evalJs("document.getElementById('sheet-close').click(); 1");
    await new Promise((r) => setTimeout(r, 300));
    await evalJs("window.__collect.openSheet("
      + "window.__collect.state.set.figures.find(f => f.id === 'anakin-padawan')); 1");
    await new Promise((r) => setTimeout(r, 500));
    const known = JSON.parse(await evalJs(`JSON.stringify({
      shown: [...document.querySelectorAll('#known-code-list .known-code')].map(c => c.textContent),
      batches: [...document.querySelectorAll('#known-code-list .batch-tag')].map(b => b.textContent),
      count: document.getElementById('known-code-more').textContent,
      truncated: /and \\d+ more/i.test(document.getElementById('known-codes').textContent),
    })`));
    const s2codes = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'sets', 'codes-sw-galaxy-peek-s2.json'), 'utf8'
    ));
    const expected = Object.entries(s2codes.codes)
      .filter(([, ids]) => ids.includes('anakin-padawan')).map(([c]) => c)
      .concat(Object.entries(s2codes.disputed || {})
        .filter(([, variants]) => variants.some((ids) => ids.includes('anakin-padawan')))
        .map(([code]) => code)).sort();
    check('every capsule containing it is listed, not just the first few',
      JSON.stringify(known.shown.slice().sort()) === JSON.stringify(expected),
      `showed ${known.shown.length} of ${expected.length}`);
    check('nothing is hidden behind an "and N more"',
      known.truncated === false, known.count);
    check('and they are grouped by batch so the list stays scannable',
      known.batches.length === 12 && known.batches.every((b) => /^batch [A-Z]+$/.test(b)),
      `${known.batches.length} batch rows for ${known.shown.length} codes`);

    // Back to Queen Amidala, since the checks that follow are written for her.
    await evalJs("document.getElementById('sheet-close').click(); 1");
    await new Promise((r) => setTimeout(r, 300));
    await evalJs("document.querySelectorAll('.fig')[20].click(); 1");
    await new Promise((r) => setTimeout(r, 400));
    check('with the note about where codes live', sheet.codeNote.length > 10, sheet.codeNote);

    await evalJs("document.getElementById('sheet-have').click(); 1");
    await new Promise((r) => setTimeout(r, 400));
    check('marking it found updates the count',
      /1 of 25/.test(await evalJs("document.getElementById('progress-text').textContent")),
      await evalJs("document.getElementById('progress-text').textContent"));
    check('and the card shows it', await evalJs("document.querySelectorAll('.fig.have').length") === 1);

    /* -------------------------------------------------------------- codes */

    console.log('\n--- writing down a code ---');
    await evalJs("window.prompt = () => ' p02 '; 1");
    await evalJs("document.getElementById('code-add').click(); 1");
    await new Promise((r) => setTimeout(r, 300));
    const codes = JSON.parse(await evalJs(`JSON.stringify(
      [...document.querySelectorAll('#code-list li')].map(li => li.textContent.replace('✕','')))`));
    check('the code is written down, tidied up', codes.includes('P02'), JSON.stringify(codes));

    await evalJs("document.getElementById('code-add').click(); 1");
    await new Promise((r) => setTimeout(r, 300));
    const again = await evalJs("document.querySelectorAll('#code-list li').length");
    check('adding the same code twice does not double it', again === 1, 'entries=' + again);

    /* ------------------------------------------------------------ spares */

    await evalJs("document.getElementById('dupe-up').click(); 1");
    await evalJs("document.getElementById('dupe-up').click(); 1");
    await new Promise((r) => setTimeout(r, 300));
    check('spares are counted', await evalJs("document.getElementById('dupe-count').textContent") === '2');
    check('and shown on the card', await evalJs("document.querySelectorAll('.fig-dupe').length") === 1);

    /* ------------------------------------------------------- it remembers */

    console.log('\n--- it remembers ---');
    await rpc(ws, id++, 'Page.navigate', { url: base + '#set=sw-galaxy-peek-s2' });
    await new Promise((r) => setTimeout(r, 2200));
    const after = JSON.parse(await evalJs(`JSON.stringify({
      progress: document.getElementById('progress-text').textContent,
      have: document.querySelectorAll('.fig.have').length,
      dupes: document.querySelectorAll('.fig-dupe').length,
    })`));
    check('progress survives a reload', /1 of 25/.test(after.progress) && after.have === 1,
      JSON.stringify(after));
    check('and so do the spares', after.dupes === 1);

    const stillCoded = await evalJs(`(() => {
      document.querySelectorAll('.fig')[20].click();
      return [...document.querySelectorAll('#code-list li')].map(li => li.textContent.replace('✕',''));
    })()`);
    check('and so does the code', String(stillCoded).includes('P02'), JSON.stringify(stillCoded));
    await evalJs("document.getElementById('sheet-close').click(); 1");

    /* --------------------------------------------------- the two sets differ */

    console.log('\n--- the other set is separate ---');
    await evalJs("location.hash = '#set=sw-galaxy-peek-s1'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'sw-galaxy-peek-s1'",
      'Galaxy Peek Series 1',
    );
    const s1 = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      progress: document.getElementById('progress-text').textContent,
      names: [...document.querySelectorAll('.fig-name')].map(n => n.textContent),
    })`));
    check('Series 1 has its own untouched progress', /0 of 25/.test(s1.progress), s1.progress);
    check('and its own figures', s1.names.includes('Grogu') && s1.names.includes('Greedo'),
      JSON.stringify(s1.names.slice(0, 5)));
    check('which are not Series 2 figures', !s1.names.includes('Wrecker'));

    /* -------------------------------------------------- the hunt page */

    console.log('\n--- the hunt page reads the same collection ---');
    /*
     * The whole claim of this page is that it shares the app's data rather
     * than keeping a copy. It is a separate document, so that claim is only
     * true because it is on the same origin and reads the same localStorage
     * keys — which is exactly the sort of thing that works until someone
     * renames a key. So: tick things in the app, then check the hunt page
     * sees them without anything being exported.
     */
    await evalJs("location.hash = '#set=sw-galaxy-peek-s2'; 1");
    await new Promise((r) => setTimeout(r, 900));
    const appSide = JSON.parse(await evalJs(`JSON.stringify({
      found: window.__collect.countFound(),
      link: document.getElementById('hunt-link').getAttribute('href'),
      visible: !document.getElementById('hunt-link').closest('section').hidden,
    })`));
    check('the collection page offers a way through to it',
      appSide.visible && /hunt\.html/.test(appSide.link), JSON.stringify(appSide));
    check('and carries the set through, so it opens on the right series',
      /#set=sw-galaxy-peek-s2/.test(appSide.link), appSide.link);
    check('the app has figures ticked to compare against',
      appSide.found > 0, 'found=' + appSide.found);

    await rpc(ws, id++, 'Page.navigate', { url: base + 'hunt.html#set=sw-galaxy-peek-s2' });
    await new Promise((r) => setTimeout(r, 2500));

    const hunt = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      summary: document.getElementById('progress-text').textContent,
      rows: document.querySelectorAll('.hunt-row').length,
      figures: document.querySelectorAll('#hunt-grid .fig').length,
      ticked: document.querySelectorAll('#hunt-grid .fig.have').length,
      series: document.getElementById('hunt-series').value,
    })`));
    check('the hunt page opens', /hunt/i.test(hunt.title), hunt.title);
    check('filtered to the series it was opened from',
      hunt.series === 'sw-galaxy-peek-s2', hunt.series);
    check('showing that set only', hunt.figures === 25, 'figures=' + hunt.figures);
    check('and it sees exactly the ticks made in the app, with nothing exported',
      hunt.ticked === appSide.found, `app=${appSide.found} hunt=${hunt.ticked}`);
    check('the same count appears in its summary',
      hunt.summary.startsWith(String(appSide.found) + ' of'), hunt.summary);
    check('it ranked some capsules', hunt.rows > 0, 'rows=' + hunt.rows);

    console.log('\n--- and it ranks by what is still missing ---');
    const ranking = JSON.parse(await evalJs(`JSON.stringify((() => {
      const rows = [...document.querySelectorAll('.hunt-row')];
      let wrong = 0, unsorted = 0, last = 99;
      for (const r of rows) {
        const claimed = parseInt(r.querySelector('.hunt-adds').textContent, 10);
        const actual = r.querySelectorAll('.hunt-fig:not(.got)').length;
        if (claimed !== actual) wrong++;
        if (claimed > last) unsorted++;
        last = claimed;
      }
      return { rows: rows.length, wrong, unsorted, top: rows.length
        ? rows[0].querySelector('.hunt-code').textContent : null };
    })())`));
    check('every row counts the figures it actually shows as missing',
      ranking.wrong === 0, JSON.stringify(ranking));
    check('and the best capsule is first', ranking.unsorted === 0, JSON.stringify(ranking));

    console.log('\n--- it never writes progress, because the app owns that ---');
    const progressBefore = await evalJs(
      'window.localStorage.getItem("collect.progress.sw-galaxy-peek-s2")');
    await evalJs('document.getElementById("hunt-mode").click(); 1');
    await new Promise((r) => setTimeout(r, 400));
    await evalJs('document.querySelectorAll("#hunt-grid .fig")[3].click(); 1');
    await new Promise((r) => setTimeout(r, 400));
    const progressAfter = await evalJs(
      'window.localStorage.getItem("collect.progress.sw-galaxy-peek-s2")');
    check('starring a figure leaves the shared collection untouched',
      progressBefore === progressAfter, 'progress changed under the hunt page');
    const stars = await evalJs(
      'Object.keys(JSON.parse(window.localStorage.getItem("collect.wishlist")||"{}")).length');
    check('and the star is kept separately', stars === 1, 'stars=' + stars);

    console.log('\n--- back to the collection ---');
    const backHref = await evalJs(
      'document.getElementById("hunt-back").getAttribute("href")');
    check('there is a way back', backHref === '/collect/', backHref);

    await rpc(ws, id++, 'Page.navigate', { url: base + '#set=sw-galaxy-peek-s2' });
    await new Promise((r) => setTimeout(r, 1800));
    const stillThere = await evalJs('window.__collect.countFound()');
    check('and the collection is exactly as it was left',
      stillThere === appSide.found, `was ${appSide.found}, now ${stillThere}`);

    /* -------------------------------------------------- a one-figure pack */

    console.log('\n--- a pack that holds one figure, not four ---');
    /*
     * Every set was a four-figure capsule until Galactic Cruisers, and the
     * finder said "all four of these" in so many words. A Cruisers pack holds
     * one figure and one ship, so this pins the app following the data rather
     * than the old assumption — and pins the set with no codes yet explaining
     * itself instead of showing an empty finder that looks broken.
     */
    await evalJs("location.hash = '#set=sw-cruisers-s1'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'sw-cruisers-s1'",
      'Galactic Cruisers Series 1',
    );
    const cruisers = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      figures: document.querySelectorAll('.fig').length,
      finder: !document.getElementById('finder').hidden,
    })`));
    check('a Cruisers set opens with its ten figures',
      /Galactic Cruisers/.test(cruisers.title) && cruisers.figures === 10,
      JSON.stringify(cruisers));
    check('and offers the finder', cruisers.finder === true);

    const cruiserCodes = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'sets', 'codes-sw-cruisers-s1.json'), 'utf8'));
    const cruiserSet = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'sets', 'sw-cruisers-s1.json'), 'utf8'));
    const cruiserById = new Map(cruiserSet.figures.map((f) => [f.id, f.name]));
    const [oneCode, oneIds] = Object.entries(cruiserCodes.codes)[0];

    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '${oneCode}'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const oneAnswer = JSON.parse(await evalJs(`JSON.stringify({
      chips: [...document.querySelectorAll('.chip-name')].map(c => c.textContent),
      verdict: (document.querySelector('.finder-verdict') || {}).textContent || '',
    })`));
    check(`code ${oneCode} names exactly one figure, and the right one`,
      JSON.stringify(oneAnswer.chips) === JSON.stringify(oneIds.map((i) => cruiserById.get(i))),
      JSON.stringify(oneAnswer.chips));
    check('and the verdict does not claim there are four',
      !/four/i.test(oneAnswer.verdict), oneAnswer.verdict);

    await evalJs(`window.__collect.setHave('${oneIds[0]}', true); 1`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`(() => { document.getElementById('code-input')
      .dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const owned = await evalJs("(document.querySelector('.finder-verdict')||{}).textContent||''");
    check('once found it says "this one", not "all four of these"',
      /already have this one/i.test(owned), owned);

    await evalJs("location.hash = '#set=sw-cruisers-s3'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'sw-cruisers-s3'",
      'Galactic Cruisers Series 3',
    );
    const noCodes = JSON.parse(await evalJs(`JSON.stringify({
      figures: document.querySelectorAll('.fig').length,
      finderShown: !document.getElementById('finder').hidden,
      sourced: document.getElementById('sourced').textContent,
    })`));
    check('a set with no codes yet hides the finder rather than showing an empty one',
      noCodes.figures === 10 && noCodes.finderShown === false, JSON.stringify(noCodes));
    check('and says why on the page', /no pack codes/i.test(noCodes.sourced),
      noCodes.sourced.slice(0, 100));

    /* ----------------------------------------------- Small Stars collections */

    console.log('\n--- Toy Story 5 Small Stars ---');
    await evalJs("location.hash = '#set=ts-small-stars-s1'; 1");
    await new Promise((r) => setTimeout(r, 1200));
    const smallStarsOne = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      subtitle: document.getElementById('subtitle').textContent,
      figures: document.querySelectorAll('.fig').length,
      finderShown: !document.getElementById('finder').hidden,
      sourced: document.getElementById('sourced').textContent,
    })`));
    check('Series 1 opens as an eight-figure blue-backpack checklist',
      /Small Stars Series 1/.test(smallStarsOne.title)
        && /Blue backpack/.test(smallStarsOne.subtitle)
        && smallStarsOne.figures === 8
        && smallStarsOne.finderShown === true
        && /BLUE backpack wave/.test(smallStarsOne.sourced),
      JSON.stringify(smallStarsOne));
    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '8'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const smallStarsOneCode = JSON.parse(await evalJs(
      "JSON.stringify([...document.querySelectorAll('.chip-name')].map(c => c.textContent))"));
    check('Series 1 accepts a single digit for a zero-padded blue-wave code',
      JSON.stringify(smallStarsOneCode) === JSON.stringify(['Slinky Dog']),
      JSON.stringify(smallStarsOneCode));

    await evalJs("location.hash = '#set=ts-small-stars-s2'; 1");
    await new Promise((r) => setTimeout(r, 1200));
    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '10'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const smallStarsTwo = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      figures: document.querySelectorAll('.fig').length,
      chips: [...document.querySelectorAll('.chip-name')].map(c => c.textContent),
      hint: document.getElementById('finder-hint').textContent,
      sourced: document.getElementById('sourced').textContent,
    })`));
    check('Series 2 opens with eight figures and its single-figure code guide',
      /Small Stars Series 2/.test(smallStarsTwo.title)
        && smallStarsTwo.figures === 8
        && JSON.stringify(smallStarsTwo.chips) === JSON.stringify(['Lilypad'])
        && /GREEN backpack wave/.test(smallStarsTwo.sourced),
      JSON.stringify(smallStarsTwo));
    check('the shared finder wording fits printed Small Stars package codes',
      /printed on the package/i.test(smallStarsTwo.hint), smallStarsTwo.hint);
    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '1'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 250));
    const smallStarsSingleDigit = JSON.parse(await evalJs(
      "JSON.stringify([...document.querySelectorAll('.chip-name')].map(c => c.textContent))"));
    check('Series 2 accepts single digit 1 for stored code 01',
      JSON.stringify(smallStarsSingleDigit) === JSON.stringify(['Woody']),
      JSON.stringify(smallStarsSingleDigit));
    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '11'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 250));
    const smallStarsEleven = JSON.parse(await evalJs(`JSON.stringify({
      chips: [...document.querySelectorAll('.chip-name')].map(c => c.textContent),
      verdict: (document.querySelector('.finder-verdict') || {}).textContent || '',
    })`));
    check('changing to green backpack code 11 replaces the prior result with Forky alone',
      JSON.stringify(smallStarsEleven.chips) === JSON.stringify(['Forky'])
        && /this one/i.test(smallStarsEleven.verdict)
        && !/four/i.test(smallStarsEleven.verdict),
      JSON.stringify(smallStarsEleven));

    await evalJs("location.hash = '#set=ts-small-stars-s3'; 1");
    await new Promise((r) => setTimeout(r, 1200));
    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '015'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const smallStarsThree = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      figures: document.querySelectorAll('.fig').length,
      chips: [...document.querySelectorAll('.chip-name')].map(c => c.textContent),
      sourced: document.getElementById('sourced').textContent,
    })`));
    check('Series 3 opens with eight figures and finds Karen Beverly by code',
      /Small Stars Series 3/.test(smallStarsThree.title)
        && smallStarsThree.figures === 8
        && JSON.stringify(smallStarsThree.chips) === JSON.stringify(['Karen Beverly'])
        && /PURPLE backpack wave/.test(smallStarsThree.sourced),
      JSON.stringify(smallStarsThree));

    /* ------------------------------------------- a set with no rarity data */

    console.log('\n--- a set nobody has recorded rarities for ---');
    /*
     * Toy Story ships without rarities: no source has them. An empty rarity
     * list is a different case from a missing one, and the legend used to
     * render a stray leading separator for it — so this pins the set saying
     * why rather than the app quietly looking broken.
     */
    await evalJs("location.hash = '#set=ts-rerelease'; 1");
    await new Promise((r) => setTimeout(r, 1200));
    const noRarity = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      figures: document.querySelectorAll('.fig').length,
      legend: document.getElementById('legend').textContent,
      sourced: document.getElementById('sourced').textContent,
      dots: [...document.querySelectorAll('.rarity-dot')]
        .map(d => getComputedStyle(d).backgroundColor).slice(0, 3),
    })`));
    check('it opens with its figures', /Toy Story/.test(noRarity.title) && noRarity.figures === 15,
      JSON.stringify({ title: noRarity.title, figures: noRarity.figures }));
    check('the legend has no stray separator where the rarities would be',
      !/^\s*—/.test(noRarity.legend), JSON.stringify(noRarity.legend));
    check('and the page explains the missing rarities',
      /no rarity colours/i.test(noRarity.sourced), noRarity.sourced.slice(0, 100));
    check('rarity dots fall back to a neutral colour rather than disappearing',
      noRarity.dots.length === 3 && new Set(noRarity.dots).size === 1,
      JSON.stringify(noRarity.dots));

    const tsCodes = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'sets', 'codes-ts-rerelease.json'), 'utf8'));
    const [threeCode, threeIds] = Object.entries(tsCodes.codes)[0];
    await evalJs(`(() => { const el = document.getElementById('code-input');
      el.value = '${threeCode}'; el.dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const threeChips = JSON.parse(await evalJs(
      "JSON.stringify([...document.querySelectorAll('.chip-name')].map(c => c.textContent))"));
    check(`a bag holds three, and code ${threeCode} names three`,
      threeChips.length === 3, JSON.stringify(threeChips));

    for (const fid of threeIds) await evalJs(`window.__collect.setHave('${fid}', true); 1`);
    await new Promise((r) => setTimeout(r, 250));
    await evalJs(`(() => { document.getElementById('code-input')
      .dispatchEvent(new Event('input', { bubbles: true })); return 1; })()`);
    await new Promise((r) => setTimeout(r, 400));
    const threeOwned = await evalJs("(document.querySelector('.finder-verdict')||{}).textContent||''");
    check('and once found it says "all 3 of these", not "all four"',
      /all 3 of these/i.test(threeOwned), threeOwned);

    /* ------------------------------------------------------------ offline */

    console.log('\n--- offline, halfway down a shop aisle ---');
    const reg = await evalJs(`navigator.serviceWorker.ready.then(r => 'scope=' + r.scope)
      .catch(e => 'ERROR ' + e.message)`);
    check('the service worker takes over', /^scope=/.test(reg), reg);
    await new Promise((r) => setTimeout(r, 1500));

    check('no console errors during normal use', problems.length === 0,
      problems.slice(0, 3).join(' | '));
    const problemsBeforeOffline = problems.length;

    server.closeAllConnections();
    await new Promise((r) => server.close(r));

    /*
     * Closing the server makes requests fail, but the machine still has a
     * network so navigator.onLine stays true — which is a weak-signal phone,
     * not the no-signal phone this app is built for. Telling the browser it is
     * offline as well gives the real case.
     *
     * Both are needed: emulateNetworkConditions does not reach a service
     * worker's own fetches, so without closing the server the worker would
     * still be served by the network it is supposedly cut off from.
     */
    await rpc(ws, id++, 'Network.enable', {});
    await rpc(ws, id++, 'Network.emulateNetworkConditions', {
      offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0,
    });
    const probe = await evalJs(`fetch('${base}never-existed-' + Date.now())
      .then(r => r.status).catch(() => 'threw')`);
    check('the network really is down for the test that follows',
      probe === 504 || probe === 'threw', `a path that never existed answered ${probe}`);

    await rpc(ws, id++, 'Page.navigate', { url: base + '#set=sw-galaxy-peek-s2' });
    await new Promise((r) => setTimeout(r, 2500));
    const offline = JSON.parse(await evalJs(`JSON.stringify({
      figures: document.querySelectorAll('.fig').length,
      progress: document.getElementById('progress-text').textContent,
      have: document.querySelectorAll('.fig.have').length,
      styled: getComputedStyle(document.querySelector('.fig') || document.body).borderRadius,
    })`));
    check('the whole checklist opens with no network at all',
      offline.figures === 25 && /1 of 25/.test(offline.progress) && offline.have === 1,
      JSON.stringify(offline));
    check('including its styling', offline.styled === '16px', offline.styled);

    /*
     * The finder is the reason everything is precached, so proving the
     * checklist survives offline is not enough — the lookup itself has to
     * answer. This is a set that was never opened while the network was up,
     * so its codes can only come from the precache.
     *
     * The figures are named explicitly. An earlier version of this check only
     * counted four chips, and passed while the page was still showing the
     * previous set entirely.
     */
    await evalJs("location.hash = '#set=sw-galaxy-peek-s4'; 1");
    // Timed, not merely awaited. This originally waited 1200ms and reported a
    // failure that was purely its own impatience: the service worker's network
    // timeout is 2500ms, so anything under that reads the previous set. The
    // worker now answers immediately when the device reports no connection,
    // and this asserts that rather than trusting it.
    const routeStart = Date.now();
    let routed = false;
    for (let i = 0; i < 40 && !routed; i += 1) {
      await new Promise((r) => setTimeout(r, 100));
      routed = (await evalJs(
        "String((window.__collect.state.set || {}).id === 'sw-galaxy-peek-s4')"
      )) === 'true';
    }
    const routeMs = Date.now() - routeStart;
    check('a set never opened online really opens offline', routed, `after ${routeMs}ms`);
    check('and it opens promptly, not after the network timeout',
      routed && routeMs < 2000, `took ${routeMs}ms, worker timeout is 2500ms`);

    await evalJs(`(() => {
      const el = document.getElementById('code-input');
      el.value = 'A001';
      el.dispatchEvent(new Event('input', { bubbles: true }));
      return 1;
    })()`);
    await new Promise((r) => setTimeout(r, 350));
    const offlineFinder = JSON.parse(await evalJs(`JSON.stringify({
      shown: !document.getElementById('finder').hidden,
      title: document.getElementById('title').textContent,
      subtitle: document.getElementById('subtitle').textContent,
      names: [...document.querySelectorAll('.fig-name')].map(n => n.textContent),
      chips: [...document.querySelectorAll('.chip-name')].map(c => c.textContent),
      verdict: (document.querySelector('.finder-verdict') || {}).textContent || '',
    })`));
    const s4 = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'sets', 'codes-sw-galaxy-peek-s4.json'), 'utf8'
    ));
    const s4set = JSON.parse(fs.readFileSync(
      path.join(__dirname, '..', 'sets', 'sw-galaxy-peek-s4.json'), 'utf8'
    ));
    const wantNames = s4.codes.A001.map((id) => s4set.figures.find((f) => f.id === id).name).sort();
    check('showing the right set, not the one before it',
      /Series 4/.test(offlineFinder.title)
        && /Orange Cargo-Drop Capsule/.test(offlineFinder.subtitle)
        && offlineFinder.names.includes('Bail Organa'),
      `${offlineFinder.title} · ${offlineFinder.subtitle} :: `
        + offlineFinder.names.slice(0, 3).join(', '));
    check('and its capsule lookup answers with no network at all',
      JSON.stringify(offlineFinder.chips.slice().sort()) === JSON.stringify(wantNames),
      JSON.stringify(offlineFinder.chips) + ' want ' + JSON.stringify(wantNames));

    await evalJs("location.hash = '#set=sw-galaxy-peek-s5'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'sw-galaxy-peek-s5'",
      'Galaxy Peek Series 5 from the offline cache',
    );
    const newCapsule = await typeCode('B018');
    check('the newly added Series 5 B018 capsule works offline',
      JSON.stringify(newCapsule.chips.slice().sort()) === JSON.stringify(
        ['Bantha', 'Max Rebo', 'Shaak Ti', 'Tusken Raider']),
      JSON.stringify(newCapsule.chips));
    const shortNewCapsule = await typeCode('B18');
    check('the new capsule also matches without leading zeros',
      JSON.stringify(shortNewCapsule.chips) === JSON.stringify(newCapsule.chips)
        && shortNewCapsule.chips.length === 4,
      JSON.stringify(shortNewCapsule.chips));

    await evalJs("location.hash = '#set=disney-ticket-to-fun'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'disney-ticket-to-fun'",
      'Ticket to Fun from the offline cache',
    );
    const ticketProgress = await evalJs(`JSON.stringify(Object.fromEntries(
      Object.entries(localStorage).filter(([key]) => key.startsWith('collect.progress.'))
    ))`);
    const ticketCodes = {
      H010: ['Alien', 'Goofy', 'Pinocchio', 'Remy', 'Tinker Bell'],
      H048: ['Ariel', 'Cruella De Vil', 'Eeyore', 'Remy', 'Tigger'],
      H052: ['Alice', 'Angel', 'Chip', 'Daisy Duck', 'Lucifer', 'Tiana'],
      H066: ['Belle', 'Daisy Duck', 'Elsa', 'Mike Wazowski', 'Timothy Mouse', 'Winnie the Pooh'],
    };
    for (const [code, expected] of Object.entries(ticketCodes)) {
      const result = await typeCode(code);
      check(`Ticket to Fun ${code} returns its published Multi contents offline`,
        JSON.stringify(result.chips.slice().sort()) === JSON.stringify(expected.slice().sort()),
        JSON.stringify(result.chips));
    }
    const ticketShort = await typeCode('h 10');
    check('the new H code matches lowercase, spaces and omitted leading zeros',
      JSON.stringify(ticketShort.chips.slice().sort()) === JSON.stringify(ticketCodes.H010.slice().sort()),
      JSON.stringify(ticketShort.chips));
    const ticketMixed = await typeCode('H038');
    check('Ticket to Fun H038 shows both Mini and Multi instead of guessing',
      /disputed/.test(ticketMixed.cls)
        && JSON.stringify(ticketMixed.chips.slice().sort()) === JSON.stringify([
          'Goofy', 'Pinocchio', 'Buzz Lightyear', 'Cheshire Cat', 'Ducky', 'Sulley', 'Tramp',
        ].sort()),
      JSON.stringify(ticketMixed));
    const ticketExisting = await typeCode('H015');
    check('an existing Mini code also exposes its newly reported Multi contents',
      /disputed/.test(ticketExisting.cls)
        && JSON.stringify(ticketExisting.chips.slice().sort()) === JSON.stringify([
          'Bunny', 'Goofy', 'Dale', 'Heimlich', 'Lady', 'Piglet', 'Rapunzel',
        ].sort()),
      JSON.stringify(ticketExisting));

    const allTicketCodes = JSON.parse(fs.readFileSync(
      path.join(ROOT, 'sets', 'codes-disney-ticket-to-fun.json'), 'utf8'));
    const ticketRoster = JSON.parse(fs.readFileSync(
      path.join(ROOT, 'sets', 'disney-ticket-to-fun.json'), 'utf8'));
    for (const code of ['027', 'F009', 'G001', 'L012', 'M015', 'MO019', 'N133', 'O037', 'P017', 'Q027']) {
      const result = await typeCode(code);
      const expected = allTicketCodes.codes[code]
        .map((id) => ticketRoster.figures.find((figure) => figure.id === id).name).sort();
      check(`new Ticket to Fun ${code} is available offline`,
        JSON.stringify(result.chips.slice().sort()) === JSON.stringify(expected),
        JSON.stringify(result.chips));
    }
    const numericAlternative = await typeCode('075');
    check('new conflicting contents for an existing numeric code do not erase the old report',
      /disputed/.test(numericAlternative.cls)
        && JSON.stringify(numericAlternative.chips.slice().sort()) === JSON.stringify(
          ['Emile', 'Tinker Bell', 'Angel', 'Finnick'].sort()),
      JSON.stringify(numericAlternative));
    check('looking up new H codes does not change any saved collection progress',
      ticketProgress === await evalJs(`JSON.stringify(Object.fromEntries(
        Object.entries(localStorage).filter(([key]) => key.startsWith('collect.progress.'))
      ))`));

    for (const [setId, codes] of [
      ['sw-galaxy-peek-s5', ['B011', 'B019', 'B023']],
      ['sw-cruisers-s1', ['I010']],
      ['sw-grogu-moments', ['C010', 'C013', 'C014', 'C015', 'C016', 'C017']],
    ]) {
      await evalJs(`location.hash = '#set=${setId}'; 1`);
      await waitFor(
        `window.__collect.state.set && window.__collect.state.set.id === '${setId}'`,
        `${setId} from the offline cache`,
      );
      const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'sets', `${setId}.json`), 'utf8'));
      const table = JSON.parse(fs.readFileSync(path.join(ROOT, 'sets', roster.codeFile), 'utf8'));
      for (const code of codes) {
        const result = await typeCode(code);
        const expected = table.codes[code]
          .map((id) => roster.figures.find((figure) => figure.id === id).name).sort();
        check(`${setId} ${code} names the recorded contents offline`,
          JSON.stringify(result.chips.slice().sort()) === JSON.stringify(expected),
          JSON.stringify(result.chips));
      }
    }
    const sceneConflict = await typeCode('C011');
    check('Grogu Moments C011 retains Classroom and Droids as separate alternatives',
      /disputed/.test(sceneConflict.cls)
        && JSON.stringify(sceneConflict.chips.slice().sort()) === JSON.stringify(['Classroom', 'Droids']),
      JSON.stringify(sceneConflict));

    await evalJs("location.hash = '#set=sw-grogu-mini'; 1");
    await waitFor(
      "window.__collect.state.set && window.__collect.state.set.id === 'sw-grogu-mini'",
      'Grogu Mini and its newly precached code table',
    );
    const mini = await typeCode('tl 1');
    check('Grogu Mini now has a working normalized offline code lookup',
      JSON.stringify(mini.chips) === JSON.stringify(['Anzellan Hug']),
      JSON.stringify(mini));
    const miniConflict = await typeCode('C017');
    check('Grogu Mini C017 shows both conflicting one-figure reports',
      /disputed/.test(miniConflict.cls)
        && JSON.stringify(miniConflict.chips.slice().sort()) === JSON.stringify(
          ['Anzellan Hug', 'Macaron Cookie']),
      JSON.stringify(miniConflict));
    const partial = JSON.parse(await evalJs(`JSON.stringify({
      figures: document.querySelectorAll('.fig').length,
      sourced: document.getElementById('sourced').textContent,
      hint: document.getElementById('finder-hint').textContent,
    })`));
    check('partial code coverage does not remove any of the twelve Grogu figures',
      partial.figures === 12 && /only 2 of the 12/.test(partial.sourced),
      JSON.stringify(partial));
    check('the finder counts the alternative code and its batch too',
      /We know 2 codes across 2 batches/.test(partial.hint), partial.hint);
    await evalJs("window.__collect.openSheet(window.__collect.state.set.figures.find(f => f.id === 'macaron-cookie')); 1");
    const reverse = JSON.parse(await evalJs(`JSON.stringify({
      codes: [...document.querySelectorAll('#known-code-list .known-code')].map((node) => node.textContent),
      marked: document.querySelector('#known-code-list .known-code.disputed')?.getAttribute('aria-label'),
      marker: getComputedStyle(document.querySelector('#known-code-list .known-code'), '::after').content,
      note: document.getElementById('known-code-more').textContent,
    })`));
    check('a figure known only through an alternative lists its possible code with a warning',
      JSON.stringify(reverse.codes) === JSON.stringify(['C017'])
        && /reported alternative/.test(reverse.marked)
        && reverse.marker.includes('?')
        && /check the finder before buying/.test(reverse.note),
      JSON.stringify(reverse));
    await evalJs("document.getElementById('sheet-close').click(); 1");
    const unmapped = await typeCode('C099');
    check('unrecorded Grogu codes still report unknown instead of guessing',
      /unknown/.test(unmapped.cls) && unmapped.chips.length === 0, JSON.stringify(unmapped));
    check('the complete code refresh never changes saved finds or spares',
      ticketProgress === await evalJs(`JSON.stringify(Object.fromEntries(
        Object.entries(localStorage).filter(([key]) => key.startsWith('collect.progress.'))
      ))`));

    const offlineProblems = problems.slice(problemsBeforeOffline)
      .filter((p) => !/ERR_FAILED|ERR_CONNECTION|Failed to load resource/i.test(p));
    check('nothing broke offline beyond the fetch we killed on purpose',
      offlineProblems.length === 0, offlineProblems.slice(0, 3).join(' | '));

    /*
     * The hunt page offline.
     *
     * This is the check that matters most for it, and the one most likely to
     * be got wrong: the service worker used to map EVERY navigation to
     * index.html, so an untested hunt page would have quietly served the
     * collection instead — a bug that only ever appears with no signal, which
     * is exactly when this app is being used.
     */
    console.log('\n--- and the hunt page works in the aisle too ---');
    const cached = JSON.parse(await evalJs(`caches.keys()
      .then(async (names) => {
        const out = {};
        for (const n of names) {
          const c = await caches.open(n);
          out[n] = (await c.keys()).map(r => new URL(r.url).pathname).sort();
        }
        return JSON.stringify(out);
      })`));
    const names = Object.keys(cached);
    const entries = names.length ? cached[names[0]] : [];
    check('the precache holds the hunt page and its script',
      entries.includes('/collect/hunt.html') && entries.includes('/collect/hunt.js'),
      `cache ${names.join(',')} holds ${entries.length} entries: `
      + entries.filter((e) => /hunt|app\.js/.test(e)).join(', '));

    await rpc(ws, id++, 'Page.navigate', { url: base + 'hunt.html#set=sw-galaxy-peek-s2' });

    /*
     * Polled, not slept through. Offline the sets come from the cache only
     * after the service worker's own network timeout, so a fixed 2500ms wait
     * measured this test's patience rather than the page: it reported an empty
     * page three times over that was in fact still loading and finished a
     * moment later.
     */
    const huntStart = Date.now();
    let huntReady = false;
    for (let i = 0; i < 150 && !huntReady; i += 1) {
      await new Promise((r) => setTimeout(r, 100));
      huntReady = (await evalJs(
        'String(!!(window.__hunt && window.__hunt.state.sets.length))'
      )) === 'true';
    }
    const huntMs = Date.now() - huntStart;
    const pageLoadMs = Number(await evalJs(
      'String((window.__hunt && window.__hunt.state.loadMs) || -1)'));
    /*
     * The index has to arrive before anything else can be asked for, so it is
     * excluded: what matters is that the ten DATA files then go out together
     * rather than in a chain. Including the index made this flaky — when it
     * happened to be in the HTTP cache the spread was 32ms, and when it was
     * not it was 2051ms, neither of which says anything about the code.
     */
    const timing = JSON.parse(await evalJs(`JSON.stringify((() => {
      const j = performance.getEntriesByType('resource')
        .filter(e => /\\/sets\\//.test(e.name) && !/index\\.json/.test(e.name))
        .map(e => Math.round(e.startTime));
      return { count: j.length, spread: j.length ? Math.round(Math.max(...j) - Math.min(...j)) : -1 };
    })())`));
    check('the hunt page loads its data with no network at all',
      huntReady, `gave up after ${huntMs}ms`);

    /*
     * Offline, every one of these waits out the service worker's network
     * timeout before falling back to the cache — so what this really measures
     * is whether they wait CONCURRENTLY. They must: the first version fetched
     * them three round trips deep and took four and a half seconds, which in a
     * shop looks like a broken link.
     *
     * (A real phone with no signal is quicker still: the worker answers from
     * the cache immediately when the device reports itself offline, which
     * emulated conditions here do not reproduce inside a worker. So the
     * absolute number below is generous on purpose — the spread is the part
     * that says something about this code.)
     */
    // The number of data files follows the index — one set file per set plus a
    // code file for each set that has one — rather than being pinned, so
    // adding a product line does not fail a test that is not about counting.
    const wantFiles = index.length + index.filter((m) => m.codeFile).length;
    check('and every set and code file is asked for at once, not in a chain',
      timing.count === wantFiles && timing.spread >= 0 && timing.spread < 500,
      `${timing.count} of ${wantFiles} data files, ${timing.spread}ms between first and last start`);
    check('so the page is ready in a couple of timeout windows, not eleven',
      pageLoadMs >= 0 && pageLoadMs < 8000, `the page itself took ${pageLoadMs}ms`);

    const huntOffline = JSON.parse(await evalJs(`JSON.stringify({
      title: document.getElementById('title').textContent,
      isHuntPage: !!document.getElementById('hunt-best'),
      setsLoaded: window.__hunt ? window.__hunt.state.sets.length : -1,
      rows: document.querySelectorAll('.hunt-row').length,
      figures: document.querySelectorAll('#hunt-grid .fig').length,
      ticked: document.querySelectorAll('#hunt-grid .fig.have').length,
      styled: getComputedStyle(document.querySelector('.hunt-row') || document.body).borderRadius,
    })`));
    check('the hunt page itself is served, not the collection',
      huntOffline.isHuntPage && /hunt/i.test(huntOffline.title), JSON.stringify(huntOffline));
    check('with its sets and codes out of the precache',
      huntOffline.figures === 25 && huntOffline.rows > 0, JSON.stringify(huntOffline));
    check('still reading the same ticks', huntOffline.ticked === 1, 'ticked=' + huntOffline.ticked);
    check('and styled, so it is its own page rather than a fallback',
      huntOffline.styled === '14px', huntOffline.styled);

    console.log(fails === 0 ? '\nTRACKER VERIFIED \u2705' : `\n${fails} CHECK(S) FAILED`);
  } finally {
    if (ws) ws.close();
    try { process.kill(proc.pid); } catch { /* gone */ }
    if (server.listening) server.close();
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* ignore */ }
  }
  process.exit(fails ? 1 : 0);
}

main().catch((e) => { console.error('ERROR: ' + e.message); process.exit(1); });
