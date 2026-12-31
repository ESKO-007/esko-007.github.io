// Moving pictures (agents and Maša), music and holiday themes. Films pause off screen, behind a dialog and in a hidden tab.
const calm = () => 'calm' in document.documentElement.dataset; // set in the page head and by the Animations button
const busy = (node = document.body) => document.hidden || !!document.fullscreenElement || document.querySelector('dialog[open]') !== node.closest('dialog');

// Each film starts and ends in the same pose, so any can follow any. The first one is the idle loop.
const FILMS = {
  ct: ['ct-idle', 'ct-lookat', 'ct-flip', 'ct-backflip'],
  t: ['t-idle', 't-flip', 't-fancy', 't-wipe'],
  masa: ['masa-idle', 'masa-sit', 'masa-splits', 'masa-flop', 'masa-dance'],
  c4: ['c4-turn'], // a lone film is one full turn: it loops, and the visitor can drag it round
};
// Agents have no background: the top half of the film is colour, the bottom half is its transparency.
const VERT = 'attribute vec2 a; varying vec2 v; void main(){ v = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0, 1); }';
const FRAG = `precision mediump float; varying vec2 v; uniform sampler2D now, old; uniform float mixed, split;
vec4 film(sampler2D s){ return split > .5 ? vec4(texture2D(s, vec2(v.x, v.y * .5)).rgb, texture2D(s, vec2(v.x, .5 + v.y * .5)).r) : vec4(texture2D(s, v).rgb, 1.); }
void main(){ gl_FragColor = mix(film(old), film(now), mixed); }`;

const afterLoad = (work, ms) => { const wait = () => setTimeout(work, ms); if (document.readyState === 'complete') wait(); else addEventListener('load', wait, { once: true }); };

