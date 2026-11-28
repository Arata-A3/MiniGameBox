// 共通: 版・セーブ・アイコン・メダル・道具・画面の切り替え
'use strict';

const APP_VERSION = '0.1';
const SAVE_KEY = 'minigamebox_save';
const SAVE_VERSION = 1;

// 道具: どのゲームで手に入り、どのゲームで効くか（ゲーム同士の絡み）
const ITEMS = {
    map: { name: '宝の地図', icon: 'map', from: 'メダル落とし', use: '宝さがしで、罠を 1 つ教えてくれる' },
    glasses: { name: 'のぞき眼鏡', icon: 'glasses', from: '宝さがし', use: 'ハイ＆ローで、次のカードを 1 回のぞける' },
    arm: { name: 'つよいアーム', icon: 'arm', from: 'ハイ＆ロー（4 連続で当てる）', use: 'クレーンで、1 回だけつかむ力が強くなる' },
    ball: { name: '大当たり玉', icon: 'ball', from: 'クレーン', use: 'メダル落としに入れ、押し出すとメダル 50 枚' },
};
// クレーンの景品（景品棚に飾る）
const PLUSH = {
    bear: { name: 'くま', color: '#c98a52' },
    rabbit: { name: 'うさぎ', color: '#f2b8cf' },
    cat: { name: 'ねこ', color: '#9aa7b8' },
    duck: { name: 'あひる', color: '#f5d33f' },
};

function makeDefaultGame() {
    return {
        saveVersion: SAVE_VERSION,
        medals: 100,
        items: { map: 0, glasses: 0, arm: 0, ball: 0 },
        shelf: { bear: 0, rabbit: 0, cat: 0, duck: 0 },
        settings: { appearance: 'system' },
        lastVersion: null,
        hilo: null,
        treasure: null,
        pusher: null,
        crane: null,
    };
}
const DEFAULT_GAME = makeDefaultGame();

let game = makeDefaultGame();
let resetting = false;

function saveGame(showNotify = false) {
    if (resetting) return;
    try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(game));
        if (showNotify) toast('保存しました');
    } catch (err) { console.error(err); if (showNotify) toast('保存できませんでした'); }
}

function loadGame() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (err) { console.error(err); }
    game = makeDefaultGame();
    if (!raw) return false;
    let p;
    try {
        p = JSON.parse(raw);
        if (!p || typeof p !== 'object') throw new Error('invalid save');
    } catch (err) {
        try { localStorage.setItem(SAVE_KEY + '_corrupted', raw); } catch (e) { }
        setTimeout(() => toast('セーブデータが壊れていたので、最初からにしました'), 0);
        return false;
    }
    Object.keys(DEFAULT_GAME).forEach(k => {
        const d = DEFAULT_GAME[k];
        if (d !== null && typeof d === 'object') game[k] = { ...d, ...(p[k] && typeof p[k] === 'object' ? p[k] : {}) };
        else if (p[k] !== undefined) game[k] = p[k];
    });
    sanitizeState();
    return true;
}

function toCount(v) { const n = Math.floor(Number(v)); return Number.isFinite(n) && n > 0 ? n : 0; }
function sanitizeState() {
    game.medals = toCount(game.medals);
    Object.keys(DEFAULT_GAME.items).forEach(k => game.items[k] = toCount(game.items[k]));
    Object.keys(DEFAULT_GAME.shelf).forEach(k => game.shelf[k] = toCount(game.shelf[k]));
    if (!['system', 'light', 'dark'].includes(game.settings.appearance)) game.settings.appearance = 'system';
    ['hilo', 'treasure', 'pusher', 'crane'].forEach(k => { if (game[k] !== null && typeof game[k] !== 'object') game[k] = null; });
    game.saveVersion = SAVE_VERSION;
}

function fullReset() {
    if (!confirm('すべてのデータを消して最初からにしますか？（元に戻せません）')) return;
    resetting = true;
    [SAVE_KEY, SAVE_KEY + '_corrupted'].forEach(k => { try { localStorage.removeItem(k); } catch (e) { } });
    location.reload();
}

setInterval(() => saveGame(), 10000);
window.addEventListener('beforeunload', () => saveGame());
document.addEventListener('visibilitychange', () => { if (document.hidden) saveGame(); });

