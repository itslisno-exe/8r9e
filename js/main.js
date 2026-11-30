/* Puts the site together: entrance, blinking between pages, the card, secrets, About. */
(() => {
  const S = window.SITE;
  const { reduced, pointer, rand } = FX;
  const $ = (id) => document.getElementById(id);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const body = document.body;

  FX.guard();
  FX.initCursor(S.bio);
  FX.typeTitle(S.tabTitle, $("brandText"));
  FX.blinkIcon(ART.favicon);

  const sky = FX.createSky($("sky"));
  const living = createLiving($("livingCanvas"), $("livingStill"));
  $("banner").style.backgroundImage = `url("${ART.portrait}")`;

  /* ---------- your info ---------- */
  const profileUrl = `https://discord.com/users/${S.userId}`;
  const appUrl = `discord://-/users/${S.userId}`;
  $("cardName").textContent = S.name;
  $("handleBtn").textContent = S.username;
  $("idText").textContent = S.userId;
  $("openWeb").href = profileUrl;
  $("openApp").href = appUrl;

  /* ---------- copy ---------- */
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {}
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0;left:0;top:0";
    body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (e) {}
    area.remove();
    return ok;
  }
  document.addEventListener("click", async (e) => {
    const button = e.target.closest("[data-copy]");
    if (!button) return;
    const isId = button.dataset.copy === "id";
    const value = isId ? S.userId : S.username;
    const label = isId ? "User ID" : "Username";
    if (await copyText(value)) { Sound.copy(); FX.toast(`${label} copied`); }
    else FX.toast(`Couldn't copy. ${label}: ${value}`, 5000);
  });

  /* ---------- the paws: every braille dot is a star ---------- */
  const dotArts = [];
  function createDotArt(canvas) {
    const art = FX.braille(S.bio);
    const dots = art.dots.map((d) => ({ gx: d.x, gy: d.y, x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0, ph: rand(0, 7), wait: 0 }));
    let ctx, w = 0, h = 0, pitch = 4, fresh = true;

    function layout() {
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      if (!cw || !ch) return false;
      if (cw !== w || ch !== h) {
        w = cw; h = ch;
        ctx = FX.sizeCanvas(canvas, w, h);
        pitch = Math.min((w - 10) / art.w, (h - 10) / art.h);
        const ox = (w - (art.w - 1) * pitch) / 2, oy = (h - (art.h - 1) * pitch) / 2;
        dots.forEach((d) => { d.hx = ox + d.gx * pitch; d.hy = oy + d.gy * pitch; });
        if (fresh) { fresh = false; assemble(); }
      }
      return true;
    }
    function assemble() {
      if (!w) return;
      dots.forEach((d) => {
        if (reduced) { d.x = d.hx; d.y = d.hy; d.wait = 0; return; }
        d.x = rand(0, w); d.y = rand(0, h); d.vx = 0; d.vy = 0;
        d.wait = d.gx * 0.014 + rand(0, 0.3);
      });
    }
    function scatter() {
      dots.forEach((d) => {
        const a = rand(0, 6.283), v = rand(90, 430);
        d.vx += Math.cos(a) * v; d.vy += Math.sin(a) * v;
      });
    }
    function draw(dt, t) {
      if (!canvas.isConnected || !layout()) return;
      const r = canvas.getBoundingClientRect();
      // the card can be tilted, so convert through the ratio of the two sizes
      const mx = (pointer.x - r.left) * (w / r.width), my = (pointer.y - r.top) * (h / r.height);
      const reach = Math.max(26, pitch * 7);
      ctx.clearRect(0, 0, w, h);
      for (const d of dots) {
        if (d.wait > 0) {
          d.wait -= dt;
        } else {
          const dx = d.x - mx, dy = d.y - my, dist = Math.hypot(dx, dy);
          if (pointer.seen && dist < reach && dist > 0.1) {
            const f = (1 - dist / reach) * 2300 * dt;
            d.vx += (dx / dist) * f; d.vy += (dy / dist) * f;
          }
          d.vx += ((d.hx - d.x) * 42 - d.vx * 7.5) * dt;
          d.vy += ((d.hy - d.y) * 42 - d.vy * 7.5) * dt;
          d.x += d.vx * dt; d.y += d.vy * dt;
        }
        const away = Math.hypot(d.x - d.hx, d.y - d.hy);
        const shine = 0.72 + 0.28 * Math.sin(t * 2.2 + d.ph + d.gx * 0.25);
        ctx.globalAlpha = d.wait > 0 ? 0.25 : shine;
        ctx.fillStyle = away > 5 ? "#fbffd9" : "#d3da92";
        const radius = Math.max(0.9, pitch * 0.36);
        if (away > 5) FX.sparkle(ctx, d.x, d.y, radius * 2.4);
        else { ctx.beginPath(); ctx.arc(d.x, d.y, radius, 0, 6.283); ctx.fill(); }
      }
      ctx.globalAlpha = 1;
    }
    canvas.addEventListener("click", () => { scatter(); Sound.chirp(); });
    const api = { canvas, draw, assemble, scatter };
    dotArts.push(api);
    return api;
  }
  const bio = createDotArt($("bioDots"));

  /* ---------- the name that turns into nothing ---------- */
  const wordmark = $("wordmark");
  let letters = [];
  function setWord(word) {
    wordmark.setAttribute("aria-label", word);
    wordmark.textContent = "";
    wordmark.style.setProperty("--letters", word.length);
    letters = Array.from(word).map((ch, i) => {
      const outer = document.createElement("span");
      const inner = document.createElement("i");
      outer.setAttribute("aria-hidden", "true");
      outer.style.setProperty("--i", i);
      inner.textContent = ch;
      outer.appendChild(inner);
      wordmark.appendChild(outer);
      return { outer, timer: 0 };
    });
  }
  setWord(S.name);

  function vanish(letter) {
    if (letter.timer) return;
    const r = letter.outer.getBoundingClientRect();
    letter.outer.classList.add("gone");
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, 14, "#d3da92", 0.55);
    letter.timer = setTimeout(() => {
      letter.outer.classList.remove("gone");
      setTimeout(() => { letter.timer = 0; }, 420);
    }, 950);
  }
  function touchWord(e) {
    const box = wordmark.getBoundingClientRect();
    if (e.clientY < box.top - 20 || e.clientY > box.bottom + 20) return;
    for (const letter of letters) {
      const r = letter.outer.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top + r.height * 0.15 && e.clientY <= r.bottom - r.height * 0.08) vanish(letter);
    }
  }
  wordmark.addEventListener("pointermove", touchWord);
  wordmark.addEventListener("pointerdown", touchWord);

  /* ---------- hidden things ---------- */
  const spots = [[10, 15], [76, 9], [5, 46], [88, 50], [86, 88]];
  const phoneSpots = [[7, 7], [70, 4], [3, 43], [74, 38], [66, 60]];
  const narrow = matchMedia("(max-width: 920px)");
  const found = new Set();
  const total = Math.min(S.secrets.length, spots.length);
  const secretEls = S.secrets.slice(0, total).map((text, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "secret";
    b.dataset.cursor = "catch";
    b.innerHTML = '<i aria-hidden="true"></i><span></span>';
    b.querySelector("span").textContent = text;
    b.setAttribute("aria-label", "Hidden thing " + (i + 1));
    b.addEventListener("click", () => catchSecret(i, b));
    $("secrets").appendChild(b);
    const pip = document.createElement("s");
    $("pips").appendChild(pip);
    return b;
  });
  function placeSecrets() {
    const set = narrow.matches ? phoneSpots : spots;
    secretEls.forEach((el, i) => {
      el.style.left = `min(${set[i][0]}%, calc(100% - 112px))`;   // never past the edge
      el.style.top = set[i][1] + "%";
    });
  }
  placeSecrets();
  narrow.addEventListener("change", placeSecrets);
  $("huntCount").textContent = `0 / ${total}`;

  async function catchSecret(i, el) {
    const r = el.getBoundingClientRect();
    FX.burst(r.left + r.width / 2, r.top + r.height / 2, 28, "#eef5a8", 1);
    if (found.has(i)) { Sound.chirp(); return; }
    found.add(i);
    el.classList.add("found");
    el.setAttribute("aria-label", S.secrets[i]);
    $("pips").children[found.size - 1].classList.add("on");
    $("huntCount").textContent = `${found.size} / ${total}`;
    Sound.find(found.size - 1);
    if (found.size < total) return;
    await wait(500);
    Sound.finale();
    FX.pawRain(innerWidth < 700 ? 40 : 85);
    letters.forEach((l) => l.outer.classList.add("gone"));
    await wait(750);
    setWord("something");
    body.classList.add("solved");
    $("tagline").textContent = "You looked closer. Now it is something.";
    $("huntText").textContent = "You found all of it";
    FX.toast("Meow. You found everything.", 3600);
    bio.scatter();
  }

  const lantern = $("lantern");
  const glow = { x: innerWidth / 2, y: innerHeight / 2 };
  let nextTwinkle = 4;
  function lightSecrets(dt) {
    glow.x += (pointer.x - glow.x) * 0.16;
    glow.y += (pointer.y - glow.y) * 0.16;
    lantern.style.transform = `translate3d(${glow.x}px, ${glow.y}px, 0)`;
    for (const el of secretEls) {
      const r = el.getBoundingClientRect();
      const d = Math.hypot(pointer.x - (r.left + r.width / 2), pointer.y - (r.top + r.height / 2));
      const near = pointer.seen ? Math.max(0, Math.min(1, (190 - d) / 120)) : 0;
      el.style.setProperty("--near", near.toFixed(3));
    }
    // now and then one of them winks, so people on phones can find them too
    nextTwinkle -= dt;
    if (nextTwinkle <= 0) {
      nextTwinkle = rand(2.6, 4.6);
      const hidden = secretEls.filter((_, i) => !found.has(i));
      if (hidden.length) {
        const el = hidden[Math.floor(Math.random() * hidden.length)];
        el.classList.add("wink");
        setTimeout(() => el.classList.remove("wink"), 1300);
      }
    }
  }

  /* ---------- the card leans toward the pointer ---------- */
  const card = $("card"), cardWrap = $("cardWrap");
  const tilt = { x: 0, y: 0 };
  function leanCard() {
    if (!FX.fine || reduced) return;
    const r = cardWrap.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const inside = pointer.x > r.left - 60 && pointer.x < r.right + 60 && pointer.y > r.top - 60 && pointer.y < r.bottom + 60;
    // calmer while the pointer is over the card itself, so buttons are easy to hit
    const tx = inside ? ((pointer.x - cx) / r.width) * 7 : Math.max(-1, Math.min(1, (pointer.x - cx) / innerWidth)) * 5;
    const ty = inside ? ((pointer.y - cy) / r.height) * -5 : 0;
    tilt.x += (tx - tilt.x) * 0.09;
    tilt.y += (ty - tilt.y) * 0.09;
    card.style.transform = `rotateY(${tilt.x.toFixed(2)}deg) rotateX(${tilt.y.toFixed(2)}deg)`;
    card.style.setProperty("--mx", `${((pointer.x - r.left) / r.width) * 100}%`);
    card.style.setProperty("--my", `${((pointer.y - r.top) / r.height) * 100}%`);
  }

  /* ---------- About: a constellation ---------- */
  const slots = [[17, 34], [39, 12], [67, 25], [82, 62], [55, 80], [24, 70], [88, 10], [9, 91], [51, 47]];
  const stars = S.about.slice(0, slots.length);
  const visited = new Set();
  let current = 0, countdown = 0, pawsBig = null, completed = false;

  const svgNS = "http://www.w3.org/2000/svg";
  const edges = [];
  for (let i = 1; i < stars.length; i++) edges.push([i - 1, i]);
  if (stars.length > 2) edges.push([Math.min(stars.length, 6) - 1, 0]);
  const lineEls = edges.map(([a, b], i) => {
    const l = document.createElementNS(svgNS, "line");
    l.setAttribute("x1", slots[a][0]); l.setAttribute("y1", slots[a][1]);
    l.setAttribute("x2", slots[b][0]); l.setAttribute("y2", slots[b][1]);
    l.setAttribute("pathLength", "1");
    l.style.setProperty("--i", i);
    $("lines").appendChild(l);
    return l;
  });

  const starEls = stars.map((info, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "star";
    b.style.left = slots[i][0] + "%";
    b.style.top = slots[i][1] + "%";
    b.style.setProperty("--i", i);
    b.innerHTML = '<i aria-hidden="true"></i><span></span>';
    b.querySelector("span").textContent = info.label;
    b.addEventListener("click", () => selectStar(i, true));
    $("map").appendChild(b);
    return b;
  });

  function nextBirthday(from) {
    const today = new Date(from.getFullYear(), from.getMonth(), from.getDate());
    const isToday = from.getMonth() === S.birthday.month - 1 && from.getDate() === S.birthday.day;
    let target = new Date(from.getFullYear(), S.birthday.month - 1, S.birthday.day);
    if (target <= today) target = new Date(from.getFullYear() + 1, S.birthday.month - 1, S.birthday.day);
    const previous = new Date(target.getFullYear() - 1, S.birthday.month - 1, S.birthday.day);
    return { target, previous, isToday };
  }

  function birthdayView(box) {
    box.innerHTML = `
      <div class="orbit">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle class="path" cx="60" cy="60" r="52"/>
          <circle class="done" cx="60" cy="60" r="52" pathLength="1" transform="rotate(-90 60 60)"/>
          <circle class="planet" r="4.5"/>
        </svg>
        <div><b data-days>0</b><span data-unit>days to go</span></div>
      </div>
      <p class="clock" data-clock></p>
      <p class="small">The ring is my year. When the dot reaches the top, it's my birthday.</p>`;
    const days = box.querySelector("[data-days]"), unit = box.querySelector("[data-unit]");
    const clock = box.querySelector("[data-clock]"), done = box.querySelector(".done"), planet = box.querySelector(".planet");
    let celebrated = false;
    function tick() {
      const now = new Date();
      const { target, previous, isToday } = nextBirthday(now);
      let part;
      if (isToday) {
        days.textContent = "Today"; unit.textContent = "happy birthday";
        clock.textContent = ""; part = 1;
        if (!celebrated) { celebrated = true; FX.pawRain(60); }
      } else {
        const left = Math.max(0, target - now);
        const d = Math.floor(left / 864e5), h = Math.floor(left / 36e5) % 24;
        const m = Math.floor(left / 6e4) % 60, s = Math.floor(left / 1e3) % 60;
        const two = (n) => String(n).padStart(2, "0");
        days.textContent = d; unit.textContent = d === 1 ? "day to go" : "days to go";
        clock.textContent = `${two(h)}h ${two(m)}m ${two(s)}s`;
        part = (now - previous) / (target - previous);
      }
      done.style.strokeDasharray = `${part} 1`;
      const a = part * Math.PI * 2 - Math.PI / 2;
      planet.setAttribute("cx", 60 + Math.cos(a) * 52);
      planet.setAttribute("cy", 60 + Math.sin(a) * 52);
    }
    tick();
    countdown = setInterval(tick, 1000);
  }

  function selectStar(i, byUser) {
    const info = stars[i];
    current = i;
    visited.add(i);
    starEls.forEach((el, k) => {
      el.classList.toggle("on", k === i);
      el.classList.toggle("seen", visited.has(k));
      el.setAttribute("aria-pressed", k === i);
    });
    lineEls.forEach((l, k) => l.classList.toggle("lit", visited.has(edges[k][0]) && visited.has(edges[k][1])));
    $("starCount").textContent = `${visited.size} / ${stars.length}`;

    clearInterval(countdown);
    if (pawsBig) { dotArts.splice(dotArts.indexOf(pawsBig), 1); pawsBig = null; }
    const extra = $("readExtra");
    extra.textContent = "";
    $("readTitle").textContent = info.title;
    $("readText").textContent = info.text || "";
    $("readText").hidden = !info.text;

    if (info.type === "birthday") birthdayView(extra);
    else if (info.type === "paws") {
      const c = document.createElement("canvas");
      c.className = "dots big";
      c.dataset.cursor = "pet";
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", "Two paw prints drawn in braille dots");
      extra.appendChild(c);
      pawsBig = createDotArt(c);
    } else if (info.type === "discord") {
      extra.innerHTML = `
        <a class="open" target="_blank" rel="noopener noreferrer" data-cursor="go"><span>Open my Discord</span>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg></a>
        <div class="pair"><a class="ghost">Open in the app</a><button type="button" class="ghost" data-copy="username">Copy username</button></div>`;
      extra.querySelector(".open").href = profileUrl;
      extra.querySelector("a.ghost").href = appUrl;
    }

    const reading = $("reading");
    reading.classList.remove("in"); void reading.offsetWidth; reading.classList.add("in");

    if (byUser) {
      const r = starEls[i].querySelector("i").getBoundingClientRect();
      FX.burst(r.left + r.width / 2, r.top + r.height / 2, 22, "#eef5a8", 0.9);
      Sound.find(i);
    }
    if (!completed && visited.size === stars.length) {
      completed = true;
      $("map").classList.add("complete");
      setTimeout(() => { Sound.finale(); FX.toast("The whole constellation is lit.", 3200); }, 350);
    }
  }
  $("nextStar").addEventListener("click", () => selectStar((current + 1) % stars.length, true));

  /* ---------- pages change with a blink ---------- */
  const lids = $("lids");
  let view = "home", busy = false, aboutOpened = false;

  function showView(name) {
    view = name;
    $("home").hidden = name !== "home";
    $("about").hidden = name !== "about";
    body.dataset.view = name;
    document.querySelectorAll("nav [data-go]").forEach((b) => {
      if (b.dataset.go === name) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    if (name === "home") { living.start(); bio.assemble(); }
    else {
      living.stop();
      if (!aboutOpened) { aboutOpened = true; selectStar(0, false); }
      else selectStar(current, false);
    }
    scrollTo(0, 0);
    try { history.replaceState(null, "", "#" + name); } catch (e) {}
  }

  async function blinkTo(name) {
    if (busy || name === view || body.classList.contains("in-intro")) return;
    busy = true;
    Sound.blink();
    lids.className = "closed";
    await wait(240);
    showView(name);
    await wait(110);
    lids.className = "";
    await wait(300);
    busy = false;
  }
  document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => blinkTo(b.dataset.go)));
  addEventListener("hashchange", () => {
    const name = location.hash === "#about" ? "about" : "home";
    blinkTo(name);
  });

  /* ---------- sound switch ---------- */
  function paintSound() {
    $("soundBtn").setAttribute("aria-pressed", String(!Sound.muted));
    $("soundText").textContent = Sound.muted ? "Sound off" : "Sound on";
  }
  $("soundBtn").addEventListener("click", () => {
    Sound.setMuted(!Sound.muted);
    if (!Sound.muted) { Sound.ambient(); Sound.copy(); }
    paintSound();
  });
  paintSound();
  // browsers allow sound only after a first touch
  addEventListener("pointerdown", () => {
    if (!body.classList.contains("in-intro") && !Sound.muted && Sound.ready()) Sound.ambient();
  });

  /* ---------- one loop for the small moving things ---------- */
  let last = 0;
  (function loop(ms) {
    requestAnimationFrame(loop);
    const t = (ms || 0) / 1000, dt = Math.min(0.033, t - last || 0.016);
    last = t;
    if (body.classList.contains("in-intro")) return;
    if (view === "home") { lightSecrets(dt); leanCard(); }
    for (const art of dotArts) art.draw(dt, t);
  })();

  /* ---------- entrance ---------- */
  let intro = null;
  const firstView = location.hash === "#about" ? "about" : "home";

  function startIntro() {
    body.classList.add("in-intro");
    body.classList.remove("entered");
    sky.stop();
    living.stop();
    scrollTo(0, 0);
    lids.className = "";
    intro = createIntro({ onDone: (info) => enter(info) });
  }

  let target = firstView;
  async function enter() {
    busy = true;
    lids.className = "still closed";          // eyes shut on the dark side
    await wait(60);
    intro.destroy();
    intro = null;
    body.classList.remove("in-intro");
    showView(target);
    target = "home";
    sky.start();
    Sound.ambient();
    await wait(260);
    lids.className = "slow";                  // they open slowly...
    await wait(560);
    lids.className = "closed";                // ...blink once...
    await wait(190);
    lids.className = "";                      // ...and you're in
    body.classList.add("entered");
    bio.assemble();
    await wait(320);
    busy = false;
  }

  $("replayBtn").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    Sound.blink();
    lids.className = "closed";
    await wait(260);
    startIntro();
    busy = false;
  });

  startIntro();
})();