function play(img, kind) {
  const split = kind !== 'masa', names = FILMS[kind], films = {}, turn = names.length === 1;
  const canvas = document.createElement('canvas');
  canvas.width = img.getAttribute('width'); canvas.height = img.getAttribute('height'); // the film's own size, not the size on screen
  const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false });
  if (!gl) return; // the still picture stays
  const prog = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(prog, s); }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const tex = [0, 1].map(i => {
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR);
    return t;
  });
  const U = n => gl.getUniformLocation(prog, n), uMix = U('mixed');
  gl.uniform1i(U('now'), 0); gl.uniform1i(U('old'), 1); gl.uniform1f(U('split'), split ? 1 : 0);
  const upload = (unit, v) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, v); };

  let now, seen = false, cutAt = 0, shown = false, last = 0, held = turn && calm();
  const still = () => !turn && calm();
  const film = name => {
    if (films[name]) return films[name];
    const v = document.createElement('video');
    Object.assign(v, { muted: true, playsInline: true, preload: 'auto', loop: turn });
    const src = `film/${name}.mp4`;
    // Jumping inside a film needs a server that sends parts of files, and not all do. A film that turns by hand is held whole.
    if (turn) fetch(src).then(r => r.blob()).then(b => { v.src = URL.createObjectURL(b); run(); }, () => {});
    else v.src = src;
    v.onended = () => { if (v !== now) return; if (name === names[0] && film(coming).readyState >= 3) act(); else cut(names[0]); };
    v.onerror = () => { if (v === now && name !== names[0]) cut(names[0]); };
    if (turn) v.defaultPlaybackRate = v.playbackRate = .6;
    if (turn) v.onloadeddata = v.onseeked = () => { if (held) { draw(v); seek(); } };
    return films[name] = v;
  };
  const pick = () => { const rest = names.slice(1).filter(n => n !== last); last = rest[Math.random() * rest.length | 0]; return last; };
  let coming = turn ? '' : pick();
  const idle = () => !now || now === films[names[0]];
  // Moves on only when the next film can really play; until then the idle one goes on, so the figure never freezes.
  function act() {
    const v = film(coming);
    if (!idle() || still()) return;
    if (v.readyState < 3) return v.addEventListener('canplay', act, { once: true });
    const name = coming; coming = pick(); cut(name);
  }
  const draw = v => {
    if (v !== now || v.readyState < 2 || still()) return;
    upload(0, v);
    gl.uniform1f(uMix, Math.min(1, (performance.now() - cutAt) / 220));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    if (!shown) { shown = true; if (!turn && seen) setTimeout(() => film(coming), 3000); watch.unobserve(img); img.replaceWith(canvas); watch.observe(canvas); }
  };
  const tick = v => {
    draw(v);
    if (v === now && !v.paused) next(v);
  };
  // One request at a time: a paused film keeps its old one, and a second would draw every frame twice from then on.
  const next = v => {
    if (v.asked) return;
    v.asked = true;
    const go = () => { v.asked = false; tick(v); };
    v.requestVideoFrameCallback ? v.requestVideoFrameCallback(go) : requestAnimationFrame(go);
  };
  const run = () => {
    if (!now) return;
    if (seen && !held && !still() && !busy(canvas.isConnected ? canvas : img)) { if (now.paused && !now.ended) now.play().then(() => next(now), () => {}); }
    else now.pause();
  };
  function cut(name) {
    const v = film(name);
    if (v === now) { v.currentTime = 0; return run(); }
    if (now) { if (now.readyState >= 2) upload(1, now); now.pause(); }
    v.currentTime = 0; now = v; cutAt = shown ? performance.now() : -1e4;
    run();
    if (shown && name === names[0]) film(coming); // fetch the next one early
  }
  canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', img.alt);
  canvas.addEventListener('webglcontextlost', () => { now?.pause(); canvas.replaceWith(img); });
  // Turning by hand: one width of the picture is a full turn. Seeks go one at a time, always to the newest spot.
  let goal = 0, asked = 0, zoom = 1;
  function seek() { if (!now.seeking && asked !== goal) now.currentTime = asked = goal; }
  function turnBy(part) {
    if (!now?.duration) return;
    if (!held) { held = true; now.pause(); goal = now.currentTime; }
    goal = (goal + part * now.duration + now.duration) % now.duration;
    seek();
  }
  if (turn) {
    canvas.tabIndex = 0;
    canvas.style.cssText = 'cursor:grab; touch-action:none; padding-bottom:46px'; // clear of the hint
    canvas.onpointerdown = e => canvas.setPointerCapture(e.pointerId);
    canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) turnBy(e.movementX / canvas.clientWidth); };
    canvas.onkeydown = e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d) turnBy(d / 48); };
    canvas.addEventListener('wheel', e => {
      e.preventDefault();
      if (zoom < 1.01) canvas.style.transformOrigin = `${e.offsetX}px ${e.offsetY}px`; // zoom in on what the mouse points at
      zoom = Math.min(3, Math.max(1, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); canvas.style.transform = `scale(${zoom})`;
    }, { passive: false });
  } else (img.closest('button') || canvas).addEventListener('click', act);
  const start = () => { if (seen && !now && !still()) cut(names[0]); run(); };
  const watch = new IntersectionObserver(es => { seen = es.at(-1).isIntersecting; start(); });
  watch.observe(img);
  // The first frame of a figure further down is made ready while the page stands still: starting its film during the slide made the slide jerk.
  // With animations off, all films wait like that, drawn once out of sight, so turning them on does not make the page stutter.
  const ready = () => {
    if (!now) cut(names[0]);
    const v = now, first = () => { if (still()) { upload(0, v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); film(coming); } else draw(v); };
    if (v.readyState >= 2) first(); else v.addEventListener('loadeddata', first, { once: true });
  };
  if (!turn && img.dataset.film) afterLoad(ready, { ct: 300, t: 700, masa: 1500 }[kind]);
  document.addEventListener('visibilitychange', run);
  document.addEventListener('dialogtoggled', run);
  document.addEventListener('motionswitched', () => {
    if (turn) { held = calm(); goal = now?.currentTime || 0; return run(); }
    if (!still()) return start();
    if (!shown) return now?.pause();
    shown = false; watch.unobserve(canvas); canvas.replaceWith(img); watch.observe(img);
    cut(names[0]); // back to the start of the idle film, so it goes on from a calm pose
  });
}
// Runs now, or when the visitor first turns the animations on.
const whenMoving = start => { if (!calm()) start(); else document.addEventListener('motionswitched', start, { once: true }); };
for (const img of document.querySelectorAll('[data-film]')) play(img, img.dataset.film);
afterLoad(() => song.preload = 'auto', 2500);

