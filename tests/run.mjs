// MiniGameBox の自動テスト。
// 使い方: node tests/run.mjs            （すべて）
//         node tests/run.mjs 共有 色     （名前に含まれる語で絞り込み）
// 必要なもの: Node 22 以上（WebSocket が標準で使える）と Google Chrome。
// Chrome の場所が違うときは、環境変数 CHROME_PATH で指定する。
//
// 仕組み: リポジトリを小さな HTTP サーバーで配信し、ヘッドレス Chrome を DevTools プロトコルで操作する。
// テストはページの中で動く JS で、失敗すると例外を投げる（ok / eq）。アプリの関数や state はそのまま呼べる。
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const filters = process.argv.slice(2);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- 配信 ----------
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const server = http.createServer(async (req, res) => {
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(normalize(ROOT))) { res.writeHead(403).end(); return; }
    try {
        const body = await readFile(file);
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        res.end(body);
    } catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
const URL0 = ORIGIN + '/index.html';

// ---------- Chrome ----------
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => p && existsSync(p));
if (!CHROME) { console.error('Chrome が見つかりません。環境変数 CHROME_PATH で場所を指定してください。'); process.exit(2); }
const profile = await mkdtemp(join(tmpdir(), 'mgb-test-'));
const DPORT = 9400 + Math.floor(Math.random() * 500);
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${DPORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let targets;
for (let i = 0; i < 100; i++) {
    try { targets = await (await fetch(`http://127.0.0.1:${DPORT}/json/list`)).json(); if (targets.some(t => t.type === 'page')) break; } catch { }
    await sleep(100);
}
const ws = new WebSocket(targets.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(r => ws.addEventListener('open', r));
let msgId = 0;
const waits = new Map(), listeners = [];
ws.addEventListener('message', (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && waits.has(m.id)) { waits.get(m.id)(m); waits.delete(m.id); }
    else if (m.method) listeners.forEach(fn => fn(m));
});
const send = (method, params = {}) => new Promise(r => { const i = ++msgId; waits.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const pageErrors = [];
listeners.push((m) => {
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') pageErrors.push(m.params.args.map(a => a.value ?? a.description).join(' '));
});
const waitEvent = (name, ms = 8000) => new Promise((resolve) => {
    const t = setTimeout(() => { listeners.splice(listeners.indexOf(fn), 1); resolve(null); }, ms);
    const fn = (m) => { if (m.method === name) { clearTimeout(t); listeners.splice(listeners.indexOf(fn), 1); resolve(m); } };
    listeners.push(fn);
});
await send('Runtime.enable');
await send('Page.enable');

// ページの中で使う道具
const PRELUDE = `
const ok = (c, m) => { if (!c) throw new Error(m); };
const eq = (a, b, m) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(m + ': ' + x + ' !== ' + y); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const rect = (e) => e.getBoundingClientRect();
const noOverflow = (tag) => { const W = document.documentElement.clientWidth; ok(document.documentElement.scrollWidth <= W, tag + ': 横にはみ出している (' + document.documentElement.scrollWidth + ' > ' + W + ')'); };
const $ = (id) => document.getElementById(id);
`;
async function run(body) {
    const r = await send('Runtime.evaluate', { expression: `(async () => { ${PRELUDE}\n${body}\n})()`, awaitPromise: true, returnByValue: true });
    if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description?.split('\n')[0] || r.result.exceptionDetails.text);
    return r.result.result.value;
}
async function open({ width = 390, height = 844, hash = '', fresh = true } = {}) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 769 });
    // 先に空のページへ移る（閉じる直前の自動保存が済んでから消すため）
    const blank = waitEvent('Page.loadEventFired');
    await send('Page.navigate', { url: 'about:blank' });
    await blank;
    if (fresh) await send('Storage.clearDataForOrigin', { origin: ORIGIN, storageTypes: 'local_storage' });
    const loaded = waitEvent('Page.loadEventFired');
    await send('Page.navigate', { url: URL0 + (hash ? '#' + hash : '') });
    await loaded;
    await sleep(250);
}
const text = (f) => readFile(join(ROOT, f), 'utf8');
const SCREENS = ['hub', 'pusher', 'treasure', 'hilo', 'crane'];

