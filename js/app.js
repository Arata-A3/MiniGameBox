// ホーム（ゲームセンターのフロア）・設定・版の表示・起動
'use strict';

const MACHINES = [
    { id: 'pusher', icon: 'pusher', cost: '1 枚ずつ', desc: '入れる位置を選んで、台のメダルを手前に押し出す' },
    { id: 'treasure', icon: 'chest', cost: '10 枚', desc: '数字から罠を読んで、踏む前に引き上げる' },
    { id: 'hilo', icon: 'cards', cost: '1〜25 枚', desc: '次のカードは上か下か。どこで降りるか考える' },
    { id: 'crane', icon: 'crane', cost: '10 枚', desc: '横と奥を決めて、重いところをつかむ' },
];
const PICKUP = 10;   // メダルが 0 のとき拾える枚数
// 台の Lv ごとの色（店の絵の中の台）
const CABINET_COLORS = ['#4a4560', '#6a55c8', '#d8336b', '#e0a800', '#ffcc33'];

// 店の絵（店の Lv と、台ごとの Lv で変わる）
function shopSceneSvg(lv) {
    const parts = [];
    parts.push(`<defs>
        <pattern id="tile" width="20" height="20" patternUnits="userSpaceOnUse"><rect width="20" height="20" fill="#3b3456"/><rect width="10" height="10" fill="#4a4270"/><rect x="10" y="10" width="10" height="10" fill="#4a4270"/></pattern>
        <filter id="glow" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="2.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    </defs>`);
    parts.push(`<rect width="360" height="104" fill="${lv >= 2 ? '#2e2750' : '#211d30'}"/>`);
    parts.push(`<rect y="104" width="360" height="40" fill="${lv >= 3 ? 'url(#tile)' : '#2c2838'}"/>`);
    if (lv >= 2) [60, 180, 300].forEach(x => parts.push(`<polygon points="${x - 7},6 ${x + 7},6 ${x + 52},112 ${x - 52},112" fill="#ffe9a8" opacity=".09"/><rect x="${x - 9}" y="0" width="18" height="6" rx="2" fill="#8f8aa8"/><circle cx="${x}" cy="7" r="3" fill="#fff1c2"/>`));
    if (lv >= 6) {
        const cols = ['#ff5c8a', '#ffcc33', '#4dd6ff', '#4ade80'];
        let flags = '<path d="M0 30 Q180 52 360 30" stroke="#c9c2e6" stroke-width="1" fill="none"/>';
        for (let i = 0; i < 15; i++) { const x = 12 + i * 24, y = 30 + Math.sin(Math.PI * x / 360) * 11; flags += `<polygon points="${x - 6},${y} ${x + 6},${y} ${x},${y + 10}" fill="${cols[i % 4]}"/>`; }
        parts.push(flags);
    }
    // 看板
    if (lv >= 4) parts.push(`<g filter="url(#glow)"><rect x="98" y="12" width="164" height="26" rx="7" fill="#1a1530" stroke="#ff5c8a" stroke-width="2.5"/><text x="180" y="30.5" text-anchor="middle" font-size="14" font-weight="800" fill="#ffd1e0">ミニゲームボックス</text></g>`);
    else parts.push(`<rect x="110" y="14" width="140" height="22" rx="4" fill="#3a3452"/><text x="180" y="29.5" text-anchor="middle" font-size="12" font-weight="700" fill="#b9b3d0">ミニゲームボックス</text>`);
    // 台（それぞれの Lv で色と飾りが変わる）
    MACHINES.forEach((g, i) => {
        const mlv = machineLv(g.id), x = 28 + i * 80, c = CABINET_COLORS[mlv - 1];
        let m = `<rect x="${x}" y="58" width="56" height="56" rx="6" fill="${c}"/><rect x="${x + 7}" y="66" width="42" height="24" rx="3" fill="#15121f"/><rect x="${x + 7}" y="96" width="42" height="10" rx="2" fill="#000" opacity=".25"/>`;
        if (mlv >= 2) m += `<rect x="${x + 4}" y="50" width="48" height="9" rx="3" fill="${mlv >= 4 ? '#fff3b0' : '#ffd1e0'}"/>`;
        if (mlv >= 3) for (let k = 0; k < 6; k++) m += `<circle cx="${x + 6 + k * 8.8}" cy="54.5" r="1.8" fill="#ff5c8a"/>`;
        if (mlv >= 5) m += `<path d="M${x + 50} 44l1.6 3.4 3.4 1.6-3.4 1.6-1.6 3.4-1.6-3.4-3.4-1.6 3.4-1.6z" fill="#fff"/>`;
        m += `<g transform="translate(${x + 18} 68) scale(.83)" color="${mlv >= 2 ? '#ffd1e0' : '#8f8aa8'}">${icon(g.icon).replace('<svg ', '<svg width="24" height="24" ')}</g>`;
        parts.push(m);
    });
    // お客さん
    if (lv >= 5) [[70, '#4dd6ff'], [196, '#4ade80'], [282, '#ffcc33']].forEach(([x, c]) => parts.push(`<circle cx="${x}" cy="112" r="6" fill="#f1d3b6"/><rect x="${x - 8}" y="119" width="16" height="20" rx="7" fill="${c}"/>`));
    if (lv >= 6) [8, 352].forEach(x => parts.push(`<rect x="${x - 6}" y="120" width="12" height="16" rx="2" fill="#a0522d"/><ellipse cx="${x - 4}" cy="112" rx="5" ry="10" fill="#3fa55b"/><ellipse cx="${x + 4}" cy="110" rx="5" ry="11" fill="#4ade80"/>`));
    if (lv <= 1) parts.push('<rect width="360" height="144" fill="#000" opacity=".18"/>');
    return `<svg class="shop-scene" viewBox="0 0 360 144" role="img" aria-label="店の様子（Lv.${lv}）">${parts.join('')}</svg>`;
}
function progressHtml(v, th) {
    const nx = popNext(v, th);
    if (!nx) return `<div class="pbar"><i style="width:100%"></i></div>`;
    const pct = Math.round((v - nx.prev) / (nx.target - nx.prev) * 100);
    return `<div class="pbar"><i style="width:${pct}%"></i></div>`;
}

