/* Shared effects: background sky, cursor, toast, key/right-click guard, tab title and icon. */
window.FX = (() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;

  /* ---------- one shared pointer ---------- */
  const pointer = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, seen: false, type: fine ? "mouse" : "touch" };
  function track(e) {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.nx = (e.clientX / innerWidth) * 2 - 1;
    pointer.ny = (e.clientY / innerHeight) * 2 - 1;
    pointer.seen = true;
    pointer.type = e.pointerType || pointer.type;
  }
  addEventListener("pointermove", track, { passive: true, capture: true });
  addEventListener("pointerdown", track, { passive: true, capture: true });

  const rand = (a, b) => a + Math.random() * (b - a);
  const dprNow = () => Math.min(window.devicePixelRatio || 1, 2);

  function sizeCanvas(canvas, w, h, dpr = dprNow()) {
    canvas.width = Math.max(1, Math.round(w * dpr));
    canvas.height = Math.max(1, Math.round(h * dpr));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function sparkle(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.quadraticCurveTo(x, y, x, y + r);
    ctx.quadraticCurveTo(x, y, x - r, y);
    ctx.quadraticCurveTo(x, y, x, y - r);
    ctx.fill();
  }

  /* ---------- braille text -> dot positions ---------- */
  function braille(text) {
    const order = [[0, 0], [0, 1], [0, 2], [1, 0], [1, 1], [1, 2], [0, 3], [1, 3]];
    const dots = [];
    text.split("\n").forEach((line, row) => {
      Array.from(line).forEach((ch, col) => {
        const bits = ch.codePointAt(0) - 0x2800;
        if (bits <= 0 || bits > 255) return;
        order.forEach(([dx, dy], b) => {
          if (bits & (1 << b)) dots.push({ x: col * 2 + dx, y: row * 4 + dy });
        });
      });
    });
    const minX = Math.min(...dots.map((d) => d.x)), minY = Math.min(...dots.map((d) => d.y));
    dots.forEach((d) => { d.x -= minX; d.y -= minY; });
    return {
      dots,
      w: Math.max(...dots.map((d) => d.x)) + 1,
      h: Math.max(...dots.map((d) => d.y)) + 1
    };
  }

  /* ---------- background sky ---------- */
  function createSky(canvas) {
    let ctx, w, h, stars = [], shooting = null, nextShot = 3, raf = 0, last = 0, px = 0, py = 0;
    function resize() {
      w = innerWidth; h = innerHeight;
      ctx = sizeCanvas(canvas, w, h);
      const n = Math.min(380, Math.max(110, Math.round((w * h) / 4600)));
      stars = Array.from({ length: n }, () => ({
        x: Math.random(), y: Math.random(), z: Math.pow(Math.random(), 1.8),
        p: rand(0, 7), s: rand(0.5, 2.2), warm: Math.random() < 0.7
      }));
    }
    function frame(ms) {
      raf = requestAnimationFrame(frame);
      const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016);
      last = t;
      px += ((reduced ? 0 : pointer.nx) - px) * 0.04;
      py += ((reduced ? 0 : pointer.ny) - py) * 0.04;
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        const depth = 0.25 + s.z;
        let x = (s.x * w + (reduced ? 0 : t * depth * 2.2)) % w;
        x -= px * depth * 22;
        const y = s.y * h - py * depth * 16;
        const a = (0.14 + s.z * 0.5) * (0.65 + 0.35 * Math.sin(t * s.s + s.p));
        ctx.globalAlpha = a;
        ctx.fillStyle = s.warm ? "#d3da92" : "#eef0e6";
        const r = 0.55 + s.z * 1.15;
        if (s.z > 0.82) sparkle(ctx, x, y, r * 2.6);
        else ctx.fillRect(x, y, r, r);
      }
      if (!reduced) {
        nextShot -= dt;
        if (!shooting && nextShot <= 0) {
          shooting = { x: rand(w * 0.15, w * 0.95), y: rand(0, h * 0.35), vx: -rand(520, 820), vy: rand(200, 360), life: 0 };
          nextShot = rand(5, 11);
        }
        if (shooting) {
          const q = shooting;
          q.life += dt; q.x += q.vx * dt; q.y += q.vy * dt;
          const a = Math.max(0, Math.sin(Math.min(1, q.life / 0.9) * Math.PI));
          const g = ctx.createLinearGradient(q.x, q.y, q.x - q.vx * 0.16, q.y - q.vy * 0.16);
          g.addColorStop(0, "rgba(238,240,214,.95)");
          g.addColorStop(1, "rgba(211,218,146,0)");
          ctx.globalAlpha = a;
          ctx.strokeStyle = g; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(q.x, q.y); ctx.lineTo(q.x - q.vx * 0.16, q.y - q.vy * 0.16); ctx.stroke();
          if (q.life > 0.9) shooting = null;
        }
      }
      ctx.globalAlpha = 1;
    }
    resize();
    addEventListener("resize", resize);
    return {
      start() { if (!raf) raf = requestAnimationFrame(frame); },
      stop() { cancelAnimationFrame(raf); raf = 0; }
    };
  }

  /* ---------- cursor ring, stardust, bursts, paw rain ---------- */
  let fxCanvas, fxCtx, ring, ringLabel, pawSprite;
  const bits = [], paws = [];

  function burst(x, y, n = 16, color = "#eef5a8", power = 1) {
    if (reduced) n = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2), v = rand(40, 230) * power;
      bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0, max: rand(0.35, 0.9), r: rand(1.4, 4.4), c: color, drag: 0.9 });
    }
  }

  function makePawSprite(bio) {
    const { dots } = braille(bio);
    const one = dots.filter((d) => d.x < 17 && d.y < 16); // the first paw of the bio
    const c = document.createElement("canvas");
    c.width = c.height = 76;
    const g = c.getContext("2d");
    g.fillStyle = "#d3da92";
    one.forEach((d) => { g.beginPath(); g.arc(d.x * 4 + 6, d.y * 4 + 8, 1.7, 0, 7); g.fill(); });
    return c;
  }

  function pawRain(count = 60) {
    for (let i = 0; i < count; i++) {
      paws.push({ x: rand(0, innerWidth), y: rand(-innerHeight * 1.1, -40), vy: rand(130, 300), s: rand(0.35, 1.05), a: rand(-0.7, 0.7), spin: rand(-0.8, 0.8) });
    }
  }

  function initCursor(bio) {
    fxCanvas = document.getElementById("fx");
    ring = document.getElementById("cursorRing");
    ringLabel = ring.querySelector("span");
    pawSprite = makePawSprite(bio);
    const resize = () => { fxCtx = sizeCanvas(fxCanvas, innerWidth, innerHeight); };
    resize();
    addEventListener("resize", resize);

    let rx = pointer.x, ry = pointer.y, lastX = 0, lastY = 0, over = null, last = 0, dirty = false;

    if (fine) {
      document.documentElement.classList.add("fancy-cursor");
      addEventListener("pointerover", (e) => {
        const t = e.target.closest ? e.target.closest("a, button, [data-cursor]") : null;
        ring.classList.toggle("is-over", !!t);
        ringLabel.textContent = t ? t.dataset.cursor || "" : "";
        if (t && t !== over && window.Sound) Sound.tick();
        over = t;
      });
      addEventListener("pointerdown", () => ring.classList.add("is-down"));
      addEventListener("pointerup", () => ring.classList.remove("is-down"));
      document.documentElement.addEventListener("pointerleave", () => ring.classList.remove("is-on"));
      addEventListener("pointermove", (e) => {
        if (e.pointerType === "touch") return;
        ring.classList.add("is-on");
        const d = Math.hypot(e.clientX - lastX, e.clientY - lastY);
        if (d > 11 && !reduced && bits.length < 140) {
          lastX = e.clientX; lastY = e.clientY;
          bits.push({ x: e.clientX + rand(-3, 3), y: e.clientY + rand(2, 9), vx: rand(-14, 14), vy: rand(8, 40), life: 0, max: rand(0.45, 0.95), r: rand(1.2, 3.6), c: Math.random() < 0.12 ? "#ff7a45" : "#eef5a8", drag: 0.97 });
        }
      }, { passive: true });
    }
    addEventListener("pointerdown", (e) => {
      if (e.button === 0 && !document.body.classList.contains("in-intro")) burst(e.clientX, e.clientY, 11, "#eef5a8", 0.8);
    });

    (function frame(ms) {
      requestAnimationFrame(frame);
      const t = (ms || 0) / 1000, dt = Math.min(0.05, t - last || 0.016);
      last = t;
      if (fine) {
        rx += (pointer.x - rx) * 0.24;
        ry += (pointer.y - ry) * 0.24;
        ring.style.transform = `translate3d(${rx}px, ${ry}px, 0)`;
      }
      if (!bits.length && !paws.length) {
        if (dirty) { fxCtx.clearRect(0, 0, innerWidth, innerHeight); dirty = false; }
        return;
      }
      dirty = true;
      fxCtx.clearRect(0, 0, innerWidth, innerHeight);
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i];
        b.life += dt;
        if (b.life >= b.max) { bits.splice(i, 1); continue; }
        b.vx *= b.drag; b.vy *= b.drag;
        b.x += b.vx * dt; b.y += b.vy * dt;
        fxCtx.globalAlpha = 1 - b.life / b.max;
        fxCtx.fillStyle = b.c;
        sparkle(fxCtx, b.x, b.y, b.r);
      }
      for (let i = paws.length - 1; i >= 0; i--) {
        const p = paws[i];
        p.y += p.vy * dt; p.a += p.spin * dt;
        if (p.y > innerHeight + 60) { paws.splice(i, 1); continue; }
        fxCtx.save();
        fxCtx.translate(p.x, p.y);
        fxCtx.rotate(p.a);
        fxCtx.globalAlpha = 0.35 + p.s * 0.55;
        fxCtx.drawImage(pawSprite, -38 * p.s, -38 * p.s, 76 * p.s, 76 * p.s);
        fxCtx.restore();
      }
      fxCtx.globalAlpha = 1;
    })();
  }

  /* ---------- toast ---------- */
  let toastTimer = 0;
  function toast(message, ms = 2100) {
    const el = document.getElementById("toast");
    el.textContent = message;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), ms);
  }

  /* ---------- block right click, F12 and the other inspect shortcuts ----------
     This only discourages visitors. Anything a browser shows can still be read. */
  function guard() {
    addEventListener("contextmenu", (e) => {
      e.preventDefault();
      if (document.body.classList.contains("in-intro") && pointer.type === "touch") return;
      burst(e.clientX, e.clientY, 18, "#ff7a45", 0.7);
      toast("Nothing to see here.");
    }, true);

    addEventListener("keydown", (e) => {
      const mod = e.ctrlKey || e.metaKey;
      const key = (e.key || "").toLowerCase();
      // e.code is the physical key, so this also works with an Arabic keyboard layout
      const is = (letter) => e.code === "Key" + letter.toUpperCase() || key === letter;
      const blocked =
        e.key === "F12" || e.keyCode === 123 ||
        (mod && (e.shiftKey || e.altKey) && ["i", "j", "c", "k"].some(is)) ||
        (mod && ["u", "s"].some(is));
      if (blocked) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toast("Nice try.");
      }
    }, true);

    addEventListener("dragstart", (e) => e.preventDefault());
  }

  /* ---------- tab title that types and deletes itself ---------- */
  function typeTitle(text, mirror) {
    let n = 0, deleting = false, caret = true;
    function paint() {
      const shown = text.slice(0, n);
      // U+2800 looks empty but stops the browser from showing the address instead
      document.title = shown + (caret ? "|" : "") || "⠀";
      if (mirror) mirror.textContent = shown;
    }
    function pause(times, then) {
      let i = 0;
      (function beat() {
        if (i++ >= times) { caret = true; paint(); then(); return; }
        caret = !caret; paint();
        setTimeout(beat, 430);
      })();
    }
    function step() {
      caret = true;
      if (!deleting) {
        if (n < text.length) { n++; paint(); setTimeout(step, 210 + Math.random() * 110); }
        else pause(7, () => { deleting = true; step(); });
      } else if (n > 0) { n--; paint(); setTimeout(step, 120); }
      else pause(3, () => { deleting = false; step(); });
    }
    step();
  }

  /* ---------- tab icon that blinks ---------- */
  function blinkIcon(frames) {
    const link = document.getElementById("favicon");
    if (!link || !frames) return;
    const sequence = [1, 2, 2, 1, 0];
    link.href = frames[0];
    (function wait() {
      setTimeout(() => {
        if (!document.hidden) {
          sequence.forEach((f, i) => setTimeout(() => { link.href = frames[f]; }, i * 95));
        }
        wait();
      }, 3000 + Math.random() * 3200);
    })();
  }

  return { reduced, fine, pointer, rand, sizeCanvas, sparkle, braille, createSky, initCursor, burst, pawRain, toast, guard, typeTitle, blinkIcon };
})();