// ---------- アイコン（SVG） ----------
const ICON_PATHS = {
    back: '<path d="M15 18l-6-6 6-6"/>',
    cards: '<rect x="3" y="6" width="12" height="16" rx="2"/><path d="M8 2h11a2 2 0 0 1 2 2v13"/>',
    chest: '<path d="M3 11h18v9H3z"/><path d="M3 11a9 6 0 0 1 18 0"/><path d="M11 11h2v4h-2z"/>',
    pusher: '<path d="M3 21h18"/><path d="M5 21V10h14v11"/><path d="M7 10V5h10v5"/><circle cx="9" cy="16" r="1.6"/><circle cx="14" cy="17" r="1.6"/>',
    crane: '<path d="M3 3h18"/><path d="M12 3v6"/><path d="M8 12l4-3 4 3"/><path d="M8 12l-1 5"/><path d="M16 12l1 5"/><path d="M4 21h16"/>',
    flag: '<path d="M5 21V4"/><path d="M5 4h12l-3 4 3 4H5"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/>',
    map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    glasses: '<circle cx="6.5" cy="15" r="3.5"/><circle cx="17.5" cy="15" r="3.5"/><path d="M10 15h4M3 15l1.5-7M21 15l-1.5-7"/>',
    arm: '<path d="M12 2v6M7 8h10"/><path d="M7 8l-3 6 3 5"/><path d="M17 8l3 6-3 5"/>',
    ball: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5l1.4 2.9 3.1.4-2.3 2.1.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.1 3.1-.4z"/>',
    gift: '<path d="M3 8h18v4H3z"/><path d="M5 12v9h14v-9"/><path d="M12 8v13"/><path d="M12 8C10 4 6 4 6 6.5S10 8 12 8M12 8c2-4 6-4 6-1.5S14 8 12 8"/>',
    up: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
    down: '<path d="M12 5v14"/><path d="M19 12l-7 7-7-7"/>',
    right: '<path d="M5 12h14"/><path d="M12 5l7 7-7 7"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    bomb: '<circle cx="11" cy="14" r="7"/><path d="M15 8l3-3M18 5l2 0M18 5l0-2"/>',
    gem: '<path d="M6 3h12l4 6-10 12L2 9z"/><path d="M2 9h20M12 21L8 9l4-6 4 6z"/>',
    coin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/>',
    close: '<path d="M18 6L6 18M6 6l12 12"/>',
    hand: '<path d="M7 11V5a1.5 1.5 0 0 1 3 0v5M10 10V3.5a1.5 1.5 0 0 1 3 0V10M13 10V4.5a1.5 1.5 0 0 1 3 0V11M16 11V7.5a1.5 1.5 0 0 1 3 0V15a7 7 0 0 1-7 7h-1a6 6 0 0 1-5-3l-3-5a1.5 1.5 0 0 1 2.5-1.6L7 15"/>',
};
function icon(name, cls = '') {
    return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name] || ''}</svg>`;
}
// メダル（色の決まった物なので直接塗る）
function medalIcon(cls = '') {
    return `<svg class="ic medal-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#f2b705" stroke="#a87400" stroke-width="1.5"/><circle cx="12" cy="12" r="6" fill="none" stroke="#fff3b0" stroke-width="1.5"/><path d="M12 8.5l1 2.1 2.3.3-1.7 1.6.4 2.3-2-1.1-2 1.1.4-2.3-1.7-1.6 2.3-.3z" fill="#fff3b0"/></svg>`;
}
// 景品棚のぬいぐるみ
function plushIcon(type, cls = '') {
    const c = (PLUSH[type] || PLUSH.bear).color;
    const ears = {
        bear: `<circle cx="7" cy="6" r="3" fill="${c}"/><circle cx="17" cy="6" r="3" fill="${c}"/>`,
        rabbit: `<ellipse cx="9" cy="4" rx="2" ry="5" fill="${c}"/><ellipse cx="15" cy="4" rx="2" ry="5" fill="${c}"/>`,
        cat: `<path d="M5 9L6 2l5 5zM19 9l-1-7-5 5z" fill="${c}"/>`,
        duck: '',
    }[type] || '';
    const face = type === 'duck'
        ? `<circle cx="12" cy="12" r="8" fill="${c}"/><path d="M12 13h7l-2 3h-5z" fill="#f08a24"/><circle cx="10" cy="10" r="1.3" fill="#2a2333"/>`
        : `<circle cx="12" cy="13" r="8" fill="${c}"/><circle cx="9" cy="12" r="1.3" fill="#2a2333"/><circle cx="15" cy="12" r="1.3" fill="#2a2333"/><ellipse cx="12" cy="15.5" rx="2" ry="1.4" fill="#2a2333" opacity=".7"/>`;
    return `<svg class="ic plush-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ears}${face}</svg>`;
}
function fillIcons(root = document) {
    root.querySelectorAll('[data-icon]').forEach(el => { if (!el.firstChild) el.innerHTML = icon(el.dataset.icon); });
    root.querySelectorAll('[data-medal]').forEach(el => { if (!el.firstChild) el.innerHTML = medalIcon(); });
}

