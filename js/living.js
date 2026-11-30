/* The living portrait: your picture with depth, moving hair, eyes that follow the
   pointer, and a lantern that shows the details hidden in the dark. (WebGL) */
window.createLiving = function createLiving(canvas, still) {
  const { reduced, pointer } = FX;
  const nothing = { start() {}, stop() {} };

  function useStill() {
    canvas.hidden = true;
    still.src = ART.portrait;
    still.hidden = false;
    return nothing;
  }

  const gl = canvas.getContext("webgl", { antialias: false, alpha: false });
  if (!gl) return useStill();

  const vertex = `
    attribute vec2 p;
    varying vec2 v;
    void main() {
      v = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
      gl_Position = vec4(p, 0.0, 1.0);
    }`;

  const fragment = `
    precision mediump float;
    varying vec2 v;
    uniform sampler2D tex, dep;
    uniform vec2 look, light, gazeA, gazeB;
    uniform float time, power, wake, hotA, hotB;
    const vec2 SIZE = vec2(750.0, 747.0);

    float blob(vec2 a, vec2 b, float r) {
      vec2 d = (a - b) * SIZE;
      return exp(-dot(d, d) / (r * r));
    }

    void main() {
      vec2 uv = (v - 0.5) * (1.0 - 0.005 * sin(time * 0.85)) + 0.5;
      vec4 map = texture2D(dep, uv);
      uv -= look * (map.r - 0.42) * vec2(0.028, 0.022);
      uv.x += sin(time * 1.25 + uv.y * 11.0) * 0.0045 * map.g;
      uv.y += cos(time * 0.95 + uv.x * 9.0) * 0.0028 * map.g;

      /* the irises slide toward the light */
      vec2 irisA = vec2(343.0, 321.0) / SIZE, irisB = vec2(478.0, 467.0) / SIZE;
      vec2 st = uv - gazeA / SIZE * blob(uv, irisA, 15.0) - gazeB / SIZE * blob(uv, irisB, 14.0);

      vec3 col = texture2D(tex, st).rgb;

      vec2 d = (v - light) * SIZE;
      float lamp = exp(-dot(d, d) / (165.0 * 165.0)) * power;
      col = pow(max(col, vec3(0.0)), vec3(1.0 - 0.34 * lamp)) * (1.0 + 0.42 * lamp);

      /* embers in the eyes */
      vec2 glA = vec2(351.0, 334.0) / SIZE + gazeA / SIZE;
      vec2 glB = vec2(487.0, 475.0) / SIZE + gazeB / SIZE;
      float beat = 0.82 + 0.18 * sin(time * 2.1);
      vec3 fire = vec3(1.0, 0.38, 0.13);
      col += fire * (blob(uv, glA, 4.5) * 0.9 + blob(uv, glA, 17.0) * 0.16) * hotA * beat;
      col += fire * (blob(uv, glB, 6.0) * 0.8 + blob(uv, glB, 24.0) * 0.20) * hotB * beat;

      gl_FragColor = vec4(col * wake, 1.0);
    }`;

  function compile(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  let program;
  try {
    program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("link");
  } catch (err) {
    return useStill();
  }
  gl.useProgram(program);

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const attr = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(attr);
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);

  const u = {};
  ["tex", "dep", "look", "light", "gazeA", "gazeB", "time", "power", "wake", "hotA", "hotB"]
    .forEach((name) => { u[name] = gl.getUniformLocation(program, name); });
  gl.uniform1i(u.tex, 0);
  gl.uniform1i(u.dep, 1);

  let loaded = 0;
  function texture(unit, src) {
    const img = new Image();
    img.onload = () => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
        loaded++;
      } catch (err) { useStill(); }
    };
    img.src = src;
  }
  texture(0, ART.portrait);
  texture(1, ART.depth);

  let raf = 0, started = 0, last = 0;
  const now = { lx: 0, ly: 0, x: 0.55, y: 0.55, ax: 0, ay: 0, bx: 0, by: 0 };

  function gaze(tx, ty, px, py, max) {
    const dx = tx - px, dy = ty - py, d = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, d / 260) * max;
    return [(dx / d) * k, (dy / d) * k];
  }

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    if (loaded < 2) return;
    if (!started) started = ms;
    const t = ms / 1000, dt = Math.min(0.05, t - last || 0.016);
    last = t;

    const rect = canvas.getBoundingClientRect();
    if (!rect.width || rect.bottom < 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.min(1125, Math.round(rect.width * dpr)), h = Math.round(w * 747 / 750);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }

    // with no mouse yet (or on phones) the light wanders by itself
    let tx = 0.54 + Math.sin(t * 0.41) * 0.2, ty = 0.55 + Math.sin(t * 0.63) * 0.14;
    if (pointer.seen && pointer.type === "mouse") {
      tx = (pointer.x - rect.left) / rect.width;
      ty = (pointer.y - rect.top) / rect.height;
    }
    const ease = 1 - Math.pow(0.002, dt);
    now.x += (tx - now.x) * ease;
    now.y += (ty - now.y) * ease;
    const clamp = (n) => Math.max(-1, Math.min(1, n));
    now.lx += ((reduced ? 0 : clamp((now.x - 0.52) * 1.7)) - now.lx) * ease * 0.7;
    now.ly += ((reduced ? 0 : clamp((now.y - 0.52) * 1.7)) - now.ly) * ease * 0.7;

    const px = now.x * 750, py = now.y * 747;
    const a = gaze(px, py, 343, 321, 4.6), b = gaze(px, py, 478, 467, 4.2);
    const near = (x, y) => Math.exp(-((px - x) ** 2 + (py - y) ** 2) / (120 * 120));

    gl.uniform1f(u.time, t);
    gl.uniform2f(u.look, now.lx, now.ly);
    gl.uniform2f(u.light, now.x, now.y);
    gl.uniform2f(u.gazeA, a[0], a[1]);
    gl.uniform2f(u.gazeB, b[0], b[1]);
    gl.uniform1f(u.power, 1);
    gl.uniform1f(u.wake, Math.min(1, (ms - started) / 1600));
    gl.uniform1f(u.hotA, 0.16 + near(343, 321) * 0.75);
    gl.uniform1f(u.hotB, 0.45 + near(478, 467) * 0.7);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); cancelAnimationFrame(raf); useStill(); });

  return {
    start() { if (!raf) { started = 0; raf = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(raf); raf = 0; }
  };
};