// ---------- テスト ----------
const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test('起動: エラーなく開き、版が出る', async () => {
    await open();
    await run(`
        eq($('app-version').textContent, 'v' + APP_VERSION, '版の表示');
        ok(document.querySelectorAll('.machine').length === 4, 'ホームに台が 4 つ');
    `);
});

test('版: version.json・?v=・サービスワーカーがそろう', async () => {
    const v = JSON.parse(await text('version.json'));
    const core = await text('js/core.js'), html = await text('index.html'), sw = await text('sw.js'), mf = await text('manifest.webmanifest');
    const app = core.match(/APP_VERSION = '([\d.]+)'/)[1];
    if (v.version !== app || v.history[0].version !== app) throw new Error(`version.json ${v.version} / APP_VERSION ${app}`);
    const vs = [...html.matchAll(/\?v=([\d.]+)/g), ...mf.matchAll(/\?v=([\d.]+)/g)].map(m => m[1]);
    if (vs.length < 14 || vs.some(x => x !== app)) throw new Error('?v= がそろっていない: ' + vs.join(','));
    if (sw.match(/const V = '([\d.]+)'/)[1] !== app) throw new Error('sw.js の版');
    for (const m of html.matchAll(/(?:href|src)="((?:css|js)\/[^"]+|icon\.svg[^"]*|apple-touch-icon[^"]*|manifest[^"]*)"/g)) if (!m[1].includes('?v=')) throw new Error('?v= がない: ' + m[1]);
});

test('説明文: meta・OGP・manifest が同じ 1 文で 30〜60 字', async () => {
    const html = await text('index.html'), mf = JSON.parse(await text('manifest.webmanifest'));
    const d1 = html.match(/name="description" content="([^"]+)"/)[1], d2 = html.match(/og:description" content="([^"]+)"/)[1];
    if (d1 !== d2 || d1 !== mf.description) throw new Error('3 か所がそろっていない');
    if (d1.length < 30 || d1.length > 60 || !/ゲーム。$/.test(d1) || d1.slice(0, -1).includes('。')) throw new Error('説明文の形: ' + d1);
});

test('絵文字がない', async () => {
    for (const f of ['index.html', 'js/core.js', 'js/app.js', 'js/pusher.js', 'js/treasure.js', 'js/hilo.js', 'js/crane.js', 'js/version-history.js', 'version.json', 'README.md']) {
        const found = (await text(f)).match(/\p{Extended_Pictographic}/gu);
        if (found) throw new Error(f + ': ' + [...new Set(found)].join(''));
    }
});

test('画面の文に括弧がない', async () => {
    // コードの中の文字列（コメントを除く）
    for (const f of ['index.html', 'js/core.js', 'js/app.js', 'js/pusher.js', 'js/treasure.js', 'js/hilo.js', 'js/crane.js']) {
        (await text(f)).split('\n').forEach((l, i) => {
            const code = l.replace(/\s\/\/.*$/, '').replace(/^\s*\/\/.*$/, '').replace(/<!--.*?-->/g, '');
            if (/（|）/.test(code)) throw new Error(`${f}:${i + 1}: ${l.trim()}`);
        });
    }
    // 表示された文と aria-label
    await open();
    await run(`
        game.medals = 0; game.pop = { pusher: 70, treasure: 3, hilo: 20, crane: 40 }; game.shelf.bear = 2;
        const seen = [];
        for (const s of ${JSON.stringify(SCREENS)}) {
            showScreen(s); await sleep(60);
            seen.push(document.body.innerText, ...[...document.querySelectorAll('[aria-label]')].map(e => e.getAttribute('aria-label')));
        }
        $('version-btn').click(); await sleep(300); seen.push(document.querySelector('.vh-dialog').innerText); document.querySelector('.vh-dialog').close();
        const bad = seen.join('\\n').split('\\n').filter(l => /[（）()]/.test(l));
        ok(!bad.length, '括弧: ' + bad.join(' / '));
    `);
});