// Music only plays once the visitor turns it on. The button always says what the song is really doing.
const song = new Audio(), musicButton = document.querySelector('#music');
const LOUD = .17;
Object.assign(song, { loop: true, volume: LOUD, preload: 'none' });
const showMusic = () => { musicButton.setAttribute('aria-pressed', !song.paused); musicButton.querySelector('b').textContent = song.paused ? 'off' : 'on'; };
song.onplay = song.onpause = showMusic;
let hushed = false, fading; // hushed: the visitor wants music, a clip is only talking over it
function fade(to, ms) {
  clearInterval(fading);
  const from = song.volume, t0 = performance.now();
  fading = setInterval(() => {
    const p = Math.min(1, (performance.now() - t0) / ms);
    song.volume = from + (to - from) * p;
    if (p === 1) { clearInterval(fading); if (!to) song.pause(); }
  }, 30);
}
musicButton.onclick = () => { hushed = false; clearInterval(fading); song.volume = LOUD; if (song.paused) song.play().catch(showMusic); else song.pause(); };
showMusic();
document.addEventListener('clipplays', () => { if (!song.paused) { hushed = true; fade(0, 700); } });
document.addEventListener('clipsleft', () => { if (hushed) { hushed = false; song.play().catch(showMusic); fade(LOUD, 1500); } });