const Hub = {
    title: '',
    enter() {
        const root = document.getElementById('screen-hub');
        const lv = shopLv(), total = popTotal(), nx = popNext(total, POP.shop);
        const m = MACHINES.map(g => {
            const mlv = machineLv(g.id), v = game.pop[g.id], mn = popNext(v, POP.machine);
            return `
            <button class="machine lv-${mlv}" data-go="${g.id}">
                <span class="m-top"><span class="m-icon">${icon(g.icon)}</span><span class="m-lv">Lv.${mlv}</span></span>
                <span class="m-body">
                    <span class="m-name">${MACHINE_NAMES[g.id]}</span>
                    <span class="m-desc">${g.desc}</span>
                    <span class="m-tags"><span class="tag cost">${medalIcon()} ${g.cost}</span></span>
                    <span class="m-pop">${mn ? `次の改装まで あと ${mn.need} 回` : '改装はここまで'}</span>
                    ${progressHtml(v, POP.machine)}
                </span>
            </button>`;
        }).join('');
        const shelfTotal = Object.values(game.shelf).reduce((a, b) => a + b, 0);
        const shelf = shelfTotal
            ? Object.keys(PLUSH).filter(k => game.shelf[k]).map(k => `<div class="plush">${plushIcon(k)}<span>${PLUSH[k].name} × ${game.shelf[k]}</span></div>`).join('')
            : '<p class="hint">まだ何もない。クレーンでぬいぐるみを取ると、ここに飾られる。</p>';
        root.innerHTML = `
            ${game.medals === 0 ? `<div class="panel pickup"><p>メダルがなくなった…。床をよく見ると、何枚か落ちている。</p><button class="btn primary wide" data-act="pickup">${icon('hand')} 床のメダルを拾う（${PICKUP} 枚）</button></div>` : ''}
            <div class="panel shop">
                ${shopSceneSvg(lv)}
                <div class="shop-info">
                    <div><b>店の人気 Lv.${lv}</b> <span class="hint">${nx ? `次の改装まで あと ${nx.need} 回 ─ ${POP.shopText[lv]}` : 'これ以上ないほど、にぎやかな店になった'}</span></div>
                    ${progressHtml(total, POP.shop)}
                    <p class="hint">どの台も、遊ぶだけで人気が上がる（メダル落としは 10 枚ごと）。台が人気になるとその台が、全部の台の人気が集まると店が改装される。</p>
                </div>
            </div>
            <div class="machines">${m}</div>
            <div class="panel">
                <h3 class="sub">${icon('gift')} 景品棚</h3>
                <div class="shelf">${shelf}</div>
            </div>`;
    },
};
registerScreen('hub', Hub);

