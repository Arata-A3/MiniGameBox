// 宝さがし: マスを開けて宝を集める。数字は周りの罠の数。罠を踏む前に引き上げる。
'use strict';

const Treasure = (() => {
    const COLS = 6, ROWS = 7, TRAPS = 10;
    const FEE = 10;
    const GEMS = [1, 2, 2, 3, 3, 5];   // 宝石の値打ち（メダル）
    const CLEAR_BONUS = 15;            // 罠以外を全部開けたときのおまけ
    let el = {};

    function st() { return game.treasure; }
    function newState() { return { phase: 'ready', cells: [], generated: false, loot: 0, chest: false, flagMode: false, useMap: game.items.map > 0, msg: `${FEE} 枚で 1 回。罠を踏むと、その回に集めた宝は全部なくなる` }; }
    function idx(x, y) { return y * COLS + x; }
    function neighbors(i) {
        const x = i % COLS, y = Math.floor(i / COLS), out = [];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const nx = x + dx, ny = y + dy;
            if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS) out.push(idx(nx, ny));
        }
        return out;
    }

    function init() {
        const root = document.getElementById('screen-treasure');
        root.innerHTML = `
        <div class="panel">
            <div class="tr-top">
                <div><span class="lbl">集めた宝</span><b id="tr-loot">0</b> 枚分<span id="tr-chest"></span></div>
                <button id="tr-flag" class="btn small toggle" aria-pressed="false">${icon('flag')} 旗</button>
            </div>
            <div id="tr-grid" class="tr-grid" style="--cols:${COLS}"></div>
            <p id="tr-msg" class="msg" aria-live="polite"></p>
            <div id="tr-actions" class="actions"></div>
        </div>
        <div class="panel">
            <p class="hint">数字は、まわり 8 マスにある罠の数。「旗」を押してからマスを押すと、罠だと思うマスに印を付けられる（パソコンは右クリックでも）。宝箱には「のぞき眼鏡」（ハイ＆ローで使える）が入っている。</p>
        </div>`;
        el = { grid: root.querySelector('#tr-grid'), loot: root.querySelector('#tr-loot'), chest: root.querySelector('#tr-chest'), msg: root.querySelector('#tr-msg'), actions: root.querySelector('#tr-actions'), flag: root.querySelector('#tr-flag') };
        el.grid.addEventListener('click', (e) => { const c = e.target.closest('.cell'); if (c) onCell(Number(c.dataset.i), false); });
        el.grid.addEventListener('contextmenu', (e) => { e.preventDefault(); const c = e.target.closest('.cell'); if (c) onCell(Number(c.dataset.i), true); });
        el.flag.addEventListener('click', () => { const s = st(); s.flagMode = !s.flagMode; render(); });
        el.actions.addEventListener('click', onAction);
    }

    function onAction(e) {
        const b = e.target.closest('button');
        if (!b || b.disabled) return;
        const s = st();
        if (b.dataset.act === 'start') startRound();
        else if (b.dataset.act === 'cash') cashOut(false);
        else if (b.dataset.act === 'map') { s.useMap = !s.useMap; render(); }
    }

    function startRound() {
        const s = st();
        if (!spendMedals(FEE)) return;
        const useMap = s.useMap && game.items.map > 0;
        game.treasure = { phase: 'play', cells: Array.from({ length: COLS * ROWS }, () => ({ trap: false, gem: 0, chest: false, open: false, flag: false, known: false })), generated: false, loot: 0, chest: false, flagMode: false, useMap, msg: 'どこか 1 マス開けてみよう（最初の 1 マスとそのまわりに罠はない）' };
        render(); saveGame();
    }

    // 最初に開けたマスのまわりには罠を置かない
    function generate(first) {
        const s = st();
        const safe = new Set([first, ...neighbors(first)]);
        const pool = shuffle([...Array(COLS * ROWS).keys()].filter(i => !safe.has(i)));
        pool.slice(0, TRAPS).forEach(i => s.cells[i].trap = true);
        const rest = shuffle([...Array(COLS * ROWS).keys()].filter(i => !s.cells[i].trap && i !== first));
        GEMS.forEach((v, k) => s.cells[rest[k]].gem = v);
        s.cells[rest[GEMS.length]].chest = true;
        s.generated = true;
        if (s.useMap && useItem('map')) {
            const traps = s.cells.map((c, i) => c.trap ? i : -1).filter(i => i >= 0);
            const t = traps[Math.floor(Math.random() * traps.length)];
            s.cells[t].known = true; s.cells[t].flag = true;
        }
    }
    function count(i) { return neighbors(i).filter(n => st().cells[n].trap).length; }

    function onCell(i, flagClick) {
        const s = st();
        if (s.phase !== 'play') return;
        const c = s.cells[i];
        if (c.open) return;
        if (flagClick || s.flagMode) { if (!c.known) c.flag = !c.flag; render(); return; }
        if (c.flag) return;
        if (!s.generated) generate(i);
        if (c.trap) {
            c.open = true;
            s.phase = 'over';
            s.msg = `罠を踏んだ…。集めた ${s.loot} 枚分の宝${s.chest ? 'と宝箱' : ''}はなくなった`;
            s.loot = 0; s.chest = false;
            render(); saveGame(); return;
        }
        openFlood(i);
        const left = s.cells.filter(x => !x.trap && !x.open).length;
        if (left === 0) { s.loot += CLEAR_BONUS; cashOut(true); return; }
        s.msg = '開けたマスの数字から、罠の場所を考えよう';
        render(); saveGame();
    }
    function openFlood(start) {
        const s = st();
        const stack = [start];
        while (stack.length) {
            const i = stack.pop(), c = s.cells[i];
            if (c.open || c.trap) continue;
            c.open = true; c.flag = false;
            if (c.gem) s.loot += c.gem;
            if (c.chest) s.chest = true;
            if (count(i) === 0) neighbors(i).forEach(n => { if (!s.cells[n].open) stack.push(n); });
        }
    }

    function cashOut(cleared) {
        const s = st();
        addMedals(s.loot);
        if (s.chest) addItem('glasses');
        s.msg = cleared ? `全部開けた！ おまけ込みで ${s.loot} 枚もらった` : `引き上げて ${s.loot} 枚もらった${s.chest ? '（宝箱も）' : ''}`;
        s.phase = 'over'; s.loot = 0; s.chest = false;
        s.cells.forEach(c => { if (c.trap) c.known = true; });
        render(); saveGame();
    }

    function render() {
        if (!st()) game.treasure = newState();
        const s = st();
        el.loot.textContent = s.loot;
        el.chest.innerHTML = s.chest ? ` ＋ ${icon('chest')} 宝箱` : '';
        el.flag.setAttribute('aria-pressed', String(!!s.flagMode));
        el.flag.disabled = s.phase !== 'play';
        el.msg.innerHTML = s.msg || '';
        // マス
        const showAll = s.phase === 'over';
        let html = '';
        const n = COLS * ROWS;
        for (let i = 0; i < n; i++) {
            const c = s.cells[i];
            if (!c) { html += `<button class="cell" data-i="${i}" disabled></button>`; continue; }
            let cls = 'cell', inner = '';
            if (c.open && c.trap) { cls += ' trap hit'; inner = icon('bomb'); }
            else if (c.open) {
                cls += ' open';
                const k = count(i);
                if (c.gem) inner = `<span class="gem">${icon('gem')}<i>${c.gem}</i></span>`;
                else if (c.chest) inner = icon('chest');
                else if (k) inner = `<span class="num n${k}">${k}</span>`;
                if ((c.gem || c.chest) && k) inner += `<span class="num corner n${k}">${k}</span>`;
            } else if (showAll && c.trap) { cls += ' trap'; inner = icon('bomb'); }
            else if (c.flag) { cls += c.known ? ' flag known' : ' flag'; inner = icon(c.known ? 'map' : 'flag'); }
            html += `<button class="${cls}" data-i="${i}" ${s.phase !== 'play' ? 'tabindex="-1"' : ''}>${inner}</button>`;
        }
        el.grid.innerHTML = html;
        el.grid.classList.toggle('idle', s.phase !== 'play');
        // ボタン
        let a = '';
        if (s.phase === 'play') {
            a += `<button class="btn primary wide" data-act="cash" ${s.generated ? '' : 'disabled'}>${icon('check')} 引き上げる（${s.loot} 枚${s.chest ? '＋宝箱' : ''}）</button>`;
        } else {
            if (game.items.map > 0) a += `<button class="btn item toggle wide" data-act="map" aria-pressed="${!!s.useMap}">${icon('map')} 宝の地図を使う（残り ${game.items.map}）<small>罠を 1 つ教えてくれる</small></button>`;
            a += `<button class="btn primary wide" data-act="start" ${game.medals < FEE ? 'disabled' : ''}>${medalIcon()} ${FEE} 枚で${s.phase === 'over' ? 'もう一度' : 'はじめる'}</button>`;
        }
        el.actions.innerHTML = a;
    }

    return { init, enter: render, title: '宝さがし' };
})();
registerScreen('treasure', Treasure);
