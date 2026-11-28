// クレーン: 横と奥を 1 回ずつ決めて景品をつかむ。重いところ（頭）の真上ほど持ち上がりやすい。
// 落ちた景品は少しずつ取り出し口に近づくので、何回かかけて寄せていく。
'use strict';

const Crane = (() => {
    const W = 300, D = 300;                      // 上から見た箱（y は奥 0 → 手前 D）
    const CHUTE = { x: 0, y: 220, w: 80, h: 80 };  // 取り出し口（手前左）
    const HOME = { x: 40, y: 260 };
    const FEE = 10;
    const SPEED = 60;                // 横・奥へ動く速さ（/秒）。ゆっくりにして狙いやすく
    const TRAVEL = 140;              // つかんだあと戻る速さ
    const REACH = 28;                // これより重心から離れると、ほとんどつかめない
    const GRIP = 0.45, GRIP_STRONG = 0.9;
    const LIFT_MIN = 0.35;           // ふつうのアームで持ち上がる近さ（1 = 真上）
    const PRIZE_COUNT = 5, REFILL_BELOW = 3;
    const BALL_RATE = 0.3;           // 補充される景品のうち大当たり玉の割合
    const BODY_R = 26;

    let el = {}, ctx = null;
    let running = false, raf = 0, lastTime = 0;
    let moving = false, anim = null;
    let btnX, btnY;

    function st() { return game.crane; }
    function comOf(p) {
        if (p.k === 'ball') return { x: p.x, y: p.y };
        return { x: p.x + Math.cos(p.a) * 9, y: p.y + Math.sin(p.a) * 9 };  // 頭のほうに寄っている
    }
    function inChute(x, y) { return x >= CHUTE.x && x <= CHUTE.x + CHUTE.w && y >= CHUTE.y && y <= CHUTE.y + CHUTE.h; }

    function spawnPrize(list) {
        const kinds = Object.keys(PLUSH);
        const k = Math.random() < BALL_RATE ? 'ball' : kinds[Math.floor(Math.random() * kinds.length)];
        for (let tries = 0; tries < 60; tries++) {
            const x = rand(30, W - 30), y = rand(30, D - 30);
            if (x < CHUTE.x + CHUTE.w + 30 && y > CHUTE.y - 30) continue;
            if (list.some(p => Math.hypot(p.x - x, p.y - y) < 50)) continue;
            list.push({ k, x, y, a: rand(0, Math.PI * 2) });
            return;
        }
    }
    function newState() {
        const s = { prizes: [], phase: 'idle', cx: HOME.x, cy: HOME.y, strong: false, useArm: false, plays: 0, msg: `${FEE} 枚で 1 回。まず横、次に奥。ボタンを押している間だけ動く` };
        for (let i = 0; i < PRIZE_COUNT; i++) spawnPrize(s.prizes);
        return s;
    }
    function refill() {
        const s = st();
        if (s.prizes.length < REFILL_BELOW) {
            while (s.prizes.length < PRIZE_COUNT) spawnPrize(s.prizes);
            toast('クレーンに景品が補充された');
        }
    }

    function init() {
        const root = document.getElementById('screen-crane');
        root.innerHTML = `
        <div class="panel crane-panel">
            <canvas id="cr-canvas" class="crane-canvas" aria-label="クレーンの箱を上から見たところ"></canvas>
            <p id="cr-msg" class="msg" aria-live="polite"></p>
            <div class="row2">
                <button id="cr-x" class="btn big" aria-label="横へ動かす（押している間）">${icon('right')} 横へ<small>押している間</small></button>
                <button id="cr-y" class="btn big" aria-label="奥へ動かす（押している間）">${icon('up')} 奥へ<small>押している間</small></button>
            </div>
            <div id="cr-actions" class="actions"></div>
        </div>
        <div class="panel"><p class="hint">ぬいぐるみは頭のほうが重い。重いところの真上ほど持ち上がりやすい。途中で落ちても、取り出し口に近づく。大当たり玉はメダル落としで使える。</p></div>`;
        el = { canvas: root.querySelector('#cr-canvas'), msg: root.querySelector('#cr-msg'), actions: root.querySelector('#cr-actions'), x: root.querySelector('#cr-x'), y: root.querySelector('#cr-y') };
        btnX = holdButton(el.x, () => { if (st().phase === 'x') moving = true; }, () => { if (st().phase === 'x' && moving) { moving = false; st().phase = 'y'; render(); } });
        btnY = holdButton(el.y, () => { if (st().phase === 'y') moving = true; }, () => { if (st().phase === 'y' && moving) { moving = false; startGrab(); } });
        el.actions.addEventListener('click', (e) => {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            const s = st();
            if (b.dataset.act === 'insert') insert();
            else if (b.dataset.act === 'arm') { s.useArm = !s.useArm; render(); }
        });
    }

    function insert() {
        const s = st();
        if (s.phase !== 'idle') return;
        if (!spendMedals(FEE)) return;
        s.strong = false;
        if (s.useArm && useItem('arm')) { s.strong = true; s.useArm = false; }
        s.phase = 'x'; s.cx = HOME.x; s.cy = HOME.y; s.plays++;
        s.msg = s.strong ? 'つよいアーム！ 「横へ」を押している間、右へ動く' : '「横へ」を押している間、右へ動く。離したら止まる';
        render(); saveGame();
    }

    // つかんだ結果を先に決め、動きを見せてから反映する
    function startGrab() {
        const s = st();
        s.phase = 'anim';
        let best = null, bd = Infinity;
        s.prizes.forEach(p => { const c = comOf(p); const d = Math.hypot(c.x - s.cx, c.y - s.cy); if (d < bd) { bd = d; best = p; } });
        const out = { kind: 'miss', prize: best, d: bd };
        if (best && bd <= REACH) {
            const q = 1 - bd / REACH;
            let grip = s.strong ? GRIP_STRONG : GRIP;
            if (best.k === 'ball') grip *= 0.65;  // 玉はすべりやすい
            const lifts = s.strong ? q > 0.05 : q > LIFT_MIN;
            if (!lifts) out.kind = 'tilt';
            else if (Math.random() < grip * (0.35 + 0.65 * q)) out.kind = 'get';
            else { out.kind = 'slip'; out.f = rand(0.1, 0.9); }
        } else if (best && Math.hypot(best.x - s.cx, best.y - s.cy) < BODY_R + 6) out.kind = 'nudge';
        const travel = Math.hypot(s.cx - HOME.x, s.cy - HOME.y) / TRAVEL;
        out.offX = best ? best.x - s.cx : 0; out.offY = best ? best.y - s.cy : 0;
        anim = { t: 0, gx: s.cx, gy: s.cy, travel, out, total: 0.7 + 0.4 + 0.7 + travel + 0.4 };
        s.msg = 'アームが下りていく…';
        render();
    }

    // 時刻 t のアームの位置・高さ・開き具合
    function armAt(a) {
        const t = a.t;
        const T1 = 0.7, T2 = T1 + 0.4, T3 = T2 + 0.7, T4 = T3 + a.travel;
        if (t < T1) return { x: a.gx, y: a.gy, z: 1 - t / T1, open: 1, phase: 'down' };
        if (t < T2) return { x: a.gx, y: a.gy, z: 0, open: 1 - (t - T1) / 0.4, phase: 'close' };
        if (t < T3) return { x: a.gx, y: a.gy, z: (t - T2) / 0.7, open: 0, phase: 'up' };
        if (t < T4) { const f = a.travel ? (t - T3) / a.travel : 1; return { x: a.gx + (HOME.x - a.gx) * f, y: a.gy + (HOME.y - a.gy) * f, z: 1, open: 0, phase: 'travel', f }; }
        return { x: HOME.x, y: HOME.y, z: 1, open: Math.min(1, (t - T4) / 0.4), phase: 'open' };
    }
    function carried(a, arm) {
        const o = a.out;
        if (o.kind !== 'get' && o.kind !== 'slip') return false;
        if (arm.phase === 'down' || arm.phase === 'close') return false;
        if (o.kind === 'slip' && arm.phase === 'travel' && arm.f >= o.f) return false;
        if (o.kind === 'slip' && arm.phase === 'open') return false;
        return arm.phase !== 'open';
    }

    function finishGrab() {
        const s = st(), a = anim, o = a.out;
        anim = null;
        const p = o.prize;
        let got = false;
        if (o.kind === 'get') got = true;
        else if (o.kind === 'slip') {
            const px = a.gx + (HOME.x - a.gx) * o.f + rand(-10, 10), py = a.gy + (HOME.y - a.gy) * o.f + rand(-10, 10);
            p.x = px + o.offX; p.y = py + o.offY; p.a += rand(-0.6, 0.6);
            const c = comOf(p);
            if (inChute(c.x, c.y)) got = true;
            else s.msg = '持ち上がったけど、途中で落ちた。取り出し口に近づいた';
        } else if (o.kind === 'tilt') {
            const c = comOf(p), dx = a.gx - c.x, dy = a.gy - c.y, d = Math.hypot(dx, dy) || 1;
            const mv = Math.min(d, 8);
            p.x += dx / d * mv; p.y += dy / d * mv; p.a += rand(-0.4, 0.4);
            s.msg = '少し浮いたけど、すべり落ちた。重いところの真上を狙おう';
        } else if (o.kind === 'nudge') {
            const dx = p.x - a.gx, dy = p.y - a.gy, d = Math.hypot(dx, dy) || 1;
            p.x += dx / d * 6; p.y += dy / d * 6; p.a += rand(-0.3, 0.3);
            s.msg = 'アームが当たって、少し動いた';
        } else s.msg = 'つかめなかった…';
        if (got) {
            s.prizes.splice(s.prizes.indexOf(p), 1);
            if (p.k === 'ball') addItem('ball');
            else { game.shelf[p.k]++; toast(`${plushIcon(p.k)} <b>${PLUSH[p.k].name}</b> のぬいぐるみを取った！ 景品棚に飾った`, 3200); }
            s.msg = '取れた！';
        }
        settle();
        refill();
        s.phase = 'idle'; s.cx = HOME.x; s.cy = HOME.y; s.strong = false;
        render(); saveGame();
    }
    // 景品が重ならないように少し押し合う
    function settle() {
        const ps = st().prizes;
        for (let it = 0; it < 8; it++) {
            for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
                const a = ps[i], b = ps[j], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01, min = 40;
                if (d < min) { const m = (min - d) / 2; a.x -= dx / d * m; a.y -= dy / d * m; b.x += dx / d * m; b.y += dy / d * m; }
            }
            ps.forEach(p => { p.x = clamp(p.x, 18, W - 18); p.y = clamp(p.y, 18, D - 18); });
        }
        // 取り出し口の上で止まった物は落ちる
        ps.slice().forEach(p => {
            const c = comOf(p);
            if (inChute(c.x, c.y)) {
                ps.splice(ps.indexOf(p), 1);
                if (p.k === 'ball') addItem('ball');
                else { game.shelf[p.k]++; toast(`${plushIcon(p.k)} <b>${PLUSH[p.k].name}</b> が取り出し口に落ちた！`, 3200); }
            }
        });
    }

    function render() {
        if (!st()) game.crane = newState();
        const s = st();
        el.msg.innerHTML = s.msg || '';
        el.x.disabled = s.phase !== 'x';
        el.y.disabled = s.phase !== 'y';
        let a = '';
        if (s.phase === 'idle') {
            if (game.items.arm > 0) a += `<button class="btn item toggle wide" data-act="arm" aria-pressed="${!!s.useArm}">${icon('arm')} つよいアームを使う（残り ${game.items.arm}）<small>1 回だけ、つかむ力が強くなる</small></button>`;
            a += `<button class="btn primary wide" data-act="insert" ${game.medals < FEE ? 'disabled' : ''}>${medalIcon()} ${FEE} 枚入れる</button>`;
        }
        el.actions.innerHTML = a;
    }

    function loop(now) {
        if (!running) return;
        let dt = lastTime ? (now - lastTime) / 1000 : 0;
        lastTime = now;
        if (dt > 0.5) dt = 0;
        const s = st();
        if (moving && s.phase === 'x') { s.cx = Math.min(W - 15, s.cx + SPEED * dt); if (s.cx >= W - 15) btnX.release(); }
        if (moving && s.phase === 'y') { s.cy = Math.max(15, s.cy - SPEED * dt); if (s.cy <= 15) btnY.release(); }
        if (anim) { anim.t += dt; if (anim.t >= anim.total) finishGrab(); }
        draw();
        raf = requestAnimationFrame(loop);
    }

    function draw() {
        const PAD = 10, VW = W + PAD * 2, VH = D + PAD * 2;
        ctx = fitCanvas(el.canvas, VW, VH);
        const s = st();
        ctx.clearRect(0, 0, VW, VH);
        ctx.save(); ctx.translate(PAD, PAD);
        // 箱
        ctx.fillStyle = '#7c6fd6'; ctx.fillRect(-PAD, -PAD, VW, VH);
        const g = ctx.createLinearGradient(0, 0, 0, D);
        g.addColorStop(0, '#2e2a52'); g.addColorStop(1, '#433c78');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, D);
        // 取り出し口
        ctx.fillStyle = '#0b0912'; ctx.fillRect(CHUTE.x, CHUTE.y, CHUTE.w, CHUTE.h);
        ctx.strokeStyle = '#ffcc33'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
        ctx.strokeRect(CHUTE.x + 1, CHUTE.y + 1, CHUTE.w - 2, CHUTE.h - 2); ctx.setLineDash([]);
        ctx.fillStyle = '#ffcc33'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center';
        ctx.fillText('取り出し口', CHUTE.x + CHUTE.w / 2, CHUTE.y + CHUTE.h - 8);
        // アーム
        const arm = anim ? armAt(anim) : { x: s.cx, y: s.cy, z: 1, open: 1, phase: 'idle' };
        const hold = anim && carried(anim, arm);
        // 狙いの線
        if (s.phase === 'x' || s.phase === 'y') {
            ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 1;
            ctx.beginPath(); ctx.moveTo(s.cx, 0); ctx.lineTo(s.cx, D); ctx.moveTo(0, s.cy); ctx.lineTo(W, s.cy); ctx.stroke();
        }
        // 景品
        s.prizes.forEach(p => {
            if (hold && anim.out.prize === p) return;
            let q = p;
            if (anim && anim.out.prize === p && anim.out.kind === 'slip' && (arm.phase === 'open' || (arm.phase === 'travel' && arm.f >= anim.out.f))) {
                const f = anim.out.f;
                q = { ...p, x: anim.gx + (HOME.x - anim.gx) * f + anim.out.offX, y: anim.gy + (HOME.y - anim.gy) * f + anim.out.offY };
            }
            drawPrize(q, 1);
        });
        // 影
        ctx.fillStyle = 'rgba(0,0,0,.35)';
        ctx.beginPath(); ctx.ellipse(arm.x, arm.y, 14, 10, 0, 0, Math.PI * 2); ctx.fill();
        if (hold) drawPrize({ ...anim.out.prize, x: arm.x + anim.out.offX, y: arm.y + anim.out.offY }, 1 + arm.z * 0.15);
        drawClaw(arm);
        ctx.restore();
    }
    function drawPrize(p, scale) {
        ctx.save(); ctx.translate(p.x, p.y); ctx.scale(scale, scale);
        if (p.k === 'ball') {
            const g = ctx.createRadialGradient(-5, -6, 2, 0, 0, 20);
            g.addColorStop(0, '#ff9ab8'); g.addColorStop(1, '#d81b4f');
            ctx.beginPath(); ctx.arc(0, 0, 20, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
            ctx.fillStyle = '#fff3b0'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText('当', 0, 1); ctx.textBaseline = 'alphabetic';
            ctx.restore(); return;
        }
        const c = PLUSH[p.k].color;
        ctx.rotate(p.a);
        ctx.fillStyle = c; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.5;
        // 胴
        ctx.beginPath(); ctx.ellipse(-8, 0, 18, 14, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // 頭（重い）
        ctx.beginPath(); ctx.arc(14, 0, 14, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (p.k === 'bear') { [[18, -12], [18, 12]].forEach(([x, y]) => { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); }
        if (p.k === 'rabbit') { [[22, -7], [22, 7]].forEach(([x, y]) => { ctx.beginPath(); ctx.ellipse(x + 6, y, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }); }
        if (p.k === 'cat') { [-1, 1].forEach(sg => { ctx.beginPath(); ctx.moveTo(18, sg * 8); ctx.lineTo(28, sg * 13); ctx.lineTo(22, sg * 2); ctx.closePath(); ctx.fill(); ctx.stroke(); }); }
        if (p.k === 'duck') { ctx.fillStyle = '#f08a24'; ctx.beginPath(); ctx.ellipse(28, 0, 6, 4, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = '#2a2333';
        ctx.beginPath(); ctx.arc(18, -5, 1.8, 0, Math.PI * 2); ctx.arc(18, 5, 1.8, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }
    function drawClaw(arm) {
        const sc = 0.8 + arm.z * 0.4;
        ctx.save(); ctx.translate(arm.x, arm.y - 6 * arm.z); ctx.scale(sc, sc);
        ctx.strokeStyle = '#e8e4ff'; ctx.lineWidth = 3; ctx.lineCap = 'round';
        const spread = 6 + arm.open * 10;
        for (let i = 0; i < 3; i++) {
            const ang = -Math.PI / 2 + i * Math.PI * 2 / 3;
            ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * spread, Math.sin(ang) * spread); ctx.stroke();
        }
        ctx.fillStyle = '#b9b4d4'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ff5c8a'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
    }

    function enter() {
        if (!st() || !Array.isArray(st().prizes)) game.crane = newState();
        const s = st();
        s.prizes = s.prizes.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && (p.k === 'ball' || PLUSH[p.k]));
        if (!Number.isFinite(p_num(s.cx))) s.cx = HOME.x;
        if (!Number.isFinite(p_num(s.cy))) s.cy = HOME.y;
        if (s.phase === 'anim') s.phase = 'idle';   // 途中で閉じた場合（結果は閉じたときに反映済み）
        refill();
        render();
        running = true; lastTime = 0;
        raf = requestAnimationFrame(loop);
    }
    function p_num(v) { return typeof v === 'number' ? v : NaN; }
    function leave() {
        running = false; cancelAnimationFrame(raf);
        moving = false;
        if (anim) finishGrab();   // 動いている途中で離れても、結果はそのまま反映
    }

    return { init, enter, leave, title: 'クレーン', _test: { startGrab, finishGrab, comOf, kind: () => anim && anim.out.kind } };
})();
registerScreen('crane', Crane);