// ---------- 明るさ ----------
function applyAppearance() {
    const a = game.settings.appearance;
    if (a === 'light' || a === 'dark') document.documentElement.dataset.theme = a;
    else delete document.documentElement.dataset.theme;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = cssVar('--bg') || '#12101c';
}

// ---------- 版の表示と変更の記録 ----------
async function loadHistory() {
    try {
        const r = await fetch('version.json?v=' + APP_VERSION, { cache: 'no-cache' });
        const j = await r.json();
        return Array.isArray(j.history) ? j.history : [];
    } catch (e) { return null; }
}
async function openVersionDialog() {
    const dlg = document.getElementById('version-dialog');
    const body = dlg.querySelector('.dlg-body');
    body.innerHTML = '<p class="hint">読み込み中…</p>';
    dlg.showModal();
    const h = await loadHistory();
    body.innerHTML = h
        ? h.map(v => `<section class="ver"><h4>v${v.version} <small>${v.date || ''}</small></h4><ul>${(v.changes || []).map(c => `<li>${c}</li>`).join('')}</ul></section>`).join('')
        : '<p class="hint">変更の記録を読み込めませんでした。</p>';
}
async function showUpdateNotice(hadSave) {
    const prev = game.lastVersion;
    game.lastVersion = APP_VERSION;
    if (prev === APP_VERSION || (!prev && !hadSave)) return;
    const h = await loadHistory();
    const cur = h && h.find(v => v.version === APP_VERSION);
    toast(`v${APP_VERSION} に更新しました${cur ? '<br><small>' + cur.changes.join(' / ') + '</small>' : ''}`, 5000);
}

// ---------- 起動 ----------
function setupDialogs() {
    document.querySelectorAll('dialog').forEach(d => {
        d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
        d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close()));
    });
    document.getElementById('version-btn').addEventListener('click', openVersionDialog);
    document.getElementById('settings-btn').addEventListener('click', () => {
        const dlg = document.getElementById('settings-dialog');
        dlg.querySelectorAll('[data-appearance]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.appearance === game.settings.appearance)));
        dlg.showModal();
    });
    document.getElementById('settings-dialog').addEventListener('click', (e) => {
        const b = e.target.closest('[data-appearance]');
        if (b) {
            game.settings.appearance = b.dataset.appearance;
            document.querySelectorAll('[data-appearance]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            applyAppearance(); saveGame();
        }
        if (e.target.closest('[data-act="reset"]')) fullReset();
    });
}

function boot() {
    const hadSave = loadGame();
    applyAppearance();
    applyLooks();
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyAppearance);
    fillIcons();
    document.getElementById('app-version').textContent = 'v' + APP_VERSION;
    updateHeader();
    Object.values(SCREENS).forEach(s => s.init && s.init());
    setupDialogs();
    document.getElementById('back-btn').addEventListener('click', () => showScreen('hub'));
    document.getElementById('home-link').addEventListener('click', (e) => { e.preventDefault(); showScreen('hub'); });
    document.getElementById('screen-hub').addEventListener('click', (e) => {
        const g = e.target.closest('[data-go]');
        if (g) { showScreen(g.dataset.go); return; }
        if (e.target.closest('[data-act="pickup"]') && game.medals === 0) { addMedals(PICKUP); toast(`メダルを ${PICKUP} 枚拾った`); Hub.enter(); saveGame(); }
    });
    window.addEventListener('hashchange', () => showScreen(location.hash.slice(1) || 'hub'));
    showScreen(location.hash.slice(1) || 'hub');
    showUpdateNotice(hadSave).then(() => saveGame());
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
        navigator.serviceWorker.register('sw.js').catch(err => console.warn(err));
    }
}
document.addEventListener('DOMContentLoaded', boot);