test('明るさ: 3 択で切り替わり、描く前に当たる', async () => {
    await open();
    await run(`
        $('settings-btn').click();
        for (const [a, theme] of [['light', 'light'], ['dark', 'dark'], ['system', undefined]]) {
            document.querySelector('[data-appearance="' + a + '"]').click();
            eq(document.documentElement.dataset.theme, theme, a + ' の data-theme');
            eq(document.querySelector('[data-appearance="' + a + '"]').getAttribute('aria-pressed'), 'true', a + ' が選ばれる');
            eq(document.querySelector('meta[name="theme-color"]').content, cssVar('--bg'), a + ' の theme-color');
        }
        document.querySelector('[data-appearance="light"]').click();
        delete document.documentElement.dataset.theme;
        new Function(document.head.querySelector('script').textContent)();
        eq(document.documentElement.dataset.theme, 'light', 'head のスクリプトだけで当たる');
    `);
    await open({ fresh: false });
    await run(`eq(document.documentElement.dataset.theme, 'light', '開き直しても残る');`);
});

test('壊れたセーブでも起動し、壊れたデータは退避する', async () => {
    await open();
    await run(`resetting = true; localStorage.setItem(SAVE_KEY, '{壊れたデータ');`);
    await open({ fresh: false });
    await run(`
        eq(game.medals, 100, '初期状態で起動');
        eq(localStorage.getItem(SAVE_KEY + '_corrupted'), '{壊れたデータ', '退避');
    `);
});

test('ホーム: 次の改装までの数（メダル落としは枚数）', async () => {
    await open();
    await run(`
        game.pop.pusher = 2; game.pop.hilo = 2; Hub.enter();
        const pop = (id) => document.querySelector('[data-go="' + id + '"] .m-pop').textContent;
        eq(pop('pusher'), '次の改装まで あと ' + (5 - 2) * Pusher.popEvery + ' 枚', 'メダル落とし');
        eq(pop('hilo'), '次の改装まで あと 3 回', 'ハイ＆ロー');
    `);
});

test('通知: ダイアログを開いていても手前に出る', async () => {
    await open();
    await run(`
        $('settings-btn').click();
        ok($('settings-dialog').open, '設定が開く');
        toast('テストの通知');
        ok($('toasts').matches(':popover-open'), '通知がポップオーバーで出る');
        ok($('toasts').lastElementChild.textContent === 'テストの通知', '中身');
        $('settings-dialog').close();
    `);
});

test('変更の記録: 日付ごとの一覧に札が付き、絞り込める', async () => {
    await open();
    await run(`
        $('version-btn').click(); await sleep(300);
        const d = document.querySelector('.vh-dialog');
        ok(d && d.open, '一覧が開く');
        const tags = [...d.querySelectorAll('.vh-tag')].map(t => t.textContent);
        ok(tags.length > 5, '札が付く');
        ok(!tags.includes('ほか'), '種類の分からない項目がない: ' + tags.join(','));
        d.querySelector('[data-kind="修正"]').click();
        ok([...d.querySelectorAll('.vh-tag')].every(t => t.textContent === '修正'), '絞り込み');
        d.close();
    `);
    const v = JSON.parse(await text('version.json'));
    for (const h of v.history) for (const c of h.changes) {
        const t = typeof c === 'object' ? c.text : c;
        if (t.length > 30) throw new Error('長い項目: ' + t);
    }
});