// --- Holidays, by the visitor's own date. Preview any of them with ?theme= and a name from THEMES.
function easter(y) { // Gregorian computus
  const a = y % 19, b = y / 100 | 0, c = y % 100, h = (19 * a + b - (b >> 2) - ((b - ((b + 8) / 25 | 0) + 1) / 3 | 0) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * (c >> 2) - h - c % 4) % 7, m = (a + 11 * h + 22 * l) / 451 | 0, n = h + l - 7 * m + 114;
  return new Date(y, (n / 31 | 0) - 1, n % 31 + 1);
}
function holiday(d) {
  const md = (d.getMonth() + 1) * 100 + d.getDate(), toEaster = Math.round((easter(d.getFullYear()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  const moon = (calendar, ...spans) => { // holidays that follow a lunar calendar; spans are [month, first day, last day]
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-u-ca-' + calendar, { month: 'numeric', day: 'numeric' }).formatToParts(d).map(x => [x.type, x.value]));
    return spans.some(([m, from, to]) => p.month === String(m) && +p.day >= from && +p.day <= to);
  };
  if (md === 1231 || md === 101) return 'newyear';
  if (md >= 1201 || md <= 107) return 'christmas';
  if (md >= 210 && md <= 215) return 'valentine';
  if (md >= 316 && md <= 317) return 'patrick';
  if (moon('chinese', [12, 29, 30], [1, 1, 7])) return 'lunar';
  if (DIWALI[d.getFullYear()] === md) return 'diwali';
  if (toEaster >= -1 && toEaster <= 10) return 'easter';
  if (md >= 1018 && md <= 1102) return 'halloween';
}
const DIWALI = { 2027: 1029, 2028: 1017, 2029: 1105, 2030: 1026, 2031: 1114 }; // shortcut: a table to 2031, add years by then
const STAR = '<path d="M0-2l2 4.500 5 .5-3.700 3.300 1 4.900L0 8.700l-4.300 2.500 1-4.900L-7 3l5-.5z"/>';
const BULB = '<path d="M-2-2h4v3h-4z" fill="#24402c"/><path d="M-2 1h4C5 5 2 10 0 11-2 10-5 5-2 1z"/>';
const THEMES = {
  newyear: { count: 90, badge: '🥂', sprites: ['✨', '', '', '🎉', '', '', '🎊', '', ''], song: 'christmas', wire: '#8a6d1f', colors: ['#ffd23f', '#fff3c4', '#9fd8ff'], shape: STAR },
  lunar: { count: 44, badge: '🏮', sprites: ['🏮', '🧧', '🌸'], wire: '#a8801f', colors: ['#ff3b30', '#ff3b30', '#ffc93c'], shape: '<path d="M-2.500-1h5v12h-5z" fill="#e0a92e"/><ellipse cy="5" rx="6" ry="4.800"/>' },
  patrick: { count: 44, badge: '🍀', sprites: ['☘️', '🍀'], wire: '#1d6b33', colors: ['#3fd16b', '#7be495'], shape: '<path d="M-.8 4h1.600v7h-1.600z"/><circle cx="-3.200" cy="5" r="3.200"/><circle cx="3.200" cy="5" r="3.200"/><circle cy="1" r="3.200"/>' },
  diwali: { count: 44, badge: '🪔', sprites: ['🪔', '✨'], wire: '#8f3f73', colors: ['#ffb02e', '#ff6f91', '#ffd86b'], shape: '<path d="M-6 0h12C5 4 3 5 0 5S-5 4-6 0z" fill="#b0562a"/><path d="M0 4c4 3 2 7 0 8-2-1-4-5 0-8z"/>' },
  christmas: { count: 90, badge: '🎅', wire: '#1f7a3d', colors: ['#ff4b3e', '#ffd23f', '#3fd16b', '#4aa8ff'], shape: BULB },
  valentine: { count: 44, badge: '💘', wire: '#a3164a', colors: ['#ff3b6b', '#ff9dbb'], shape: '<path d="M0 10C-9 4-6-2-2.500-1.500-1-1.300 0 .5 0 .5S1-1.300 2.500-1.500C6-2 9 4 0 10z"/>', sprites: ['❤️', '💗'] },
  easter: { count: 44, badge: '🐣', wire: '#5da545', colors: ['#ffc2dc', '#fff0a3', '#b5e8ff', '#d9c2ff'], shape: '<ellipse cy="4" rx="4.500" ry="6"/><path d="M-4 3l2 2 2-2 2 2 2-2" fill="none" stroke="#fff" stroke-width="1.300"/>', sprites: ['🥚', '🌸', '🌷'] },
  halloween: { count: 44, badge: '🎃', wire: '#4b2a68', colors: ['#ff8a1f', '#ff8a1f', '#a866ff'], shape: '<path d="M-.8-1.500h1.600v2.500h-1.600z" fill="#5a8a2a"/><ellipse cy="5" rx="6" ry="4.800"/><ellipse cy="5" rx="2.500" ry="4.800" fill="none" stroke="#0005"/>', sprites: ['🎃', '🦇', '👻'] },
};
// A garland around the avatar. Two lit layers blink in turn; each fades as a whole, which costs next to nothing.
function garland({ wire, colors, shape }) {
  const spots = Array.from({ length: 20 }, (_, i) => { // five to a side of a 124 px square, clockwise, pointing outwards
    const side = i / 5 | 0, d = (i % 5 + .5) * 24.8;
    return { turn: side * 90, at: [[d, 0], [124, d], [124 - d, 124], [0, 124 - d]][side], color: colors[i % colors.length] };
  });
  const draw = (cls, body) => `<svg class="frame ${cls}" viewBox="0 0 124 124" aria-hidden="true">${body}</svg>`;
  const box = (at, width, color, more = '') => `<rect x="${at}" y="${at}" width="${124 - 2 * at}" height="${124 - 2 * at}" rx="4" fill="none" stroke="${color}" stroke-width="${width}" ${more}/>`;
  const edge = box(1, 6, '#0b1016') + box(1, 4, wire) + box(0, 1, '#fff', 'opacity=".35"'); // dark rim, coloured band, thin highlight
  const glow = colors.map((c, i) => `<radialGradient id="glow${i}"><stop stop-color="${c}" stop-opacity=".75"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>`).join('');
  const put = s => `<g fill="${s.color}" transform="translate(${s.at}) rotate(${s.turn + 180})">`;
  const lit = odd => spots.filter((_, i) => i % 2 === odd).map(s => `${put(s)}<circle cy="5" r="13" fill="url(#glow${colors.indexOf(s.color)})"/>${shape}</g>`).join('');
  document.querySelector('.ava').insertAdjacentHTML('beforeend', draw('', `<defs>${glow}</defs>` + edge + spots.map(s => `${put(s)}${shape}</g>`).join('')) + draw('lit', lit(0)) + draw('lit late', lit(1)));
}
const theme = new URLSearchParams(location.search).get('theme') || holiday(new Date());
// Themes with a song of their own play it, the others play the default; only that one is fetched. All are matched to the same loudness.
const T = Object.hasOwn(THEMES, theme) && THEMES[theme];
const credit = T && document.querySelector(`#songs [data-song=${T.song || theme}]`) || document.querySelector('#songs [data-song=default]');
song.src = `audio/${credit.dataset.song}.m4a`;
musicButton.title = credit.textContent;
if (T) {
  document.documentElement.dataset.theme = theme;
  document.querySelector('#badge').textContent = T.badge;
  garland(T);
  (calm() ? afterLoad : work => work())(() => {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.className = 'fall'; c.setAttribute('aria-hidden', 'true');
    document.body.append(c);
    const fit = () => { c.width = innerWidth; c.height = innerHeight; };
    fit(); addEventListener('resize', fit);
    const sprites = (T.sprites || []).map(e => { if (!e) return; const s = document.createElement('canvas'); s.width = s.height = 40; const x = s.getContext('2d'); x.font = '28px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, 20, 22); return s; });
    const count = Math.round(T.count * Math.min(1, innerWidth / 1200 + .25));
    const bits = Array.from({ length: count }, (_, i) => ({ x: Math.random(), y: Math.random(), z: .35 + Math.random() * .65, p: Math.random() * 7, a: Math.random() - .5, s: sprites[i % (sprites.length || 1)] }));
    let last = 0, raf = 0;
    const tick = ms => {
      raf = 0;
      if (calm()) return g.clearRect(0, 0, c.width, c.height);
      if (busy()) return;
      raf = requestAnimationFrame(tick);
      if (ms - last < 9.5) return; // every frame up to 100 Hz, every second or third above
      const dt = Math.min(.05, (ms - last) / 1000); last = ms;
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = '#fff';
      for (const b of bits) {
        b.y += dt * (b.s ? .065 : .075) * b.z; b.p += dt;
        if (b.y > 1.05) { b.y = -.05; b.x = Math.random(); }
        const x = b.x * c.width + Math.sin(b.p) * 22 * b.z, y = b.y * c.height;
        g.globalAlpha = b.z * (b.s ? .7 : .8);
        if (b.s) { const r = 34 * b.z; g.setTransform(Math.cos(b.a), Math.sin(b.a), -Math.sin(b.a), Math.cos(b.a), x, y); g.drawImage(b.s, -r / 2, -r / 2, r, r); g.resetTransform(); }
        else { g.beginPath(); g.arc(x, y, 3.2 * b.z, 0, 7); g.fill(); }
      }
    };
    const wake = () => { if (!raf) raf = requestAnimationFrame(tick); };
    wake();
    document.addEventListener('visibilitychange', wake);
    document.addEventListener('dialogtoggled', wake);
    document.addEventListener('motionswitched', wake);
  });
}
