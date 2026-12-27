// メダル落とし: 押し出し台に入れる位置を選んでメダルを落とす。手前に落ちたら獲得、横に落ちたらはずれ。
// 台の上のメダルの位置は保存され、次に来たときもそのまま。
'use strict';

const Pusher = (() => {
    // 台の大きさ（論理座標）。y は奥(0)から手前(H)へ増える
    const W = 300, H = 400;
    const WALL_END = 350;            // 横の壁はここまで。これより手前で横にはみ出すと、はずれ
    const PF_MID = 70, PF_AMP = 30;  // 押し出し板の前の端: 40〜100 を行き来する
    const PERIOD = 3.2;              // 押し出し板の往復（秒）
    const R = { m: 10 };
    const START_MEDALS = 220;
    const POP_EVERY = 10;            // この枚数を入れるごとに台の人気が 1 上がる
    const DROP_INTERVAL = 260;       // 押し続けたときの間隔（ms）
    const ITER = 6;
    // 画面の論理座標（台のまわりに余白を取る）
    const OX = 22, OY = 8, VW = W + OX * 2, VH = H + OY + 34;

    let el = {}, ctx = null;
    let running = false, raf = 0, lastTime = 0, t = 0;
    let pointerX = W / 2, holding = false, holdTimer = 0;
    let effects = [];

    function st() { return game.pusher; }
    function front(time = t) { return PF_MID - PF_AMP * Math.cos(2 * Math.PI * time / PERIOD); }

    function newState() {
        const s = { medals: [], drops: 0, won: 0, lost: 0 };
        for (let i = 0; i < START_MEDALS; i++) s.medals.push({ x: rand(R.m, W - R.m), y: rand(PF_MID + PF_AMP + R.m, H - 40), k: 'm' });
        game.pusher = s;
        // 置いたメダルが落ち着くまで動かす（ここで落ちた分は数えない）
        for (let i = 0; i < 240; i++) step(1 / 60, true);
        return s;
    }

    // 1 歩ぶん動かす。quiet のときは落ちた物の得点を数えない
    function step(dt, quiet = false) {
        const s = st();
        t += dt;
        const f = front();
        const ms = s.medals;
        const n = ms.length;
        for (let it = 0; it < ITER; it++) {
            for (let i = 0; i < n; i++) {
                const a = ms[i], ra = R[a.k];
                for (let j = i + 1; j < n; j++) {
                    const b = ms[j];
                    const dx = b.x - a.x, dy = b.y - a.y;
                    const rr = ra + R[b.k];
                    if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
                    const d2 = dx * dx + dy * dy;
                    if (d2 >= rr * rr) continue;
                    let d = Math.sqrt(d2), nx, ny;
                    if (d < 1e-4) { const ang = Math.random() * Math.PI * 2; nx = Math.cos(ang); ny = Math.sin(ang); d = 0; }
                    else { nx = dx / d; ny = dy / d; }
                    const push = (rr - d) / 2;
                    a.x -= nx * push; a.y -= ny * push;
                    b.x += nx * push; b.y += ny * push;
                }
            }
            for (let i = 0; i < n; i++) constrain(ms[i], f);
        }
        // 落ちた物
        for (let i = ms.length - 1; i >= 0; i--) {
            const m = ms[i];
            if (m.y > H) { ms.splice(i, 1); if (!quiet) onWin(m); }
            else if (m.x < 0 || m.x > W) { ms.splice(i, 1); if (!quiet) onLose(m); }
        }
    }
    function constrain(m, f) {
        const r = R[m.k];
        if (m.y < f + r) m.y = f + r;
        if (m.y < WALL_END) m.x = clamp(m.x, r, W - r);
    }

    function onWin(m) {
        const s = st();
        addMedals(1); s.won++; effects.push({ x: m.x, y: H + 14, text: '+1', life: 1, good: true });
        renderInfo();
    }
    function onLose(m) {
        const s = st();
        s.lost++;
        effects.push({ x: m.x < 0 ? 6 : W - 6, y: m.y, text: 'はずれ', life: 0.8, good: false });
    }

    function drop() {
        const s = st();
        const x = clamp(pointerX, R.m, W - R.m);
        if (game.medals < 1) { toast('メダルがありません'); stopHold(); return; }
        game.medals--; updateHeader();
        s.drops++;
        s.medals.push({ x, y: PF_MID + PF_AMP + R.m - 2, k: 'm' });
        if (s.drops % POP_EVERY === 0) addPop('pusher');
        renderInfo();
    }

    function startHold(e) {
        if (holding) return;
        holding = true;
        drop();
        holdTimer = setInterval(() => { if (holding) drop(); }, DROP_INTERVAL);
    }
    function stopHold() { holding = false; clearInterval(holdTimer); }

    function toLogicalX(clientX) {
        const rect = el.canvas.getBoundingClientRect();
        return (clientX - rect.left) / rect.width * VW - OX;
    }

    function init() {
        const root = document.getElementById('screen-pusher');
        root.innerHTML = `
        <div class="panel pusher-panel">
            <div class="pusher-info">
                <div><span class="lbl">入れた</span><b id="pu-drops">0</b> 枚</div>
                <div><span class="lbl">台の上</span><b id="pu-count">0</b> 枚</div>
            </div>
            <canvas id="pu-canvas" class="pusher-canvas" aria-label="メダル落としの台。押した位置の真上からメダルが入る"></canvas>
            <p class="msg">台を押すと、その横の位置からメダルが 1 枚入る。押し続けると続けて入る。手前に落ちたら獲得、横に落ちたらはずれ。</p>
        </div>`;
        el = { canvas: root.querySelector('#pu-canvas'), drops: root.querySelector('#pu-drops'), count: root.querySelector('#pu-count') };
        el.canvas.addEventListener('pointerdown', (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            e.preventDefault();
            pointerX = toLogicalX(e.clientX);
            startHold();
        });
        el.canvas.addEventListener('pointermove', (e) => { pointerX = toLogicalX(e.clientX); });
        el.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
        window.addEventListener('pointerup', stopHold);
        window.addEventListener('pointercancel', stopHold);
        window.addEventListener('blur', stopHold);
    }

    function renderInfo() {
        const s = st();
        el.drops.textContent = s.drops.toLocaleString();
        el.count.textContent = s.medals.length;
    }

    function loop(now) {
        if (!running) return;
        let dt = lastTime ? (now - lastTime) / 1000 : 0;
        lastTime = now;
        if (dt > 0.5) dt = 0;
        dt = Math.min(dt, 1 / 20);
        // 1/60 秒ずつ進める
        let acc = dt;
        while (acc > 1e-6) { const h = Math.min(acc, 1 / 60); step(h); acc -= h; }
        effects.forEach(e => e.life -= dt);
        effects = effects.filter(e => e.life > 0);
        draw();
        raf = requestAnimationFrame(loop);
    }

    function draw() {
        ctx = fitCanvas(el.canvas, VW, VH);
        const s = st();
        ctx.clearRect(0, 0, VW, VH);
        ctx.save();
        ctx.translate(OX, OY);
        // はずれの溝（横）
        ctx.fillStyle = '#0b0912';
        ctx.fillRect(-OX, WALL_END, OX, H - WALL_END + 30);
        ctx.fillRect(W, WALL_END, OX, H - WALL_END + 30);
        // 台
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#2b2350'); g.addColorStop(1, '#3d2f6e');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        // 獲得口（手前）
        const g2 = ctx.createLinearGradient(0, H, 0, H + 26);
        g2.addColorStop(0, 'rgba(255,204,51,.55)'); g2.addColorStop(1, 'rgba(255,204,51,0)');
        ctx.fillStyle = g2; ctx.fillRect(0, H, W, 26);
        ctx.fillStyle = '#ffcc33'; ctx.fillRect(0, H - 2, W, 3);
        // 横の壁（台の Lv で豪華になる）
        const mlv = machineLv('pusher');
        ctx.fillStyle = mlv >= 4 ? '#e0b000' : mlv >= 2 ? '#b08ad8' : '#8f8aa8';
        ctx.fillRect(-6, -OY, 6, WALL_END + OY); ctx.fillRect(W, -OY, 6, WALL_END + OY);
        if (mlv >= 3) {
            const blink = mlv >= 5 ? Math.floor(t * 3) % 2 : 0;
            for (let y = 6, k = 0; y < WALL_END; y += 18, k++) {
                ctx.fillStyle = (k + blink) % 2 ? '#ff5c8a' : '#fff3b0';
                ctx.beginPath(); ctx.arc(-3, y, 2.2, 0, Math.PI * 2); ctx.arc(W + 3, y, 2.2, 0, Math.PI * 2); ctx.fill();
            }
        }
        ctx.fillStyle = '#ff5c8a';
        ctx.fillRect(-6, WALL_END, 6, 3); ctx.fillRect(W, WALL_END, 6, 3);
        // メダル
        s.medals.forEach(m => drawThing(m));
        // 押し出し板
        const f = front();
        const pg = ctx.createLinearGradient(0, 0, 0, f);
        pg.addColorStop(0, '#5c5878'); pg.addColorStop(1, '#b9b4d4');
        ctx.fillStyle = pg; ctx.fillRect(0, -OY, W, f + OY);
        ctx.fillStyle = '#e8e4ff'; ctx.fillRect(0, f - 3, W, 3);
        // 入れる位置の印
        const px = clamp(pointerX, R.m, W - R.m);
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = '#ffcc33';
        ctx.beginPath(); ctx.moveTo(px - 8, 4); ctx.lineTo(px + 8, 4); ctx.lineTo(px, 16); ctx.closePath(); ctx.fill();
        ctx.globalAlpha = 1;
        // 文字の演出
        ctx.textAlign = 'center'; ctx.font = 'bold 14px sans-serif';
        effects.forEach(e => {
            ctx.globalAlpha = clamp(e.life, 0, 1);
            ctx.fillStyle = e.good ? '#ffe680' : '#ff8fb0';
            ctx.fillText(e.text, clamp(e.x, 20, W - 20), e.y - (1 - e.life) * 10);
        });
        ctx.globalAlpha = 1;
        ctx.restore();
    }
    function drawThing(m) {
        const r = R.m;
        ctx.beginPath(); ctx.arc(m.x, m.y, r, 0, Math.PI * 2);
        ctx.fillStyle = '#e0a800'; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = '#8a6200'; ctx.stroke();
        ctx.beginPath(); ctx.arc(m.x, m.y, r * 0.6, 0, Math.PI * 2);
        ctx.strokeStyle = '#ffe680'; ctx.lineWidth = 1.2; ctx.stroke();
    }

    function enter() {
        if (!st() || !Array.isArray(st().medals)) newState();
        const s = st();
        s.medals = s.medals.filter(m => m && Number.isFinite(m.x) && Number.isFinite(m.y));
        s.medals.forEach(m => m.k = 'm');   // 前の版の地図・玉は普通のメダルに
        ['drops', 'won', 'lost'].forEach(k => s[k] = toCount(s[k]));
        renderInfo();
        running = true; lastTime = 0;
        raf = requestAnimationFrame(loop);
    }
    function leave() {
        running = false; cancelAnimationFrame(raf); stopHold();
        const s = st();
        if (s) s.medals.forEach(m => { m.x = Math.round(m.x * 10) / 10; m.y = Math.round(m.y * 10) / 10; });
    }

    return { init, enter, leave, title: 'メダル落とし', popEvery: POP_EVERY, _step: step, _newState: newState, _drop: drop, _setX: (x) => pointerX = x };
})();
registerScreen('pusher', Pusher);