for (const w of [320, 360, 390]) {
    test(`横はみ出し: 幅 ${w}px のすべての画面`, async () => {
        await open({ width: w, height: 720 });
        await run(`
            game.medals = 0; game.pop = { pusher: 70, treasure: 30, hilo: 20, crane: 40 }; game.shelf = { bear: 3, rabbit: 2, cat: 1, duck: 4 };
            for (const s of ${JSON.stringify(SCREENS)}) { showScreen(s); await sleep(60); noOverflow(s); }
        `);
    });
}

test('canvas: 幅と高さが表示に合う', async () => {
    for (const [w, h] of [[360, 640], [390, 844], [1366, 768], [844, 390]]) {
        await open({ width: w, height: h });
        await run(`
            for (const id of ['pusher', 'crane']) {
                showScreen(id); await sleep(120);
                const c = document.querySelector('#screen-' + id + ' canvas'), r = rect(c);
                ok(Math.abs(c.width / c.height - r.width / r.height) < 0.02, '${w}x${h} ' + id + ': ' + c.width + 'x' + c.height + ' / ' + r.width + 'x' + r.height);
            }
        `);
    }
});

test('manifest: PNG のアイコンの大きさが合う', async () => {
    const mf = JSON.parse(await text('manifest.webmanifest'));
    for (const ic of mf.icons) {
        const buf = await readFile(join(ROOT, ic.src.split('?')[0]));
        const size = `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
        if (size !== ic.sizes) throw new Error(`${ic.src}: ${size} ≠ ${ic.sizes}`);
    }
});

test('サービスワーカー: 自分の保存だけ消し、オフラインでも開ける', async () => {
    // 前のテストで入ったサービスワーカーと保存を消し、アプリでないページで保存を作ってから開く
    await open();
    await run(`for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister(); for (const k of await caches.keys()) await caches.delete(k);`);
    const plain = waitEvent('Page.loadEventFired');
    await send('Page.navigate', { url: ORIGIN + '/version.json' });
    await plain;
    await run(`await caches.open('otherapp-v1'); await caches.open('minigamebox-old');`);
    await open({ fresh: false });
    await run(`
        await navigator.serviceWorker.ready;
        for (let i = 0; i < 50 && !navigator.serviceWorker.controller; i++) await sleep(100);
        ok(navigator.serviceWorker.controller, 'サービスワーカーが動く');
        const keys = await caches.keys();
        ok(keys.includes('otherapp-v1'), 'ほかのアプリの保存が残る');
        ok(!keys.includes('minigamebox-old'), '自分の古い保存は消える');
        for (const f of ['./', 'js/app.js', 'js/version-history.js', 'version.json']) ok(await caches.match(f, { ignoreSearch: true }), f + ' が保存されている');
    `);
    await send('Network.enable');
    await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    try {
        const loaded = waitEvent('Page.loadEventFired');
        await send('Page.reload', {});
        await loaded; await sleep(500);
        await run(`
            eq(document.title, 'ミニゲームBOX', 'オフラインで開ける');
            ok(typeof VersionHistory === 'object' && typeof showScreen === 'function', 'JS が読み込まれる');
        `);
    } finally {
        await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    }
});

// ---------- 実行 ----------
let pass = 0, fail = 0;
const selected = tests.filter(t => !filters.length || filters.some(f => t.name.includes(f)));
for (const t of selected) {
    pageErrors.length = 0;
    const t0 = Date.now();
    try {
        const note = await t.fn();
        if (pageErrors.length) throw new Error('ページでエラー: ' + pageErrors.join(' / '));
        pass++;
        console.log(`  ok  ${t.name}${note ? `（${note}）` : ''}  ${Date.now() - t0}ms`);
    } catch (e) {
        fail++;
        console.log(`  NG  ${t.name}\n      ${e.message}`);
    }
}
console.log(`\n${pass} 件成功、${fail} 件失敗（${selected.length} 件中）`);
ws.close(); chrome.kill(); server.close();
await sleep(300);
await rm(profile, { recursive: true, force: true }).catch(() => { });
process.exit(fail ? 1 : 0);
