// ハイ＆ロー: 次のカードが上か下かを当てる。当てるほど配当が増え、いつ降りるかを考える。
'use strict';

const Hilo = (() => {
    const BETS = [1, 5, 10, 25];
    const EDGE = 0.94;          // 配当 = EDGE ÷ 当たる確率（店の取り分 6%）
    const ARM_STREAK = 4;       // この回数続けて当てると「つよいアーム」
    const RANKS = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const SUITS = ['spade', 'heart', 'diamond', 'club'];
    const SUIT_PATHS = {
        heart: 'M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z',
        diamond: 'M12 2l8 10-8 10-8-10z',
        spade: 'M12 2s-8 6-8 11a4 4 0 0 0 7 2.6L10 21h4l-1-5.4A4 4 0 0 0 20 13c0-5-8-11-8-11z',
        club: 'M12 3a4 4 0 0 1 3.6 5.8A4 4 0 1 1 13 15.5L14 21h-4l1-5.5a4 4 0 1 1-2.6-6.7A4 4 0 0 1 12 3z',
    };
    let el = {};
    let busy = false;

    function suitSvg(s) {
        return `<svg class="suit" viewBox="0 0 24 24" aria-hidden="true"><path d="${SUIT_PATHS[s]}" fill="currentColor"/></svg>`;
    }
    function cardHtml(c, peek = false) {
        if (!c) return '';
        const red = c.s === 'heart' || c.s === 'diamond';
        return `<div class="card-face ${red ? 'red' : ''} ${peek ? 'peek' : ''}"><span class="rank">${RANKS[c.r]}</span>${suitSvg(c.s)}</div>`;
    }
    function st() { return game.hilo; }
    function newState() { return { phase: 'bet', bet: 5, deck: [], current: null, pot: 0, streak: 0, armGiven: false, peeked: false, last: null, msg: '賭けるメダルを選んで、はじめる' }; }

    function counts() {
        const s = st(), cur = s.current.r;
        let hi = 0, lo = 0, same = 0;
        s.deck.forEach(c => { if (c.r > cur) hi++; else if (c.r < cur) lo++; else same++; });
        return { hi, lo, same };
    }
    function factor(win, lose) {
        if (win === 0) return 0;
        const p = win / (win + lose);
        return Math.max(1, Math.floor(EDGE / p * 100) / 100);
    }

    function init() {
        const root = document.getElementById('screen-hilo');
        root.innerHTML = `
        <div class="panel hilo-board">
            <div class="hilo-cards">
                <div class="card-slot"><div class="slot-label">いまのカード</div><div id="hilo-cur" class="card"></div></div>
                <div class="card-slot"><div class="slot-label">次のカード</div><div id="hilo-next" class="card back"></div></div>
            </div>
            <div class="hilo-stats">
                <div><span class="lbl">賭け</span><b id="hilo-bet">0</b></div>
                <div><span class="lbl">連続</span><b id="hilo-streak">0</b></div>
                <div><span class="lbl">いまの配当</span><b id="hilo-pot">0</b></div>
            </div>
            <p id="hilo-msg" class="msg" aria-live="polite"></p>
            <div id="hilo-actions" class="actions"></div>
        </div>
        <div class="panel">
            <h3 class="sub">山に残っているカード</h3>
            <div id="hilo-remain" class="remain-grid"></div>
            <p class="hint">同じ数のカードが出たら引き分け（そのまま続く）。${ARM_STREAK} 連続で当てると「つよいアーム」（クレーンで使える）がもらえる。</p>
        </div>`;
        el = {
            cur: root.querySelector('#hilo-cur'), next: root.querySelector('#hilo-next'),
            bet: root.querySelector('#hilo-bet'), streak: root.querySelector('#hilo-streak'), pot: root.querySelector('#hilo-pot'),
            msg: root.querySelector('#hilo-msg'), actions: root.querySelector('#hilo-actions'), remain: root.querySelector('#hilo-remain'),
        };
        el.actions.addEventListener('click', onAction);
    }

    function render() {
        if (!st()) game.hilo = newState();
        const s = st();
        el.cur.innerHTML = s.current ? cardHtml(s.current) : '';
        el.cur.classList.toggle('empty', !s.current);
        if (s.phase === 'play' && s.peeked && s.deck.length) {
            el.next.className = 'card'; el.next.innerHTML = cardHtml(s.deck[s.deck.length - 1], true);
        } else if (s.phase === 'result' && s.last) {
            el.next.className = 'card'; el.next.innerHTML = cardHtml(s.last);
        } else { el.next.className = 'card back'; el.next.innerHTML = ''; }
        el.bet.textContent = s.phase === 'bet' ? s.bet : s.bet;
        el.streak.textContent = s.streak;
        el.pot.textContent = s.phase === 'play' ? Math.floor(s.pot) : '-';
        el.msg.innerHTML = s.msg || '';

        let html = '';
        if (s.phase === 'bet' || s.phase === 'result') {
            html += `<div class="seg" role="group" aria-label="賭けるメダル">${BETS.map(b => `<button class="seg-btn" data-act="bet" data-v="${b}" aria-pressed="${s.bet === b}">${b} 枚</button>`).join('')}</div>`;
            html += `<button class="btn primary wide" data-act="start" ${game.medals < s.bet ? 'disabled' : ''}>${medalIcon()} ${s.bet} 枚賭けてはじめる</button>`;
        } else {
            const c = counts();
            const fh = factor(c.hi, c.lo), fl = factor(c.lo, c.hi);
            html += `<div class="row2">
                <button class="btn big" data-act="hi" ${fh ? '' : 'disabled'}>${icon('up')} 上<small>${fh ? '×' + fh.toFixed(2) : '残りなし'}</small></button>
                <button class="btn big" data-act="lo" ${fl ? '' : 'disabled'}>${icon('down')} 下<small>${fl ? '×' + fl.toFixed(2) : '残りなし'}</small></button>
            </div>`;
            html += `<div class="row2">
                <button class="btn" data-act="cash" ${s.streak > 0 ? '' : 'disabled'}>${icon('check')} 降りる<small>${Math.floor(s.pot)} 枚もらう</small></button>
                <button class="btn item" data-act="peek" ${game.items.glasses > 0 && !s.peeked ? '' : 'disabled'}>${icon('glasses')} のぞく<small>のぞき眼鏡 ${game.items.glasses}</small></button>
            </div>`;
        }
        el.actions.innerHTML = html;
        renderRemain();
    }

    function renderRemain() {
        const s = st();
        const n = Array(14).fill(0);
        if (s.phase === 'play') s.deck.forEach(c => n[c.r]++);
        else for (let r = 1; r <= 13; r++) n[r] = 4;
        let html = '';
        for (let r = 1; r <= 13; r++) {
            const cur = s.current && s.current.r === r && s.phase === 'play';
            html += `<div class="remain ${n[r] === 0 ? 'zero' : ''} ${cur ? 'cur' : ''}"><span>${RANKS[r]}</span><b>${n[r]}</b></div>`;
        }
        el.remain.innerHTML = html;
    }

    function onAction(e) {
        const b = e.target.closest('button');
        if (!b || b.disabled || busy) return;
        const s = st();
        const act = b.dataset.act;
        if (act === 'bet') { s.bet = Number(b.dataset.v); render(); }
        else if (act === 'start') startRound();
        else if (act === 'hi' || act === 'lo') guess(act);
        else if (act === 'cash') cashOut();
        else if (act === 'peek') {
            if (useItem('glasses')) { s.peeked = true; s.msg = 'のぞき眼鏡で、次のカードが見えた'; render(); saveGame(); }
        }
    }

    function startRound() {
        const s = st();
        if (!spendMedals(s.bet)) return;
        const deck = [];
        SUITS.forEach(su => { for (let r = 1; r <= 13; r++) deck.push({ r, s: su }); });
        shuffle(deck);
        s.deck = deck;
        s.current = deck.pop();
        s.pot = s.bet; s.streak = 0; s.armGiven = false; s.peeked = false; s.last = null;
        s.phase = 'play';
        s.msg = '次は上？下？ 数字の横は当たったときの倍率';
        render(); saveGame();
    }

    function guess(dir) {
        const s = st();
        const c = counts();
        const f = dir === 'hi' ? factor(c.hi, c.lo) : factor(c.lo, c.hi);
        if (!f) return;
        const next = s.deck.pop();
        const prev = s.current;
        s.peeked = false;
        busy = true;
        el.next.className = 'card flip'; el.next.innerHTML = cardHtml(next);
        setTimeout(() => {
            busy = false;
            if (next.r === prev.r) {
                s.current = next; s.msg = '同じ数。引き分けで、そのまま続く';
            } else if ((next.r > prev.r) === (dir === 'hi')) {
                s.pot *= f; s.streak++; s.current = next;
                s.msg = `当たり！ ${s.streak} 連続。配当は ${Math.floor(s.pot)} 枚`;
                if (s.streak >= ARM_STREAK && !s.armGiven) { s.armGiven = true; addItem('arm'); }
            } else {
                s.msg = `はずれ…（${RANKS[next.r]} だった）。${Math.floor(s.pot)} 枚の配当はなくなった`;
                s.phase = 'result'; s.last = next; s.current = prev; s.pot = 0;
                render(); saveGame(); return;
            }
            if (s.deck.length === 0) { cashOut('山がなくなったので'); return; }
            render(); saveGame();
        }, 380);
    }

    function cashOut(reason = '') {
        const s = st();
        const got = Math.floor(s.pot);
        addMedals(got);
        s.msg = `${reason ? reason + '、' : ''}降りて ${got} 枚もらった（${s.streak} 連続）`;
        s.phase = 'result'; s.last = null;
        render(); saveGame();
    }

    return { init, enter: render, title: 'ハイ＆ロー' };
})();
registerScreen('hilo', Hilo);
