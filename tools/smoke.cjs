// 主要流程測試：用真的瀏覽器把容易壞的操作從頭走到尾
// 用法：node tools/smoke.cjs [專案目錄]   （需要 Playwright；會自己開本機伺服器，不連外部網路）
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/json' };
const ID = 'zoo-animals';
const topic = JSON.parse(fs.readFileSync(path.join(root, 'data/topics', ID + '.json'), 'utf8'));
const KEY = `${ID}|${topic.words[0].en}`;
const due = { srs: { [KEY]: { box: 0, due: 1 } }, seen: { [KEY]: 1 } };

const slow = new Set(); // 這些檔案延遲 1.2 秒才回應
function serve(state = {}) {
  return new Promise(res => {
    const s = http.createServer((q, r) => {
      if (state.down) return q.socket.destroy();
      let u = decodeURIComponent(new URL(q.url, 'http://x').pathname); if (u.endsWith('/')) u += 'index.html';
      setTimeout(() => fs.readFile(path.join(root, u), (e, b) => {
        if (state.patch) b = state.patch(u, b);
        r.writeHead(e ? 404 : 200, { 'content-type': MIME[path.extname(u)] || 'text/plain', 'cache-control': 'max-age=0, must-revalidate' }); r.end(e ? '' : b);
      }), state.slow && slow.has(u) ? 1200 : 0);
    }).listen(0, '127.0.0.1', () => res(`http://127.0.0.1:${s.address().port}/`));
  });
}