// ---------- 通知 ----------
function toast(msg, ms = 2400) {
    const box = document.getElementById('toasts');
    const el = document.createElement('div');
    el.className = 'toast';
    el.innerHTML = msg;
    box.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
}

// ---------- メダルと道具 ----------
function addMedals(n) {
    n = Math.floor(n);
    if (n <= 0) return;
    game.medals += n;
    updateHeader(true);
}
function spendMedals(n) {
    if (game.medals < n) { toast(`メダルが足りません（${n} 枚いります）`); return false; }
    game.medals -= n;
    updateHeader();
    return true;
}
function addItem(k, n = 1) {
    game.items[k] = (game.items[k] || 0) + n;
    const it = ITEMS[k];
    toast(`${icon(it.icon)} <b>${it.name}</b> を手に入れた<br><small>${it.use}</small>`, 3600);
    saveGame();
}
function useItem(k) {
    if (!(game.items[k] > 0)) return false;
    game.items[k]--;
    return true;
}
function updateHeader(gain = false) {
    const el = document.getElementById('medal-count');
    el.textContent = game.medals.toLocaleString();
    if (gain) { el.parentElement.classList.remove('gain'); void el.offsetWidth; el.parentElement.classList.add('gain'); }
}

// ---------- 画面の切り替え ----------
const SCREENS = {};   // id -> { title, enter(), leave() }
let currentScreen = 'hub';
function registerScreen(id, def) { SCREENS[id] = def; }
function showScreen(id) {
    if (!document.getElementById('screen-' + id)) id = 'hub';
    const prev = SCREENS[currentScreen];
    if (prev && prev.leave && currentScreen !== id) prev.leave();
    currentScreen = id;
    document.querySelectorAll('.screen').forEach(s => s.hidden = s.id !== 'screen-' + id);
    const def = SCREENS[id] || {};
    document.getElementById('back-btn').hidden = id === 'hub';
    document.getElementById('screen-title').textContent = def.title || '';
    document.body.dataset.screen = id;
    if (def.enter) def.enter();
    if (location.hash.slice(1) !== (id === 'hub' ? '' : id)) history.replaceState(null, '', id === 'hub' ? location.pathname + location.search : '#' + id);
    window.scrollTo(0, 0);
    saveGame();
}

// ---------- いろいろ ----------
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function shuffle(arr) { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function cssVar(name) { return getComputedStyle(document.body).getPropertyValue(name).trim(); }

// canvas を要素の大きさと画面の密度に合わせる（幅と高さの両方を見る）
function fitCanvas(canvas, logicalW, logicalH) {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const w = Math.max(1, Math.round(rect.width * dpr)), h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(w / logicalW, 0, 0, h / logicalH, 0, 0);
    return ctx;
}
// 押している間、続けて呼ぶ（Pointer Events）
function holdButton(btn, onDown, onUp) {
    let held = false;
    const up = () => { if (!held) return; held = false; btn.classList.remove('held'); onUp && onUp(); };
    btn.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (btn.disabled) return;
        e.preventDefault();
        if (held) return;
        held = true; btn.classList.add('held');
        onDown && onDown();
    });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('blur', up);
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    return { release: up, isHeld: () => held };
}
