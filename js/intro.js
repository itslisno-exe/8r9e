/* The intro: hold to pull the stars into the face, then fall into its eye. */
window.createIntro = function createIntro({ onDone }) {
  const { reduced, pointer, rand, sizeCanvas, sparkle } = FX;
  const $ = (id) => document.getElementById(id);
  const root = $("intro"), canvas = $("introCanvas"), bloom = $("introBloom");
  const hintMain = $("hintMain"), hintSub = $("hintSub"), skipBtn = $("skip");

  const HOLD_SECONDS = 3.6, REVEAL_SECONDS = 3.2, DIVE_SECONDS = reduced ? 0.9 : 2.5;
  const [IW, IH] = ART.size;
  const FACE = [392, 402];          // centre of the face, in picture pixels
  const PUPIL = ART.eyes[1];        // the eye we fall into

  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- unpack the stars ---------- */
  const raw = atob(ART.stars);
  const small = Math.min(innerWidth, innerHeight) < 600 || innerWidth < 760;
  const N = Math.min(raw.length / 7, small ? 5400 : 1e9);
  const U = new Float32Array(N), V = new Float32Array(N), SIZE = new Float32Array(N);
  const SX = new Float32Array(N), SY = new Float32Array(N), DEL = new Float32Array(N), DUR = new Float32Array(N);
  const TWIST = new Float32Array(N), PHASE = new Float32Array(N);
  const X = new Float32Array(N), Y = new Float32Array(N), LOCAL = new Float32Array(N), E = new Float32Array(N);
  const COL = new Uint8Array(N);
  const buckets = ART.palette.map(() => []);

  for (let i = 0; i < N; i++) {
    const o = i * 7;
    U[i] = (((raw.charCodeAt(o) << 8) | raw.charCodeAt(o + 1)) / 65535) * IW;
    V[i] = (((raw.charCodeAt(o + 2) << 8) | raw.charCodeAt(o + 3)) / 65535) * IH;
    COL[i] = raw.charCodeAt(o + 4);
    SIZE[i] = (raw.charCodeAt(o + 5) / 255) * 2.55;
    const group = raw.charCodeAt(o + 6);
    SX[i] = rand(-0.1, 1.1);
    SY[i] = rand(-0.1, 1.1);
    PHASE[i] = rand(0, 6.283);
    TWIST[i] = rand(0.55, 1.35);
    if (group === 3) { DEL[i] = rand(0.012, 0.065); DUR[i] = 0.15; }            // red embers first
    else if (group === 1) {                                                      // then the face
      const d = Math.min(1, Math.hypot(U[i] - 385, V[i] - 430) / 190);
      DEL[i] = 0.12 + d * 0.2 + rand(0, 0.14); DUR[i] = 0.36;
    } else if (group === 2) { DEL[i] = rand(0.2, 0.56); DUR[i] = 0.4; }          // hair and shadow
    else { DEL[i] = rand(0.54, 0.73); DUR[i] = 0.24; }                           // the eyes sharpen last
    buckets[COL[i]].push(i);
  }

  const portrait = new Image();
  portrait.src = ART.portrait;

  /* ---------- layout ---------- */
  let W, H, ctx, bctx, scale, ox, oy, diag;
  function layout() {
    W = innerWidth; H = innerHeight; diag = Math.hypot(W, H);
    const dpr = Math.min(window.devicePixelRatio || 1, small ? 1.6 : 1.75);
    ctx = sizeCanvas(canvas, W, H, dpr);
    bloom.width = Math.max(2, Math.round(W / 6));
    bloom.height = Math.max(2, Math.round(H / 6));
    bctx = bloom.getContext("2d");
    const size = Math.min(H * 1.12, W * (W < H ? 1.62 : 1.3));
    scale = size / IW;
    ox = W / 2 - FACE[0] * scale;
    oy = H * 0.455 - FACE[1] * scale;
  }

  const field = Array.from({ length: small ? 240 : 520 }, () => ({ x: rand(-1, 1), y: rand(-1, 1), z: rand(0.08, 1), warm: Math.random() < 0.6 }));
  const warp = Array.from({ length: small ? 260 : 560 }, () => ({ a: rand(0, 6.283), r: rand(4, 900), v: rand(1.1, 3.4), w: rand(0.6, 2.1), c: Math.random() }));

  /* ---------- state ---------- */
  let state = "idle", p = 0, holding = false, source = "pointer", hasHeld = false;
  let mark = 0, last = 0, raf = 0, hintKey = "", finished = false;

  function setHint(key, main, sub) {
    if (key === hintKey) return;
    hintKey = key;
    hintMain.textContent = main;
    hintSub.textContent = sub;
    const box = hintMain.parentElement;
    box.classList.remove("swap"); void box.offsetWidth; box.classList.add("swap");
  }

  function updateHint() {
    if (holding) {
      if (p < 0.13) setHint("a", "Keep holding", "Something is waking up");
      else if (p < 0.66) setHint("b", "Something is looking back", "Keep holding");
      else setHint("c", "Almost there", "Don't look away");
    } else if (p > 0.02) setHint("d", "Don't let go", "Press and hold again");
    else setHint(hasHeld ? "e" : "start", "Press and hold", hasHeld ? "Don't let go this time" : "Gather the stars");
  }

  /* ---------- drawing ---------- */
  function drawField(dt, t, speed, alpha) {
    const par = reduced ? 0 : 1;
    for (const s of field) {
      s.z -= dt * speed * 0.055;
      const k = 0.3 / s.z;
      let x = W / 2 + s.x * W * k - pointer.nx * (1 - s.z) * 26 * par;
      let y = H / 2 + s.y * H * k - pointer.ny * (1 - s.z) * 20 * par;
      if (s.z <= 0.07 || x < -20 || x > W + 20 || y < -20 || y > H + 20) {
        s.z = rand(0.75, 1); s.x = rand(-1.6, 1.6); s.y = rand(-1.6, 1.6);
        continue;
      }
      ctx.globalAlpha = Math.min(1, (1 - s.z) * 1.5) * alpha;
      ctx.fillStyle = s.warm ? "#d3da92" : "#f1f2e6";
      const r = 0.6 + (1 - s.z) * 1.7;
      if (s.z < 0.2) sparkle(ctx, x, y, r * 2.4); else ctx.fillRect(x, y, r, r);
    }
    ctx.globalAlpha = 1;
  }

  function placeStars(t) {
    const cx = ox + FACE[0] * scale, cy = oy + FACE[1] * scale;
    for (let i = 0; i < N; i++) {
      const local = clamp((p - DEL[i]) / DUR[i]);
      const e = inOut(local);
      LOCAL[i] = local; E[i] = e;
      const tx = ox + U[i] * scale, ty = oy + V[i] * scale;
      if (e >= 0.999) {
        X[i] = tx + Math.sin(t * 1.7 + PHASE[i]) * 0.35;
        Y[i] = ty + Math.cos(t * 1.4 + PHASE[i]) * 0.35;
        continue;
      }
      let sx = SX[i] * W + Math.sin(t * 0.42 + PHASE[i]) * 9;
      let sy = SY[i] * H + Math.cos(t * 0.35 + PHASE[i]) * 9;
      sx += (cx - sx) * p * 0.1; sy += (cy - sy) * p * 0.1;
      if (e <= 0) { X[i] = sx; Y[i] = sy; continue; }
      // swirl into place around the middle of the face
      const from = Math.atan2(sy - cy, sx - cx), to = Math.atan2(ty - cy, tx - cx);
      let d = from - to;
      if (d > Math.PI) d -= 6.283; else if (d < -Math.PI) d += 6.283;
      const r = lerp(Math.hypot(sx - cx, sy - cy), Math.hypot(tx - cx, ty - cy), e);
      const a = to + d * (1 - e) + (reduced ? 0 : TWIST[i] * Math.sin(Math.PI * e));
      X[i] = cx + Math.cos(a) * r;
      Y[i] = cy + Math.sin(a) * r;
    }
  }

  function drawGathering() {
    const unit = scale * 1.38;
    // faint stars waiting in the dark
    ctx.fillStyle = "#e6e8d2";
    ctx.globalAlpha = 0.3;
    for (let i = 0; i < N; i += 7) if (LOCAL[i] === 0) ctx.fillRect(X[i], Y[i], 1.15, 1.15);
    // stars on their way
    ctx.globalAlpha = 0.45;
    for (let i = 0; i < N; i++) if (LOCAL[i] > 0 && LOCAL[i] < 0.24) ctx.fillRect(X[i], Y[i], 1.2, 1.2);
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = "#e9edc4";
    for (let i = 0; i < N; i++) {
      if (LOCAL[i] >= 0.24 && E[i] < 0.78) {
        const s = Math.max(1.1, SIZE[i] * unit * 0.85);
        ctx.fillRect(X[i] - s / 2, Y[i] - s / 2, s, s);
      }
    }
    // arrived: they take their colour from the painting
    ctx.globalAlpha = 1;
    drawArrived(0.78, unit);
  }

  function drawArrived(minE, unit) {
    for (let c = 0; c < buckets.length; c++) {
      ctx.fillStyle = ART.palette[c];
      const list = buckets[c];
      for (let k = 0; k < list.length; k++) {
        const i = list[k];
        if (E[i] < minE) continue;
        const s = Math.max(1, SIZE[i] * unit);
        ctx.fillRect(X[i] - s / 2, Y[i] - s / 2, s, s);
      }
    }
  }

  function drawEmbers(t, strength) {
    if (strength <= 0) return;
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ART.glints.forEach(([gx, gy], n) => {
      const x = ox + gx * scale, y = oy + gy * scale;
      const r = (n ? 34 : 24) * scale * (1 + 0.08 * Math.sin(t * 5.4 + n));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(255,128,60,${0.6 * strength})`);
      g.addColorStop(0.3, `rgba(220,60,25,${0.22 * strength})`);
      g.addColorStop(1, "rgba(120,20,8,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    });
    ctx.restore();
  }

  function drawHoldRing() {
    if (p <= 0.001) return;
    const touch = pointer.type === "touch";
    const x = source === "key" ? W / 2 : pointer.x, y = source === "key" ? H / 2 : pointer.y;
    const r = touch && source !== "key" ? 52 : 36;
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(211,218,146,.22)";
    ctx.beginPath(); ctx.arc(x, y, r, 0, 6.283); ctx.stroke();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = "#e6eda6";
    const end = -Math.PI / 2 + p * 6.283;
    ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, end); ctx.stroke();
    ctx.fillStyle = "#fbffd9";
    sparkle(ctx, x + Math.cos(end) * r, y + Math.sin(end) * r, 7 + p * 4);
  }

  function updateBloom() {
    bctx.globalCompositeOperation = "copy";
    bctx.drawImage(canvas, 0, 0, bloom.width, bloom.height);
  }

  function drawPortrait(alpha) {
    if (!portrait.complete || !portrait.naturalWidth || alpha <= 0) return;
    ctx.globalAlpha = alpha;
    ctx.drawImage(portrait, ox, oy, IW * scale, IH * scale);
    ctx.globalAlpha = 1;
  }

  /* ---------- main loop ---------- */
  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const t = ms / 1000;
    const dt = Math.min(0.05, t - last || 0.016);
    last = t;

    if (state === "idle") {
      p = clamp(p + (holding ? dt / HOLD_SECONDS : -dt / 1.15));
      Sound.holdUpdate(p);
      updateHint();
      root.classList.toggle("is-gathering", p > 0.015 || holding);

      // a soft clear leaves light trails behind the moving stars
      ctx.fillStyle = reduced ? "#000" : "rgba(0,0,0,.4)";
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      const shake = reduced ? 0 : Math.pow(Math.max(0, p - 0.58), 2) * 18;
      if (shake) ctx.translate(rand(-shake, shake), rand(-shake, shake));
      drawField(dt, t, 1 + p * 5, 0.85 - p * 0.45);
      placeStars(t);
      drawGathering();
      drawEmbers(t, smooth(0.05, 0.2, p));
      ctx.restore();
      updateBloom();
      drawHoldRing();
      if (p >= 1) complete(t);
      return;
    }

    if (state === "reveal") {
      const tr = t - mark;
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      drawField(dt, t, 0.6, 0.4);
      drawPortrait(smooth(0.05, 1.35, tr) * 0.97);
      placeStars(t);
      ctx.globalAlpha = 1 - 0.7 * smooth(0.15, 1.5, tr);
      drawArrived(0, scale * 1.38);
      ctx.globalAlpha = 1;
      drawEmbers(t, 1 - 0.45 * smooth(0.4, 1.6, tr) + Math.max(0, Math.sin(tr * 5.2)) * 0.2);
      // shock wave from the eye
      for (let k = 0; k < 2; k++) {
        const w = (tr - k * 0.16) / 1.05;
        if (w > 0 && w < 1) {
          ctx.strokeStyle = k ? `rgba(232,102,58,${(1 - w) * 0.5})` : `rgba(238,245,168,${(1 - w) * 0.65})`;
          ctx.lineWidth = 1 + (1 - w) * 2.5;
          ctx.beginPath();
          ctx.arc(ox + PUPIL[0] * scale, oy + PUPIL[1] * scale, (1 - Math.pow(1 - w, 3)) * diag * 0.78, 0, 6.283);
          ctx.stroke();
        }
      }
      updateBloom();
      if (tr > REVEAL_SECONDS) {
        state = "dive"; mark = t;
        root.classList.add("is-diving");
        Sound.dive();
      }
      return;
    }

    if (state === "dive") {
      const k = clamp((t - mark) / DIVE_SECONDS);
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      if (reduced) {
        drawPortrait(0.97 * (1 - k));
        updateBloom();
      } else drawDive(k, dt, t);
      if (k >= 1) finish(false);
    }
  }

  function drawDive(k, dt, t) {
    const zoom = Math.exp(Math.log(62) * Math.pow(k, 2.1));
    const glide = inOut(Math.min(1, k / 0.62));
    const px = ox + PUPIL[0] * scale, py = oy + PUPIL[1] * scale;
    const fx = lerp(px, W / 2, glide), fy = lerp(py, H / 2, glide);
    const angle = 0.26 * k * k, cos = Math.cos(angle), sin = Math.sin(angle);

    ctx.save();
    ctx.translate(fx, fy); ctx.rotate(angle); ctx.scale(zoom, zoom); ctx.translate(-px, -py);
    drawPortrait(0.97);
    ctx.restore();

    // stars rush past the camera
    const grow = Math.min(4.2, 1 + (zoom - 1) * 0.14);
    ctx.globalAlpha = 0.36 * (1 - smooth(0.45, 0.78, k));
    if (ctx.globalAlpha > 0.01) {
      ctx.fillStyle = "#e9edc4";
      for (let i = 0; i < N; i += 1) {
        const dx = X[i] - px, dy = Y[i] - py;
        const x = fx + (dx * cos - dy * sin) * zoom, y = fy + (dx * sin + dy * cos) * zoom;
        if (x < -9 || y < -9 || x > W + 9 || y > H + 9) continue;
        const s = Math.max(1, SIZE[i] * scale * grow);
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }
    }
    ctx.globalAlpha = 1;
    updateBloom();

    // inside the pupil: hyperspace
    const R = smooth(0.34, 0.83, k) * diag * 0.82;
    if (R > 1) {
      const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, R * 1.34);
      g.addColorStop(0, "#000");
      g.addColorStop(0.7, "#000");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = `rgba(232,102,58,${0.45 * (1 - smooth(0.5, 0.82, k))})`;
      ctx.lineWidth = 1 + R * 0.012;
      ctx.beginPath(); ctx.arc(fx, fy, R * 0.97, 0, 6.283); ctx.stroke();
    }
    const power = smooth(0.4, 0.66, k) * (1 - smooth(0.9, 1, k));
    if (power > 0.01) {
      ctx.lineCap = "round";
      for (const s of warp) {
        s.r *= 1 + s.v * dt * (1.1 + k * 2.4);
        if (s.r > diag * 0.66) { s.r = rand(5, 90); s.a = rand(0, 6.283); }
        if (s.r > R * 1.05) continue;
        const len = Math.min(190, s.r * s.v * 0.13);
        const c = Math.cos(s.a), n = Math.sin(s.a);
        ctx.strokeStyle = s.c < 0.08 ? "#ff7a45" : s.c < 0.55 ? "#e6eda6" : "#f6f7ee";
        ctx.globalAlpha = power * Math.min(1, s.r / 150);
        ctx.lineWidth = s.w;
        ctx.beginPath();
        ctx.moveTo(fx + c * s.r, fy + n * s.r);
        ctx.lineTo(fx + c * (s.r + len), fy + n * (s.r + len));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    // and into darkness, ready for the eyes to open on the other side
    const dark = smooth(0.87, 1, k);
    if (dark > 0) { ctx.fillStyle = `rgba(0,0,0,${dark})`; ctx.fillRect(0, 0, W, H); updateBloom(); }
  }

  function complete(t) {
    state = "reveal"; mark = t; holding = false;
    Sound.holdStop();
    Sound.ignite();
    root.classList.add("is-complete");
    if (navigator.vibrate && pointer.type === "touch") { try { navigator.vibrate(35); } catch (e) {} }
  }

  function finish(skipped) {
    if (finished) return;
    finished = true;
    state = "done";
    Sound.holdStop();
    onDone({ skipped });
  }

  /* ---------- input ---------- */
  function press(from) {
    if (state !== "idle" || holding) return;
    holding = true; hasHeld = true; source = from;
    Sound.holdStart();
  }
  function release() {
    if (!holding) return;
    holding = false;
    Sound.holdStop();
  }
  const isHoldKey = (e) => e.code === "Space" || e.key === "Enter";
  const handlers = [
    [root, "pointerdown", (e) => {
      if (e.target.closest("button") || e.button !== 0) return;
      try { root.setPointerCapture(e.pointerId); } catch (err) {}
      press("pointer");
    }],
    [window, "pointerup", () => { if (source === "pointer") release(); Sound.muted || state !== "idle" || (hasHeld && Sound.ready()); }],
    [window, "pointercancel", release],
    [window, "blur", release],
    [window, "keydown", (e) => {
      if (e.key === "Escape") { Sound.ready(); finish(true); return; }
      if (isHoldKey(e) && !(e.target.closest && e.target.closest("button"))) { e.preventDefault(); press("key"); }
    }],
    [window, "keyup", (e) => { if (isHoldKey(e) && source === "key") release(); }],
    [window, "resize", () => layout()],
    [skipBtn, "click", () => { Sound.ready(); finish(true); }]
  ];

  /* ---------- start ---------- */
  root.hidden = false;
  root.classList.remove("is-gathering", "is-complete", "is-diving");
  handlers.forEach(([el, type, fn]) => el.addEventListener(type, fn));
  layout();
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);
  updateHint();
  raf = requestAnimationFrame(frame);

  return {
    destroy() {
      cancelAnimationFrame(raf);
      handlers.forEach(([el, type, fn]) => el.removeEventListener(type, fn));
      root.hidden = true;
    }
  };
};