(async () => {
  const browser = await chromium.launch();
  let failed = 0;
  const test = async (name, fn) => {
    try { await fn(); console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '—', e.message.split('\n')[0]); }
  };
  const ok = (v, msg) => { if (!v) throw new Error(msg); };
  const B = await serve();
  const open = async (hash, { saved, base = B, ...opt } = {}) => {
    const c = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block', ...opt });
    await c.route(/youdao|googleapis|gstatic/, r => r.abort());
    const p = await c.newPage(); p.setDefaultTimeout(6000); p.errs = [];
    p.on('pageerror', e => p.errs.push(e.message));
    if (saved) await p.addInitScript(s => { if (!localStorage.getItem('ele:v1')) localStorage.setItem('ele:v1', s); }, JSON.stringify(saved));
    await p.goto(base + hash); return p;
  };
  const go = (p, h) => p.evaluate(x => { location.hash = x; }, h);
  const swReady = p => p.waitForFunction(() => navigator.serviceWorker.ready.then(r => r.active?.state === 'activated' && !!navigator.serviceWorker.controller), null, { timeout: 30000 });

  // 用題目上的圖找出正解；聽音題沒有文字線索，直接選第一個
  const answerAll = async p => {
    const bySrc = (src, opts) => p.evaluate(async ([src, opts, id]) => {
      const t = await (await fetch(`data/topics/${id}.json`)).json(), { emoSrc } = await import('./js/emoji.js');
      return t.words.find(w => (!opts || opts.includes(w.en)) && emoSrc(w.icon || w.emoji) === src).en;
    }, [src, opts, ID]);
    for (let i = 0; i < 10; i++) {
      await p.waitForSelector('.quiz');
      if (await p.$('.opts')) {
        const opts = await p.$$eval('.opt', a => a.map(x => x.dataset.en));
        const en = await p.$('.opts.grid') ? opts[0] : await bySrc(await p.$eval('.q-pic img', x => x.getAttribute('src')), opts);
        await p.locator('.opt').nth(opts.indexOf(en)).click();
      } else if (await p.$('.spell-slots')) {
        for (const c of (await bySrc(await p.$eval('.q-pic img', x => x.getAttribute('src')))).toLowerCase()) await p.locator('.tile:not([disabled])', { hasText: new RegExp('^' + c + '$') }).first().click();
      } else {
        const zh = await p.textContent('.q-zh');
        for (const t of topic.sentences.find(s => s.zh === zh).en.split(' ')) for (const el of await p.$$('.tile.w:not([disabled])')) if ((await el.textContent()) === t) { await el.click(); break; }
      }
      await p.click('.q-next');
    }
    await p.waitForSelector('.result-card');
  };

  await Promise.all([
    test('測驗及格後可以再玩一次', async () => {
      const p = await open(`#/topic/${ID}/quiz`); await p.click('[data-start]'); await answerAll(p);
      ok(parseInt(await p.textContent('.result-card h3'), 10) >= 60, '沒有及格，測不到');
      await p.click('[data-again]'); await p.waitForSelector('.quiz'); ok(!p.errs.length, p.errs[0]);
    }),
    test('複習完成可以回複習頁，也能再點導覽列', async () => {
      const p = await open('#/review', { saved: due });
      await p.click('[data-go=due]'); await p.waitForSelector('.fc'); await p.click('#sidenav a[href="#/review"]'); await p.waitForSelector('.review-modes');
      await p.click('[data-go=due]'); await p.click('.fc'); await p.click('[data-r="1"]'); await p.click('.result-card a'); await p.waitForSelector('.review-modes');
    }),
    test('字卡中按返回會回到複習頁', async () => {
      const p = await open('#/', { saved: due }); await p.waitForSelector('.tgrid'); await go(p, '#/review');
      await p.click('[data-go=due]'); await p.waitForSelector('.fc'); await p.click('[data-back]'); await p.waitForSelector('.review-modes');
      ok(p.url().endsWith('#/review'), p.url());
    }),
    test('兩個分頁不會互相蓋掉紀錄', async () => {
      const a = await open(`#/topic/${ID}/words`); await a.waitForSelector('.wcard');
      const b = await a.context().newPage(); await b.goto(B + `#/topic/${ID}/words`); await b.waitForSelector('.wcard');
      await a.locator('.wcard').nth(0).click(); await a.locator('.wcard').nth(1).click(); await b.locator('.wcard').nth(5).click();
      const n = await a.evaluate(() => Object.keys(JSON.parse(localStorage['ele:v1']).seen).length); ok(n === 3, `應該 3 個，實際 ${n}`);
    }),
    test('情境圖小卡：收藏後留著，點外面才關', async () => {
      const p = await open(`#/topic/${ID}`); await p.locator('.si-tag').first().click(); await p.click('[data-pa=fav]'); await p.waitForTimeout(150);
      ok(await p.isVisible('#pop .active'), '小卡關掉了'); await p.click('.scene-hint'); ok(!(await p.isVisible('#pop')), '點外面沒有關');
    }),
    test('找找看：答對會換題，結束後不會再跑出來', async () => {
      const p = await open(`#/topic/${ID}`); await p.click('[data-act=find]');
      const hit = () => p.evaluate(() => { const en = document.querySelector('.find-bar [data-say]').dataset.say; [...document.querySelectorAll('.si-tag')].find(x => x.getAttribute('aria-label') === en).click(); });
      await p.evaluate(() => { document.querySelector('.find-bar').firstElementChild.id = 'q1'; }); await hit(); await p.waitForSelector('#q1', { state: 'detached' });
      await hit(); await p.click('[data-endfind]'); await p.waitForTimeout(1200); ok(!(await p.isVisible('.find-bar')), '又跑出來了');
    }),
    test('單字視窗：關掉馬上再開，焦點會進去也會還回來', async () => {
      const p = await open(`#/topic/${ID}/words`); await p.locator('[data-more]').first().click(); await p.waitForTimeout(250);
      ok(await p.evaluate(() => document.querySelector('#modal').contains(document.activeElement)), '焦點沒有進視窗');
      await p.keyboard.press('Escape'); ok(await p.evaluate(() => document.activeElement.matches('[data-more="0"]')), '焦點沒有還回來');
      await p.evaluate(() => document.querySelectorAll('[data-more]')[1].click()); await p.waitForTimeout(500); ok(await p.isVisible('.modal-card'), '第二個視窗不見了');
      await p.click('.modal-x'); await p.waitForTimeout(400); ok(!(await p.isVisible('#modal')), '關不掉'); await p.locator('.wcard').nth(3).click();
    }),
    test('鍵盤可以操作搜尋結果、收藏清單、單字卡、字卡', async () => {
      const p = await open('#/search/apple', { saved: { ...due, fav: { [KEY]: true } } });
      for (const [hash, sel] of [['#/search/apple', '.sr'], ['#/review', '#favList .wcard'], [`#/topic/${ID}/words`, '.wcard']]) {
        await go(p, hash); await p.waitForSelector(sel); await p.evaluate(() => { window.hit = 0; window.onclick = () => window.hit++; });
        await p.locator(sel).first().focus(); await p.keyboard.press('Enter'); ok(await p.evaluate(() => window.hit) === 1, `${sel} 觸發次數不是 1`);
      }
      await go(p, '#/review'); await p.click('[data-go=due]'); await p.locator('.fc').focus(); await p.keyboard.press(' '); await p.waitForSelector('.fc.flip');
    }),
    test('今日一字在當地半夜換', async () => {
      const at = async t => { const p = await open('?blank', { timezoneId: 'Asia/Taipei' }); await p.clock.setFixedTime(new Date(t + ':00+08:00')); await p.goto(B); return p.textContent('.wotd h3'); };
      const [a, b, c] = await Promise.all(['2026-01-05T00:30', '2026-01-05T23:30', '2026-01-06T00:30'].map(at)); ok(a === b && b !== c, [a, b, c].join(' / '));
    }),
    test('間隔複習：同一天只升一級，取消收藏會移出清單', async () => {
      const p = await open('');
      const r = await p.evaluate(async k => {
        const { store } = await import('./js/store.js'); store.toggleFav(k); for (let i = 0; i < 4; i++) store.grade(k, true);
        const box = store.state.srs[k].box; store.grade(k, false); const reset = store.state.srs[k].box; store.toggleFav(k); return [box, reset, store.reviewKeys().length];
      }, KEY); ok(r.join() === '1,0,0', r.join());
    }),
    test('測驗選項不會有同義的兩個答案', async () => {
      const p = await open('#/topic/positions/quiz');
      const bad = await p.evaluate(async () => {
        const { runQuiz } = await import('./js/quiz.js'), t = await (await fetch('data/topics/positions.json')).json(), el = document.createElement('div');
        for (let i = 0; i < 3000; i++) { runQuiz(el, t, {}); const o = [...el.querySelectorAll('.opt')].map(x => x.dataset.en); if (el.querySelector('.q-ask').textContent.includes('在……旁邊') && o.includes('beside') && o.includes('next to')) return true; }
      }); ok(!bad, '答案是「在……旁邊」時，beside 和 next to 同時出現');
    }),
    test('特殊網址不會變成錯誤頁', async () => {
      for (const [h, sel] of [['#/search/100%', '.empty-card'], ['#/topic/constructor', '.empty-card a[href="#/"]'], [`#/topic/${ID}/constructor`, '.scene-canvas']]) {
        const p = await open(h); await p.waitForSelector(sel); ok(!(await p.textContent('#view')).includes('載入失敗'), h);
      }
    }),
    test('網路慢時快速切頁，不會被舊頁面蓋掉', async () => {
      for (const f of [`/data/topics/${ID}.json`, '/data/search.json']) slow.add(f);
      const base = await serve({ slow: true });
      for (const from of [`#/topic/${ID}`, '#/search/a', '#/']) {
        const p = await open('#/me', { base }); await p.waitForSelector('.me-grid'); await go(p, from); await p.waitForTimeout(100); await go(p, '#/me'); await p.waitForTimeout(1600);
        ok(await p.$('.me-grid'), `${from} 蓋掉了我的頁`); ok(!p.errs.length, p.errs[0]);
      }
    }),
    test('離線：沒看過的單字圖退回 emoji，不會空白', async () => {
      const st = {}, base = await serve(st), p = await open('', { base, serviceWorkers: 'allow' }); await swReady(p); st.down = true; await p.context().setOffline(true);
      await go(p, `#/topic/${ID}/words`); await p.waitForSelector('.wcard'); await p.$$eval('.wcard-art img', a => a.forEach(x => { x.loading = 'eager'; })); await p.waitForTimeout(800);
      const blank = await p.$$eval('.wcard-art', a => a.filter(x => !x.textContent.trim() && !x.querySelector('img')?.naturalWidth).length); ok(!blank, `${blank} 個空白`);
    }),
    test('安裝成 App 後會先下載全部插圖', async () => {
      const st = {}, base = await serve(st), c = await browser.newContext(); await c.route(/youdao|googleapis|gstatic/, r => r.abort());
      const p = await c.newPage(); await p.addInitScript(() => { navigator.standalone = true; }); await p.goto(base); await swReady(p); await p.reload();
      const want = new Set(topic.words.map(w => w.icon).filter(Boolean)); let n = -1, prev;
      do { prev = n; await p.waitForTimeout(2500); n = await p.evaluate(async () => (await (await caches.open((await caches.keys()).find(k => k.startsWith('ele-runtime')))).keys()).length); } while (n !== prev);
      const have = await p.evaluate(async u => (await Promise.all(u.map(x => caches.match(x)))).filter(Boolean).length, [...want]);
      ok(n > 2000 && have === want.size, `下載 ${n} 張`);
    }),
    test('換掉單字圖並發新版後，舊使用者看得到新圖', async () => {
      const icon = topic.words.find(w => w.icon).icon, st = {}, base = await serve(st), p = await open('', { base, serviceWorkers: 'allow' }); await swReady(p);
      const isNew = () => p.evaluate(u => fetch(u).then(r => r.text()).then(s => s.includes('NEW')), icon); ok(!(await isNew()), '一開始就是新圖');
      await p.waitForFunction(u => caches.match(u).then(r => !!r), icon);
      st.patch = (u, b) => (u === '/' + icon ? '<svg xmlns="http://www.w3.org/2000/svg"><!--NEW--></svg>' : u === '/precache-manifest.js' ? String(b).replace(/ART_VERSION = "[^"]+"/, 'ART_VERSION = "newart"') : b);
      await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update()));
      let done = false; for (let i = 0; i < 40 && !done; i++) { await p.waitForTimeout(250); done = await isNew(); } ok(done, '還是舊圖');
    }),
  ]);
  await browser.close();
  console.log(failed ? `失敗 ${failed} 項` : '全部通過');
  process.exit(failed ? 1 : 0);
})();
