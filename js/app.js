// ホーム（ゲームセンターのフロア）・設定・版の表示・起動
'use strict';

const MACHINES = [
    { id: 'pusher', name: 'メダル落とし', icon: 'pusher', cost: '1 枚ずつ', desc: '入れる位置を選んで、台のメダルを手前に押し出す', gives: 'map', uses: 'ball' },
    { id: 'treasure', name: '宝さがし', icon: 'chest', cost: '10 枚', desc: '数字から罠を読んで、踏む前に引き上げる', gives: 'glasses', uses: 'map' },
    { id: 'hilo', name: 'ハイ＆ロー', icon: 'cards', cost: '1〜25 枚', desc: '次のカードは上か下か。どこで降りるか考える', gives: 'arm', uses: 'glasses' },
    { id: 'crane', name: 'クレーン', icon: 'crane', cost: '10 枚', desc: '横と奥を決めて、重いところをつかむ', gives: 'ball', uses: 'arm' },
];
const PICKUP = 10;   // メダルが 0 のとき拾える枚数

const Hub = {
    title: '',
    enter() {
        const root = document.getElementById('screen-hub');
        const m = MACHINES.map(g => `
            <button class="machine" data-go="${g.id}">
                <span class="m-icon">${icon(g.icon)}</span>
                <span class="m-body">
                    <span class="m-name">${g.name}</span>
                    <span class="m-desc">${g.desc}</span>
                    <span class="m-tags">
                        <span class="tag cost">${medalIcon()} ${g.cost}</span>
                        <span class="tag gives" title="ここで手に入る">${icon(ITEMS[g.gives].icon)} ${ITEMS[g.gives].name}が出る</span>
                        <span class="tag uses" title="ここで役に立つ">${icon(ITEMS[g.uses].icon)} ${ITEMS[g.uses].name}が効く</span>
                    </span>
                </span>
            </button>`).join('');
        const items = Object.keys(ITEMS).map(k => {
            const it = ITEMS[k], n = game.items[k];
            return `<li class="item-row ${n ? '' : 'none'}">
                <span class="i-icon">${icon(it.icon)}</span>
                <span class="i-body"><b>${it.name}</b> <span class="i-n">× ${n}</span><br><small>${it.from}で手に入る / ${it.use}</small></span>
            </li>`;
        }).join('');
        const shelfTotal = Object.values(game.shelf).reduce((a, b) => a + b, 0);
        const shelf = shelfTotal
            ? Object.keys(PLUSH).filter(k => game.shelf[k]).map(k => `<div class="plush">${plushIcon(k)}<span>${PLUSH[k].name} × ${game.shelf[k]}</span></div>`).join('')
            : '<p class="hint">まだ何もない。クレーンでぬいぐるみを取ると、ここに飾られる。</p>';
        root.innerHTML = `
            ${game.medals === 0 ? `<div class="panel pickup"><p>メダルがなくなった…。床をよく見ると、何枚か落ちている。</p><button class="btn primary wide" data-act="pickup">${icon('hand')} 床のメダルを拾う（${PICKUP} 枚）</button></div>` : ''}
            <div class="machines">${m}</div>
            <div class="panel">
                <h3 class="sub">${icon('gift')} 持ち物</h3>
                <p class="hint">あるゲームで手に入った道具は、別のゲームで役に立つ。</p>
                <ul class="items">${items}</ul>
            </div>
            <div class="panel">
                <h3 class="sub">景品棚</h3>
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
