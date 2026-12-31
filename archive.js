const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)],
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;"),
  clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  pi = Math.PI,
  sin = Math.sin;
const paths = {
  studio: "M2 10v4M6 6v12M10 2v20M14 7v10M18 4v16M22 9v6",
  mic: "M8 6a4 4 0 1 1 8 0v6a4 4 0 1 1-8 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6",
  save: "M6 3h12a1 1 0 0 1 1 1v17l-7-5-7 5V4a1 1 0 0 1 1-1z",
  list: "M4 6h16M4 12h16M4 18h16",
  key: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M6 9h.1M10 9h.1M14 9h.1M18 9h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 15h8",
  settings: "M4 7h4m4 0h8M4 17h8m4 0h4M8 7a2 2 0 1 0 4 0 2 2 0 0 0-4 0M12 17a2 2 0 1 0 4 0 2 2 0 0 0-4 0",
  next: "M18 5v14h1V5zM5 5v14l10-7z",
  prev: "M5 5v14h1V5zM19 5v14L9 12z",
  play: "M6 4v16l13-8z",
  pause: "M6 5h3v14H6zM15 5h3v14h-3z",
  sequence: "M3 6h16m-3-3 3 3-3 3M3 12h10M3 18h16m-3-3 3 3-3 3",
  single: "M17 2l4 4-4 4M21 6H8a5 5 0 0 0-5 5M7 22l-4-4 4-4M3 18h13a5 5 0 0 0 5-5M10 11l2-2v6",
  shuffle: "M3 6h2c6 0 8 12 14 12h2m-4-4 4 4-4 4M3 18h2q3 0 5-4m4-5q2-3 5-3h2m-4-4 4 4-4 4",
  repeat: "M17 2l4 4-4 4M21 6H8a5 5 0 0 0-5 5M7 22l-4-4 4-4M3 18h13a5 5 0 0 0 5-5",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  fit: "M3 5v14M21 5v14M6 12h12M9 9l-3 3 3 3M15 9l3 3-3 3",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  up: "M5 11v9h14v-9M12 15V3m-4 4 4-4 4 4",
  vol: "M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12",
  silent: "M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5",
  full: "M8 4H4v4M16 4h4v4m0 8v4h-4M4 16v4h4",
  head: "M3 13v-1a9 9 0 0 1 18 0v1M3 13h4v7H5q-2 0-2-2zM21 13h-4v7h2q2 0 2-2z",
  ok: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0m-14 0 3 3 5-6",
  warn: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 7v6m0 3h.01",
  target: "M12 3a9 9 0 1 0 9 9M12 8a4 4 0 1 0 4 4M12 12l6-6m-1-1 4-3v4l-4 1z",
  note: "M9 17V5l11-2v12M9 17a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M20 15a3 2.5 0 1 1-6 0 3 2.5 0 1 1 6 0M9 9l11-2",
  close: "M6 6l12 12M18 6 6 18",
  cut: "M4 5h3v14H4m16-14h-3v14h3M10 12h4",
  expand: "M9 4H4v5M4 4l6 6M15 20h5v-5m0 5-6-6M15 4h5v5M4 15v5h5",
  piano: "M3 5h18v14H3zM9 5v14m6-14v14M8 5v8h2V5m4 0v8h2V5",
  flag: "M5 21V4m0 1c5-6 10 4 15-1v10c-5 5-10-5-15 1",
};
const ic = (k, filled = false) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" class="ic"><path d="${paths[k]}" style="fill:${filled || ["play", "pause", "next", "prev"].includes(k) ? "currentColor" : "none"}"/></svg>`;
const bt = (k, label, i = k, style = "ico", show = false) =>
  `<button class="${style}" data-act="${k}" title="${label}" aria-label="${label}">${ic(i)}${show ? "<span>" + label + "</span>" : ""}</button>`;
const pad = (n) => ("0" + n).slice(-2),
  tm = (t, f = 0) => {
    let n = Math.round(t * 100);
    return pad(Math.floor(n / 6000)) + ":" + pad(Math.floor(n / 100) % 60) + (f ? "." + pad(n % 100) : "");
  },
  sec = (t) => t.toFixed(2) + " 秒",
  pitch = (n) =>
    ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"][(n + 120) % 12] +
    (Math.floor(n / 12) - 1);
let timer;
function say(s) {
  clearTimeout(timer);
  $(".toast").textContent = s;
  $(".toast").hidden = false;
  timer = setTimeout(() => ($(".toast").hidden = true), 2500);
}

// An offline, procedural record sleeve for each take.
function sleeve(kind) {
  const c = document.createElement("canvas"),
    N = 840;
  c.width = c.height = N;
  let g = c.getContext("2d"),
    seed = 1751 + kind * 313;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  function grad(y, end, colors) {
    let f = g.createLinearGradient(0, y, 0, end);
    colors.forEach((a, i) => f.addColorStop(i / (colors.length - 1), a));
    return f;
  }
  function disc(x, y, r, fill) {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, pi * 2);
    g.fill();
  }
  function fill(f, x = 0, y = 0, w = N, h = N) {
    g.fillStyle = f;
    g.fillRect(x, y, w, h);
  }
  let bg = [
    ["#481c3c", "#be4041", "#ff8150", "#ffcf81"],
    ["#10143e", "#22418b", "#8196ff", "#e4b0ee"],
    ["#14353e", "#3f8c85", "#a9cfb1", "#ffe1a0"],
    ["#251934", "#87428d", "#db7d87", "#fcbfb7"],
  ][kind];
  fill(grad(0, 540, bg));
  let sx = kind === 1 ? 310 : 490,
    sy = kind === 1 ? 245 : 330;
  for (let i = 0; i < 850; i++) disc(rand() * N, rand() * 390, rand() * 1.4, "#ffffff60");
  let glow = g.createRadialGradient(sx, sy, 30, sx, sy, 365);
  glow.addColorStop(0, kind === 1 ? "#9497ff77" : "#ffb159a1");
  glow.addColorStop(1, "#ffcd9800");
  fill(glow);
  disc(
    sx,
    sy,
    kind === 1 ? 141 : 124,
    grad(sy - 122, sy + 110, kind === 1 ? ["#efeeff", "#9389fc"] : ["#fffdd1", "#ffdc8a"]),
  );
  if (kind === 1) disc(255, 202, 125, grad(55, 340, ["#20266b", "#5051a8"]));
  for (let i = 0; i < 130; i++) {
    let y = rand() * 442,
      w = 32 + rand() * 340;
    g.globalAlpha = rand() * 0.13;
    fill(i % 2 ? "#fff3aa" : "#542f49", rand() * 1030 - 200, y, w, 1 + rand() * 4);
  }
  g.globalAlpha = 1;
  let mountains = [
    ["#ec7751", "#bc4c42", "#853645", "#502338", "#2c1a2c", "#131322"],
    ["#847ac3", "#554885", "#443568", "#282952", "#181934", "#0d1129"],
    ["#87ac8f", "#578375", "#345f57", "#254d46", "#143036", "#0b2329"],
    ["#b66689", "#804475", "#61365e", "#4a3053", "#2d213e", "#140f23"],
  ][kind];
  for (let k = 0; k < 6; k++) {
    let y = 376 + k * 25,
      r = 0,
      a = rand() * 6;
    g.fillStyle = mountains[k];
    g.beginPath();
    g.moveTo(0, 560);
    for (let x = 0; x <= N; x++) {
      r = 0.96 * r + (rand() - 0.5) * 4.5;
      let yy =
        y +
        (sin(a + x / 98) * 52 + sin(x / 31 + a) * 14 + sin(x / 14 + a) * 6) * (0.92 - k * 0.08) +
        r * 0.76 -
        Math.abs(x - sx) * 0.18 +
        48;
      g.lineTo(x, yy);
      if (kind === 2 && k > 2 && rand() > 0.62) {
        g.lineTo(x + 1, yy - rand() * 40);
        g.lineTo(x + 2, yy);
      }
    }
    g.lineTo(N, 562);
    g.fill();
  }
  let water =
    kind === 0 ? ["#ff995e", "#a84041", "#421c38", "#15162a"] : [bg[2], mountains[3], mountains[5]];
  fill(grad(527, 840, water), 0, 527, 840, 313);
  for (let i = 0; i < 14900; i++) {
    let x = rand() * N,
      y = rand() ** 1.5 * 320,
      bright = Math.abs(x - sx) < rand() ** 2 * 135 + y * 0.18;
    g.globalAlpha = rand() * (0.88 - y / 560);
    fill(
      bright ? (kind === 1 ? "#bdceff" : "#ffeaa1") : i % 2 ? mountains[3] : mountains[5],
      x,
      527 + y,
      rand() * (y / 10 + 9),
      0.6 + rand() * 1.5,
    );
  }
  g.globalAlpha = 1;
  g.fillStyle = "#121421";
  g.beginPath();
  g.moveTo(323, 629);
  g.lineTo(403, 629);
  g.lineTo(391, 640);
  g.lineTo(336, 640);
  g.fill();
  fill("#131220", 359, 535, 2.8, 97);
  g.beginPath();
  g.moveTo(364, 542);
  g.lineTo(399, 624);
  g.lineTo(364, 620);
  g.fill();
  g.beginPath();
  g.moveTo(356, 557);
  g.lineTo(333, 623);
  g.lineTo(356, 620);
  g.fill();
  for (let j = 0; j < 80; j++) fill("#18142999", 333 + rand() * 40, 641 + rand() * 35, rand() * 27, 1.5);
  for (let j = 0; j < 6; j++) {
    let x = 140 + rand() * 210,
      y = 160 + rand() * 110,
      l = 5 + rand() * 11;
    g.beginPath();
    g.moveTo(x - l, y);
    g.quadraticCurveTo(x - 3, y, x, y + 5);
    g.quadraticCurveTo(x + 2, y, x + l, y - 2);
    g.lineWidth = 2;
    g.strokeStyle = "#25182a";
    g.stroke();
  }
  let im = g.getImageData(0, 0, N, N);
  for (let j = 0; j < im.data.length; j += 4) {
    let n = (rand() + rand() - 1) * 18;
    for (let k = 0; k < 3; k++) im.data[j + k] += n;
  }
  g.putImageData(im, 0, 0);
  return c.toDataURL("image/jpeg", 0.93);
}
const tunes = [
  [60, 62, 64, 67, 64, 62, 60],
  [62, 64, 67, 69, 67, 64, 62],
  [64, 67, 69, 67, 65, 67, 69],
  [67, 69, 72, 71, 69, 67, 72],
  [67, 69, 72, 74, 72, 69, 67],
  [67, 69, 71, 72, 74, 76, 74],
  [72, 71, 69, 67, 64, 67, 69],
  [67, 65, 64, 62, 64, 62, 60],
];
// Display generated scale degrees. No recordings or lyric files are bundled.
const solfege = tunes.map((row) => row.map((note) => "哆·来·咪发·嗦·啦·西"[note % 12]).join(""));
// Each built-in sleeve is costly to paint and encode. Keep it once, only
// after a visible page asks for that particular record.
const demoArt = [];
const tracks = [0, 1, 2].map((i) => ({
  name: ["暮色航线", "蓝色回声", "林间来信"][i],
  get art() { return demoArt[i] ??= sleeve(i); },
  lines: solfege,
  len: 40,
  bpm: 96,
  kind: i,
  shift: [0, -3, 2][i],
}));
// History contains route identifiers only. Audio, selections and favorites
// stay in this document and are never serialized, even in history.state.
const viewHashes = { home: "#archive", studio: "#studio", feedback: "#feedback", sing: "#sing", library: "#library" };
const readView = () => Object.keys(viewHashes).find(name => viewHashes[name] === location.hash);
function practiceOrigin() {
  const name = history.state?.singOrigin;
  return typeof name === "string" && name !== "sing" && Object.hasOwn(viewHashes, name) ? name : "home";
}
const marks = [];
let lastRemoved;
function sameMark(x, y) {
  return x.track === y.track && x.a === y.a && x.b === y.b;
}
function undoPrompt() {
  const { mark } = lastRemoved;
  return `<span>已移除 VT-${serial(tracks.indexOf(mark.track))} · ${tm(mark.a, 1)}–${tm(mark.b, 1)}</span>
    <button class="btn" data-act="undoMark">撤销</button>`;
}
function removeMark(i) {
  const [mark] = marks.splice(i, 1);
  lastRemoved = { mark, i };
  if (!modal().open) {
    clearTimeout(timer);
    const toast = $(".toast");
    toast.innerHTML = undoPrompt();
    toast.hidden = false;
    timer = setTimeout(() => (toast.hidden = true), 8000);
  }
}
function undoRemoval() {
  if (!lastRemoved) return;
  const { mark, i } = lastRemoved;
  if (!marks.some(m => sameMark(m, mark))) marks.splice(i, 0, mark);
  lastRemoved = null;
  if (modal().open) act("marks");
  else say("已恢复收藏");
  updateMarkCount();
  sync();
}
let index = 0,
  track = tracks[0],
  a = 15,
  b = 20,
  pos = 16.36,
  view = "pitch",
  page = readView() || "home",
  singOrigin = practiceOrigin(),
  zoom = 1,
  offset = 11.36,
  reference = true,
  loop = true,
  volume = 0.68,
  rate = 1,
  muted = false,
  worker,
  version = 0,
  ctx,
  source,
  gain,
  when,
  started,
  until,
  action,
  raf,
  playing = false,
  paused = false,
  geo,
  drag,
  report,
  listenFrom = 0,
  oldArt;
const hz = (n) => 440 * 2 ** ((n - 69) / 12),
  midi = (f) => 69 + 12 * Math.log2(f / 440),
  part = () => clamp(Math.floor((a + b) / 10), 0, 7);
const isDemo = () => !!track.lines;
function phrase(i) {
  return ["主歌 01", "主歌 02", "预副歌", "副歌 01", "副歌 02", "副歌 03", "过渡句", "尾句"][i];
}
const stageTitle = () =>
  isDemo() && Math.abs(b - a - 5) < 0.001 && Math.abs(a % 5) < 0.001 ? phrase(part()) : "自选片段";
function notesFor(t) {
  const edges = [0, 0.49, 1.07, 1.92, 2.38, 2.97, 3.48, 4.92],
    notes = [];
  t.lines.forEach((s, i) =>
    Array.from(s).forEach((char, j) =>
      notes.push({
        char,
        start: 5 * i + edges[j],
        end: 5 * i + edges[j + 1],
        n: tunes[i][j] + t.shift,
        i,
        j,
      }),
    ),
  );
  return notes;
}
function buildDemo(t) {
  if (t.x) return;
  t.x = new Float32Array(t.len * 16000);
  t.frames = demoFrames(t, t.x, 0, t.len);
  makeWave(t);
}

// The home preview needs only 100 Hz pitch samples for its own five
// seconds. Use the very same envelope and pitch function as full playback,
// without allocating or summing the waveform until someone needs audio.
function demoFrames(t, x, from, to) {
  const notes = t.notes ??= notesFor(t);
  const frames = Array.from({length: (to - from) * 100}, (_, k) =>
    ({ t:(from * 100 + k) / 100, f:0, db:-80 }));
  const step = x ? 1 : 160;
  let ph = 0;
  for (let [i, n] of notes.entries()) {
    if (n.start >= to || n.end <= from) continue;
    const begin = Math.ceil(Math.round(Math.max(from, n.start) * 16000) / step) * step;
    const end = Math.round(Math.min(to, n.end) * 16000);
    let last = notes[i - 1]?.n || n.n,
        next = notes[i + 1]?.n || n.n;
    for (let j = begin; j < end; j += step) {
      let u = j / 16000 - n.start,
        h = n.end - j / 16000,
        amt = n.j === 6 ? 0.21 : 0.085,
        note =
          n.n +
          (last - n.n) * 0.54 * Math.exp(-u * 23) +
          (next - n.n) * 0.22 * Math.exp(-h * 28) -
          0.65 * Math.exp(-u * 22) +
          0.15 * Math.sin(8 * u + i) +
          amt * sin(34 * u) * Math.min(1, u * 5) +
          0.035 * sin(85 * u + 0.5 * i) +
          0.015 * sin(268 * u) +
          0.026 * sin(126 * u);
      if (n.i === 3 && n.j === 6) note -= 1.15 * clamp((u - 0.83) / 0.52, 0, 1);
      let f = hz(note),
        env =
          Math.min(1, u / 0.045, h / 0.06) *
          (0.77 + 0.095 * sin(10 * u) + 0.035 * sin(24 * u) + 0.12 * sin(i * 35) - 0.09 * sin(0.75 * i)) *
          (0.8 + 0.2 * Math.sin((pi * u) / (u + h)));
      if (n.i === 4 && n.j === 6)
        env *=
          1 - 0.52 * Math.exp(-(((u - 0.46) / 0.09) ** 2)) - 0.51 * Math.exp(-(((u - 1.04) / 0.11) ** 2));
      if (j % 160 === 0)
        frames[j / 160 - from * 100] = { t: j / 16000, f: env > 0.14 ? f : 0, db: 20 * Math.log10(env * 0.2 + 0.00001) };
      if (!x) continue;
      ph += (2 * pi * f) / 16000;
      x[j] =
        env *
        (0.21 * sin(ph) +
          0.09 * sin(ph * 2) +
          0.035 * sin(ph * 3) +
          0.023 * sin(ph * 4) +
          0.006 * sin(ph * 5));
    }
  }
  return frames;
}
// Downsample peaks for the timeline, retaining the original samples for the Worker.
function makeWave(t) {
  t.wave = [];
  let hop = Math.ceil(t.x.length / 1800);
  for (let i = 0; i < t.x.length; i += hop) {
    let pk = 0;
    for (let j = i; j < Math.min(i + hop, t.x.length); j++) pk = Math.max(pk, Math.abs(t.x[j]));
    t.wave.push(pk);
  }
  let max = Math.max(...t.wave) || 1;
  t.wave = t.wave.map((y) => y / max);
}
const image = (t, size = "album") => `<img alt="" src="${t.art}" class="${size}">`;
const serial = (n = index) => String(n + 1).padStart(3, "0"),
  alias = (item = track) => ["DUSK ROUTE", "BLUE ECHO", "FOREST LETTER", "LOCAL TAKE"][item.kind];
function updateMarkCount() {
  renderMarks();
  if ($("#fav")) $("#fav").textContent = marks.length || "";
}
// Vertical steps share the first and last views with the horizontal deck.
const verticalPages = ["home", "studio", "feedback", "sing"];
function adjacentPage(step) {
  const i = verticalPages.indexOf(page);
  if (i !== -1) return verticalPages[i + step];
}
function verticalNav() {
  const i = verticalPages.indexOf(page);
  if (i === -1) return "";
  const labels = { home: "音轨档案", studio: "分析工作台", feedback: "反馈与跟练", sing: isDemo() ? "同步练唱" : "分段练唱" };
  const arrow = (step, action, name, end) => {
    const next = adjacentPage(step);
    const label = next ? name + "，" + labels[next] : end;
    return `<button data-act="${action}" title="${label}" aria-label="${label}"${next ? "" : " disabled"}>${ic("right")}</button>`;
  };
  return `<div class="page-route" role="group" aria-label="纵向翻页，当前为${labels[page]}">
    ${arrow(-1, "pageUp", "上一屏", "已是首屏")}
    <span class="num">${i + 1} / ${verticalPages.length}</span>
    <span>${page === "sing" ? "末屏" : labels[page]}</span>
    ${arrow(1, "pageDown", "下一屏", "已是末屏")}
  </div>`;
}
function head() {
  $("header").innerHTML =
    `<button data-act="cover" class="mast" title="返回练习首页"><strong>VoiceTrace<span>/</span>声迹</strong><small>唱片档案　·　Vocal Studio</small></button>${page === "sing" ? "" : verticalNav()}<nav><button data-act="${page === "studio" ? "home" : "studio"}">${page === "studio" ? "音轨档案" : "分析工作台"} <i>↗</i></button><button data-act="marks">收藏片段 <sup id="fav"></sup></button><button data-act="import">${ic("plus")}导入音频</button><a href="#classic" target="_blank" rel="noopener" title="在新标签页打开录音、工程、增强与训练">经典版</a><button data-act="settings" aria-label="设置">${ic("settings")}<span>设置</span></button></nav>`;
  if (page === "home" && location.hash !== "#cover") {
    const nav = $("header nav");
    const add = nav.querySelector("[data-act=import]");
    add.lastChild.textContent = "添加音轨";
    add.title = "添加后留在唱片档案";
    nav.insertAdjacentHTML("beforebegin", `<div class="discActions" role="group" aria-label="直接开始练习">
      <button id="startRecord">${ic("mic")}录清唱</button>
      <button id="startImport" title="导入后直接查看练习反馈">${ic("up")}导入练习</button>
      <button id="startDemo">${ic("head")}5 秒示范</button>
    </div>`);
    $(".discActions").onclick = event => {
      const button = event.target.closest("button");
      if (!button) return;
      event.stopPropagation();
      if (button.id === "startDemo") return startPitchLesson();
      if (button.id === "startRecord") startQuickRecording();
      else startImport(true);
    };
  }
  $('header nav a[href="#classic"]').onclick = pause;
  updateMarkCount();
}
function discInk(i) {
  const item = tracks[i];
  return `${image(item, "labelArt")}
 <svg class="discPrint" viewBox="0 0 450 450">
 <defs><path id="ring" d="M225 225m-205 0a205 205 0 1 1 410 0a205 205 0 1 1 -410 0"/></defs>
 <circle cx="225" cy="225" r="214" stroke="#fff8" fill="none" stroke-width=".75"/>
 <text fill="#fff" font-size="7.5" letter-spacing="2.2"><textPath href="#ring">VT-${serial(i)}　•　VOICETRACE AUDIO ARCHIVE　 / 　${alias(item)}　　+　　 16 KHZ　　/　　MONO　　　　　✳　　　　　　　　　　　　　V O C A L　　 L A B　　　/　　　S O U N D　　 S T U D I E S　　　✳　　　　　0 1　　　–　　　${serial(i)}</textPath></text>
 <g fill="#fffbea" text-anchor="middle"><text x="228" y="352" font-size="${item.kind === 2 ? 21 : 25}" font-weight="650" letter-spacing="6">${alias(item)}</text>
 <text x="226" y="376" font-size="9" letter-spacing="4">V T　/　${serial(i)}</text></g>
 </svg>`;
}
function discPalette(item) {
  const [tray, glow] = [
    ["#dfc9ae", "#99422769"], ["#bac8d5", "#524ca987"],
    ["#b7c8b9", "#31735c78"], ["#d8bdc2", "#863d6173"],
  ][item.kind];
  document.body.style.setProperty("--tray", tray);
  document.body.style.setProperty("--disc-glow", glow);
}
// Leave the player, selection, current title and spinning print element alone.
// A real selection first restores the outgoing sleeve for the swap animation.
function displaySleeve(i) {
  const box = $(".case");
  if (!box || +box.dataset.disc === i) return;
  const item = tracks[i], number = serial(i);
  box.dataset.disc = i;
  box.querySelector(".print").innerHTML = discInk(i);
  box.querySelector(".press b").textContent = "VT / " + number;
  box.querySelector(".press span").textContent = alias(item);
  box.querySelector(".binding b").textContent = "VT-" + number;
  $(".catalog strong").textContent = "VT–" + number;
  $(".catalog small").textContent = i === index ? "ARCHIVE　/　音轨编号" : "PREVIEW　/　预览";
  $(".catalog .skip span").textContent = pad(i + 1) + "　/　" + pad(tracks.length);
  discPalette(item);
}
function cabinet() {
  const next = (step) => tracks[(index + step) % tracks.length];
  return `<section class="cabinet">
 <div class="unit">
 <div class="shadow"></div>
 ${[2, 1].map((n) => `<button class="spine s${n}" data-track="${(index + n) % tracks.length}" title="切换到 ${esc(next(n).name)}"><b>VT — ${serial((index + n) % tracks.length)}</b><span>${esc(next(n).name)}</span></button>`).join("")}
 <div class="case" data-disc="${index}" title="拖动查看唱片，滚轮切换音轨">
 <div class="plate"></div><div class="tray"></div>
 <div class="disc"><div class="print">${discInk(index)}</div><div class="hub"></div></div>
 <div class="binding"><b>VT-${serial()}</b><span>VOICE TRACE　+　</span></div>
 <svg class="mold" viewBox="0 0 620 460" fill="none" stroke="currentColor" stroke-width="1.35">
 <path d="M59 420V64l28-28h90l13-11h57l8 9h135l11-9h41l10 9h125l16 16v328l-44 44H95M60 78H46V41L66 21h108M450 24h114l10-8h23v28M515 432h38l50-50v-24M69 411V93M54 105V394"/>
 <path d="M464 40h66l9-8m-389 394h300M76 315v82l15 14h48M120 44h47M596 93v80"/>
 <g stroke="#272d27" stroke-width="1"><path d="M566 49h14m-7-7v14M566 415h14m-7-7v14M72 390h14m-7-7v14"/><circle cx="557" cy="358" r="17"/><ellipse cx="557" cy="358" rx="8" ry="17"/><path d="M540 358h34M543 349h28M543 367h28"/></g></svg>
 <div class="press"><b>VT / ${serial()}</b><span>${alias()}</span></div><span class="vertical">VOICETRACE</span><div class="barcode"></div><div class="latch"></div>
 <div class="glass"></div></div>
 </div>
 <div class="catalog"><div><small>ARCHIVE　/　音轨编号</small><strong>VT–${serial()}</strong><button data-act="previewDiscs" aria-haspopup="dialog" aria-label="预览后排唱片">预览</button></div><div class="skip"><button data-act="lastDisc" aria-label="上一张唱片">←</button><span>${pad(index + 1)}　/　${pad(tracks.length)}</span><button data-act="nextDisc" aria-label="下一张唱片">→</button></div></div></section>`;
}
function previewDiscs() {
  const choices = [1, 2].map(step => (index + step) % tracks.length);
  pop("后排唱片", `<div class="discChoices">${choices.map(i =>
    `<article>${image(tracks[i])}<div><small>VT–${serial(i)}</small>
      <strong>${esc(tracks[i].name)}</strong></div>
      <button class="btn" data-track="${i}" aria-label="切换到 ${esc(tracks[i].name)}">确认切换</button></article>`
  ).join("")}</div>`);
  const cancel = modal().querySelector("[data-act=close]");
  cancel.className = "btn";
  cancel.textContent = cancel.title = "取消";
  cancel.setAttribute("aria-label", "取消");
}
function bindCase() {
  const box = $(".case");
  for (const spine of all(".spine")) {
    const i = +spine.dataset.track;
    const preview = () => { if (box.isConnected) displaySleeve(i); };
    const restore = () => {
      if (box.isConnected && +box.dataset.disc === i) displaySleeve(index);
    };
    // Replacing the cabinet can send pointerenter to the next spine under
    // a stationary cursor. Wait for real movement before previewing it.
    spine.onpointermove = e => { if (e.pointerType !== "touch" && !e.buttons) preview(); };
    spine.onpointerleave = () => { if (!spine.matches(":focus-visible")) restore(); };
    spine.onfocus = () => { if (spine.matches(":focus-visible")) preview(); };
    spine.onblur = restore;
  }
  let from = null;
  box.onpointerdown = (e) => {
    from = [e.clientX, e.clientY];
    box.setPointerCapture(e.pointerId);
    box.classList.add("held");
  };
  box.onpointermove = (e) => {
    if (!from) return;
    let x = clamp((e.clientX - from[0]) * 0.5, -55, 55),
      y = clamp((e.clientY - from[1]) * 0.55, -43, 43);
    box.style.setProperty("--rx", -y + "deg");
    box.style.setProperty("--ry", x + "deg");
    box.style.setProperty("--sun", 50 + x * 0.8 + "%");
  };
  box.onlostpointercapture = () => {
    from = null;
    box.classList.remove("held");
    box.removeAttribute("style");
  };
  box.onwheel = (e) => {
    if (e.ctrlKey || innerWidth < 901 || Math.abs(e.deltaY) < 4) return;
    e.preventDefault();
    if (performance.now() - wheelTime > 450) {
      wheelTime = performance.now();
      act(e.deltaY > 0 ? "nextDisc" : "lastDisc");
    }
  };
}
let wheelTime = -999;
function deck() {
  geo = null;
  $("#content").innerHTML = `<div class="spreadBody">${cabinet()}<section class="paper">
 <div class="tabs" role="tablist" aria-label="横向视图，使用左右方向键切换" title="左右滑动，或聚焦页签后按 ← → 切换">${[
   ["home", "TRACK", "音轨档案"],
   ["sing", "LYRICS", isDemo() ? "同步练唱" : "分段练唱"],
   ["library", "LIBRARY", "音轨库"],
 ]
   .map(
     ([key, en, cn], i) =>
       `<button role="tab" id="tab-${key}" data-act="${key}" aria-label="${cn}" aria-controls="deck-panel"
         aria-selected="${page === key}" tabindex="${page === key ? 0 : -1}" class="${page === key ? "picked" : ""}"><sup>0${i + 1}</sup><span>${en}</span>${cn}</button>`,
   )
   .join("")}</div>
 ${
   page === "sing"
     ? `<div class="spread lyTop"><b>${esc(track.name)}</b><button class="browseLines" data-act="browseLines" aria-pressed="false">浏览</button><button class="rounds" data-act="rounds" aria-pressed="false">跟练</button>${verticalNav()}${bt(singOrigin, "退出练唱", "close")}</div><div class="lyrics" title="上下拖动或滚轮换句，左右滑动切换页面"></div><div class="spread practice">${bt("phrases", "全部乐句", "list", "labelBtn", true)}<small class="dragHint">上下拖动换句</small>${bt("only", "重听选区", "head", "labelBtn", true)}</div>`
     : page === "library"
       ? `<div class="sheet library"><div class="spread"><h1>音轨库</h1>${bt("import", "导入音频", "plus", "btn solid", true)}</div>
          <div class="libraryHint"><button data-act="sources">检索本地文件夹</button><button data-act="examples">示例歌单 · ${exampleSongs.length} 首</button><span>本次会话 · ${tracks.length} 条音轨</span><button data-act="queue">从头播放 · 打开队列</button></div>
          <div class="trackFilters">
            <input type="search" aria-label="搜索名称或编号" placeholder="音轨名称或编号" id="trackQuery">
            <select id="trackSource" aria-label="音轨来源"><option value="">全部来源</option><option value="demo">合成示范</option><option value="local">本地音频</option></select>
          </div>
          <p role="status" id="trackMatches"></p>
          <button class="btn" data-act="clearSearch" hidden>清空筛选</button>
          ${tracks.map((t, i) => `<button data-track="${i}" aria-current="${i === index}"><small>${serial(i)}</small>${image(t)}<div class="text"><b>${esc(t.name)}</b><small>${libraryStatus(t)}</small></div>${i === index ? ic("studio") : ""}<span>${tm(t.len)}</span></button>`).join("")}</div>`
       : `<div class="sheet">
 <div class="spread identity"><div><div class="micro">VT-${serial()}　 /　 ${isDemo() ? "SYNTH DEMO　合成练声" : "LOCAL AUDIO　本地音频"}</div><h1 title="${esc(track.name)}">${esc(track.name)}</h1></div>${bt("save", "收藏选区")}</div>
 <div class="actions">${bt("only", "试听选区", "play", "btn solid", true)}${bt("studio", "展开音轨分析", "expand", "btn", true)}</div>
 <div class="spread stripe"><button data-act="phrases"><span id="sectionName"></span> ${ic("list")}</button><small id="interval"></small></div>
 <div class="waveBox" title="点击切换乐句，拖动选择时间范围"><canvas></canvas><div id="pin"></div></div>
 <div class="spread scale"><span>00:00</span><span>${tm(track.len / 2)}</span><span>${tm(track.len)}</span></div>
 <div id="notes"></div>
 <div class="spread tail">${bt("detail", "判断依据与反馈", "right", "labelBtn", true)}${bt("export", "导出报告", "up", "labelBtn", true)}</div>
 </div>`
 }</section></div>`;
  const panel = $(".paper .sheet, .paper .lyrics");
  panel.id = "deck-panel";
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", "tab-" + page);
  bindCase();
  if (page === "sing") words(true);
  if (page === "library") {
    const query = $("#trackQuery"), source = $("#trackSource");
    const clear = $("[data-act=clearSearch]");
    const rows = all(".library [data-track]");
    const filter = () => {
      const key = query.value.trim().toLowerCase();
      let total = 0;
      for (const row of rows) {
        const i = +row.dataset.track, t = tracks[i];
        const type = t.lines ? "demo" : "local";
        const matches = t.name.toLowerCase().includes(key) || ("vt-" + serial(i)).includes(key);
        row.hidden = !matches || (!!source.value && type !== source.value);
        if (!row.hidden) total++;
      }
      $("#trackMatches").textContent = total
        ? "本次会话　/　" + total + " 条音轨" : "没有匹配的音轨";
      clear.hidden = !key && !source.value;
    };
    query.oninput = source.onchange = filter;
    clear.onclick = () => {
      query.value = source.value = "";
      filter();
      query.focus();
    };
    filter();
  }
  bindNavigation();
  if (page === "home") {
    brief();
    let startX;
    const el = $(".waveBox"),
      at = (e) => clamp((e.clientX - el.getBoundingClientRect().left) / el.clientWidth, 0, 1) * track.len;
    el.onpointerdown = (e) => {
      startX = at(e);
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      if (startX != null) drawWave(startX, at(e));
    };
    el.onpointercancel = () => {
      startX = null;
      drawWave();
    };
    el.onpointerup = (e) => {
      if (startX == null) return;
      let x = at(e),
        l = Math.min(startX, x),
        r = Math.max(startX, x);
      startX = null;
      if (r - l < (track.len * 5) / el.clientWidth) {
        l = 5 * Math.floor(Math.min(x, track.len - 0.001) / 5);
        r = l + 5;
      }
      choose(l, r, playing);
    };
  }
}
function brief() {
  if (!$("#notes")) return;
  $("#sectionName").textContent =
    stageTitle() + (isDemo() && stageTitle() !== "自选片段" ? "　/　" + track.lines[part()] : "");
  $("#interval").textContent = tm(a, 1) + " – " + tm(b, 1);
  const d = practiceView(report);
  $("#notes").innerHTML = d
    ? `<div class="specs">${[
        [d.highs ? "HIGHS" : "PITCH", d.highs ? "高音段" : "主高音", d.note || "—"],
        ["REGISTER", "声区", d.title],
        ["STRENGTH", "力度", d.strength || "—"],
        ["TONE", "音色", d.color || "—"],
      ]
        .map(([e, c, v]) => `<div><div class="micro">${e} / ${c}</div><b>${esc(v)}</b></div>`)
        .join("")}</div>
 <div class="spread advice"><b>${esc(d.issue)}</b>${bt("spot", d.target || "听这一处", "head", "labelBtn", true)}</div><p>${esc(d.unavailable ? d.why + d.how : d.how)}</p>`
    : "<p>正在本机分析选区…</p>";
  drawWave();
}
function drawWave(l = a, r = b) {
  const wave = $(".waveBox");
  if (!wave) return;
  const palette = getComputedStyle(wave);
  const accent = palette.getPropertyValue("--brand");
  const muted = palette.getPropertyValue("--wave");
  let { rect, w, h, ln } = brush(".waveBox");
  let left = (Math.min(l, r) * w) / track.len,
    right = (Math.max(l, r) * w) / track.len;
  rect(left, 0, right - left, h, palette.getPropertyValue("--wave-band"));
  ln(0, h / 2, w, h / 2, palette.getPropertyValue("--hair"));
  for (let x = 1; x < w; x += 2.6) {
    let peak = track.wave[Math.floor((x / w) * track.wave.length)] || 0,
      mag = Math.max(1, peak * h * 0.44 * (0.78 + 0.22 * sin(x * 7)));
    rect(x, h / 2 - mag, 1.68, 2 * mag, x >= left && x <= right ? accent : muted);
  }
  for (let x of [left, right]) ln(x, 0, x, h, accent);
}
function bottom() {
  $("footer").innerHTML =
    `<div class="current">${image(track)}<div class="text"><b>${esc(track.name)}</b><small id="tracksub"></small></div>${bt("save", "收藏选区")}</div><span id="seekTime" aria-hidden="true" hidden></span><input type="range" aria-label="播放进度" id="progress" value="${pos}" min="0" max="${track.len}" step=".01"><div class="middle"><time id="now">00:00</time><div class="transport">${bt("previousTrack", "上一首", "prev", "ico trackNav", true)}${bt("prev", "上一句", "left", "ico phraseNav", true)}${bt("play", "播放整曲", "play", "play")}${bt("next", "下一句", "right", "ico phraseNav", true)}${bt("nextTrack", "下一首", "next", "ico trackNav", true)}</div><span>${tm(track.len)}</span></div><div class="volume row">${bt("loop", "循环选区 · L", "repeat")}${bt("order", "整曲播放模式", "sequence")}<button class="ico" title="练唱模式" data-act="singToggle">词</button><select id="rate" aria-label="播放倍速">${[0.5, 0.75, 1, 1.25].map((n) => `<option value="${n}" ${n === rate ? "selected" : ""}>${n}×</option>`).join("")}</select><div class="divider"></div>${bt("mute", "静音", "vol")}<input type="range" id="vol" aria-label="音量" min="0" max="1" step=".01" value="${volume}"><div class="divider"></div>${bt("queue", "播放队列", "list")}</div>`;
  $("footer").insertAdjacentHTML("beforeend", '<small id="playScope" role="status"></small>');
  if (page === "sing") $("footer").insertAdjacentHTML("beforeend",
    '<button data-act="practiceMenu" aria-haspopup="dialog" aria-label="更多练唱操作">更多</button>');
  showOrder();
  $("#rate").onchange = (e) => speed(+e.target.value);
  $("#vol").oninput = (e) => {
    setVolume(+e.target.value);
  };
  const slider = $("#progress");
  let pointer;
  seekPreview = null;
  slider.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || pointer != null) return;
    pointer = e.pointerId;
    slider.setPointerCapture(pointer);
  };
  slider.oninput = () => {
    if (pointer == null) return seek(+slider.value); // Keyboard and assistive input.
    seekPreview = +slider.value;
    update();
  };
  function finish(e, commit) {
    if (e.pointerId !== pointer || slider !== $("#progress")) return;
    const target = seekPreview;
    pointer = undefined;
    seekPreview = null;
    if (commit && target != null) seek(target);
    else update();
  }
  slider.onpointerup = e => finish(e, true);
  slider.onpointercancel = slider.onlostpointercapture = e => finish(e, false);
  sync();
}
let seekPreview = null;
// The whole-song job is separate from selection analysis. Results never enter favorites.
let mixJob = null, mixRows = null, mixSource = null;
// Same note names, octaves and default as the classic highEntry picker.
// This setting belongs only to the whole-song map in this page.
const mixEntries = [60, 62, 64, 65, 66, 67, 68, 69, 70, 71, 72];
const defaultMixEntry = 67;
let mixEntry = defaultMixEntry;
function setMixEntry(event) {
  const note = Number(event.target.value);
  if (!mixEntries.includes(note) || note === mixEntry) return;
  mixEntry = note;
  clearMixMap();
  updateMixButton();
  redraw();
  say("从 " + pitch(note) + " 起，点「标记混声」重新扫描");
}
function clearMixMap() {
  mixJob?.terminate();
  mixJob = mixRows = null;
}
function mixSegments(highs, duration) {
  const registers = new Set(["reg.mix", "reg.head_mix", "reg.chest_mix"]);
  // The engine also evaluates relative highs below the chosen note.
  // Only mark candidates at the requested absolute level or above.
  return highs.filter(row => registers.has(row.mix?.reg) && row.mix.trigger !== "相对音区" &&
    Number.isFinite(row.start) && Number.isFinite(row.end) &&
    row.start >= 0 && row.end <= duration + .000001 && row.end > row.start)
    .sort((l, r) => l.start - r.start);
}
function updateMixButton() {
  const button = $('[data-act="mixMap"]');
  if (!button) return;
  button.textContent = mixJob ? "取消扫描" : mixRows?.length ? "混声 · " + mixRows.length : "标记混声";
  button.title = mixJob ? "取消整曲扫描" : mixRows?.length ? "查看整曲混声候选" : "标记整首歌的混声候选";
}
function showMixMap() {
  pop("整曲混声候选", `<section class="mixMap">
    <div class="mixRange">从 ${pitch(mixEntry)} 起，包含这个音。音高只决定查找范围。</div>
    <p>${isDemo() ? "合成示范仅供体验。" : track.mode === "mix" ? "伴奏或和声可能干扰判断。" : ""}
    ${mixRows.length ? "点击绿色候选，前后各多听 1 秒，只播一遍。选区仍是标记的那一段。" :
      "未找到依据充分的混声片段。请尝试人声更清晰的录音。"}</p>
    ${mixRows.length ? '<button class="btn" data-act="clearMix">清除标记</button>' : ""}
    <div class="mixList">${mixRows.map(({start, end, mix}, i) =>
      `<button data-mix-row="${i}"><b>${tm(start, 2)} – ${tm(end, 2)}</b>
        <span>${esc(mix.strength || "强弱待定")} · ${esc(mix.color || "暂不细分")}</span>
        <small>${esc(mix.evidence || "")}</small></button>`).join("")}</div>
  </section>`);
}
function markWholeSong() {
  if (mixJob) {
    clearMixMap();
    updateMixButton();
    return;
  }
  if (mixRows) return showMixMap();
  const source = track, entryNote = mixEntry;
  let job;
  const current = () => source === track && job === mixJob && entryNote === mixEntry;
  const fail = () => {
    if (job && !current()) return;
    clearMixMap();
    updateMixButton();
    say("整曲扫描失败，请重试");
  };
  try {
    job = mixJob = makeWorker();
    updateMixButton();
    job.onerror = job.onmessageerror = fail;
    job.onmessage = ({data}) => {
      if (!current()) return;
      if (data.p != null) {
        const button = $('[data-act="mixMap"]');
        if (button) button.textContent = "取消 " + Math.round(data.p * 100) + "%";
        return;
      }
      if (!Array.isArray(data.out?.highs)) return fail();
      mixRows = mixSegments(data.out.highs, source.len);
      job.terminate();
      mixJob = null;
      updateMixButton();
      if (page === "studio") {
        redraw();
        if (!modal().open && !$("#cover")?.open) showMixMap();
      }
    };
    // Copy on postMessage. Transferring the original would detach the player buffer.
    job.postMessage({ recheck: true, first: 0, x: source.x, mode: source.mode || "dry",
      entryNote, ctx: {source: "take-" + index, bpm: source.bpm}, words: [], score: [] });
  } catch { fail(); }
}
function studio() {
  const demo = isDemo();
  const touch = matchMedia("(pointer: coarse)").matches;
  const overviewHint = touch ? "放大后拖动上图" : "放大后，拖动上图找位置";
  const rangeHint = touch ? "下图拖选，拉「起」或「止」" : "下图拖选，滚轮调长短";
  const chartLabel = touch
    ? "音轨，轻点定位，横向拖选一段，拖动起点或终点调整长短"
    : "音轨，单击定位，拖动选取范围，指向选区内的音，下滚扩选，上滚缩短";
  $("#content").innerHTML =
    `<div class="albumtop">
      <div class="row">${image(track)}<div class="text">
        <div class="row"><h1 title="${esc(track.name)}">${esc(track.name)}</h1><div class="badge">${demo ? "合成示范" : "本地音频"}</div></div>
        <div class="meta"><span>${tm(track.len)}</span><span>${demo ? "合成练声" : track.mode === "dry" ? "清唱" : "带伴奏"}</span></div>
      </div></div>
      <div class="row studio-actions">
        ${bt("feedback", "回到练习", "left", "btn", true)}
        ${bt("sing", "跟着唱", "head", "btn", true)}
        ${bt("phrases", "乐句列表", "list", "btn optional", true)}
        ${bt("export", "导出报告", "up", "btn export", true)}
      </div>
    </div>
 <div class="console"><div class="tools">
   <div class="seg" role="group" aria-label="选择曲线"><button data-view="pitch">音高</button><button data-view="volume">响度</button></div>
   <div class="key">
     <span><i></i><em id="actual"></em></span>
     <span class="ghosttxt" id="legend"><i class="ghost"></i>参考音符</span>
     ${demo ? "<span>点唱名听单音</span>" : ""}
   </div>
   <div id="chartGuide"><span>${overviewHint}</span><span>${rangeHint}</span></div>
   <div class="row">${demo ? bt("ref", "显示或隐藏参考音符", "piano") : ""}<div class="divider"></div><div class="zoom">${bt("less", "缩小", "minus")}<output></output>${bt("more", "放大", "plus")}</div>${bt("focusRange", "聚焦选区", "target")}${bt("fit", "适应全曲", "fit")}</div>
 </div>
 <div class="over" title="点击波形定位，放大后拖动查看其他位置"><canvas></canvas><div class="markRail" role="group" aria-label="本轨收藏"></div><div class="needle"></div></div>
 <div class="chart" tabindex="0" aria-label="${chartLabel}${demo ? "，点击唱名回听单音" : ""}" aria-describedby="actual chartGuide"><canvas></canvas><div class="needle"></div><span class="grip" data-edge="a" aria-hidden="true">起</span><span class="grip" data-edge="b" aria-hidden="true">止</span><div hidden class="hover"></div></div>
 <div class="ruler"><div class="row"><span class="selname row">${ic("cut")}<span id="pname"></span></span><span class="times num"><span role="slider" tabindex="0" aria-label="选区起点" data-boundary="start"></span> – <span role="slider" tabindex="0" aria-label="选区终点" data-boundary="end"></span></span><span class="selectionHistory"><button data-act="undoSelection" title="撤销选区" aria-label="撤销选区">↶</button><button data-act="redoSelection" title="恢复选区" aria-label="恢复选区">↷</button></span><span class="dur"></span></div><div class="row selectionActions">
   ${bt("studioOnce", "听一遍", "play", "mini listen", true)}
   ${bt("studioLoop", "循环练习", "repeat", "mini listen", true)}
   ${bt("context", "带前后听", "head", "mini optional", true)}<div class="divider"></div>${bt("save", "收藏", "save", "mini", true)}</div></div> <div class="replaySelection" hidden>
   <span>播放头 <time class="num"></time></span>
   <span><b></b> · 收藏与导出按选区</span>
   <button data-act="returnToSelection">回到选区</button>
 </div></div>
 <div class="digest" aria-live="polite"></div>`;
  $(".albumtop > .row:last-child").insertAdjacentHTML("afterbegin",
    `<div class="mixEntry">
      <label>起始音<select id="mixEntry" aria-label="自动分析混声的起始音">
        ${mixEntries.map(n => `<option value="${n}"${mixEntry === n ? " selected" : ""}>${pitch(n)}${n === defaultMixEntry ? " · 默认" : ""}</option>`).join("")}
      </select></label>
      <button class="btn" data-act="mixMap" aria-haspopup="dialog"></button>
    </div>`);
  $("#mixEntry").onchange = setMixEntry;
  updateMixButton();
  bindStudioMode();
  showQueueSelection(queueSelection);
  bindGraph();
  readout();
  redraw();
}

// Keep the same chart, playback source and analysis job in both layouts.
function bindStudioMode() {
  const top = $(".albumtop");
  top.firstElementChild.insertAdjacentHTML("beforeend", `<div class="studio-mode" role="group" aria-label="工作台模式">
    <button data-layout="beginner" title="只看练习常用的功能">新手</button>
    <button data-layout="pro" title="显示缩放、乐句、导出等完整工具">专业</button>
  </div>`);
  const choices = all(".studio-mode button");
  const guide = $("#chartGuide span"), proGuide = guide?.textContent;
  const overview = $(".over"), proTitle = overview.title;
  function select(layout) {
    document.body.dataset.studioMode = layout;
    for (const choice of choices) choice.setAttribute("aria-pressed", String(choice.dataset.layout === layout));
    overview.title = layout === "beginner" ? "点击上图找位置" : proTitle;
    if (guide) guide.textContent = layout === "beginner" ? overview.title : proGuide;
  }
  select(document.body.dataset.studioMode || "beginner");
  for (const choice of choices) choice.onclick = () => {
    if (choice.dataset.layout === document.body.dataset.studioMode) return;
    $(".chart .hover").hidden = true;
    select(choice.dataset.layout);
    syncScope();
    redraw();
  };

}
const modal = () => $("#popup");
let dismissPhrases;
function pop(title, body) {
  dismissPhrases?.();
  let d = modal();
  d.innerHTML = `<div class="spread"><h2>${title}</h2>${bt("close", "关闭")}</div>${body}`;
  if (!d.open) d.showModal();
}
function phraseRange(i) {
  const start = i * 5, end = Math.min(track.len, start + 5);
  const precise = !Number.isInteger(end);
  const from = tm(start, precise), to = tm(end, precise);
  // A few samples after a five-second boundary can round back to its start.
  return from === to ? from + " 起 · 不足 0.01 秒" : from + " – " + to;
}
function lineAtPlayhead(time = pos) {
  return Math.min(Math.floor(time / 5), Math.ceil(track.len / 5) - 1);
}
let wordPage = -1, browseLine = null;
function browseTo(line) {
  browseLine = line === null ? null : clamp(line, 0, Math.ceil(track.len / 5) - 1);
  const browsing = browseLine !== null;
  const button = $(".browseLines");
  button.textContent = browsing ? "回到正在唱的句子" : "浏览";
  button.setAttribute("aria-pressed", browsing);
  $(".dragHint").textContent = browsing ? "上下浏览 · 点句跳转" : "上下拖动换句";
  $(".lyrics").title = browsing ? "上下浏览，点击句子跳转，Esc 返回" : "上下拖动或滚轮换句，左右滑动切换页面";
  words(true);
}
function words(force = false, time = pos) {
  if (page !== "sing" || !$(".lyrics")) return;
  const pageN = browseLine ?? lineAtPlayhead(time);
  if (force || wordPage !== pageN) {
    const lines = $(".lyrics");
    const center = row => {
      const rect = row.getBoundingClientRect();
      return rect.height ? rect.top + rect.height / 2 : null;
    };
    // Read the last painted positions, even if another line change is in flight.
    const previous = new Map();
    if (!force && !lessMotion() && Math.abs(pageN - wordPage) <= 2) {
      for (const row of lines.querySelectorAll("[data-line]")) {
        previous.set(row.dataset.line, center(row));
      }
    }
    wordPage = pageN;
    let out = "";
    for (let z = pageN - 2; z <= pageN + 2; z++) {
      if (z < 0 || z * 5 >= track.len) {
        out += '<button disabled aria-hidden="true">　</button>';
        continue;
      }
      let lyric = isDemo()
        ? Array.from(track.lines[z])
            .map((c, i) => `<i data-syl="${i}">${c}</i>`)
            .join("")
        : phraseRange(z);
      // Extended timestamps need room for six extra characters in large type.
      if (!isDemo() && z === Math.floor(track.len / 5) && !Number.isInteger(track.len))
        lyric = `<span style="font-size:min(1em,8.6vw,10dvh);letter-spacing:normal;white-space:normal">${lyric}</span>`;
      out += `<button class="${z === pageN ? "lead" : ""}" data-line="${z}">${lyric}</button>`;
    }
    // Carry the last drag offset into the measured starting positions.
    lines.style.translate = "";
    lines.innerHTML = out;
    if (previous.size) {
      const rows = [...lines.querySelectorAll("[data-line]")];
      const centers = rows.map(center);
      rows.forEach((row, i) => {
        const from = previous.get(row.dataset.line);
        if (centers[i] == null) return;
        if (from == null) {
          if (!row.classList.contains("lead")) {
            row.animate([{ opacity: 0 }, { opacity: 1 }], { delay: 120, duration: 160, fill: "backwards" });
          }
          return;
        }
        row.animate(
          [{ transform: "translateY(" + (from - centers[i]) + "px)" }, { transform: "none" }],
          { duration: 280, easing: "cubic-bezier(.2,.7,.2,1)" },
        );
      });
    }
  }
  if (isDemo() && browseLine === null)
    all(".lead i").forEach((i) => {
      let n = track.notes[pageN * 7 + Number(i.dataset.syl)];
      i.classList.toggle("live", time >= n.start && time < n.end);
    });
}
// The practice view shows the active selection only. Rechecked frame timestamps
// and review positions already use the recording clock, including after a jump.
function practiceTrace(d, host, raw = false, dipIndex = 0) {
  // A short tail has no section report. Read its 100 Hz frame window
  // directly rather than scanning the whole recording to find the last note.
  const frames = d.short ? track.frames.slice(Math.floor(a * 100), Math.ceil(b * 100)) : d.frames;
  if (!frames) return "";
  const points = [], x = t => (t - a) * 1000 / (b - a);
  const uncertain = [];
  let low = Infinity, high = -Infinity, pairs = 0, breaks = 0;
  for (const frame of frames) {
    if (frame.t < a || frame.t >= b) continue;
    // Match the full analysis desk: gaps and large jumps must stay disconnected.
    const n = frame.f >= 45 && frame.f <= 1750 && frame.conf >= .35 ? midi(frame.f) : null;
    const point = { t: frame.t, n };
    points.push(point);
    if (n != null) {
      if (track.mode === "dry" && frame.octaveUncertain) {
        // Keep exact 10 ms flags for listening. Coalesce only the background
        // into occupied SVG columns, even if every other frame is uncertain.
        point.uncertain = true;
        const from = Math.floor(x(frame.t)), to = Math.min(1000, Math.ceil(x(frame.t + .01)));
        const tail = uncertain.at(-1);
        if (tail && from <= tail.to) tail.to = to;
        else uncertain.push({ from, to });
      }
      low = Math.min(low, n);
      high = Math.max(high, n);
      // Count only neighboring 10 ms samples that the trace would draw.
      // A rest, missing time or a low-confidence frame isn't a jump.
      const prev = points[points.length - 2];
      if (prev?.n != null && frame.t > prev.t && frame.t - prev.t < .011) {
        pairs++;
        if (Math.abs(n - prev.n) >= 5) breaks++;
      }
    }
  }
  const dips = track.mode === "dry" && high - low >= 12 ? briefPitchDips(points) : [];
  if (dips.length && !raw) {
    // The cursor must also leave a gap. These points belong to this render.
    for (const dip of dips)
      for (let i = dip.start; i < dip.end; i++) points[i].n = null;
    low = Infinity;
    for (const p of points) if (p.n != null) low = Math.min(low, p.n);
  }
  const middle = (low + high) / 2, extent = Math.max(10, high - low + 2);
  // Sample only the SVG, at its full 1000-unit viewBox density even on
  // narrow screens. Resizing needs no layout read, redraw or new analysis.
  const density = Math.max(1, devicePixelRatio || 1);
  const plotted = traceColumns(points, t => x(t) * density, p => p.n, true);
  let path = "";
  for (const p of plotted) {
    path += (p.move ? "M" : "L") + x(p.t).toFixed(1) + " " +
      (80 - (p.value - middle) * 160 / extent).toFixed(1);
  }
  const row = d.reviews?.[0];
  const band = row ? `<rect x="${x(row.start)}" width="${x(row.end) - x(row.start)}" height="160" fill="currentColor" opacity=".15"/>` : "";
  // A single SVG path keeps the markers cheap even in a long selection.
  // The simplified view marks time only. The raw view shows each actual low.
  let dots = "";
  for (const { start, end } of dips) {
    for (let i = start; i < (raw ? end : start + 1); i++) {
      const y = raw ? 80 - (points[i].n - middle) * 160 / extent : 144;
      dots += "M" + x(points[i].t).toFixed(1) + " " + y.toFixed(1) + "h.01";
    }
  }
  const markers = dots ? `<path class="trace-dips" d="${dots}" vector-effect="non-scaling-stroke" stroke-linecap="round"/>` : "";
  const dipLabel = () => dips.length === 1 ? "听黄点" : "听黄点 " + (dipIndex + 1) + "/" + dips.length;
  const hint = dots ? `<div class="trace-dip-note">
    <span id="dipHelp">${raw ? "低点太短，可能没测准。" : "黄点处可能没测准。"}</span>
    <button data-hear-dip aria-describedby="dipHelp">${dipLabel()}</button>
    <button data-raw="${raw}" aria-describedby="dipHelp">${raw ? "看简图" : "看原图"}</button>
  </div>` : "";
  const shade = uncertain.length && path.includes("L") ? `<defs>
    <pattern id="traceHatch" patternUnits="userSpaceOnUse" width="26" height="12">
      <rect width="26" height="12" fill="#b797ff" opacity=".13"/>
      <line x1="0" y1="12" x2="26" y2="0" stroke="#b79bff" stroke-width="1.6" opacity=".43"/>
    </pattern>
  </defs><path class="trace-uncertain" fill="url(#traceHatch)" aria-hidden="true"
    d="${uncertain.map(({ from, to }) => "M" + from + " 0H" + to + "V160H" + from + "Z").join("")}"/>` : "";
  const curve = path.includes("L") ?
    `<svg viewBox="0 0 1000 160" preserveAspectRatio="none" role="img" aria-label="当前片段音高曲线${shade ? "，斜纹处的音高可能没测准" : ""}">
      ${band}<path d="${path}" vector-effect="non-scaling-stroke" fill="none" stroke="currentColor" stroke-width="2.7" stroke-linecap="round"/>${shade}${markers}
    </svg>` : "<span>暂时看不清连续音高</span>";
  const interactive = path.includes("L");
  // Display hint only. Don't infer a cause or suppress a specific tip.
  const fragmented = track.mode === "dry" && d.noIssue && breaks >= 12 && breaks * 5 >= pairs;
  host.innerHTML = `<div class="result-legend"><span>${track.mode === "mix" ? "混合旋律 · 伴奏可能影响曲线" :
    shade ? "斜纹处的音高可能没测准，点图听听" : fragmented ? "音高曲线 · 这次可能没测准" : "音高曲线 · 线越高，唱的音越高"}</span>
      ${row ? `<strong>重点听　${row.label}</strong>` : ""}</div>
    <div class="result-plot">${curve}
      ${interactive ? `<div class="trace-seek" role="slider" tabindex="0" aria-label="选择试听起点"
        aria-valuemin="${a}" aria-valuemax="${Math.max(a,b-.01)}" aria-valuenow="${a}" aria-describedby="traceKeys${hint ? " dipHelp" : ""}">
        <div class="trace-wash"></div><time class="num" aria-hidden="true" hidden></time>
      </div>` : ""}
      <i hidden aria-hidden="true"><b hidden></b></i></div>
    <div class="result-scale num"><span>${tm(a, 1)}</span>
      ${interactive ? '<span class="trace-tip">点曲线，从这里听</span>' : `<span>${tm((a+b)/2, 1)}</span>`}
      <span>${tm(b, 1)}</span></div>
    ${interactive ? '<span hidden id="traceKeys">用左右方向键选位置，按回车试听，空格暂停，退出键取消。</span>' : ""}${hint}`;
  if (hint) {
    const id = version, hear = host.querySelector("[data-hear-dip]");
    hear.onclick = event => {
      event.stopPropagation();
      if (version !== id || !hear.isConnected || page !== "feedback" || modal().open || $("#cover")?.open) return;
      // Replay a little context without selecting a new range. Two low
      // frames in the same drop still count as just one place to hear.
      const t = points[dips[dipIndex].start].t;
      start(Math.max(a, t - .6), Math.min(b, t + .8), "spot", a);
      if (dips.length > 1) {
        dipIndex = (dipIndex + 1) % dips.length;
        hear.textContent = dipLabel();
      }
    };
    host.querySelector("[data-raw]").onclick = event => {
      event.stopPropagation();
      practiceTrace(d, host, !raw, dipIndex);
      host.querySelector("[data-raw]").focus({ preventScroll: true });
    };
  }
  bindTrace(host, points, n => 50 - (n - middle) * 100 / extent);
  return fragmented;
}

// A 10–20 ms dip at a transition can be a tracker artefact. Only flag
// isolated drops of at least an octave between two steady 40 ms shoulders.
// This is a display hint. Never repair a frequency or edit the source frames.
function briefPitchDips(points) {
  const dips = [];
  function steady(i, step) {
    const n = points[i].n;
    for (let k = 1; k < 4; k++) {
      const v = points[i + k * step].n;
      if (v == null || Math.abs(n - v) > 1) return false;
    }
    return true;
  }
  for (let i = 4; i + 4 < points.length; i++) {
    const left = points[i - 1].n, low = points[i].n;
    if (left == null || low == null || left - low < 12) continue;
    let end = i + 1;
    if (points[end].n != null && left - points[end].n >= 12) end++;
    if (end + 3 >= points.length) break;
    const right = points[end].n;
    if (right == null || right - Math.max(low, points[end - 1].n) < 12 ||
        !steady(i - 1, -1) || !steady(end, 1)) continue;
    // Don't infer a short event across a missing frame or a time gap.
    let adjacent = true;
    for (let j = i - 3; j <= end + 3; j++) {
      if (Math.abs(points[j].t - points[j - 1].t - .01) > .0001) adjacent = false;
    }
    if (adjacent) dips.push({ start: i, end });
  }
  return dips;
}

// One cursor per mounted chart. The main player's clock remains the only
// source of playback progress. Dragging moves a preview, never the selection.
const traceClocks = new WeakMap();
function bindTrace(host, points, y) {
  const line = host.querySelector(".result-plot i"), bead = line.firstElementChild;
  const seek = host.querySelector(".trace-seek"), clock = seek?.querySelector("time");
  const tip = host.querySelector(".trace-tip"), wash = host.querySelector(".trace-wash");
  const id = version, last = Math.max(a, b - .01);
  let pointer, preview, hovering = false, aim = a;
  function firstAfter(time) {
    let lo = 0, hi = points.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (points[mid].t <= time) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  function noteAt(time) {
    // Never bridge a silent frame or a pitch jump when a drag skips samples.
    const lo = firstAfter(time);
    const left = points[lo - 1], right = points[lo];
    if (left?.n == null) return null;
    if (left.t === time) return left.n;
    if (right?.n == null || Math.abs(left.n - right.n) >= 5) return null;
    return left.n + (right.n - left.n) * (time - left.t) / (right.t - left.t);
  }
  function draw(playhead) {
    // A passive hover may outlive the keypress that starts playback.
    // Dragging and an explicit keyboard preview still take precedence.
    if (playing && hovering) clearPreview();
    const time = preview ?? playhead;
    line.hidden = time < a || time > b || (preview == null && !playing && !paused && seekPreview == null);
    if (seek) {
      clock.hidden = line.hidden;
      wash.hidden = line.hidden;
      seek.classList.toggle("preview", preview != null);
    }
    if (line.hidden) return;
    const ratio = (time - a) / (b - a), pct = 100 * ratio + "%";
    line.style.left = pct;
    if (!seek) return;
    const note = noteAt(time);
    bead.hidden = note == null;
    if (!bead.hidden) bead.style.top = y(note) + "%";
    wash.style.transform = "scaleX(" + ratio + ")";
    clock.style.left = "clamp(3.4em, " + pct + ", 100% - 3.4em)";
    clock.textContent = tm(time, 1);
  }
  traceClocks.set(host, draw);
  draw(pos);
  if (!seek) return;
  function describeAim() {
    const point = points[firstAfter(aim) - 1];
    const warning = point?.uncertain && aim < point.t + .01 ? "，音高可能没测准" : "";
    seek.setAttribute("aria-valuetext", tm(aim, 1) + warning + "，按回车试听");
  }
  describeAim();
  function move(t, hover = false) {
    hovering = hover;
    aim = preview = clamp(Math.round(t * 16000) / 16000, a, last);
    seek.setAttribute("aria-valuenow", aim);
    describeAim();
    tip.textContent = pointer != null ? "松开试听" : "从这里听";
    draw(pos);
  }
  function clearPreview() {
    hovering = false;
    preview = pointer = null;
    tip.textContent = "点曲线，从这里听";
  }
  function cancel() {
    clearPreview();
    draw(pos);
  }
  function hear() {
    cancel();
    if (version === id && seek.isConnected && page === "feedback" && !modal().open && !$("#cover")?.open)
      start(aim, b, "spot", a);
  }
  function locate(e) {
    const box = seek.getBoundingClientRect();
    move(a + (b - a) * (e.clientX - box.left) / box.width, pointer == null);
  }
  seek.onpointerdown = e => {
    if (!e.isPrimary || e.button !== 0 || pointer != null) return;
    pointer = e.pointerId;
    seek.setPointerCapture(pointer);
    locate(e);
  };
  seek.onpointermove = e => {
    if (pointer === e.pointerId || (pointer == null && e.pointerType === "mouse" && !playing && !e.buttons))
      locate(e);
  };
  seek.onpointerleave = () => { if (pointer == null) cancel(); };
  seek.onpointercancel = seek.onlostpointercapture = e => { if (pointer === e.pointerId) cancel(); };
  seek.onpointerup = e => {
    if (pointer !== e.pointerId) return;
    locate(e);
    hear();
  };
  seek.onblur = cancel;
  seek.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const step = e.shiftKey ? 1 : .1;
    const targets = { Home:a, End:last, ArrowLeft:aim-step, ArrowRight:aim+step,
      ArrowDown:aim-step, ArrowUp:aim+step, PageUp:aim+1, PageDown:aim-1 };
    if (Object.hasOwn(targets, e.key)) move(targets[e.key]);
    else if (e.key === "Escape") cancel();
    else if (e.key === "Enter" || e.key === " ") {
      if (!e.repeat) {
        if (e.key === " " && playing) pause();
        else if (e.key === " " && preview == null && paused && action === "spot") play();
        else hear();
      }
    } else return;
    e.preventDefault();
    e.stopPropagation();
  };
}

function practicePage() {
  $("#content").innerHTML = `<section class="feedback-page local-result">
    <div class="result-source"><span title="${esc(track.name)}">${esc(track.name)}</span><span class="times num"></span></div>
    <div class="result-card">
      <div class="result-top">
        <div class="result-nav">${bt("prev", "上一段", "left")}<span></span>${bt("next", "下一段", "right")}</div>
        <div aria-live="polite"><h1></h1><p></p></div>
      </div>
      <div class="result-trace"></div>
      <button class="result-unmute" data-act="unmutePractice" hidden>
        ${ic("silent")}<span>声迹已静音</span><b></b>${ic("vol")}
      </button>
      <div class="result-actions"></div>
      <small class="result-rate" role="status" hidden></small>
      <div class="result-more">
        <span class="result-evidence"></span>
        ${bt("studio", "完整分析", "studio", "labelBtn", true)}
        <button class="labelBtn" data-act="resultMore" aria-expanded="false" aria-controls="resultTools">${ic("list")}更多操作</button>
      </div>
      <div id="resultTools">
        ${bt("sing", "分段跟唱", "head", "labelBtn", true)}
        <span class="result-context">${bt("context", "带前后听", "head", "labelBtn", true)}</span>
        ${bt("marks", "收藏片段", "save", "labelBtn", true)}
      </div>
    </div>
  </section>`;
  readout();
}

// A selection is at least 10 ms (160 samples). Attach a smaller remainder
// to the preceding five seconds so choosing it cannot clamp back a page.
function practiceGrid(take, seconds = 0) {
  const samples = take.x.length, size = 5 * 16000;
  const count = Math.max(1, Math.floor(samples / size) + (samples % size >= 160 ? 1 : 0));
  const part = Math.min(count - 1, Math.floor(Math.round(seconds * 16000) / size));
  const range = i => ({ first: i * size, last: i + 1 === count ? samples : (i + 1) * size });
  return { count, part, range };
}

function practiceSummary(d) {
  // A failed selection has no verdict. Continue with other candidates.
  if (d && pendingPick?.version === version) pendingPick.selected?.();
  const keepListen = ["resultListen", "retryPending"].includes(document.activeElement?.dataset.act);
  const { count, part, range } = practiceGrid(track, a);
  const { first, last } = range(part);
  const standard = a === first / 16000 && b === last / 16000;
  const ending = standard && part > 0 && last - first < 16000;
  const beforeEnd = part + 2 === count && track.x.length - last < 16000;
  const hasNextPhrase = part + 1 < count && !beforeEnd;
  $(".local-result .times").textContent = tm(a, 1) + " – " + tm(b, 1);
  const suffix = ending ? " · 收尾" : beforeEnd ? " · 下一段是收尾" : " / " + count;
  $(".result-nav span").textContent = standard ? "第 " + (part + 1) + " 段" + suffix : "自选片段";
  labelAction($(".result-nav [data-act=next]"), beforeEnd ? "查看收尾" : "下一段");
  $(".result-nav [data-act=prev]").disabled = part === 0;
  $(".result-nav [data-act=next]").disabled = part + 1 >= count;
  const whole = a === 0 && b === track.len;
  const trace = $(".result-trace");
  trace.replaceChildren();
  const fragmented = d && practiceTrace(d, trace);
  const title = d?.unavailable && !d.clipped ? "这段听不清连续的人声" :
    fragmented ? "先听听这段录音" : d?.noIssue ? "这一段可以直接跟练" : d?.issue;
  $(".result-top h1").textContent = title || "正在分析这一段…";
  const retry = hasNextPhrase ? "换下一段试试，也可以重新录一段清唱。" : "重新选一段，或录一段连续的清唱。";
  $(".result-top p").textContent = d?.unavailable && !whole && !d.clipped ? d.why + retry :
    fragmented ? "线断得很碎，不用跟着它唱高唱低。要是听不清歌声，找个安静的地方再唱一次。" :
    d?.noIssue ? "听一遍，试着跟唱，再对比起音和收尾。" : d?.how || "";
  if (ending && d?.short)
    $(".result-top p").textContent = "回听会从前一秒开始。想把前面一句一起分析，点「扩大选段」。";
  $(".result-context").hidden = !!d?.short;
  $(".result-evidence").innerHTML = d ? bt("detail", "分析依据", "right", "labelBtn", true) : "";
  const controls = $(".result-actions");
  controls.replaceChildren();
  if (!d) {
    $(".result-top p").textContent = "不用等结果，现在就能听这一段。";
    $(".result-trace").innerHTML = sectionPanel();
    controls.innerHTML = bt("resultListen", "先听这一段", "play", "btn solid", true);
    paintSectionWait();
    syncPracticeButtons();
    if (keepListen) focusSectionListen();
    return;
  }
  const newRecording = d.unavailable || d.clipped;
  const replaceWhole = whole && newRecording;
  const chooseAgain = replaceWhole || d.unavailable || !d.spot;
  const listen = bt("resultListen", practiceListenLabel(d), "play", chooseAgain ? "btn" : "btn solid", true);
  let next;
  if (d.failed) next = bt("reanalyze", "重新分析", "repeat", "btn solid", true);
  else if (d.short) {
    next = track.len < 1 ? bt("practiceImport", "换一段录音", "plus", "btn", true)
      : bt("resultExpand", "扩大选段", "expand", "btn", true);
  } else if (replaceWhole) {
    next = track.fromFile ? bt("practiceImport", "换一段录音", "plus", "btn solid", true)
      : bt("quickRecord", "重新录音", "mic", "btn solid result-retry", true);
  } else if (chooseAgain) {
    next = hasNextPhrase ? bt("next", "换下一段", "right", "btn solid", true)
      : bt("studio", "重新选段", "cut", "btn solid", true);
  } else next = bt("resultLoop", "循环练这句", "repeat", "btn", true);
  controls.innerHTML = (chooseAgain ? next + listen : listen + next) + bt("resultSpeed", "慢放 0.75×", "sequence", "labelBtn", true);
  if (newRecording) {
    if (!replaceWhole || track.fromFile)
      controls.insertAdjacentHTML("beforeend", bt("quickRecord", track.fromFile ? "录一段清唱" : "重新录音", "mic", "labelBtn result-retry", true));
  } else if (typeof startQuickRecording === "function") {
    const long = Math.round(b * 16000) - Math.round(a * 16000) > retryLimit * 16000;
    const label = d.short ? "重新录一段" : long ? "选一句再唱" : "再唱一次";
    controls.insertAdjacentHTML("beforeend", `<button class="labelBtn result-retry">${ic(long ? "cut" : "mic")}${label}</button>`);
    $(".result-retry").onclick = e => {
      e.stopPropagation();
      startQuickRecording(!d.short);
    };
  }
  syncPracticeButtons();
  if (keepListen) focusSectionListen();
}

function showResultTools(open) {
  $(".local-result").classList.toggle("show-tools", open);
  const button = $("[data-act=resultMore]");
  button.setAttribute("aria-expanded", String(open));
  button.innerHTML = ic("list") + (open ? "收起操作" : "更多操作");
}

function practiceListenLabel(d) {
  if (!d) return "先听这一段";
  return d.noIssue || d.unavailable || d.failed ? "听这一段" : d.target || "回听片段";
}

// Share pause/resume with the player. Never resume the whole song or
// a previous range when someone chooses a different practice action.
function practicePlayback() {
  if (!playing && !(paused && pos < until - .001)) return;
  if (action === "spot") return "resultListen";
  if (listenFrom !== a || until !== b) return;
  if (action === "range" && loop) return "resultLoop";
  if (action === "once") return "resultListen";
}
function syncPracticeButtons() {
  const control = practicePlayback();
  // Keep a pause control reachable for keyboard/queue playback, without
  // expanding the full player when an inline control already handles it.
  if (playing && $(".local-result:not(.show-tools)") &&
      !(control && $(".result-actions [data-act=" + control + "]"))) {
    // A suggestion for another phrase cannot pause the current selection.
    const pick = practicePicks.get(track);
    const onPick = pick && pick.start === a && pick.end === b &&
      (action === "once" || (action === "range" && loop)) &&
      $(".practice-pick:not([hidden]) [data-pick]");
    if (!onPick) showResultTools(true);
  }
  const listen = $(".local-result [data-act=resultListen]");
  if (!listen) return;
  function toggle(button, active, label, icon) {
    if (!button) return;
    button.toggleAttribute("data-playing", active);
    if (button.getAttribute("aria-label") === label) return;
    labelAction(button, label);
    button.innerHTML = ic(active ? "pause" : icon) + `<span>${label}</span>`;
  }
  const hearing = control === "resultListen", looping = control === "resultLoop";
  const verb = playing ? "暂停" : "继续";
  toggle(listen, playing && hearing, hearing ? verb + (action === "once" ? "试听" : "回听") : practiceListenLabel(report), "play");
  toggle($("[data-act=resultLoop]"), playing && looping, looping ? verb + "循环" : "循环练这句", looping ? "play" : "repeat");
  const shortPhrase = playing ? canStretch(started, until)
    : paused && control ? canStretch(pos, until) : canStretch(a, b);
  const slow = $("[data-act=resultSpeed]");
  if (slow) {
    toggle(slow, false, rate === 1 ? "调慢到 0.75×" : "恢复原速", "sequence");
    slow.title = rate !== 1 ? "用录音时的速度和音高回听" : shortPhrase
      ? "把这句放慢，尽量保持原来的音高" : "这段慢放会变低，建议选一句再跟唱";
    slow.setAttribute("aria-description", slow.title);
    slow.classList.toggle("adjusted", rate !== 1);
  }
  const hint = $(".result-rate");
  const preserve = temporaryRate && (playing ? source.buffer === slowClip?.buffer : shortPhrase);
  const message = slowJob ? "正在准备慢听，点暂停可以取消。" :
    rate === 1 ? "" : rate + "× " + (preserve ? "慢听，尽量保持原来的音高"
    : rate < 1 ? "慢放，听起来会低一些" : "快放，听起来会高一些") +
    "。录音和曲线没变。" + (temporaryRate ? "换一份录音会恢复原速。" : "");
  hint.hidden = !message;
  if (hint.textContent !== message) hint.textContent = message;
}

function feedbackPage() {
  geo = null;
  if (!isDemo()) return practicePage();
  $("#content").innerHTML = `<section class="feedback-page">
    <div class="feedback-take">
      ${image(track)}
      <div><small>VT–${serial()}　/　${isDemo() ? "合成示范" : "本地音频"}</small>
      <h2>${esc(track.name)}</h2><span class="times num"></span></div>
    </div>
    <div class="feedback-plan">
      <h1>反馈与跟练</h1>
      <div class="feedback-copy" aria-live="polite"></div>
      <div class="row">${bt("context", "带前后听", "head", "btn", true)}
      ${bt("sing", isDemo() ? "同步练唱" : "分段练唱", "mic", "btn solid", true)}</div>
    </div>
  </section>`;
  readout();
}
function feedbackSummary(d) {
  if ($(".local-result")) return practiceSummary(d);
  $(".feedback-page .times").textContent = tm(a, 1) + " – " + tm(b, 1);
  $(".feedback-copy").innerHTML = !d ? "<p>正在本机分析选区…</p>" :
    `<section><div class="spread"><b>01　${esc(d.issue)}</b>
       ${bt("detail", "依据与反馈", "right", "labelBtn", true)}</div>
       <p>${esc(d.why)}</p>
       ${bt("spot", d.target || "回听选区", "play", "hear", true)}</section>
     <section><b>02　${d.short ? "听完整句" : d.unavailable ? "重新选段" : "下一遍怎么唱"}</b>
       <p>${esc(d.how)}</p>
       ${d.short && track.len < 1 ? bt("import", "换一段录音", "plus", "hear", true) :
         d.short ? bt("sentence", "选整句", "cut", "hear", true) :
         d.unavailable || !d.spot ? bt("studio", "返回工作台选段", "studio", "hear", true) :
         bt("practice", "循环练这一句", "repeat", "hear", true)}</section>`;
}
// Only the section Worker can establish a finding. Imported pitch frames
// merely schedule up to four five-second checks across the voiced material.
function practiceCandidates(take) {
  const blocks = [], { count, range } = practiceGrid(take);
  for (let part = 0; part < count; part++) {
    const { first, last } = range(part);
    if (last - first < 16000) continue;
    let voiced = 0;
    for (let i = first / 160; i * 160 < last; i++) if (take.frames[i]?.f > 0) voiced++;
    if (voiced) blocks.push({ first, last, voiced });
  }
  const slots = [];
  blocks.forEach((block, i) => {
    const slot = Math.floor(i * Math.min(4, blocks.length) / blocks.length);
    if (!slots[slot] || slots[slot].voiced < block.voiced) slots[slot] = block;
  });
  return slots;
}

const practicePicks = new WeakMap();
const viewedTakes = new WeakSet();
let pendingPick;
function pickReason(out) {
  if (!out.eligibility?.referenceRanges?.length || out.metrics?.clipped !== false) return;
  const issue = out.guidance?.issues?.[0];
  const reasons = {
    breath: "长音中间有几次变轻，听听是不是想这样唱。",
    pressed: "声音突然变重了，听听前后的差别。",
    accent: "这里突然变响了，听听重音是不是落在想强调的字上。",
    transition: "声音突然变亮或变暗，听听是不是刚好换了字。",
    drift: "长音的高低有变化，听听开头和结尾。",
    power: "高音的轻重值得对比，听听唱上去时的变化。",
    air: "这里的气声比较明显，听听是不是想要的效果。",
  };
  if (issue && Object.hasOwn(reasons, issue.kind) && Number.isFinite(issue.priority) &&
      issue.start >= out.start && issue.end <= out.end && issue.start < issue.end)
    return { reason: reasons[issue.kind], priority: issue.priority };
  return { reason: "这段有连续的声音，适合跟唱一遍。", priority: -1 };
}

function syncPracticePick() {
  if (pendingPick && pendingPick.version !== version) pendingPick.cancel();
  const pick = practicePicks.get(track);
  if (!pick) return;
  const undo = $(".practice-pick [data-pick-undo]");
  if (undo && Number(undo.dataset.pickUndo) !== version) undo.remove();
  const panel = $(".practice-pick");
  // An automatic skip calls sync() before the pending card has been rendered.
  const heading = panel?.querySelector(".pick-label");
  if (!heading) return;
  const same = a === pick.start && b === pick.end;
  // A neutral recommendation of this exact phrase would duplicate the
  // main controls. Retain an undo action or the button the singer just used.
  const title = undo?.isConnected ? "已跳过开头" : same ? "正在练这段" : "推荐练习";
  if (heading.textContent !== title) heading.textContent = title;
  if (!same) delete panel.dataset.chosen;
  panel.hidden = same && pick.priority < 0 && !panel.dataset.chosen && !undo?.isConnected;
  const current = same && (playing || (paused && pos < until - .001));
  for (const button of all(".practice-pick [data-pick]")) {
    const repeat = button.dataset.pick === "loop";
    const active = current && (repeat ? action === "range" && loop : action === "once");
    const label = active ? (playing ? "暂停" : "继续") + (repeat ? "循环" : "试听") : repeat ? "循环练习" : same ? "听这段" : "试听推荐";
    button.classList.toggle("listening", active);
    if (button.textContent === label) continue;
    button.innerHTML = ic(active && playing ? "pause" : repeat ? "repeat" : "play") + label;
  }
}

function offerPracticePick(firstView) {
  const take = track;
  // The existing result already covers this entire take.
  if (a === 0 && b === take.len && take.len <= 5) return;
  if (isDemo() || take.mode !== "dry" || take.x.length < 16000 ||
      (typeof hasRetryPair === "function" && hasRetryPair(take))) return;
  // Asynchronous suggestions must not push a control out from under the pointer.
  const host = $(".local-result .result-card, .feedback-plan h1");
  if (!host) return;
  const panel = document.createElement("aside");
  panel.className = "practice-pick";
  panel.setAttribute("aria-label", "推荐练习");
  panel.setAttribute("aria-live", "polite");
  function render(pick, skipped = false) {
    if (!pick) return panel.remove();
    panel.innerHTML = `<div><div class="pick-heading">
      <strong>${ic("studio")}<span class="pick-label">推荐练习</span><span class="num">${tm(pick.start)} – ${tm(pick.end, !Number.isInteger(pick.end))}</span></strong>
      ${skipped ? `<button data-pick-undo="${version}">回到开头</button>` : ""}</div>
      <p>${esc(pick.reason)}</p></div><div class="pick-actions">
      <button data-pick="listen"></button><button data-pick="loop"></button></div>`;
    panel.onclick = e => {
      if (!panel.isConnected || track !== take) return;
      if (e.target.closest("[data-pick-undo]")) return restoreSelection(true);
      const button = e.target.closest("[data-pick]");
      if (!button) return;
      if (button.classList.contains("listening")) return play();
      panel.dataset.chosen = "true";
      if (a !== pick.start || b !== pick.end) choose(pick.start, pick.end);
      if (button.dataset.pick === "loop") act("practice");
      else start(a, b, "once", a);
    };
    syncPracticePick();
  }
  const cached = practicePicks.get(take);
  if (cached === null) return;
  host.after(panel);
  if (cached) return render(cached);
  const blocks = practiceCandidates(take);
  if (!blocks.length) {
    practicePicks.set(take, null);
    return panel.remove();
  }
  panel.innerHTML = `${ic("studio")}正在挑选可以跟唱的片段…`;
  // Only a fresh, untouched landing can skip a pitchless opening. Even a
  // dismissed dialog or a seek back to zero counts as user interaction.
  let untouched = firstView && a === 0 && b === 5 && take.frames.slice(0, 500).every(frame => frame.f === 0);
  const watch = new AbortController();
  if (untouched) for (const event of ["pointerdown", "keydown", "input", "click", "wheel"])
    document.addEventListener(event, () => { untouched = false; }, { capture: true, passive: true, signal: watch.signal });
  const source = "practice-pick-" + index;
  let probe, best = null;
  const job = pendingPick = { version, cancel };
  const timeout = setTimeout(cancel, 15000);
  function stopProbe() {
    watch.abort();
    clearTimeout(timeout);
    probe?.terminate();
    if (pendingPick === job) pendingPick = null;
  }
  function cancel() {
    stopProbe();
    panel.remove();
  }
  function next() {
    if (!blocks.length) {
      stopProbe();
      practicePicks.set(take, best);
      const skip = untouched && best && best.start > 0 && !action && !playing && !paused &&
        pos === 0 && seekPreview == null && !$("dialog[open]") && !selections.has(take);
      // Go through the regular selection and undo history. Never promote a
      // background report or trigger playback on the user's behalf.
      if (skip) choose(best.start, best.end);
      render(best, skip);
      return;
    }
    try {
      if (!probe) {
        probe = makeWorker();
        probe.onerror = probe.onmessageerror = cancel;
        probe.onmessage = received;
      }
      const { first, last } = blocks[0];
      const x = take.x.slice(first, last);
      probe.postMessage({ x, first, mode: take.mode, recheck: true, entryNote: 67,
        ctx: { source, bpm: take.bpm }, words: [], score: [] }, [x.buffer]);
    } catch { cancel(); }
  }
  function rank(out) {
    const result = out && pickReason(out);
    if (result && (!best || result.priority > best.priority))
      best = { start: out.start, end: out.end, ...result };
  }
  function received({ data }) {
    if (pendingPick !== job) return;
    if (data.error || take !== track || job.version !== version || !panel.isConnected || page !== "feedback")
      return cancel();
    const out = data.out;
    if (!out) return;
    const { first, last } = blocks.shift();
    if (out.source !== source || out.mode !== take.mode || out.start !== first / 16000 ||
        out.end !== last / 16000 || out.sampleRate !== 16000 || !validSectionFrames(out, first, last))
      return cancel();
    rank(out);
    next();
  }
  // The landing selection is already being checked on these exact samples.
  // Reuse its verdict once, never a stored report on a later selection.
  if (firstView && worker && blocks[0].first / 16000 === a && blocks[0].last / 16000 === b) {
    blocks.shift();
    job.selected = out => {
      job.selected = null;
      if (pendingPick !== job || take !== track || job.version !== version || !panel.isConnected)
        return cancel();
      if (out?.mode === take.mode) rank(out);
      next();
    };
  } else next();
}

function paint() {
  browseLine = null;
  if (rounds && page !== "sing") stop();
  drag = null;
  if (mixSource !== track) {
    clearMixMap();
    mixSource = track;
    if (modal().open && $(".mixMap")) modal().close();
  }
  const previous = document.body.dataset.screen;
  // On popstate the URL already matches. Do not append another entry.
  if (previous && location.hash !== viewHashes[page] && !(page === "home" && !location.hash))
    history.pushState(page === "sing" ? { singOrigin } : null, "", viewHashes[page]);
  document.body.dataset.screen = page;
  document.body.classList.toggle("editor", page === "studio");
  document.body.classList.toggle("focus", page === "sing");
  discPalette(track);
  head();
  bottom();
  pendingPick?.cancel();
  const firstView = !viewedTakes.has(track);
  viewedTakes.add(track);
  if (page === "studio") studio();
  else if (page === "feedback") {
    feedbackPage();
    offerPracticePick(firstView);
  } else deck();
  sync();
  if (page === "studio" || page === "feedback") bindDesk();
  showRetry();
  window.scrollTo(0, 0);
  if (!pageTransition && previous && previous !== page) {
    const studioChange = !screens.includes(previous) || !screens.includes(page);
    const dir = screens.indexOf(page) > screens.indexOf(previous) ? 1 : -1;
    // Keep touch targets stationary during narrow-screen page transitions.
    const slide = studioChange ? "translateY(22px)" : "translateX(" + dir * 30 + "px)";
    reveal(studioChange ? $("#content") : $(".paper"), innerWidth > 900 ? slide : "none");
  }
}
// Each selection owns one Worker. Ignore replies from retired jobs.
function check(onResult) {
  let id = ++version;
  if (sectionWait) clearTimeout(sectionWait.timer);
  sectionWait = null;
  if (worker) worker.terminate();
  worker = null;
  const x1 = Math.round(a * 16000),
    x2 = Math.round(b * 16000);
  if (x2 - x1 < 16000) {
    report = {
      title: "仅回听",
      issue: "片段不足一秒",
      status: "短音",
      why: "已保留音高和时间位置，暂不单独评价唱法。",
      how: "听听前后怎样衔接，或者选取完整的一句。",
      info: "独立选段短于一秒时，不启动技巧点评。实际片段共 " + (x2 - x1) + " 个采样点。",
      target: "带前后听",
      spot: [Math.max(0, a - 1), Math.min(track.len, b + 1)],
      short: true,
    };
    return;
  }

  report = null;
  const take = track, source = "take-" + index, mode = take.mode || "dry";
  const segment = take.x.slice(x1, x2);
  let job = null, settled = false;
  function current() {
    return !settled && version === id && worker === job && track === take &&
      "take-" + index === source && (take.mode || "dry") === mode &&
      Math.round(a * 16000) === x1 && Math.round(b * 16000) === x2;
  }
  function finish() {
    settled = true;
    job?.terminate();
    worker = null;
  }
  function valid(out) {
    const start = x1 / 16000, end = x2 / 16000;
    const inside = row => Number.isFinite(row?.start) && Number.isFinite(row.end) &&
      row.start >= start && row.end <= end && row.start < row.end;
    return out?.source === source && out.mode === mode && out.sampleRate === 16000 &&
      out.start === start && out.end === end && out.eligibility?.target?.start === start &&
      out.eligibility.target.end === end && Array.isArray(out.eligibility.referenceRanges) &&
      out.eligibility.referenceRanges.every(inside) &&
      validSectionFrames(out, x1, x2) &&
      Array.isArray(out.events) && out.events.every(e => e && typeof e === "object") &&
      Array.isArray(out.limitations) &&
      Array.isArray(out.highs) && out.highs.every(h => inside(h) && Number.isFinite(h.hz) && h.mix) &&
      Array.isArray(out.guidance?.issues) && out.guidance.issues.every(inside);
  }
  const fail = () => {
    if (!current()) return;
    finish();
    report = {
      failed: true,
      title: "未能分析",
      issue: "这次没能分析",
      status: "无法判断",
      why: "没能确认这段声音的分析结果。",
      how: "录音还在。可以先听这一段，或点「重新分析」再试一次。",
    };
    readout();
  };
  try {
    job = worker = makeWorker();
    job.onerror = job.onmessageerror = fail;
    job.onmessage = ({ data }) => {
      if (!current()) return;
      if (data?.error) return fail();
      if (Number.isFinite(data?.p) && data.out == null) return;
      const out = data?.out;
      if (!valid(out)) return fail();
      finish();
      onResult?.(out);
      // Voiced coverage alone cannot establish continuous support for coaching.
      if (out.eligibility.referenceRanges.length === 0) {
        report = {
          frames: out.frames,
          clipped: out.metrics?.clipped === true,
          title: "暂不判断",
          issue: "发声依据不足",
          status: "仅供回听",
          why: out.eligibility.reason,
          how: "请重新框选一段有连续发声的清唱，至少保留一秒。",
          target: "回听选区",
          spot: [a, b],
          unavailable: true,
        };
        readout();
        return;
      }
      const highs = out.highs.length > 1 ? out.highs.slice().sort((x, y) => x.start - y.start).map((z, i) => ({
          start: z.start,
          end: z.end,
          label: "第 " + (i + 1) + " 段 · " + pitch(Math.round(midi(z.hz))) + "　" + tm(z.start, 1) + " – " + tm(z.end, 1),
          description: [
            z.mix.result || "暂不判断",
            "力度 " + (z.mix.strength || "暂不细分"),
            "音色 " + (z.mix.color || "暂不细分"),
          ].join(" · "),
          evidence: z.mix.evidence || "暂无补充依据。",
        })) : null,
        h = highs ? null : out.highs[0],
        m = h?.mix,
        ad = out.guidance.issues[0],
        reliable = out.metrics.voicedPct >= 35;
      report = {
        frames: out.frames,
        clipped: out.metrics?.clipped === true,
        noIssue: reliable && !ad,
        title: reliable ? (highs ? "逐段查看" : m?.result || "无持续高音") : "暂不判断",
        note: highs ? highs.length + " 段" : h ? pitch(Math.round(midi(h.hz))) : "",
        highs,
        reviews: reviewRows(out.guidance.issues, x1, x2),
        strength: m?.strength,
        tip: starterTip(ad),
        limited: !ad && !reliable,
        color: m?.color,
        issue: ad?.title || (reliable ? "暂无明确复听点" : "有效人声较少"),
        status: ad ? "建议复听" : "选区观察",
        why: ad?.evidence || out.limitations[0] || "可复听当前片段。",
        how: ad?.advice || ad?.practice || (highs ? "打开判断依据，逐段回听高音，分别比较力度和音色。" : "选择人声清楚且持续的片段，检查起音和收尾。"),
        info: [
          h ? "主高音范围 " + tm(h.start, 1) + " – " + tm(h.end, 1) : "",
          m?.evidence,
          ...out.limitations,
        ]
          .filter(Boolean)
          .join("。"),
        target: ad ? "听这一处" : "回听选区",
        spot: ad ? [Math.max(a, ad.start - 0.3), Math.min(b, ad.end + 0.3)] : [a, b],
      };
      readout();
    };
    watchSection(job, id);
    job.postMessage(
      {
        x: segment,
        mode,
        entryNote: 67,
        ctx: { source, bpm: take.bpm },
        words: [],
        score: isDemo() ? track.notes.map((n) => ({ start: n.start, end: n.end, midi: n.n })) : [],
        recheck: true,
        first: x1,
      },
      [segment.buffer],
    );
  } catch {
    fail();
  }
}
// section.js returns absolute frame times at a 160-sample hop. Check the
// integer sample origin, including the last partial frame. A sparse array
// cannot be checked with Array.every because it skips missing elements.
function validSectionFrames(out, first, last) {
  const count = Math.ceil((last - first) / 160);
  const { frames, metrics } = out;
  if (!Array.isArray(frames) || !count || frames.length !== count ||
      metrics?.sampleCount !== last - first || metrics.frameCount !== count ||
      !Number.isFinite(metrics.voicedPct) || metrics.voicedPct < 0 || metrics.voicedPct > 100)
    return false;
  for (let i = 0; i < count; i++) {
    const f = frames[i];
    if (f?.t !== (first + 160 * i) / 16000 || !Number.isFinite(f.db) ||
        !Number.isFinite(f.f) || f.f < 0) return false;
  }
  return true;
}
// A stalled job may still finish. Only a user's explicit retry replaces it.
let sectionWait;
function watchSection(job, id) {
  if (!job.addEventListener) return;
  const current = () => version === id && worker === job && !report;
  const state = sectionWait = { value: null, stalled: false };
  function arm() {
    clearTimeout(state.timer);
    state.timer = setTimeout(() => {
      if (!current()) return;
      state.stalled = true;
      paintSectionWait();
    }, 8000);
  }
  arm();
  job.addEventListener("message", ({ data }) => {
    if (!current()) {
      clearTimeout(state.timer);
      return;
    }
    const p = data?.p;
    if (!Number.isFinite(p) || p < 0 || p > 1 || p <= (state.value ?? -1)) return;
    state.value = p;
    state.stalled = false;
    arm();
    paintSectionWait();
  });
}
function sectionPanel() {
  return `<div class="analysis-wait">
    <div class="wait-caption" aria-live="off"><span>正在本机分析</span><strong class="num"></strong></div>
    <div role="progressbar" aria-label="这一段的分析进度"><i></i></div>
    <div class="wait-recovery" hidden>
      <span role="status">有一会儿没动了。可以继续等，或再试一次。</span>
      ${bt("retryPending", "重新分析", "repeat", "btn", true)}
    </div>
  </div>`;
}
function paintSectionWait() {
  const panel = $(".analysis-wait");
  if (!panel || !sectionWait) return;
  const { value, stalled } = sectionWait, bar = panel.querySelector('[role="progressbar"]');
  if (value != null) {
    const percent = value === 1 ? 100 : Math.min(99, Math.round(value * 100));
    if (bar.getAttribute("aria-valuenow") !== String(percent)) {
      bar.setAttribute("aria-valuenow", percent);
      bar.firstElementChild.style.width = percent + "%";
      panel.querySelector("strong").textContent = percent + "%";
    }
  }
  const recovery = panel.querySelector(".wait-recovery");
  if (!stalled && recovery.contains(document.activeElement)) focusSectionListen();
  recovery.hidden = !stalled;
}
function focusSectionListen() {
  $(".local-result [data-act=resultListen], .ruler [data-act=studioOnce]")?.focus({ preventScroll: true });
}
// Keep corrections on this recording, separate from the original analysis.
const feedbackByTrack = new WeakMap();
const feedbackChoices = ["认可", "位置不准", "判断不符", "暂不确定"];
function getFeedback(row) {
  return feedbackByTrack.get(track)?.get(row.key) || "";
}
function setFeedback(row, value) {
  if (!row || (value !== "" && !feedbackChoices.includes(value))) return;
  if (!value) {
    feedbackByTrack.get(track)?.delete(row.key);
    return;
  }
  if (!feedbackByTrack.has(track)) feedbackByTrack.set(track, new Map());
  feedbackByTrack.get(track).set(row.key, value);
}
// Keep the listening prompt separate from the original finding and its feedback key.
function reviewPrompt(issue) {
  const tip = typeof starterTip === "function" && starterTip(issue);
  if (tip) return tip;
  const prompt = {
    sync: ["先对一下时间", "听听参考旋律和录音是不是从不同的地方开始了。"],
    tune: ["先对一下调", "听听整句是不是都比参考旋律高一点或低一点。"],
    pitch: ["这个音唱得一样高吗？", "听听这个音唱稳以后，和参考旋律差多少。"],
    timing: ["这个音什么时候开始？", "跟着节拍点点头，听听这个音进得早还是晚。"],
    drift: ["长音的高低变了吗？", "听听开头和结尾是不是一样高。故意滑过去也会这样。"],
    power: ["听听唱得响的地方", "这里加重是你想要的吗？再听听下一个字能不能顺着接上。"],
    air: ["听听有没有气声", "这个音里有没有轻轻的呼气声？也可能是录音里的杂音。"],
    accent: ["这个字突然变响了吗？", "听听前后两个字的音量。也可能是你想突出的重音。"],
    transition: ["声音突然变了吗？", "听听前后两个音，声音有没有突然变亮或变闷？换字也可能这样。"],
    breath: ["长音忽大忽小吗？", "听听同一个音中间，声音有没有变轻又变响。"],
    pressed: ["声音突然变重了吗？", "听听同一个音里，有没有一小段更响、听起来更硬。"],
  }[issue.kind];
  const [title, listen] = Array.isArray(prompt) ? prompt :
    ["这里听起来怎么样？", "回听这小段，看看和你想唱的效果是否一样。"];
  return { title, listen };
}
function reviewRows(issues, x1, x2) {
  return issues.map((issue) => {
    const start = Math.max(a, issue.start), end = Math.min(b, issue.end);
    const label = tm(start, 1) + " – " + tm(end, 1);
    const lines = [
      ["依据", issue.evidence],
      ["可能原因", issue.cause],
      ["练习", issue.advice || issue.practice],
      ["复验", issue.check],
    ].filter(([, value]) => value).map(([name, value]) => name + " · " + value);
    const key = JSON.stringify([x1, x2, start, end, issue.kind, issue.title, issue.evidence]);
    return { key, start, end, label, title: issue.title, lines, prompt: reviewPrompt(issue) };
  }).filter((row) => row.end > row.start);
}
let currentReview = null;
function hearReview(button) {
  const row = report?.reviews?.[+button.dataset.review];
  if (!row || !modal().open) return;
  const same = currentReview?.button === button;
  currentReview?.finish();
  if (same) return;

  pause();
  const saved = pos, name = button.getAttribute("aria-label");
  start(row.start, row.end, "spot", saved);
  const node = source;
  function closed() {
    if (!modal().open) finish();
  }
  function finish() {
    if (currentReview?.finish !== finish) return;
    currentReview = null;
    modal().removeEventListener("close", closed);
    node.removeEventListener("ended", finish);
    button.setAttribute("aria-pressed", "false");
    button.setAttribute("aria-label", name);
    button.querySelector("svg")?.replaceWith(playIcon);
    if (source === node) {
      stop();
      pos = saved;
      sync();
    }
  }
  const playIcon = button.querySelector("svg");
  if (playIcon) playIcon.outerHTML = ic("pause");
  button.setAttribute("aria-pressed", "true");
  button.setAttribute("aria-label", "停止" + name);
  currentReview = { button, finish };
  node.addEventListener("ended", finish);
  modal().addEventListener("close", closed);
}
function reviewDetails(rows) {
  if (!rows?.length) return "";
  return `<h3>听一听这 ${rows.length} 处</h3><p>反馈只在本页保留，随报告导出。选“未标记”可撤销。</p>
    ${rows.map((row, i) => `<section class="reviewItem">
      <h4>${i + 1} · ${esc(row.prompt.title)}</h4>
      <p>${esc(row.prompt.listen)}</p>
      <div class="reviewActions">
        <button class="hear" aria-pressed="false" data-review="${i}" aria-label="回听第 ${i + 1} 处 ${row.label}">${ic("play")}回听 ${row.label}</button>
        <label>我的反馈<select data-feedback="${i}" aria-label="第 ${i + 1} 处反馈">
          ${["", ...feedbackChoices].map((v) => `<option value="${v}"${getFeedback(row) === v ? " selected" : ""}>${v || "未标记"}</option>`).join("")}
        </select></label>
      </div>
      <details class="reviewEvidence"><summary>查看依据和练法</summary>
        <strong>${esc(row.title)}</strong>
        ${row.lines.map(line => `<p>${esc(line)}</p>`).join("")}
      </details>
    </section>`).join("")}`;
}
function reviewText(rows) {
  return (rows || []).flatMap((row, i) => {
    const feedback = getFeedback(row);
    return ["第 " + (i + 1) + " 处 · " + row.label + " · " + row.title, ...row.lines,
      feedback && "我的反馈 · " + feedback];
  });
}
const selections = new WeakMap();
// Describe a listening experiment, not a verdict. Keep the original evidence
// and advice on report for the detail view, corrections and text export.
function starterTip(issue) {
  const tip = (title, listen, practice) => ({ title, listen, practice });
  switch (issue?.kind) {
    case "transition":
      return tip("这里的声音突然变了吗？",
        "听听前后两个音，有没有突然变亮或变闷？换字也可能这样。",
        "照着原来的旋律，把这两个音都唱成“啊”。再换回原词，听哪一遍接得更顺。");
    case "pressed":
      return tip("这个音中间突然变重了吗？",
        "听听声音变响的那一下，有没有听起来更硬。",
        "想唱得更柔和，就把那一下唱轻一点，听听前后是否更顺。不舒服就先停下。");
    case "breath":
      return tip("长音中间有没有忽强忽弱？",
        "从开头听到结尾，留意声音有没有变小、断开或晃动。",
        "用舒服的音量把这个音唱短一点。听听结尾稳不稳，再慢慢唱长。");
    case "power":
      return tip("高音和下一声接得顺吗？",
        "听听高音有多响，再听后面一个音。想突出高音也可以保留。",
        "保持和麦克风的距离，只把高音唱轻一点。对比两遍，听听音高有没有变。");
    case "accent":
      return tip("这里突然变响了吗？",
        "听听是哪个字变响了，也可能是鼓点或麦克风靠近了。",
        "如果不想强调这个字，保持和麦克风的距离，唱轻一点，再听它和前一个字的音量。");
    case "air":
      return tip("声音里有轻轻的气声吗？",
        "听这个音的中间，有没有像吹风的声音。录音里的杂音也会有这种效果。",
        "如果想唱得清楚些，用同样的音量再唱一遍，听听中间的风声有没有变小。");
    case "drift":
      return tip("这个音越唱越高，还是越唱越低？",
        "比较长音的中间和结尾。如果本来就想滑上去或滑下来，可以保留。",
        "想唱平稳，就用“啊”唱住这个音，再听结尾和中间是不是一样高。");
    case "pitch":
      return tip("这个音和参考音一样高吗？",
        "先听参考音，再听唱稳之后的声音，暂时忽略刚开口的时候。",
        "跟着参考音轻轻哼一遍，再唱原词，听听这个音是不是更接近了。");
    case "timing":
      return tip("这个字唱早了，还是唱晚了？",
        "对照示范，听听这个字在拍子前面还是后面。",
        "先跟着拍子念一遍，再唱一遍，听听两次开口的时间是否一样。");
    case "sync":
      return tip("示范和录音对齐了吗？",
        "连续几个字都像是早了或晚了，可能是两段录音没有同时开始。",
        "先对齐第一声，再比较中间和结尾，暂时不用改变唱法。");
    case "tune":
      return tip("示范和伴奏一样高吗？",
        "如果好几个音都比示范高或低，可能是伴奏换了调。",
        "先核对伴奏的版本，再听第一句。别急着把整首歌唱高或唱低。");
    default:
      return null;
  }
}
function practiceView(d) {
  if (!d) return null;
  if (d.short) return { ...d, how: track.len < 1 ? "换一段长一点的录音，至少留一秒连续的歌声。" : d.how };
  if (d.failed) return d;
  if (!d.spot) return { ...d, issue: "这次没能分析", how: "选一段短一点的清唱再试。" };
  // A missing coaching point does not guarantee a clean recording. Keep
  // the original report and its evidence available in the detail dialog.
  if (d.clipped) return { ...d, noIssue: false, issue: "这段录得太响，声音可能失真",
    why: "有些声音超过了录音能保留的范围，听起来可能发硬。",
    how: track.fromFile ? "先听听这段文件。如果声音破了，换一段更清楚的录音。" :
      "把麦克风拿远一点，或调低录音音量，再录同一句听听。" };
  if (d.unavailable) return { ...d, issue: "没听到足够连续的人声",
    how: a !== 0 || b !== track.len ? "在有歌声的地方拖选一句，至少留一秒连续的声音。" :
      track.fromFile ? "先听听文件里有没有歌声。可以换一段人声清楚、连续唱满 1 秒的录音。" :
      "确认麦克风收到声音，再连续唱一句，至少 1 秒。" };
  if (track.mode === "mix") return { ...d, noIssue: false,
    issue: "这段有伴奏，先听听人声",
    why: "曲线也可能跟着乐器走，单看这条线不能判断你唱得准不准。",
    how: "音乐也会影响曲线。想听清自己的变化，可以关掉伴奏再录一句清唱。" };
  if (d.tip) return { ...d, issue: d.tip.title, why: d.tip.listen, how: d.tip.practice };
  if (d.limited) return { ...d, why: "这段能听清的歌声比较短。", how: "换到人声更清楚的地方，再选一句听听。" };
  if (d.reviews?.length) return { ...d, issue: "听听这里和前后有什么不同", why: "先听这一小段，再打开依据核对原始提示。", how: "照常唱一遍，和刚才这一句对比。" };
  return { ...d, issue: "这段没有特别要提醒的地方",
    why: "可以从头听到尾，留意开头和收尾是否顺畅。",
    how: d.highs ? "打开依据，分别听听这几个高音，比较哪一个更轻松。" : "再唱一遍，听听开头和收尾是否更自然。" };
}
function readout() {
  if (!$(".digest")) {
    if ($(".feedback-page")) feedbackSummary(practiceView(report));
    else brief();
    return;
  }
  $("#pname").textContent = stageTitle();
  for (const edge of all("[data-boundary]")) {
    const start = edge.dataset.boundary === "start", t = start ? a : b;
    edge.textContent = tm(t, 1);
    // Announce the same hundredths shown by the time readout, including at clamps.
    const seconds = value => (Math.round(value * 100) / 100).toFixed(2);
    edge.setAttribute("aria-valuemin", seconds(start ? 0 : a + 0.01));
    edge.setAttribute("aria-valuemax", seconds(start ? b - 0.01 : track.len));
    edge.setAttribute("aria-valuenow", seconds(t));
    edge.setAttribute("aria-valuetext", tm(t, 1) + "，方向键每步 0.01 秒");
  }
  $(".dur").textContent = sec(b - a);
  const history = selections.get(track);
  $("[data-act=undoSelection]").disabled = !history?.past.length;
  $("[data-act=redoSelection]").disabled = !history?.future.length;
  const d = practiceView(report);
  if (!d) {
    $(".digest").innerHTML = sectionPanel();
    paintSectionWait();
    return;
  }
  if (document.activeElement?.dataset.act === "retryPending") focusSectionListen();
  const tooShort = d.short && track.len < 1;
  const next = d.failed ? bt("reanalyze", "重新分析", "repeat", "hear", true)
    : tooShort ? bt("import", "换一段录音", "plus", "hear", true)
    : d.short ? bt("sentence", "选整句", "cut", "hear", true)
    : d.unavailable || !d.spot || all(".ruler [data-act=studioLoop]").length ? "" : bt("practice", "循环练这一句", "repeat", "hear", true);
  // The clip includes some lead-in. Label the actual event, as in the detail view.
  const at = d.reviews?.[0]?.start ?? a;
  const sameClip = !d.short && !d.reviews?.length && d.spot?.[0] === a && d.spot[1] === b;
  const detail = d.highs ? "查看依据 · " + d.note + "高音" : d.reviews?.length ? "查看依据与反馈" : "查看分析依据";
  const more = `<button data-act="detail" class="hint">${esc(detail)}${ic("right")}</button>`;
  $(".digest").innerHTML = `<section>
    <div class="cap">${ic("head")}先听这里
      <button class="hear${sameClip ? " same-clip" : ""}" data-act="spot">${ic("play")}${d.target || "回听选区"}　${tm(at, 1)}</button>
    </div>
    <h2>${esc(d.issue)}</h2><p>${esc(d.why)}${track.mode === "mix" && d.tip ? " 伴奏也可能影响判断。" : ""}</p>
  </section>
  <section>
    <div class="cap">${ic("target")}${d.unavailable || !d.spot || tooShort ? "接下来" : d.short ? "听完整句" : "下一遍试试"}${next || more}</div>
    <p>${esc(d.how)}</p>
    ${next ? more : ""}
  </section>`;
  if (typeof syncStudioButtons === "function") syncStudioButtons();
}
function makeWorker(script = $("#worker").textContent) {
  const u = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
  try {
    return new Worker(u);
  } finally {
    URL.revokeObjectURL(u);
  }
}
function engine() {
  if (!ctx) {
    ctx = new AudioContext();
    gain = ctx.createGain();
    gain.connect(ctx.destination);
  }
  ctx.resume();
  gain.gain.value = muted ? 0 : volume;
  return ctx;
}
function setVolume(value) {
  // Retain the last audible setting so unmute also works after dragging to zero.
  muted = value === 0;
  if (!muted) volume = value;
  level();
}
function labelAction(button, label) {
  if (button.getAttribute("aria-label") === label) return;
  button.title = label;
  button.setAttribute("aria-label", label);
}
function level() {
  if (gain) gain.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.015);
  $("#vol").style.setProperty("--pct", (muted ? 0 : volume * 100) + "%");
  $("#vol").value = muted ? 0 : volume;
  const button = $("[data-act=mute]");
  button.innerHTML = ic(muted ? "silent" : "vol");
  labelAction(button, muted ? "解除静音" : "静音");
  button.setAttribute("aria-pressed", String(muted));
  // The compact feedback view can hide the entire footer, including mute.
  const restore = $(".result-unmute");
  if (restore) {
    restore.hidden = !muted;
    if (muted) restore.querySelector("b").textContent = "恢复到 " + Math.round(volume * 100) + "%";
  }
}
// During a planned gap the next source is scheduled, but its playhead stays at A.
let rounds = null;
let temporaryRate = false, slowClip = null;

// 16 kHz mono, fixed 0.75x. Match the phase of neighboring frames (WSOLA)
// instead of resampling each note down a fourth. Only read the selected PCM.
// See Driedger & Müller, Appl. Sci. 2016, 6, 57, section 4.
function stretchPhrase(x, y) {
  const hop = 320, search = 144; // 20 ms overlap, +/-9 ms phase adjustment.
  const fade = new Float32Array(hop);
  for (let i = 0; i < hop; i++) fade[i] = .5 - .5 * Math.cos(Math.PI * i / hop);
  y.set(x.subarray(0, 2 * hop));
  let previous = 0;
  for (let out = hop; out + hop < y.length; out += hop) {
    const size = Math.min(2 * hop, y.length - out);
    // Anchor the peak of each overlap window to the recording clock.
    // Aligning the start instead puts the target (1 - 0.75) * hop
    // samples ahead at the peak, i.e. 5 ms at 16 kHz.
    const target = Math.min(Math.round((out + hop) * .75) - hop, x.length - size);
    const lo = Math.max(previous + 1, target - search);
    const hi = Math.min(x.length - size, target + search);
    let best = target, score = -Infinity;
    // Symmetric normalization favors similar levels as well as phase.
    // A small distance penalty breaks ties (including silence) near the target.
    const match = (start, last, step, stride) => {
      for (let p = start; p <= last; p += step) {
        let dot = 0, energy = 1e-10;
        for (let k = 0; k < hop; k += stride) {
          const u = y[out + k], v = x[p + k];
          dot += u * v;
          energy += u * u + v * v;
        }
        const similarity = 2 * dot / energy - .025 * Math.abs(p - target) / search;
        if (similarity > score) { score = similarity; best = p; }
      }
    };
    match(lo, hi, 4, 4);
    score = -Infinity;
    match(Math.max(lo, best - 3), Math.min(hi, best + 3), 1, 2);
    for (let i = 0; i < hop; i++) {
      y[out + i] += (x[best + i] - y[out + i]) * fade[i];
    }
    y.set(x.subarray(best + hop, best + size), out + hop);
    previous = best;
  }
}

// Only transfer a private copy of a short phrase. Processing a complete song
// on the UI thread would stall the controls, especially on a phone.
function canStretch(first, end) {
  const samples = Math.round(end * 16000) - Math.round(first * 16000);
  return !rounds && samples >= 1280 && samples <= 20 * 16000;
}
let slowJob = null;
function cancelSlow() {
  if (!slowJob) return;
  clearTimeout(slowJob.timer);
  slowJob.worker?.terminate();
  slowJob = null;
}
function prepareSlow(first, end, ready) {
  const left = Math.round(first * 16000), right = Math.round(end * 16000), pcm = track.x;
  if (slowClip?.pcm === pcm && slowClip.left === left && slowClip.right === right)
    return ready(slowClip.buffer);
  const job = slowJob = {};
  function finish(samples) {
    if (job !== slowJob) return;
    cancelSlow();
    if (!(samples instanceof Float32Array) || samples.length !== Math.round((right - left) / .75))
      return ready(null);
    const buffer = ctx.createBuffer(1, samples.length, 16000);
    buffer.copyToChannel(samples, 0);
    slowClip = {pcm, left, right, buffer};
    ready(buffer);
  }
  try {
    const worker = job.worker = makeWorker(`onmessage = ({data}) => {
      const y = new Float32Array(Math.round(data.length / .75));
      (${stretchPhrase})(data, y);
      postMessage(y, [y.buffer]);
    }`);
    worker.onmessage = e => finish(e.data);
    worker.onerror = worker.onmessageerror = () => finish(null);
    job.timer = setTimeout(() => finish(null), 8000);
    const input = pcm.slice(left, right);
    worker.postMessage(input, [input.buffer]);
  } catch { finish(null); }
}
function playbackPosition() {
  return Math.min(until, started + Math.max(0, ctx.currentTime - when) * rate);
}
function roundStatus() {
  const button = $(".rounds");
  if (!button) return;
  let text = "跟练";
  if (rounds) {
    const gap = when - ctx.currentTime;
    const number = gap > 0 ? rounds.number - 1 : rounds.number;
    const left = gap > 0 ? gap : (until - pos) / rate;
    text = number + "/" + rounds.count + " 遍 · " + (gap > 0 ? "留白 " : "剩余 ") +
      Math.ceil(left) + " 秒 · 停止";
  }
  if (button.textContent !== text) {
    button.textContent = text;
    button.setAttribute("aria-pressed", String(!!rounds));
  }
}
function speed(r, temporary = false) {
  // A one-take listening aid is separate from a deliberate player setting.
  const stretched = playing && (slowJob || source.buffer === slowClip?.buffer);
  if (playing) pos = playbackPosition(); // read the clock at the old speed
  temporaryRate = temporary && r === .75;
  if (!temporaryRate) slowClip = null;
  rate = r;
  $("#rate").value = r;
  if (playing) {
    // Changing between stretched and original PCM needs a fresh, single
    // source. start() retires the old callbacks and preserves the loop range.
    if (stretched || (temporaryRate && canStretch(pos, until)))
      return start(pos, until, action, listenFrom);
    when = Math.max(when, ctx.currentTime);
    started = pos;
    source.playbackRate.value = r;
  }
  if (page === "feedback") syncPracticeButtons();
}
function update() {
  let p = $("#progress");
  if (!p) return;
  const time = seekPreview ?? pos, percent = (100 * time) / track.len + "%";
  const hint = $("#seekTime");
  hint.hidden = seekPreview == null;
  if (!hint.hidden) {
    hint.textContent = tm(time, 2);
    hint.style.left = "clamp(4em, " + percent + ", 100% - 4em)";
  }
  p.value = time;
  p.style.setProperty("--pct", percent);
  $("#now").textContent = tm(time);
  if ($("#pin")) $("#pin").style.left = percent;
  if (page === "feedback") {
    traceClocks.get($(".result-trace"))?.(time);
  }
  if (page === "sing") {
    words(false, time);
    return;
  }
  if (!geo || !$(".chart .needle")) return;
  if (queueSelection) {
    const clock = $(".replaySelection time");
    if (clock.textContent !== tm(pos)) clock.textContent = tm(pos);
  }
  let h = $(".chart .needle"),
    m = $(".over .needle");
  h.style.left = geo.x(time) + "px";
  h.hidden = time < geo.lo || time > geo.hi;
  m.style.left = percent;
}
function sync() {
  document.body.classList.toggle("running", playing && !slowJob);
  if (!$("footer .play")) return;
  const playButton = $("[data-act=play]");
  playButton.innerHTML = ic(playing ? "pause" : "play");
  const resume = paused && pos < until - 0.001;
  const scope = { round: "逐句跟练", all: "整曲", range: "选区", once: "选区", context: "前后对听", word: "单音", spot: "标记片段" };
  labelAction(playButton, playing ? "暂停播放" : resume ? "继续播放" + scope[action] : "播放整曲");
  syncScope();
  if (page === "feedback") syncPracticePick();
  all("[data-act=save]").forEach((e) => {
    let yes = marked() >= 0;
    e.classList.toggle("saved", yes);
    e.innerHTML =
      ic("save", yes) +
      (e.classList.contains("mini") ? "<span>" + (yes ? "已收藏" : "收藏") + "</span>" : "");
  });
  level();
  update();
}
function syncScope() {
  if (page === "feedback") syncPracticeButtons();
  const scope = playing || (paused && pos < until - .001) ? action : "all";
  const selection = scope === "range";
  const mode = orders[order].name;
  const descriptions = {
    round: "逐句跟练", word: "单音一次", spot: "片段一次", context: "带前后听一次",
    range: loop ? "选区循环" : "选区播放", once: "选区播放", all: "整曲播放",
  };
  $("#tracksub").textContent = playing ? descriptions[scope] : paused ? "已暂停" : stageTitle();
  const range = scope === "all" ? "整曲" : descriptions[scope];
  const status = playing ? "" : paused ? "暂停 · " : "下次播放 · ";
  const preference = loop && !selection ? " · 选区循环待用" : "";
  let caption = status + range + " · " + (scope === "all" ? mode : "整曲模式 " + mode) + preference;
  if (page === "studio") {
    if (!playing && !paused) caption = (pos >= track.len - .01 ? "从头听整首" : "从这里听到结尾") + " · " + mode;
    else if (selection || scope === "once")
      caption = status + (selection && loop ? "选区循环" : "听一遍") + " · " + tm(a, 1) + " – " + tm(b, 1);
    else if (scope === "spot" && document.body.dataset?.studioMode === "beginner")
      caption = (playing ? "片段一次" : "按播放键继续") + " · 听到 " + tm(until, 1) + " 停";
  }
  $("#playScope").textContent = caption;
  if ($("#prefScope")) $("#prefScope").textContent = caption;
  const toggle = $("[data-act=loop]");
  toggle.classList.toggle("active", selection && loop && playing);
  toggle.setAttribute("aria-pressed", loop);
  toggle.title = "选区循环偏好" + (loop ? "开启" : "关闭") + " · " + caption + " · L";
  toggle.setAttribute("aria-label", toggle.title);
  if (page === "studio") syncStudioButtons();
}
// Match both the ruler and the analysis card to the clip that can actually resume.
function studioPlayback(key) {
  if (!playing && !(paused && pos < until - .001)) return;
  if (key === "studioOnce" && (action === "once" || (action === "range" && !loop))) return "试听";
  if ((key === "studioLoop" || key === "practice") && action === "range" && loop) return "循环";
  if (key === "spot" && action === "spot") return "回听";
  if (key === "context" && action === "context") return "对听";
}
const idlePlayback = new WeakMap();
function syncStudioButtons() {
  // The ruler starts at the selection boundary. The card and the footer
  // resume the preview from its playhead, even when it covers the same notes.
  const hearing = document.body.dataset?.studioMode === "beginner" && !!studioPlayback("spot");
  for (const button of all(".ruler .listen, .ruler [data-act=context], .digest [data-act=spot], .digest [data-act=practice]")) {
    const mode = studioPlayback(button.dataset.act);
    const restart = hearing && button.dataset.act === "studioOnce";
    button.classList.toggle("from-start", restart);
    const idle = idlePlayback.get(button);
    if (mode || restart) {
      if (!idle) idlePlayback.set(button, { nodes: [...button.childNodes], label: button.textContent });
      const label = restart ? "从头听这段" : (playing ? "暂停" : "继续") + mode;
      if (button.textContent === label) continue;
      button.innerHTML = ic(mode && playing ? "pause" : "play") + "<span>" + label + "</span>";
      labelAction(button, label);
    } else if (idle) {
      button.replaceChildren(...idle.nodes);
      labelAction(button, idle.label);
      idlePlayback.delete(button);
    }
    button.classList.toggle("listening", !!mode);
  }
}
// Keep the most recent distinct playback transitions in this session.
const trackHistory = [];
function stop() {
  cancelSlow();
  if (rounds) {
    rounds = null;
    roundStatus();
  }
  playing = false;
  paused = false;
  cancelAnimationFrame(raf);
  if (source) {
    source.onended = null;
    try {
      source.stop();
    } catch {}
    source.disconnect();
    source = null;
  }
}
function pause() {
  if (!playing) return;
  pos = playbackPosition();
  stop();
  paused = true;
  sync();
}
function start(t, end, what = "range", reset = t, plan = null) {
  stop();
  rounds = plan;
  engine();
  const stretched = temporaryRate && canStretch(t, end);
  source = ctx.createBufferSource();
  source.connect(gain);
  pos = started = t;
  action = what;
  until = end;
  listenFrom = reset;
  // Pause/seek can cancel a pending stretch. Its playhead stays at t until
  // the actual audio source starts, just as it does during a planned gap.
  when = Infinity;
  playing = true;
  const activeSource = source;
  source.onended = () => {
    if (!playing || source !== activeSource) return;
    if (rounds && rounds.number < rounds.count) {
      start(a, b, "round", a, { ...rounds, number: rounds.number + 1 });
      return;
    }
    if (action === "all") {
      const next = nextInQueue();
      if (next != null) {
        playTrack(next);
        return;
      }
    }
    if (action === "range" && loop) {
      start(a, b, "range", a);
      return;
    }
    stop();
    pos = action === "all" ? 0 : action === "range" ? a : listenFrom;
    if (geo && (pos < geo.lo || pos > geo.hi)) {
      offset = pos - span() / 2;
      redraw();
    }
    sync();
  };
  function begin(slow) {
    if (!playing || source !== activeSource) return;
    if (stretched && !slow) {
      temporaryRate = false;
      slowClip = null;
      rate = 1;
      $("#rate").value = 1;
      say("这次没能放慢，已按原速播放。");
    }
    if (!slow && !track.buffer) {
      track.buffer = ctx.createBuffer(1, track.x.length, 16000);
      track.buffer.copyToChannel(track.x, 0);
    }
    source.buffer = slow || track.buffer;
    source.playbackRate.value = slow ? 1 : rate;
    when = ctx.currentTime + (rounds && rounds.number > 1 ? rounds.gap : 0);
    if (slow) source.start(when, 0, slow.duration);
    else source.start(when, t, Math.max(0.001, end - t));
    if (trackHistory.at(-1) !== track) {
      trackHistory.push(track);
      if (trackHistory.length > 100) trackHistory.shift();
    }
    sync();
    tick();
  }
  function tick() {
    if (!playing) return;
    pos = playbackPosition();
    if (rounds) roundStatus();
    if (page === "studio" && !drag && geo && (pos > geo.hi || pos < geo.lo)) {
      offset = pos - 0.18 * span();
      redraw();
    }
    update();
    raf = requestAnimationFrame(tick);
  }
  if (!stretched) return begin(null);
  prepareSlow(t, end, begin);
  if (slowJob) sync();
}
function play() {
  if (playing) return pause();
  if (paused && pos < until - 0.001) return start(pos, until, action, listenFrom);
  if (pos >= track.len - 0.01) pos = 0;
  start(pos, track.len, "all", 0);
}
function seek(t) {
  const was = playing && !rounds, resume = paused;
  stop();
  // A range with step=.01 may end a few samples short of the recording.
  pos = t > track.len - .01 ? track.len : clamp(t, 0, track.len);
  if (action === "range" && (pos < a || pos >= b) && loop) {
    loop = false;
    say("已移出选区，循环关闭");
  }
  if (geo && (pos < geo.lo || pos > geo.hi)) {
    offset = pos - span() / 2;
    redraw();
  }
  const inRange = (action === "range" || action === "once") && pos >= a && pos < b;
  paused = resume && pos < track.len;
  if (paused && !inRange) {
    action = "all";
    until = track.len;
    listenFrom = 0;
  }
  sync();
  if (pos >= track.len) return;
  if (was && inRange) start(pos, b, action, a);
  else if (was) play();
}
function span() {
  return Math.min(track.len, 10 / zoom);
}
function restoreSelection(back) {
  const history = selections.get(track);
  const from = back ? history?.past : history?.future;
  if (!from?.length) return;
  (back ? history.future : history.past).push([a, b]);
  const [left, right] = from.pop();
  choose(left, right, false, true, false);
}
function choose(l, r, audio = false, center = true, remember = true, deferCheck = false) {
  if (browseLine !== null) browseTo(null);
  showQueueSelection("");
  if (rounds) audio = false;
  stop();
  const left = clamp(Math.round(l * 16000) / 16000, 0, track.len - 0.01);
  const right = clamp(Math.round(r * 16000) / 16000, left + 0.01, track.len);
  if (remember && (a !== left || b !== right)) {
    if (!selections.has(track)) selections.set(track, { past: [], future: [] });
    const history = selections.get(track);
    history.past.push([a, b]);
    if (history.past.length > 100) history.past.shift();
    history.future.length = 0;
  }
  a = left;
  b = right;
  pos = a;
  if (center) offset = (a + b - span()) / 2;
  checkSelection(deferCheck);
  readout();
  redraw();
  sync();
  if (page === "feedback") showRetry();
  if (audio) start(a, b, "range", a);
}
function extendSentence() {
  // Keep both ends of the short selection, even across a five-second boundary.
  const end = Math.min(track.len, Math.max(b, (Math.floor(a / 5) + 1) * 5));
  choose(Math.max(0, end - 5), end);
}
function jump(step) {
  if (page === "feedback" && !isDemo()) {
    const { count, part, range } = practiceGrid(track, a);
    const target = part + step;
    if (target < 0 || target >= count) return;
    const { first, last } = range(target);
    // Keep the current listening intent, not the saved loop preference.
    // A short tail is always heard once with the promised lead-in.
    const resume = playing && !rounds, repeat = action === "range" && loop;
    choose(first / 16000, last / 16000);
    if (resume) {
      if (last - first < 16000) start(Math.max(0, a - 1), b, "spot", a);
      else start(a, b, repeat ? "range" : "once", a);
    }
    return;
  }
  // Seeking moves the highlighted line independently of the analysis selection.
  const from = page === "sing" ? lineAtPlayhead() : Math.floor((a + 0.001) / 5);
  const num = clamp(from + step, 0, Math.ceil(track.len / 5) - 1);
  if (page === "sing" && num === from) return;
  choose(num * 5, Math.min(num * 5 + 5, track.len), playing);
}
// These are existing phrase events, not new detections. A slide retains its direction.
const cueNames = new Map([
  ["pitch.slide_up", ["滑音", "上滑音"]],
  ["pitch.slide_down", ["滑音", "下滑音"]],
  ["pitch.run", ["转音", "快速转音"]],
  ["pitch.vibrato", ["颤音", "颤音"]],
]);
let currentCues = [];
let pendingCheck;
function checkSelection(defer = false) {
  clearTimeout(pendingCheck);
  currentCues = [];
  if (defer && b - a >= 1) {
    // Discard the previous range and its progress immediately. Copy the
    // samples only after the wheel or repeated boundary keys settle.
    const expected = ++version, take = track;
    if (sectionWait) clearTimeout(sectionWait.timer);
    sectionWait = null;
    worker?.terminate();
    worker = report = null;
    pendingCheck = setTimeout(() => {
      if (version === expected && track === take) checkSelection();
    }, 120);
    return;
  }
  const take = track, source = "take-" + index;
  check((out) => {
    // The selection worker already converts event times to absolute recording seconds.
    if (take !== track || out.source !== source || out.start !== a || out.end !== b) return;
    if (pendingPick?.version === version) pendingPick.selected?.(out);
    const ranges = out.eligibility?.referenceRanges || [];
    for (const e of out.events || []) {
      if (!cueNames.has(e.id) || typeof e.evidence !== "string" || !e.evidence.trim()) continue;
      if (!Number.isFinite(e.start) || !Number.isFinite(e.end) || e.start < a || e.end > b || e.start >= e.end) continue;
      if (!ranges.some((r) => e.start < r.end && e.end > r.start)) continue;
      const [family, name] = cueNames.get(e.id);
      currentCues.push({ family, name, start: e.start, end: e.end, evidence: e.evidence });
    }
    // Saving before completion is allowed. Never revive a removed favorite.
    const saved = marks[marked()];
    if (saved) saved.cues = currentCues;
  });
}
function marked() {
  return marks.findIndex((m) => m.track === track && m.a === a && m.b === b);
}
let savedViewport = null;
function switchDisc(i, direction = 0, fromBeginning = false, previous = null) {
  const outgoing = $(".case");
  if (!outgoing?.offsetWidth || i === index || lessMotion())
    return openTrack(i, fromBeginning, previous);
  const spine = direction ? null : $('.spine[data-track="' + i + '"]');
  const from = spine?.getBoundingClientRect();
  displaySleeve(index);
  const oldTray = getComputedStyle(outgoing).getPropertyValue("--tray");
  for (const motion of outgoing.getAnimations()) motion.cancel();
  for (const motion of outgoing.querySelector(".disc").getAnimations()) motion.cancel();
  openTrack(i, fromBeginning, previous);
  const incoming = $(".case"), unit = $(".unit");
  if (!incoming || !unit) return;
  const box = unit.getBoundingClientRect();
  const dx = from ? from.left + from.width / 2 - (box.left + box.width / 2) : direction * box.width * .36;
  const dy = from ? from.top + from.height / 2 - (box.top + box.height / 2) : box.height * .08;
  const sign = direction || (spine?.classList.contains("s2") ? 1 : -1);
  // This transient cover has no controls or duplicate SVG ids. A subsequent
  // paint removes it along with the old cabinet, without a deferred track swap.
  outgoing.inert = true;
  outgoing.className = "departing";
  outgoing.querySelector("defs").remove();
  outgoing.style.setProperty("--tray", oldTray);
  unit.append(outgoing);
  // Move the disc independently of the sleeve. Keep playback rotation on .print.
  outgoing.querySelector(".disc").animate([
    { translate: "none", rotate: "0deg" },
    { translate: (-sign * 31) + "% -7%", rotate: (-sign * 46) + "deg" },
  ], { duration: 320, easing: "ease-in", fill: "forwards" });
  incoming.querySelector(".disc").animate([
    { translate: (sign * 42) + "% 9%", rotate: (sign * 82) + "deg", opacity: .25 },
    { translate: (sign * 14) + "% 1%", rotate: (sign * 26) + "deg", opacity: 1, offset: .53 },
    { translate: "none", rotate: "0deg", opacity: 1 },
  ], { duration: 640, easing: "cubic-bezier(.23,.68,.26,1)" });
  const exit = outgoing.animate([
    { opacity: 1, translate: "none" },
    { opacity: 0, translate: (-sign * 35) + "% -6%", scale: .84 },
  ], { duration: 320, easing: "ease-out" });
  exit.onfinish = exit.oncancel = () => outgoing.remove();
  incoming.animate([
    { translate: dx + "px " + dy + "px", scale: from ? .32 : .84, opacity: .55 },
    { translate: "none", scale: 1, opacity: 1 },
  ], { duration: 410, easing: "cubic-bezier(.19,.72,.23,1)" });
}
// Session-only bookmarks contain timeline coordinates, never audio or worker results.
const practicePositions = new WeakMap();
function practicePosition() {
  return { pos, a, b, zoom, offset, view, reference };
}
function libraryStatus(t) {
  if (t === track) return "继续当前练习";
  const saved = practicePositions.get(t);
  return saved ? "继续练习 · " + tm(saved.pos) : t.lines ? "合成示范" : "本地音频";
}
function openTrack(i, fromBeginning = false, previous = null) {
  // File selection and direct recording keep the home dialog underneath until success.
  const landing = $("#cover");
  if (landing?.open && !tracks[i].lines) {
    landing.close();
    landing.remove();
  }
  if (track.frames) practicePositions.set(track, practicePosition());
  savedViewport = null;
  showQueueSelection("");
  if (dismissPhrases) {
    dismissPhrases();
    modal().close();
  }
  stop();
  if (i !== index) singOrigin = "home";
  if (temporaryRate && track !== tracks[i]) {
    slowClip = null;
    rate = 1;
    temporaryRate = false;
  }
  action = null;
  track = tracks[i];
  index = i;
  if (order === 2) playedInRound.add(i);
  if (isDemo()) buildDemo(track);
  if (previous && !fromBeginning) {
    ({ pos, a, b, zoom, offset, view, reference } = previous);
  } else {
    zoom = 1;
    pos = a = isDemo() && !fromBeginning ? 15 : 0;
    b = page === "feedback" && !isDemo() ? practiceGrid(track).range(0).last / 16000 : Math.min(track.len, a + 5);
    offset = (a + b - span()) / 2;
    if (isDemo() && !fromBeginning) pos = a + 1.36;
  }
  checkSelection();
  paint();
}
function brush(box) {
  const el = $(box + " canvas"),
    w = el.clientWidth,
    h = el.clientHeight,
    d = Math.min(2.5, Math.max(window.devicePixelRatio, 1.5));
  el.width = w * d;
  el.height = h * d;
  const c = el.getContext("2d");
  c.scale(d, d);
  function rect(x, y, width, height, color, r = 0, edge) {
    c.beginPath();
    c.roundRect(x, y, width, height, r);
    c.fillStyle = color;
    c.fill();
    if (edge) {
      c.strokeStyle = edge;
      c.lineWidth = 1;
      c.stroke();
    }
  }
  function ln(x, y, x2, y2, color, lw = 1) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x2, y2);
    c.lineWidth = lw;
    c.strokeStyle = color;
    c.stroke();
  }
  const style = getComputedStyle(el);
  const type = style.getPropertyValue("--type"), numbers = style.getPropertyValue("--num");
  function font(size, numeric, weight = 500) {
    c.font = weight + " " + size + "px " + (numeric ? numbers : type);
  }
  function txt(t, x, y, color, size = 12, align = "center") {
    font(size, /\d/.test(t));
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = "middle";
    c.fillText(t, x, y);
  }
  return { c, w, h, rect, ln, txt, font };
}
function renderMarks() {
  const rail = $(".markRail");
  if (!rail) return;
  const width = rail.clientWidth;
  const pins = [];
  marks.forEach((m, i) => {
    if (m.track === track) pins.push({
      i, x: clamp(m.a * width / track.len, 13, width - 13),
      label: tm(m.a, 1) + " – " + tm(m.b, 1),
    });
  });
  const groups = [];
  for (const pin of pins.sort((l, r) => l.x - r.x)) {
    const last = groups.at(-1);
    if (last && pin.x - last[0].x < 28) last.push(pin);
    else groups.push([pin]);
  }
  rail.replaceChildren();
  for (const group of groups) {
    const button = document.createElement("button");
    const first = group[0];
    button.style.left = first.x + "px";
    button.textContent = group.length > 1 ? String(group.length) : "◆";
    button.title = group.map(pin => pin.label).join(" / ");
    button.setAttribute("aria-label", "收藏片段 " + button.title);
    button.onpointerdown = e => e.stopPropagation();
    if (group.length === 1) button.dataset.overviewMark = first.i;
    else button.onclick = e => {
      e.stopPropagation();
      pop("选择收藏片段", group.map(pin =>
        `<div class="line"><button data-mark="${pin.i}">${pin.label}</button></div>`).join(""));
    };
    rail.append(button);
  }
}
function overview() {
  renderMarks();
  const { w, h, rect, ln } = brush(".over"),
    bar = w < 560 ? 2 : 2.7;
  rect(
    (geo.lo * w) / track.len,
    2,
    ((geo.hi - geo.lo) * w) / track.len,
    h - 4,
    "#ffffff06",
    3,
    "#ffffff35",
  );
  rect((a * w) / track.len, 1, ((b - a) * w) / track.len, h - 2, "#ff896513");
  for (let i = 1; i < w - 1; i += bar) {
    let t = (track.len * i) / w,
      q = track.wave[Math.floor((i / w) * track.wave.length)] || 0,
      r = track.wave[Math.floor(((i + bar * 0.5) / w) * track.wave.length)] || 0;
    let size = Math.max(1, (q * 0.75 + r * 0.25) * (h * 0.42) * (0.86 + 0.14 * sin(113 * i)));
    rect(
      i,
      h / 2 - size,
      bar - 0.9,
      size * 2,
      t >= a && t < b ? "#ff9c7b" : t >= geo.lo && t < geo.hi ? "#a2a4ae" : "#595b67",
      1,
    );
  }
  for (const row of mixRows || [])
    rect(row.start * w / track.len, h - 6, Math.max(2, (row.end - row.start) * w / track.len), 5, "#6cdbbf", 2);
}
// Keep first, last and both extrema per physical pixel, in time order.
// Decide gaps from adjacent *original* frames, even inside one pixel.
function tracePoints(dots, pitchMode, pixel) {
  return traceColumns(dots, pixel, frame => {
    if (!pitchMode) return frame.db;
    if (frame.f < 45 || frame.f > 1750 || frame.conf < .35) return null;
    return midi(frame.f);
  }, pitchMode);
}

function traceColumns(dots, pixel, read, pitchMode) {
  const points = [];
  let first, last, low, high, column, previous;
  function flush() {
    if (!first) return;
    points.push(first);
    if (first !== last) {
      const early = low.t < high.t ? low : high, late = early === low ? high : low;
      if (early !== first && early !== last) points.push(early);
      if (late !== early && late !== first && late !== last) points.push(late);
      points.push(last);
    }
    first = null;
  }
  for (const frame of dots) {
    const value = read(frame);
    if (!Number.isFinite(value)) {
      previous = null;
      continue;
    }
    const move = previous == null || (pitchMode && Math.abs(value - previous) >= 5);
    const col = Math.floor(pixel(frame.t));
    const point = { t: frame.t, value, move };
    if (move || col !== column) {
      flush();
      first = low = high = point;
      column = col;
    }
    if (value < low.value) low = point;
    if (value > high.value) high = point;
    last = point;
    previous = value;
  }
  flush();
  return points;
}

// Frames are immutable once a track opens. Keep only the last viewport,
// independent of selection, playback position and overlay markers.
let lastTrace;
// Rounding in either direction preserves rank. Count the lower and upper
// semitone bins separately, including exact pitches in the same bin for both.
function studioPitchBounds(dots) {
  const lower = new Uint32Array(128), upper = new Uint32Array(128);
  let count = 0;
  for (const frame of dots) {
    if (!(frame.f > 50 && frame.f < 1750)) continue; // MIDI between 31 and 93
    const note = midi(frame.f);
    lower[Math.floor(note)]++;
    upper[Math.ceil(note)]++;
    count++;
  }
  if (!count) return [59, 73];
  function quantile(bins, fraction) {
    let rank = Math.floor(count * fraction);
    for (let note = 0; note < bins.length; note++) {
      rank -= bins[note];
      if (rank < 0) return note;
    }
  }
  return [quantile(lower, .025), quantile(upper, .975)];
}
function studioTrace(frames, pitchMode, lo, hi, x, L, W, T, H, scale) {
  const key = [frames, pitchMode, lo, hi, L, W, T, H, scale];
  if (lastTrace && key.every((v, i) => lastTrace.key[i] === v)) return lastTrace;
  const dots = frames.slice(Math.floor(lo * 100), Math.ceil(hi * 100) + 1);
  let min = -50, max = 0;
  if (pitchMode) {
    const [low, high] = studioPitchBounds(dots);
    min = low - 2;
    max = high + 2;
    if (max - min < 10) {
      min -= Math.floor((10 - (max - min)) / 2);
      max = min + 10;
    }
  }
  const dh = (H - T) / (max - min + 1), Y = n => T + (max - n + .5) * dh;
  const line = new Path2D(), fill = pitchMode ? null : new Path2D();
  let previousX;
  for (const point of tracePoints(dots, pitchMode, t => x(t) * scale)) {
    const xx = x(point.t), yy = Y(point.value);
    if (point.move) {
      line.moveTo(xx, yy);
      if (fill && previousX != null) fill.lineTo(previousX, H);
      fill?.moveTo(xx, H);
    } else line.lineTo(xx, yy);
    fill?.lineTo(xx, yy);
    previousX = xx;
  }
  if (fill && previousX != null) fill.lineTo(previousX, H);
  lastTrace = { key, min, max, dh, Y, line, fill };
  return lastTrace;
}

function drawStudioTrace(c, trace, left, right, width, height) {
  c.lineCap = c.lineJoin = "round";
  // Two disjoint clips recolour the exact selection without rounding it
  // to a frame or drawing a new line across a break.
  for (const active of [false, true]) {
    c.save();
    c.beginPath();
    if (!active) c.rect(0, 0, width, height);
    c.rect(left, 0, right - left, height);
    c.clip("evenodd");
    if (trace.fill) {
      // Give the envelope a consistent weight at every zoom. A single
      // translucent area replaces thousands of overlapping vertical bars.
      const shade = c.createLinearGradient(0, 0, 0, height);
      shade.addColorStop(0, active ? "#ff9966cb" : "#ff906591");
      shade.addColorStop(1, active ? "#ff784460" : "#ff78442b");
      c.fillStyle = shade;
      c.fill(trace.fill);
    }
    c.strokeStyle = active ? "#ff835727" : "#ff90600a";
    c.lineWidth = active ? 6 : 4;
    c.stroke(trace.line);
    c.strokeStyle = active ? "#ffa17a" : "#c3816d";
    c.lineWidth = active ? 2.5 : 1.95;
    c.stroke(trace.line);
    c.restore();
  }
}

function redraw() {
  if (!$(".chart")) return;
  for (const button of all(".seg [data-view]")) {
    const active = button.dataset.view === view;
    button.classList.toggle("on", active);
    button.setAttribute("aria-pressed", String(active));
  }
  $("#legend").hidden = view !== "pitch" || !isDemo() || !reference;
  $("#actual").textContent = view === "pitch" ? "曲线越高，音越高" : "曲线越高，声音越响";
  if ($("[data-act=ref]")) {
    $("[data-act=ref]").classList.toggle("on", reference);
    $("[data-act=ref]").disabled = view !== "pitch";
  }
  $("output").textContent = span() === track.len ? "全曲" : +zoom.toFixed(2) + "×";
  const focus = $('[data-act="focusRange"]');
  focus.title = savedViewport ? "返回原视窗" : "聚焦选区";
  focus.setAttribute("aria-label", focus.title);
  focus.setAttribute("aria-pressed", String(!!savedViewport));
  focus.classList.toggle("on", !!savedViewport);
  const { c, w, h, rect, ln, txt, font } = brush(".chart"),
    L = w < 600 ? 39 : 62,
    W = w - L,
    H = h - (isDemo() ? 36 : 0),
    T = 29;
  let sw = span(),
    lo = (offset = clamp(offset, 0, Math.max(0, track.len - sw))),
    hi = lo + sw,
    x = (t) => L + ((t - lo) * W) / sw,
    time = (xx) => clamp(lo + ((xx - L) * sw) / W, lo, hi);
  geo = { x, time, L, W, H, lo, hi };
  for (const grip of all(".chart .grip")) {
    const t = grip.dataset.edge === "a" ? a : b;
    grip.hidden = t < lo || t > hi;
    grip.style.left = clamp(x(t), 22, w - 22) + "px";
  }
  overview();
  const pitchMode = view === "pitch";
  const trace = studioTrace(track.frames, pitchMode, lo, hi, x, L, W, T, H, c.getTransform().a);
  const { min, max, dh, Y } = trace, wide = dh >= 13;
  let lastLabelY = H + 6;
  rect(0, 0, w, T, "#23242a");
  rect(0, T, L, H - T, "#22242a");
  const tick =
    [0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 90, 180].find((t) => t >= sw / (W / 78)) || 300;
  if (document.body.dataset.studioMode === "beginner") {
    // Keep the same data coordinates. Only the grid and axis labels change.
    for (let i = 1; i <= 4; i++) {
      const y = T + ((H - T) * i) / 5;
      ln(L, y, w, y, "#ffffff12");
    }
    txt(pitchMode ? "高" : "响", L / 2, T + 15, "#ede0d3", 14);
    txt(pitchMode ? "低" : "轻", L / 2, H - 15, "#ede0d3", 14);
  } else {
    for (let n = min; n <= max; n++) {
      let y = Y(n),
        black = [1, 3, 6, 8, 10].includes((n + 120) % 12);
      if (pitchMode) {
        if (black) {
          rect(L, y - dh / 2, W, dh, "#ffffff04");
          rect(0, y - dh / 2, L * 0.56, dh, "#101115", 1);
        }
        if (!black) {
          ln(0, y + dh / 2, L, y + dh / 2, "#ffffff0b");
          if ((wide || [0, 4, 7].includes(n % 12)) && y >= T + 6 && lastLabelY - y >= 13) {
            txt(pitch(n), L - 9, y, n % 12 === 0 ? "#e1e2e9" : "#a3a6b2", 13, "right");
            lastLabelY = y;
          }
        }
        ln(L, y + dh / 2, w, y + dh / 2, n % 12 === 0 ? "#ffffff19" : "#ffffff08");
      } else if (n % 10 === 0) {
        ln(L, y, w, y, "#ffffff17");
        const labelY = clamp(y, T + 8, H - 7);
        if (lastLabelY - labelY >= 13) {
          txt(n + "", L - 10, labelY, "#a6a7af", 13, "right");
          lastLabelY = labelY;
        }
      }
    }
    txt(pitchMode ? "音名" : "dB", L / 2, 15, "#a6a8b0", 12);
  }
  // Prefer centered labels; beside a handle, try its outer edge first.
  const tickSize = 14;
  let lastLabelEnd = L;
  font(tickSize, true);
  for (let n = Math.ceil((lo - 0.00001) / (tick / 4)); (n * tick) / 4 <= hi; n++) {
    let t = (n * tick) / 4,
      xx = x(t);
    ln(xx, T - (n % 4 ? 4 : 7), xx, T, n % 4 ? "#ffffff37" : "#ffffff56");
    if (n % 4 === 0) {
      const label = tick >= 1 ? tm(t) : t.toFixed(2);
      const half = c.measureText(label).width / 2 + 4;
      const direction = Math.abs(xx - x(a)) < Math.abs(xx - x(b)) ? -1 : 1;
      const step = direction * (half + 4);
      const center = [xx, xx + step, xx - step].find((p) =>
        p - half >= lastLabelEnd && p + half <= w &&
        Math.min(Math.abs(p - x(a)), Math.abs(p - x(b))) >= half + 3);
      if (center != null) {
        txt(label, center, 12, "#abaeb9", tickSize);
        lastLabelEnd = center + half;
      }
      ln(xx, T, xx, H, "#ffffff0f");
    }
  }
  c.save();
  c.beginPath();
  c.rect(L, 0, W, h);
  c.clip();
  let left = x(a),
    right = x(b);
  if (isDemo()) {
    rect(L, H, W, h - H, "#222328");
    ln(L, H, w, H, "#ffffff19");
  }
  for (const row of mixRows || []) {
    if (row.end <= lo || row.start >= hi) continue;
    const width = Math.max(2, x(row.end) - x(row.start));
    rect(x(row.start), T, width, H - T, "#6cdbbf1c");
    rect(x(row.start), T, width, 4, "#6cdbbf");
  }
  rect(left, 0, right - left, h, "#ff89650d");
  rect(left, 0, right - left, T, "#ff89651a");
  c.save();
  c.beginPath();
  c.rect(L, T, W, H - T);
  c.clip();
  if (isDemo() && reference && pitchMode)
    for (let n of track.notes) {
      if (n.end < lo || n.start > hi) continue;
      let hh = Math.max(5, dh * 0.73),
        xx = x(n.start),
        end = x(n.end);
      rect(xx + 1, Y(n.n) - hh / 2, Math.max(2, end - xx - 3), hh, "#a5c0f029", 3, "#a5c0f054");
    }
  drawStudioTrace(c, trace, left, right, w, H);
  c.restore();
  if (isDemo())
    for (let n of track.notes) {
      if (n.end < lo || n.start > hi) continue;
      const mid = x((n.start + n.end) / 2),
        wide = x(n.end) - x(n.start);
      if (wide > 16) {
        txt(
          n.char,
          mid,
          H + (h - H) / 2,
          n.start >= a - 0.001 && n.start < b ? "#ffae8b" : "#adb0bc",
          Math.min(15, wide * 0.55),
        );
        ln(x(n.start), H + 9, x(n.start), h - 9, "#ffffff10");
      }
    }
  for (let xx of [left, right]) {
    ln(xx, 0, xx, h, "#ff8965b0", 1.2);
    rect(xx - 3, 1, 6, 14, "#ff936d", 2);
  }
  c.restore();
  ln(L, T, L, h, "#ffffff16");
  update();
}
function bindGraph() {
  for (const edge of all("[data-boundary]")) {
    edge.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowDown ArrowUp Home End");
    edge.title = "方向键微调 0.01 秒，Home / End 到本端极限";
    edge.onkeydown = (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const start = edge.dataset.boundary === "start", t = start ? a : b;
      const min = start ? 0 : a + 0.01, max = start ? b - 0.01 : track.len;
      const value = { ArrowLeft: t - 0.01, ArrowDown: t - 0.01,
        ArrowRight: t + 0.01, ArrowUp: t + 0.01, Home: min, End: max }[e.key];
      if (value == null) return;
      e.preventDefault();
      e.stopPropagation();
      const next = clamp(value, min, max);
      if (Math.abs(next - t) < 1 / 32000) return;
      if (next < geo.lo || next > geo.hi) offset = next - span() / 2;
      choose(start ? next : a, start ? b : next, false, false, true, e.repeat);
    };
  }
  let chart = $(".chart"),
    over = $(".over"),
    hover = $(".hover"),
    px = (e) => e.clientX - chart.getBoundingClientRect().left;
  // A horizontal swipe belongs to the plot. Without cancelling its native
  // fling, Chromium can consume the very next button tap to stop scrolling.
  // Leave vertical scrolling, simple taps and multi-touch to the browser.
  for (const plot of [chart, over]) {
    let origin;
    plot.addEventListener("touchstart", (e) => {
      origin = e.touches.length === 1 ? e.touches[0] : null;
    }, { passive: true });
    plot.addEventListener("touchmove", (e) => {
      if (!origin || !e.cancelable || e.touches.length !== 1) return;
      const touch = e.touches[0];
      const dx = Math.abs(touch.clientX - origin.clientX);
      if (dx > Math.max(4, Math.abs(touch.clientY - origin.clientY))) e.preventDefault();
    }, { passive: false });
  }
  function boundary(xx) {
    const t = geo.time(xx + drag.shift);
    if (drag.edge === "a") return Math.min(t, b - 0.01);
    if (drag.edge === "b") return Math.max(t, a + 0.01);
    return t;
  }
  // Resize in samples. Keep the point under the mouse fixed for the
  // whole burst, including after the view follows an expanding selection.
  let burst;
  chart.addEventListener("wheel", e => {
    if (!geo || drag || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !e.cancelable ||
        Math.abs(e.deltaX) >= Math.abs(e.deltaY) || modal().open || $("#cover")?.open) return;
    const x = px(e);
    if (x < geo.L) return;
    e.preventDefault();
    hover.hidden = true;
    const lo = Math.round(a * 16000), hi = Math.round(b * 16000);
    const fresh = !burst || e.timeStamp - burst.at > 260 || burst.lo !== lo || burst.hi !== hi ||
      Math.abs(x - burst.x) > 5 || burst.version !== version;
    if (fresh) {
      const pointer = Math.round(geo.time(x) * 16000);
      const anchor = pointer >= lo && pointer <= hi ? pointer : Math.round((lo + hi) / 2);
      burst = { x, anchor, ratio: (anchor - lo) / (hi - lo), lo, hi, version, changed: false };
    }
    burst.at = e.timeStamp;
    const scale = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 200 : 1;
    const delta = clamp(e.deltaY * scale, -240, 240), old = hi - lo;
    const step = Math.max(1, Math.abs(Math.round(old * Math.expm1(delta * .002))));
    const length = clamp(old + Math.sign(delta) * step, 160, track.x.length);
    if (length === old) return;
    const left = clamp(Math.round(burst.anchor - burst.ratio * length), 0, track.x.length - length);
    const right = left + length;
    if (length / 16000 > span()) zoom = 10 / Math.min(track.len, length / 16000 * 1.18);
    if (left / 16000 < geo.lo || right / 16000 > geo.hi)
      offset = (left + right) / 32000 - span() / 2;
    choose(left / 16000, right / 16000, false, false, !burst.changed, true);
    Object.assign(burst, { lo: left, hi: right, version, changed: true });
  }, { passive: false });
  chart.onpointerdown = (e) => {
    burst = null;
    const grip = e.target.closest(".grip");
    if (drag || e.button || (!grip && px(e) < geo.L)) return;
    const coord = px(e), left = Math.abs(geo.x(a) - coord), right = Math.abs(geo.x(b) - coord);
    const edge = grip?.dataset.edge || (Math.min(left, right) < 6 ? (left <= right ? "a" : "b") : "");
    const shift = grip ? geo.x(edge === "a" ? a : b) - coord : 0;
    chart.setPointerCapture(e.pointerId);
    drag = { x: coord, at: geo.time(coord), edge, shift, pointer: e.pointerId, grip };
    hover.hidden = true;
  };
  chart.onpointermove = (e) => {
    let xx = px(e),
      t = geo.time(xx);
    if (drag && drag.pointer !== e.pointerId) return;
    if (drag?.edge) {
      t = boundary(xx);
      xx = geo.x(t);
      if (drag.grip) drag.grip.style.left = clamp(xx, 22, chart.clientWidth - 22) + "px";
    }
    if (drag && (drag.edge || Math.abs(xx - drag.x) > 2)) {
      let el = $(".rubber");
      if (!el) {
        el = document.createElement("div");
        el.className = "rubber";
        el.style.cssText =
          "position:absolute;inset:0 auto 0 0;pointer-events:none;background:#ff94692a;border-inline:1px solid #ffac80;";
        chart.append(el);
      }
      let xx0 = drag.edge ? geo.x(drag.edge === "a" ? b : a) : drag.x;
      el.style.left = Math.min(xx0, xx) + "px";
      el.style.width = Math.abs(xx - xx0) + "px";
    }
    if (drag?.edge) {
      hover.hidden = false;
      hover.textContent = (drag.edge === "a" ? "起点 " : "终点 ") + tm(t, 1);
      hover.style.top = drag.edge === "a" ? "62%" : "15%";
      hover.style.left = clamp(xx - hover.offsetWidth / 2, 4, chart.clientWidth - hover.offsetWidth - 4) + "px";
      return;
    }
    if (xx < geo.L) {
      hover.hidden = true;
      return;
    }
    const frame = track.frames[Math.floor(t * 100)];
    const f = frame?.f, db = frame?.db;
    let reading = "";
    if (document.body.dataset.studioMode === "beginner") {
      reading = "点击定位";
    } else if (view === "volume") {
      if (Number.isFinite(db)) reading = db.toFixed(1) + " dB";
    } else if (Number.isFinite(f) && f > 0) {
      reading = pitch(Math.round(midi(f))) + "　" + Math.round(f) + " Hz";
    }
    hover.hidden = false;
    hover.textContent = tm(t, 1) + (reading ? "　" + reading : "");
    hover.style.left = clamp(xx + 12, geo.L, chart.clientWidth - hover.offsetWidth - 4) + "px";
    chart.style.cursor =
      Math.min(Math.abs(xx - geo.x(a)), Math.abs(xx - geo.x(b))) < 6 ? "ew-resize" : "crosshair";
  };
  chart.onpointerleave = () => (hover.hidden = true);
  chart.onpointercancel = (e) => {
    if (e && e.pointerId !== drag?.pointer) return;
    if (drag?.grip) {
      const x = geo.x(drag.edge === "a" ? a : b);
      drag.grip.style.left = clamp(x, 22, chart.clientWidth - 22) + "px";
    }
    hover.style.top = "";
    drag = null;
    $(".rubber")?.remove();
    hover.hidden = true;
  };
  chart.onpointerup = (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    let xx = px(e),
      t = boundary(xx),
      { at, x, edge, grip } = drag;
    chart.onpointercancel();
    if (Math.abs(xx - x) < 3) {
      if (grip) return;
      if (isDemo() && e.clientY - chart.getBoundingClientRect().top >= geo.H) {
        let n = track.notes.find((n) => n.start <= t && n.end > t);
        if (n) {
          choose(n.start, n.end, false, false);
          start(a, b, "word", a);
          return;
        }
      }
      seek(t);
      return;
    }
    let origin = edge ? (edge === "a" ? b : a) : at;
    choose(Math.min(t, origin), Math.max(t, origin), false, false);
  };
  let scroll = null;
  over.onpointerdown = (e) => {
    if (!e.isPrimary || e.button !== 0 || scroll) return;
    over.setPointerCapture(e.pointerId);
    scroll = { id: e.pointerId, x: e.clientX, l: offset, dragged: false };
  };
  over.onpointermove = (e) => {
    if (scroll?.id !== e.pointerId) return;
    const dx = e.clientX - scroll.x;
    if (!scroll.dragged && Math.abs(dx) <= 3) return;
    // A drag stays a drag even at a clamped edge or on returning to the start.
    scroll.dragged = true;
    const next = clamp(scroll.l + dx * track.len / over.clientWidth, 0, Math.max(0, track.len - span()));
    if (next === offset) return;
    if (playing) pause();
    offset = next;
    redraw();
  };
  over.onpointerup = (e) => {
    if (scroll?.id !== e.pointerId) return;
    const tap = !scroll.dragged && Math.abs(e.clientX - scroll.x) <= 3;
    scroll = null;
    if (tap) {
      const t = ((e.clientX - over.getBoundingClientRect().left) / over.clientWidth) * track.len;
      offset = t - span() / 2;
      redraw();
      seek(t);
    }
  };
  over.onpointercancel = over.onlostpointercapture = (e) => {
    if (scroll?.id === e.pointerId) scroll = null;
  };
}
function exportFile() {
  if (!report) {
    say("请等待分析完成");
    return;
  }
  const d = report,
    h = document.createElement("a");
  h.href = URL.createObjectURL(
    new Blob(
      [
        [
          track.name,
          tm(a, 1) + " – " + tm(b, 1),
          isDemo() ? "声迹 2.5 · 合成练声" : "声迹 2.5 · 本地选区",
          d.title,
          d.note,
          d.strength,
          d.color,
          ...(d.reviews?.length ? reviewText(d.reviews) : [d.issue, d.why, d.how]),
          d.info,
          ...(d.highs || []).flatMap((row) => [row.label, row.description, row.evidence]),
        ]
          .filter(Boolean)
          .join("\n"),
      ],
      { type: "text/plain;charset=utf-8" },
    ),
  );
  const timePart = seconds => tm(seconds, 1).replace(":", "-");
  h.download = `声迹选区-VT${serial()}-${timePart(a)}_${timePart(b)}.txt`;
  h.click();
  setTimeout(() => URL.revokeObjectURL(h.href), 3000);
}
let fileToken = 0,
  importWorker,
  discardCapture,
  discardImportRetry,
  quickTakes = 0;
const maxImportMinutes = 6;
const maxImportMiB = 256;
// Full-mix RMS in 24 equal bins, scaled per recording. The 15-second
// window with highest mean square is sampled at one-second intervals.
// Title, performers, rounded duration (s), window start (s), relative RMS.
const exampleSongs = [
  ["Can You Feel My World","王力宏",295,230,[3,4,6,7,8,9,8,9,9,8,9,8,9,8,8,9,9,10,10,10,10,8,8,6]],
  ["Come What May","王力宏",236,202,[6,6,6,9,8,9,10,10,9,10,9,9,8,10,10,10,9,9,9,10,10,10,7,2]],
  ["Forever Love","王力宏",293,251,[4,4,4,6,9,8,9,8,10,9,5,8,8,9,10,9,10,6,8,9,10,10,4,2]],
  ["Kiss Goodbye","王力宏",262,152,[1,1,4,3,6,9,9,9,8,7,8,9,10,10,10,9,8,8,8,9,9,8,2,0]],
  ["一首简单的歌","王力宏",249,205,[2,3,4,4,5,5,7,6,5,6,6,7,7,8,8,9,9,9,9,6,10,5,2,0]],
  ["伯牙绝弦","王力宏",227,13,[8,9,10,9,7,8,8,7,9,10,10,9,8,8,8,8,9,9,10,10,9,10,6,1]],
  ["你不知道的事","王力宏",279,213,[3,3,3,4,5,5,6,4,5,5,6,7,9,9,10,6,4,5,9,10,10,7,5,2]],
  ["依然爱你","王力宏",246,140,[5,5,7,9,9,9,9,7,8,9,10,9,9,9,10,9,6,7,9,10,9,7,4,1]],
  ["唯一","王力宏",262,211,[3,3,3,5,5,7,8,8,9,8,6,8,9,10,10,10,8,5,9,10,10,10,6,1]],
  ["大城小爱","王力宏",225,185,[3,5,6,7,7,7,7,8,7,8,8,8,8,8,8,9,8,8,9,9,10,7,5,2]],
  ["天地龙鳞","王力宏",197,152,[8,10,4,4,5,5,9,9,9,9,5,6,7,8,9,9,8,9,9,10,9,8,8,3]],
  ["心中的日月","王力宏",237,72,[7,8,8,9,9,9,10,10,10,7,8,9,9,9,10,10,10,9,7,10,10,10,7,2]],
  ["心跳","王力宏",263,208,[2,4,5,6,7,7,9,9,9,7,7,7,8,9,9,9,7,7,7,10,9,9,4,1]],
  ["我们的歌","王力宏",248,165,[5,7,7,7,8,8,9,9,10,8,8,8,8,8,8,10,10,10,7,6,6,9,10,6]],
  ["改变自己","王力宏",194,175,[5,7,8,7,8,8,7,7,8,9,8,6,8,8,7,7,7,9,10,8,9,9,10,9]],
  ["春雨里洗过的太阳","王力宏",292,194,[4,5,6,7,6,6,6,8,7,8,8,8,8,8,9,8,10,8,8,9,8,7,5,1]],
  ["火力全开","王力宏",269,243,[6,9,9,9,9,9,9,10,7,8,10,9,9,9,10,8,8,9,2,6,7,9,10,4]],
  ["爱你等于爱自己","王力宏",234,139,[6,6,8,8,8,9,9,8,7,8,9,10,9,9,10,10,7,10,9,9,9,8,4,0]],
  ["爱错","王力宏",239,176,[2,3,4,5,7,7,6,7,8,8,9,10,9,9,8,8,8,9,10,9,10,8,2,0]],
  ["花田错","王力宏",228,185,[8,8,9,10,8,8,10,7,3,5,9,10,8,9,10,8,7,9,8,9,10,8,5,4]],
  ["落叶归根","王力宏",314,258,[2,3,4,3,4,5,5,7,6,3,6,4,5,8,8,8,9,10,6,5,10,3,3,1]],
  ["需要人陪","王力宏",251,190,[2,4,4,5,6,6,7,6,7,6,7,7,7,8,9,8,5,6,9,10,4,3,2,0]],
  ["好心分手","王力宏 / 卢巧音",181,148,[2,1,2,2,5,5,5,6,8,8,7,5,5,7,8,9,9,10,9,10,10,9,4,0]],
  ["爱一点","王力宏 / 章子怡",307,197,[1,2,2,4,6,7,8,8,7,7,5,7,8,9,9,10,9,6,7,8,8,7,5,1]],
  ["缘分一道桥","王力宏 / 谭维维",246,194,[2,2,3,4,5,6,8,9,10,10,6,5,5,5,5,6,6,8,10,10,10,9,10,5]],
  ["你还要我怎样","薛之谦",311,219,[1,1,3,3,2,4,4,5,8,8,5,2,5,4,6,8,9,10,7,4,3,3,2,0]],
  ["像风一样","薛之谦",255,172,[0,1,1,2,2,1,4,5,5,3,5,5,5,8,8,9,10,10,10,7,2,3,1,0]],
  ["天外来物","薛之谦",257,86,[3,4,4,5,5,7,7,10,10,10,8,4,7,7,7,5,5,6,9,10,10,10,3,2]],
  ["我好像在哪见过你","薛之谦",279,244,[4,4,4,4,5,6,6,8,9,7,4,5,9,9,9,4,5,7,9,10,9,10,7,2]],
  ["演员","薛之谦",261,218,[4,4,6,6,6,7,9,9,9,9,9,9,10,10,10,10,10,9,10,10,10,10,10,6]],
  ["租购","薛之谦",271,218,[1,2,2,3,4,4,5,6,7,9,9,7,6,7,9,9,10,9,6,10,9,2,2,0]],
  ["迟迟","薛之谦",256,208,[1,2,3,3,3,4,5,3,5,3,5,6,7,7,8,8,6,8,9,9,10,4,1,1]]
];
const exampleFiles = new Map();
const exampleTracks = new Map();
function exampleKey(name) {
  return name.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
}
function exampleMatch(files) {
  const found = new Map(), ambiguous = new Set();
  let oversized = 0;
  for (const file of files) {
    if (!/\.(flac|mp3|wav|m4a|ogg|aac|opus|webm)$/i.test(file.name)) continue;
    if (file.size > maxImportMiB * 1024 * 1024) {
      oversized++;
      continue;
    }
    const stem = exampleKey(file.name.replace(/\.[^.]+$/, "").replace(/(_EM|_EG|（原始无损）)$/i, ""));
    const id = exampleSongs.findIndex(([title, artists]) => {
      const t = exampleKey(title), a = exampleKey(artists);
      return stem === t || stem === a.split("/")[0] + "-" + t ||
        stem === a.replaceAll("/", "_") + "-" + t;
    });
    if (id < 0) continue;
    if (found.has(id)) ambiguous.add(id);
    found.set(id, file);
  }
  for (const id of ambiguous) found.delete(id);
  return { found, ambiguous, oversized };
}
function openExample(id) {
  const saved = exampleTracks.get(id);
  if (saved && tracks.includes(saved)) {
    modal().close();
    page = "home";
    return switchDisc(tracks.indexOf(saved), 1, false,
      saved === track ? practicePosition() : practicePositions.get(saved));
  }
  const file = exampleFiles.get(id);
  if (!file) return;
  startImport();
  $("#kind").value = "mix";
  return importAudio(file, id);
}
// Keep only the browser's session file handles. Decode one chosen recording at a time.
let localSources = [], localSummary = "";
const openedSources = new WeakMap();
function scanLocalSources(files) {
  let skipped = 0;
  localSources = [];
  for (const file of files) {
    if (!/\.(flac|mp3|wav|m4a|ogg|aac|opus|webm|weba|oga)$/i.test(file.name)) continue;
    if (!file.size || file.size > maxImportMiB * 1024 * 1024) {
      skipped++;
      continue;
    }
    const path = file.webkitRelativePath || file.name;
    localSources.push({ file, path, key: exampleKey(path) });
  }
  const order = new Intl.Collator("zh-CN", { numeric: true });
  localSources.sort((a, b) => order.compare(a.path, b.path));
  localSummary = (localSources.length ? "找到 " + localSources.length + " 个音源" : "没有找到可用音频") +
    (skipped ? " · 跳过 " + skipped + " 个空文件或超限文件" : "");
}
function browseLocalSources() {
  pop("本地音源", `<section class="localSources">
    <p>包含子文件夹，点选后才解码。音频留在本机，每个文件不超过 ${maxImportMiB} MiB。</p>
    <div class="row"><button class="btn solid" data-folder="open">选择文件夹</button>
      <button class="btn" data-folder="clear">清空列表</button>
      <input type="file" id="localFolder" webkitdirectory multiple hidden></div>
    <div class="trackFilters"><input type="search" aria-label="搜索本地音源" placeholder="按文件名或子目录搜索">
      <select aria-label="音源类型"><option value="mix">带伴奏</option><option value="dry">清唱</option></select></div>
    <p role="status"></p><div class="sourceList"></div>
    <div class="spread"><button class="btn" data-folder="back">上一页</button>
      <small></small><button class="btn" data-folder="forward">下一页</button></div>
  </section>`);
  const panel = $(".localSources"), picker = $("#localFolder"), search = panel.querySelector('[type="search"]');
  const list = panel.querySelector(".sourceList"), pager = panel.querySelector(".spread");
  const limit = 50;
  let offset = 0, matches;
  function render() {
    const key = exampleKey(search.value);
    matches = key ? localSources.filter(row => row.key.includes(key)) : localSources;
    panel.querySelector('[role="status"]').textContent = (localSummary || "选择文件夹，检索本地音频") +
      (key ? " · 匹配 " + matches.length + " 个" : "");
    panel.querySelector('[data-folder="clear"]').disabled = !localSummary;
    list.innerHTML = matches.slice(offset, offset + limit).map(({file, path}, i) =>
      `<button data-source="${i + offset}"><span><b>${esc(file.name)}</b>
       <small>${esc(path.slice(0, -file.name.length))} · ${(file.size / 1048576).toFixed(2)} MiB</small></span>
       <em>${openedSources.has(file) ? "回到音轨" : "导入"}</em></button>`).join("");
    list.scrollTop = 0;
    pager.hidden = matches.length <= limit;
    pager.querySelector("small").textContent = (offset / limit + 1) + " / " + Math.ceil(matches.length / limit);
    pager.firstElementChild.disabled = !offset;
    pager.lastElementChild.disabled = offset + limit >= matches.length;
  }
  function replace(files) {
    scanLocalSources(files);
    picker.value = search.value = "";
    offset = 0;
    render();
  }
  picker.onchange = () => { if (picker.files.length) replace(picker.files); };
  search.oninput = () => { offset = 0; render(); };
  panel.onclick = e => {
    const button = e.target.closest("button");
    if (!button) return;
    e.stopPropagation();
    const action = button.dataset.folder;
    if (action === "open") return picker.click();
    if (action === "clear") {
      replace([]);
      localSummary = "";
      return render();
    }
    if (action) {
      offset += action === "back" ? -limit : limit;
      return render();
    }
    const { file } = matches[+button.dataset.source];
    const saved = openedSources.get(file);
    if (saved && tracks.includes(saved)) {
      modal().close();
      page = "home";
      return openTrack(tracks.indexOf(saved), false,
        saved === track ? practicePosition() : practicePositions.get(saved));
    }
    const kind = panel.querySelector("select").value;
    startImport();
    $("#kind").value = kind;
    importAudio(file);
  };
  render();
}

function showExamples() {
  pop("示例歌单", `<section class="examples">
    <p>柱高表示每首歌的相对音量，标出平均能量最高的 15 秒，包含伴奏。不同版本的时间可能有偏差。</p>
    <div class="exampleTools">
      <input type="search" placeholder="搜歌名或歌手" aria-label="搜歌名或歌手">
      <button class="btn" data-files>选多个文件</button>
      <button class="btn solid" data-dir>匹配文件夹</button>
    </div>
    <input hidden type="file" multiple accept="audio/*" id="examplePicker">
    <input hidden type="file" webkitdirectory multiple id="exampleFolder">
    <small class="exampleInfo">不含原曲。选择有权使用的音频，按文件名匹配，仅本次会话有效。</small>
    <div role="status" class="exampleStatus"></div>
    <div class="exampleList"></div>
  </section>`);
  const panel = $(".examples"), picker = $("#examplePicker"), folder = $("#exampleFolder");
  const search = panel.querySelector("input[type=search]");
  let single = null;
  if (!("webkitdirectory" in folder)) panel.querySelector("[data-dir]").hidden = true;
  function render(note = "") {
    const query = exampleKey(search.value);
    let count = 0;
    $(".exampleList").innerHTML = exampleSongs.map(([title, artist, seconds, start, bars], id) => {
      if (!exampleKey(title + " " + artist).includes(query)) return "";
      count++;
      const linked = exampleFiles.has(id), ready = exampleTracks.has(id);
      const label = ready ? "回到音轨" : linked ? "分析" : "选文件";
      return `<div class="exampleRow">
        <div><b>${esc(title)}</b><small>${esc(artist)} · ${tm(seconds)}</small></div>
        <div class="exampleGraph"><div aria-hidden="true">${bars.map((v, i) =>
          `<i style="height:${Math.max(1,v*2)}px" class="${i === Math.floor(start * bars.length / seconds) ? "peak" : ""}"></i>`).join("")}</div>
          <small>${tm(start)} – ${tm(start+15)}</small></div>
        <div class="exampleActions">
          <button data-song="${id}" aria-label="${label} · ${esc(title)}">${label}</button>
          ${linked ? `<button data-relink="${id}" title="更换文件" aria-label="更换文件 · ${esc(title)}">换</button>` : ""}
        </div>
      </div>`;
    }).join("");
    $(".exampleStatus").textContent = (count ? `${count} 首` : "没有符合的歌曲") +
      ` · 已匹配 ${exampleFiles.size} 首` + note;
  }
  function link(id, file) {
    exampleFiles.set(id, file);
    exampleTracks.delete(id);
  }
  picker.onchange = folder.onchange = e => {
    if (!panel.isConnected || !modal().open) return;
    const files = Array.from(e.target.files);
    e.target.value = "";
    if (!files.length) return;
    if (single !== null) {
      if (files[0].size > maxImportMiB * 1024 * 1024)
        return render(` · 超过 ${maxImportMiB} MiB，请换文件`);
      link(single, files[0]);
      return openExample(single);
    }
    const { found, ambiguous, oversized } = exampleMatch(files);
    for (const [id, file] of found) link(id, file);
    render(` · 本次匹配 ${found.size} 首` +
      (ambiguous.size ? ` · ${[...ambiguous].map(i => exampleSongs[i][0]).join("、")} 有多个版本，请单选` : "") +
      (oversized ? ` · 跳过 ${oversized} 个超过 ${maxImportMiB} MiB 的文件` : ""));
  };
  panel.onclick = e => {
    e.stopPropagation();
    const button = e.target.closest("button");
    if (!button) return;
    const data = button.dataset;
    single = null;
    if (data.dir != null) return folder.click();
    if (data.song != null && exampleFiles.has(+data.song)) return openExample(+data.song);
    if (data.files == null) single = +(data.song ?? data.relink);
    picker.multiple = single === null;
    picker.click();
  };
  search.oninput = () => render();
  render();
  if (!matchMedia("(pointer: coarse)").matches) search.focus({ preventScroll: true });
}

function retireImport() {
  fileToken++;
  discardImportRetry?.();
  discardImportRetry = null;
  const target = $("#importTarget");
  if (target) target.disabled = false;
  const selector = $("#kind"), progress = $("#importProgress");
  if (selector) selector.disabled = false;
  if (progress) progress.hidden = true;
  discardCapture?.();
  discardCapture = null;
  importWorker?.terminate();
  importWorker = null;
}
function sameRetry(before) {
  return before && page === "feedback" && track === before.take &&
    Math.round(a * 16000) === before.first && Math.round(b * 16000) === before.last;
}
// Read only the current dialog. A radio choice wins over the entry point,
// and a recording carries that choice through permission errors and retries.
function captureDestination() {
  if (modal().open)
    return $("#importTarget input:checked")?.value || $("#popup [data-destination]")?.dataset.destination;
}
function recordingError(message, before) {
  const lesson = $("#upload")?.dataset.lesson, destination = captureDestination();
  pop("没能录下这段清唱", `<p role="alert">${esc(message)}</p><div class="quickActions">
    <button class="btn solid" data-act="quickRecord">重新录音</button>
    <button class="btn" data-act="import">导入已有录音</button></div>`);
  const button = modal().querySelector("[data-act=quickRecord]");
  button.dataset.destination = destination || "feedback";
  if (lesson) button.onclick = recordFromLesson;
  else if (before) button.onclick = e => {
    e.stopPropagation();
    startQuickRecording(!!sameRetry(before));
  };
  button.focus();
}

// A request, its stream and the later decode share the import dialog. Only
// the current request may start capture, including after a late permission grant.
async function startQuickRecording(retry = false, lesson = false) {
  const destination = captureDestination() || "feedback";
  const before = retry && page === "feedback" && !isDemo() && !$("#cover")?.open
    ? retrySlice(track, a, b) : null;
  retireImport();
  pause();
  const limit = retryLimit;
  if (before && before.last - before.first > limit * 16000) return pickRetryPhrase(before);
  pop("录一段清唱", `<section class="quickCapture">
    <div class="quickMic">${ic("mic")}</div>
    ${before ? `<small>再唱刚才这句 · ${retryRange(before)}<br>录完可以听两遍，比较变化</small>` : ""}
    <time class="num">00:00</time>
    <progress aria-label="麦克风输入电平" max="1" value="0"></progress>
    <div class="micInfo" hidden><span class="micHint" role="status"></span><span class="micLeft num" aria-hidden="true"></span></div>
    <p id="upload" role="status">请在浏览器提示中允许使用麦克风，允许后开始录音。</p>
    <div class="quickActions">
      <button class="btn solid" id="quickFinish" hidden>结束并分析</button>
      <button class="btn" data-act="close">取消</button>
    </div>
    <small>仅在本机处理，关闭页面后清空录音。</small>
  </section>`);
  const capture = $(".quickCapture"), status = $("#upload"), finish = $("#quickFinish");
  status.dataset.destination = destination;
  if (lesson) status.dataset.lesson = "true";
  const clock = capture.querySelector("time"), meter = capture.querySelector("progress");
  const info = capture.querySelector(".micInfo"), hint = capture.querySelector(".micHint");
  const left = capture.querySelector(".micLeft");
  const micIcon = capture.querySelector(".quickMic");
  const inputState = (name, message) => {
    if (capture.dataset.input === name) return;
    capture.dataset.input = name;
    hint.textContent = message;
  };
  const token = fileToken, active = () => token === fileToken && modal().open && capture.isConnected;
  const events = new AbortController(), options = { signal: events.signal };
  let stream, recorder, input, interval, accepted = false;
  const stopInput = () => {
    clearInterval(interval);
    input?.disconnect();
    stream?.getTracks().forEach(track => track.stop());
  };
  discardCapture = () => {
    events.abort();
    if (recorder?.state === "recording") recorder.stop();
    stopInput();
  };
  const cancel = () => {
    if (!active()) return;
    retireImport();
    modal().close();
  };
  const fail = message => {
    if (!active()) return;
    retireImport();
    recordingError(message, before);
  };
  modal().querySelectorAll("[data-act=close]").forEach(button => button.onclick = retireImport);
  window.addEventListener("pagehide", cancel, options);
  // Once accepted, input is stopped. Keep the queued dataavailable and stop events.
  document.addEventListener("visibilitychange", () => { if (document.hidden && !accepted) cancel(); }, options);
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    return fail("此页面无法录音。请用本机服务打开，或导入已有录音。");
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
    });
    if (!active()) return stopInput();
    const interrupted = () => fail("麦克风输入中断，请检查设备后重试。");
    const mic = stream.getAudioTracks()[0];
    if (!mic || mic.readyState !== "live") return interrupted();
    mic.addEventListener("ended", interrupted, options);
    const context = engine(), analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    input = context.createMediaStreamSource(stream);
    input.connect(analyser); // No monitoring through the speakers.
    const samples = new Float32Array(analyser.fftSize), chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.addEventListener("error", interrupted, options);
    recorder.addEventListener("dataavailable", e => {
      if (e.data.size) chunks.push(e.data);
    }, options);
    recorder.addEventListener("stop", () => {
      if (!active()) return;
      if (!accepted) return interrupted();
      if (!chunks.length) return fail("录音太短，请再唱一遍。");
      importAudio(new Blob(chunks, { type: recorder.mimeType }), null, true, before);
    }, options);
    const accept = () => {
      if (!active() || recorder.state !== "recording") return;
      // The decoded audio remains authoritative if the two clocks disagree.
      if (performance.now() - started < 1000 && recorded() < 1)
        return fail("刚才太短了。请至少唱满 1 秒，唱完一句再点「结束并分析」。");
      accepted = true;
      finish.hidden = true;
      finish.nextElementSibling.focus();
      capture.removeAttribute("data-ending");
      meter.value = 0;
      meter.setAttribute("aria-label", "分析进度");
      inputState("processing", "录音结束");
      left.textContent = "";
      status.textContent = "正在整理这段录音…";
      recorder.stop();
      stopInput();
    };
    finish.onclick = e => {
      e.stopPropagation();
      accept();
    };
    // A cold microphone may take time to produce its first audio. Count sound
    // from the recorder's start event, but never extend the wall-clock limit.
    const started = performance.now();
    let audioStart = null, lastSound = started, previousSecond = -1, previousLeft = -1;
    const recorded = () => audioStart === null ? 0 : Math.max(0, context.currentTime - audioStart);
    recorder.addEventListener("start", () => {
      if (!active() || accepted) return;
      audioStart = context.currentTime;
      lastSound = performance.now();
      inputState("ready", "清唱一句试试");
      status.textContent = before ? "重唱刚才选的那一句。唱完点「结束并分析」" : "录音中，唱完点「结束并分析」";
    }, options);
    info.hidden = false;
    inputState("starting", "准备中");
    status.textContent = "正在连接麦克风，稍等一下再唱。";
    recorder.start();
    finish.hidden = false;
    finish.focus();
    interval = setInterval(() => {
      if (!active()) return;
      const now = performance.now(), elapsed = (now - started) / 1000;
      if (elapsed >= limit) return accept();
      const second = Math.floor(Math.min(elapsed, recorded()));
      if (second !== previousSecond) {
        clock.textContent = tm(second);
        previousSecond = second;
      }
      const remaining = limit - Math.floor(elapsed);
      if (remaining !== previousLeft) {
        left.textContent = "还剩 " + remaining + " 秒";
        previousLeft = remaining;
      }
      if (audioStart === null) return;
      if (remaining <= 5 && !capture.hasAttribute("data-ending")) {
        capture.setAttribute("data-ending", "");
        status.textContent = "快到时间了，录完会自动分析。";
      }
      // A live track can temporarily stop supplying data. Its last samples
      // are not evidence of a quiet singer (or of a signal still arriving).
      if (mic.muted) {
        meter.value = 0;
        inputState("muted", "麦克风没信号，请检查设备");
        return;
      }
      if (capture.dataset.input === "muted") {
        lastSound = now;
        inputState("ready", "输入已恢复，唱一句试试");
      }
      analyser.getFloatTimeDomainData(samples);
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      // Display the latest peak on a -60..0 dBFS scale. A quiet but
      // detectable input would otherwise fill less than one pixel.
      const level = peak > 0 ? clamp(1 + Math.log10(peak) / 3, 0, 1) : 0;
      meter.value = level;
      micIcon.style.setProperty("--mic-level", level.toFixed(2));
      // A level indicator only. Wait through natural gaps between syllables.
      if (peak >= .003) {
        lastSound = now;
        inputState("signal", "已收到声音");
      } else if (now - lastSound >= 2200) {
        inputState("quiet", "声音轻，靠近麦克风试试");
      }
    }, 100);
  } catch (error) {
    fail(error.name === "NotAllowedError"
      ? "请允许使用麦克风。打开浏览器地址栏旁的网站设置，把麦克风设为「允许」，再点「重新录音」。"
      : "无法启动录音。请检查麦克风是否已连接或正被其他应用使用。");
  }
}
function startImport(practice = false) {
  retireImport();
  const destination = captureDestination();
  const feedback = destination ? destination === "feedback" : practice || $("#cover")?.open;
  const target = `<fieldset id="importTarget">
    <legend>导入或录完后，先看哪里？</legend>
    <div>
      <label><input type="radio" name="afterImport" value="feedback"${feedback ? " checked" : ""}>
        <b>练习反馈</b><small>回听、重唱、对比</small></label>
      <label><input type="radio" name="afterImport" value="home"${feedback ? "" : " checked"}>
        <b>唱片档案</b><small>选段、收藏、分析</small></label>
    </div>
  </fieldset>`;
  pop(
    "导入本地音频",
    target +
    `<section class="audioImport">
      <label for="kind">录音里能听到什么？</label>
      <select id="kind" aria-describedby="kindHint">
        <option value="dry">只有人声 · 清唱</option>
        <option value="mix">人声和音乐 · 带伴奏</option>
      </select>
      <p id="kindHint">
        <span>耳机里有音乐，录音里只有你唱的声音，也选清唱。</span>
        <span>音高曲线可能跟着乐器走，记得听听人声。</span>
      </p>
      <div class="drop">
        <button class="btn solid" data-act="pick">${ic("plus")}选择音频文件</button>
        <p class="dropHint">或将一个音频文件拖到这里</p>
        <progress id="importProgress" aria-label="导入进度" max="1" hidden></progress>
        <p id="upload" role="status">WAV、MP3、M4A、FLAC</p>
        <button id="cancelImport" class="labelBtn">取消导入</button>
      </div>
      <p class="importLimits">时长 0.1 秒至 ${maxImportMinutes} 分钟，最大 ${maxImportMiB} MiB。仅在本机分析，关闭页面后清空。</p>
    </section>` +
    `<button class="btn quickEntry" data-act="quickRecord">${ic("mic")}录一段清唱</button>`,
  );
  // A dialog's close event is queued. Invalidate before that event so a
  // completed Worker cannot commit between the user's click and cleanup.
  modal().querySelector('[data-act="close"]').onclick = retireImport;
  const cancel = $("#cancelImport");
  if (cancel) cancel.onclick = e => {
    e.stopPropagation();
    retireImport();
    modal().close();
  };
}
// Prevent the browser from opening a dropped file over the current session.
// Only the open import dialog accepts files. Leave text drags to the browser.
function handleFileDrag(e) {
  const zone = $("#popup[open] .drop");
  if (e.type === "dragleave") {
    if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove("dragging");
    return;
  }
  const transfer = e.dataTransfer;
  if (!transfer?.types.includes("Files")) return;
  e.preventDefault();
  const inside = zone?.contains(e.target);
  zone?.classList.toggle("dragging", inside && e.type !== "drop");
  if (e.type !== "drop") {
    transfer.dropEffect = inside ? "copy" : "none";
    return;
  }
  if (!inside) return;
  if (transfer.files.length !== 1 || transfer.items[0]?.webkitGetAsEntry?.()?.isDirectory) {
    retireImport();
    $("#upload").textContent = "请一次拖入一个音频文件，不支持文件夹。";
    return;
  }
  return importAudio(transfer.files[0]);
}
for (const event of ["dragenter", "dragover", "dragleave", "drop"])
  document.addEventListener(event, handleFileDrag);

$("#choose").onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  return importAudio(file);
};
// Match extract() at 16 kHz, including the final partial 160-sample hop.
// A silent frame (zero pitch) is valid. Missing or misplaced frames are not.
function validImportFrames(frames, samples) {
  if (!Array.isArray(frames) || frames.length !== Math.ceil(samples / 160)) return false;
  for (let i = 0; i < frames.length; i++) {
    const frame = frames[i];
    if (frame?.t !== i / 100 || !Number.isFinite(frame.f) || frame.f < 0 || !Number.isFinite(frame.db)) return false;
  }
  return true;
}
// Keep only this dialog's retry. A new file or choice retires it just like
// cancellation. Retrying an already decoded take never starts the microphone.
function offerImportRetry(upload, fromMic, analyze) {
  const token = fileToken, retry = document.createElement("button");
  retry.type = "button";
  retry.className = "btn solid";
  const pick = modal().querySelector(".drop [data-act=pick]");
  retry.id = "retryImport";
  retry.textContent = "重新分析";
  if (fromMic) {
    $(".quickCapture").removeAttribute("data-input");
    $(".quickCapture progress").hidden = true;
    $(".micLeft").textContent = "";
    upload.textContent = "分析没完成。录音还在，不用再唱。";
    $(".quickCapture .quickActions").prepend(retry);
  } else {
    upload.textContent = "分析没完成，不用重新选文件。";
    pick?.classList.remove("solid");
    upload.after(retry);
  }
  const current = () => token === fileToken && modal().open && $("#upload") === upload;
  const changed = e => {
    if (!current() || (e.target !== $("#kind") && e.target.type !== "radio")) return;
    retireImport();
    upload.textContent = "已更改选项，请重新选择文件。";
  };
  if (!fromMic) modal().addEventListener("change", changed);
  discardImportRetry = () => {
    if (!fromMic) modal().removeEventListener("change", changed);
    pick?.classList.add("solid");
    retry.onclick = null;
    retry.remove();
  };
  retry.onclick = e => {
    e.stopPropagation();
    if (current()) analyze();
  };
  retry.focus();
}
// A slow decoder or Worker may still finish. Offer a choice without
// interrupting the job, moving focus, or starting a second import on a timer.
function watchImport(upload, fromMic, current, restart) {
  let timer, button, message;
  const pick = modal().querySelector(".drop [data-act=pick]");
  const cancel = () => modal().querySelector(fromMic ? ".quickActions [data-act=close]" : "#cancelImport");
  function clear() {
    clearTimeout(timer);
    timer = null;
    if (!button) return;
    if (current() && document.activeElement === button) cancel()?.focus();
    button.onclick = null;
    button.remove();
    button = null;
    pick?.classList.add("solid");
    upload.textContent = message;
  }
  discardImportRetry = clear;
  return (reading = false, percent = null) => {
    clear();
    const id = timer = setTimeout(() => {
      if (!current() || timer !== id) return;
      message = upload.textContent;
      upload.textContent = fromMic ? "录音还在。可以继续等，或再试一次。"
        : (percent == null ? "" : percent + "%　") + "进度没变，可以继续等。";
      button = document.createElement("button");
      button.id = "retryPendingImport";
      button.type = "button";
      button.className = "btn solid";
      button.textContent = reading ? "重新读取" : "重新分析";
      button.onclick = e => {
        e.stopPropagation();
        if (!current() || timer !== id) return;
        cancel()?.focus();
        restart();
      };
      if (fromMic) $(".quickCapture .quickActions").prepend(button);
      else {
        pick?.classList.remove("solid");
        button.style.marginInlineEnd = "12px";
        upload.after(button);
      }
    }, 8000);
  };
}

async function importAudio(file, exampleId = null, fromMic = false, before = null, samples = null) {
  const upload = $("#upload");
  if (!file || !modal().open || !upload) return;
  retireImport();
  // Lock the destination of this job, independently of the audio type.
  const target = fromMic ? null : $("#importTarget");
  const destination = target?.querySelector(":checked").value || upload.dataset.destination;
  if (target) target.disabled = true;
  const token = fileToken;
  const current = () => token === fileToken && modal().open && $("#upload") === upload;
  const fail = (message) => {
    if (!current()) return;
    retireImport();
    if (fromMic) return recordingError(message, before);
    upload.textContent = message;
  };
  try {
    const selector = !fromMic && $("#kind"), bar = !fromMic && $("#importProgress");
    const kind = fromMic ? "dry" : selector.value;
    // The file, its decoder and its analysis must all use the same choice.
    // Replacing the file or leaving the dialog retires this lock as well.
    if (selector) selector.disabled = true;
    if (bar) {
      // Avoid the browser's travelling indicator in reduced-motion mode.
      if (lessMotion()) bar.value = 0;
      else bar.removeAttribute("value");
      bar.hidden = false;
    }
    if (file.size > maxImportMiB * 1024 * 1024) throw Error(`请选择不超过 ${maxImportMiB} MiB 的音频。`);
    pause();
    let x = samples;
    const restart = () => importAudio(file, exampleId, fromMic, before, x);
    const arm = watchImport(upload, fromMic, current, restart);
    if (!x) {
      if (!fromMic) upload.textContent = "正在读取录音…";
      arm(true);
      const ctx = engine(), bytes = await file.arrayBuffer();
      if (!current()) return;
      arm(true);
      const buf = await ctx.decodeAudioData(bytes);
      if (!current()) return;
      arm(true);
      if (fromMic && buf.duration < 1)
        return fail("录到的声音不足 1 秒。请至少唱满 1 秒，再点「结束并分析」。");
      if (!Number.isFinite(buf.duration) || buf.duration < 0.1 || buf.duration > maxImportMinutes * 60)
        throw Error(`请选择 0.1 秒至 ${maxImportMinutes} 分钟的音频。`);
      const off = new OfflineAudioContext(1, Math.round(buf.duration * 16000), 16000),
        node = off.createBufferSource();
      node.buffer = buf;
      node.connect(off.destination);
      node.start();
      x = (await off.startRendering()).getChannelData(0);
      if (!current()) return;
    }
    arm();
    upload.textContent = fromMic ? "正在分析，马上就能回听。" : "正在分析声音…";
    const progress = fromMic && $(".quickCapture progress");
    const percent = fromMic && $(".micLeft");
    if (fromMic) {
      $(".quickCapture").dataset.input = "processing";
      progress.hidden = false;
      progress.value = 0;
      percent.textContent = "";
    }
    if (samples) modal().querySelector(fromMic ? ".quickActions [data-act=close]" : "#cancelImport")?.focus();
    const recover = () => {
      if (!current()) return;
      retireImport();
      offerImportRetry(upload, fromMic, restart);
    };
    let worker, last = -1;
    try { worker = importWorker = makeWorker(); }
    catch { return recover(); }
    worker.onerror = worker.onmessageerror = recover;
    worker.onmessage = ({ data }) => {
      if (!current()) return;
      if (!data || data.error) return recover();
      if (data.p != null && data.out == null) {
        if (!Number.isFinite(data.p) || data.p < 0 || data.p > 1) return recover();
        if (data.p <= last) return;
        last = data.p;
        const value = data.p === 1 ? 100 : Math.min(99, Math.round(data.p * 100));
        arm(false, value);
        if (fromMic) {
          progress.value = data.p;
          percent.textContent = value + "%";
        } else {
          if (bar) bar.value = data.p;
          upload.textContent = "正在分析音轨　" + value + "%";
        }
        return;
      }
      if (!validImportFrames(data.out?.frames, x.length)) return recover();
      let t = {
        name: fromMic ? "清唱录音 " + ++quickTakes : file.name,
        // A local file can have the same name as an in-page recording.
        fromFile: !fromMic,
        kind: 3,
        mode: kind,
        len: x.length / 16000,
        frames: data.out.frames,
        art: (oldArt ??= sleeve(3)),
        x,
      };
      makeWave(t);
      tracks.push(t);
      if (exampleId !== null) exampleTracks.set(exampleId, t);
      if (fromMic && sameRetry(before)) retryPairs.set(t, { before });
      if (localSources.some(row => row.file === file)) openedSources.set(file, t);
      retireImport();
      modal().close();
      page = destination || ($("#cover")?.open ? "feedback" : "home");
      openTrack(tracks.length - 1);
    };
    try { worker.postMessage({ x, mode: kind }); }
    catch { recover(); }
  } catch (e) {
    if (fromMic) return fail("没能读取这次录音。请重新录一遍，或导入已有录音。");
    fail(e.message?.includes("请") ? e.message : "无法打开音频，试试 WAV 或 MP3。");
  }
}
modal().oncancel = retireImport;
modal().onclose = () => {
  // An earlier close may arrive after the next import dialog has opened.
  if (!modal().open) retireImport();
};
function focusSelection() {
  if (savedViewport) {
    ({ zoom, offset } = savedViewport);
    savedViewport = null;
  } else {
    savedViewport = { zoom, offset };
    // Keep 20% of the selection duration on each side when the track allows it.
    zoom = clamp(10 / ((b - a) * 1.4), 10 / track.len, Math.max(32, 10 / track.len));
    offset = (a + b - span()) / 2;
  }
  redraw();
}
function zoomTo(k) {
  if (page !== "studio") return;
  let mid = pos >= geo.lo && pos <= geo.hi ? pos : (geo.lo + geo.hi) / 2;
  zoom = clamp(k, 10 / track.len, Math.max(32, 10 / track.len));
  offset = mid - span() / 2;
  redraw();
}
function collectionAudition(panel, statusSelector, { softenCuts = false } = {}) {
  pause();
  const d = modal();
  const events = new AbortController(), options = { signal: events.signal };
  let player = null;
  function stop() {
    if (!player) return;
    player.onended = null;
    player.stop();
    player.disconnect();
    player = null;
    const status = panel.querySelector(statusSelector);
    if (status) status.textContent = "已停止";
  }
  function closeAudition() {
    stop();
    events.abort();
    panel.replaceChildren();
  }
  d.querySelector("[data-act=close]").addEventListener("click", closeAudition, options);
  d.addEventListener("cancel", closeAudition, options);
  d.addEventListener("close", () => {
    if (!d.open || !panel.isConnected) closeAudition();
  }, options);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  }, options);

  function play(x, first, samples, label, repeat = false) {
    stop();
    const status = panel.querySelector(statusSelector);
    if (!status || !d.open || !panel.isConnected) return;
    if (muted || !volume) {
      status.textContent = "音量已关闭，请退出后调整音量。";
      return;
    }
    const ac = engine(), node = ac.createBufferSource();
    node.buffer = ac.createBuffer(1, samples, 16000);
    node.buffer.copyToChannel(x.subarray(first, first + samples), 0);
    // Only taper the edges cut from inside the take. Leave analysis samples,
    // the untouched ends and both playback clocks alone.
    const cutEnd = first + samples < x.length;
    if (softenCuts && (first || cutEnd)) {
      const data = node.buffer.getChannelData(0);
      const n = Math.min(64, Math.max(1, Math.floor(samples / 2))); // 4 ms at 16 kHz
      for (let i = 0; i < n; i++) {
        const w = .5 - .5 * Math.cos(Math.PI * i / n);
        if (first) data[i] *= w;
        if (cutEnd) data[samples - 1 - i] *= w;
      }
    }
    node.loop = repeat;
    node.connect(gain);
    node.onended = () => {
      if (node !== player) return;
      node.disconnect();
      player = null;
      status.textContent = `${label} 已播完`;
    };
    node.start();
    player = node;
    status.textContent = `正在播放 ${label}`;
    return node;
  }
  return { play, stop, options, closeAudition };
}

// Pair only an explicit retry with the exact samples the user selected. A
// recording name, queue position or the first five seconds are not an identity.
const retryPairs = new WeakMap();
const hasRetryPair = take => retryPairs.has(take);
const retryCards = new WeakMap();
let cancelRetry;
function retrySlice(take, start, end) {
  const first = clamp(Math.round(start * 16000), 0, take.x.length);
  const last = clamp(Math.round(end * 16000), 0, take.x.length);
  return { take, first, last };
}
const retryLimit = 20;

// Preview a five-second window without changing the selection. The original
// recording and its absolute sample offsets remain the comparison source.
function pickRetryPhrase(before) {
  const { take, first, last } = before, size = 5 * 16000, span = last - first;
  const start = Math.round(pos * 16000);
  let left = start >= first && start <= last ? Math.min(start, last - size) : first;
  const bars = Array(88).fill(0), hop = Math.ceil(take.x.length / 1800);
  for (let i = Math.floor(first / hop); i * hop < last; i++) {
    const column = Math.max(0, Math.floor((i * hop - first) * bars.length / span));
    bars[column] = Math.max(bars[column], take.wave[i] || 0);
  }
  const wave = bars.map((peak, i) => {
    const h = Math.max(1, Math.round(peak * 21));
    return `M${2 + i * 4} ${24 - h}v${2 * h}`;
  }).join("");
  pop("先选一句再唱", `<section class="retry-picker">
    <p>一次最多录 ${retryLimit} 秒。这段更长，先挑出想唱的 5 秒。</p>
    <div class="retry-window">
      <div class="spread"><label for="retryFrom">拖动滑块选一句</label><b class="num"></b></div>
      <div class="retry-wave" aria-hidden="true">
        <svg viewBox="0 0 352 48" preserveAspectRatio="none"><path d="${wave}" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
        <i></i>
      </div>
      <input id="retryFrom" type="range" min="${first}" max="${last - size}" step="1">
      <div class="spread">
        <button data-step="-1">${ic("left")}前移 5 秒</button>
        <button data-step="1">后移 5 秒${ic("right")}</button>
      </div>
    </div>
    <div role="status">先听一遍，准备好再点「开始重唱」。</div>
    <div class="retry-choices">
      <button class="btn" data-preview></button>
      <button class="btn solid" data-record>${ic("mic")}开始重唱</button>
    </div>
  </section>`);
  const panel = $(".retry-picker"), slider = $("#retryFrom");
  const player = collectionAudition(panel, "[role=status]");
  // Local buttons adjust this preview. The document handler closes other dialogs.
  panel.onclick = e => e.stopPropagation();
  const status = panel.querySelector("[role=status]"), preview = panel.querySelector("[data-preview]");
  const marker = panel.querySelector(".retry-wave i");
  let active;
  function controls() {
    preview.innerHTML = muted ? ic("vol") + "恢复到 " + Math.round(volume * 100) + "%" :
      active ? ic("pause") + "停止试听" : ic("play") + "试听这句";
  }
  function stop() {
    active = null;
    player.stop();
    controls();
  }
  function move(value) {
    stop();
    left = clamp(value, first, last - size);
    slider.value = left;
    const range = retryRange({ first: left, last: left + size });
    slider.setAttribute("aria-valuetext", range);
    panel.querySelector("b").textContent = range;
    slider.style.setProperty("--pct", 100 * (left - first) / (span - size) + "%");
    marker.style.left = 100 * (left - first) / span + "%";
    marker.style.width = 100 * size / span + "%";
    panel.querySelector('[data-step="-1"]').disabled = left === first;
    panel.querySelector('[data-step="1"]').disabled = left === last - size;
  }
  slider.oninput = () => move(slider.valueAsNumber);
  slider.onkeydown = e => {
    const delta = { ArrowLeft:-1, ArrowDown:-1, ArrowRight:1, ArrowUp:1 }[e.key];
    if (!delta || e.ctrlKey || e.altKey || e.metaKey) return;
    e.preventDefault();
    move(left + delta * (e.shiftKey ? 16000 : 1600));
  };
  for (const button of panel.querySelectorAll("[data-step]"))
    button.onclick = () => {
      move(left + Number(button.dataset.step) * size);
      if (button.disabled) slider.focus({preventScroll:true});
    };
  preview.onclick = () => {
    if (active) return stop();
    if (muted) {
      setVolume(volume);
      status.textContent = "声音已恢复，点「试听这句」回听。";
      return controls();
    }
    const node = active = player.play(take.x, left, size, "这 5 秒");
    controls();
    node?.addEventListener("ended", () => {
      if (active === node) { active = null; controls(); }
    }, { ...player.options, once: true });
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  }, player.options);
  panel.querySelector("[data-record]").onclick = () => {
    if (!panel.isConnected || !modal().open || !sameRetry(before)) return;
    player.closeAudition();
    choose(left / 16000, (left + size) / 16000);
    startQuickRecording(true);
  };
  move(left);
  slider.focus({preventScroll:true});
}
function retryRange(clip) {
  return tm(clip.first / 16000, 1) + " – " + tm(clip.last / 16000, 1);
}
// Guard the wording, not the alignment. One uninterrupted sweep can be
// segmented into many anchors even though there are no distinct onsets.
// Require an entire reliable 10 ms grid, at least a half-octave of travel,
// no 20-cent jumps and motion in the same direction in every 80 ms window.
function retrySlide({ frames, metrics }, part) {
  if (!Array.isArray(frames) || frames.length < 100 || metrics?.voicedFrames !== frames.length ||
      frames.length !== Math.ceil((part.last - part.first) / 160)) return 0;
  const step = (a, b) => 12 * Math.log2(b?.f / a?.f);
  const span = step(frames[0], frames.at(-1));
  if (!(Math.abs(span) >= 6)) return 0;
  const direction = Math.sign(span);
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    if (f?.t !== (part.first + i * 160) / 16000 || !Number.isFinite(f.f) ||
        f.f <= 0 || f.octaveUncertain || f.valid === false) return 0;
    if (i && Math.abs(step(frames[i - 1], f)) > .2) return 0;
    if (i >= 8 && step(frames[i - 8], f) * direction < .08) return 0;
  }
  return direction;
}
function retrySpeed(match) {
  // Keep very small timing differences out of the directional cue.
  const delta = Math.round((match.rate - 1) * 100);
  return Math.abs(delta) < 3 ? 0 : delta;
}
function retryChange(match) {
  const delta = retrySpeed(match);
  const tempo = delta ? (delta > 0 ? "这遍唱得更快" : "这遍唱得更慢") : "两遍速度接近";
  const pitch = match.transpose;
  return tempo + (pitch ? (pitch > 0 ? "，整体唱得更高" : "，整体唱得更低") : "，整体音高接近");
}
function retryDialog(result) {
  const { before, after, match: pair, message, slide } = result;
  // A pair can still be replayed even when it cannot support a tempo claim.
  const match = slide ? null : pair;
  const clip = (n, title, part) => `<button class="btn" data-replay="${n}">
    ${ic("play")}<span>${title}<small>${retryRange(part)}</small></span></button>`;
  pop(pair ? "对比两遍" : "分别回听", `<section class="retry-listen">
    <h3>${esc(message)}</h3>
    <p>${match ? `两遍对上了 ${match.matchedNotes} 个音。<span class="retry-limit">只跟上一遍比，没法判断哪遍更准。</span>` :
      slide ? "声音一直在滑，没法靠它判断快慢。连听两遍，哪遍滑得更顺？" :
      "先听上一次，再听这一次。留意结尾，哪一遍听起来更自然？"}</p>
    <div class="retry-clips">${clip(0, "听上一次", before)}${clip(1, "听这一次", after)}</div>
    <div class="retry-sequence">
      <span role="status">${pair ? "上一次 → 这一次" : "点上面任意一遍回听"}</span>
      <button class="retry-transport" type="button"></button>
    </div>
    ${match ? `<label>这遍想怎么唱？
      <select><option value="0">先听听变化</option><option value="-1">唱慢一点</option>
      <option value="1">唱快一点</option><option value="2">唱高一点</option><option value="-2">唱低一点</option></select></label>
      <p class="retry-goal" aria-live="polite" aria-atomic="true"></p>
      <details><summary>查看对比数据</summary>
        <dl class="retry-values">
          <div><dt>这遍的速度</dt><dd>${Math.round(match.rate * 100)}%</dd></div>
          <div><dt>整体升降估计</dt><dd>${match.transpose > 0 ? "+" : ""}${match.transpose} 个半音</dd></div>
        </dl>
        <p>上次速度算 100%。变化取整后不到 3% 就显示接近。音高按整半音估算，细小变化可能看不出来。</p>
        <p>扣除整句升降，把每个音相差的大小从小到大排，中位数约为 <b>${match.medianAbsCents} 音分</b>。即使是 0，个别音也可能有变化。100 音分等于 1 个半音。</p>
      </details>` : ""}
  </section>`);
  const panel = $(".retry-listen");
  const player = collectionAudition(panel, "[role=status]", { softenCuts: true });
  const cards = [...panel.querySelectorAll("[data-replay]")];
  const transport = panel.querySelector(".retry-transport"), status = panel.querySelector("[role=status]");
  let active, frame, gap;

  function control(busy) {
    if (muted && !busy) {
      const label = "恢复到 " + Math.round(volume * 100) + "%";
      transport.hidden = false;
      transport.dataset.act = "unmuteRetry";
      labelAction(transport, label);
      transport.innerHTML = ic("vol") + label;
      status.textContent = "声迹已静音";
      return;
    }
    const label = busy || !pair ? "停止" : "连听两遍";
    transport.hidden = !pair && !busy;
    transport.dataset.act = busy || !pair ? "stopRetry" : "retryBoth";
    labelAction(transport, label);
    transport.innerHTML = (busy ? '<i aria-hidden="true"></i>' : ic("head")) + label;
  }
  function clearActive() {
    // Stopping a Web Audio source also queues "ended". Retire it before
    // stopping or switching clips, including during the gap between them.
    active = null;
    clearTimeout(gap);
    gap = 0;
    cancelAnimationFrame(frame);
    for (const card of cards) {
      card.classList.remove("is-playing");
      card.style.removeProperty("--played");
    }
  }
  function stop() {
    const between = !!gap;
    clearActive();
    player.stop();
    if (between) status.textContent = "已停止";
    control(false);
  }
  function listen(n, together) {
    clearActive();
    if (document.hidden || !panel.isConnected || !panel.closest("dialog[open]")) return stop();
    if (muted) {
      control(false);
      transport.focus();
      return;
    }
    const part = n ? after : before, card = cards[n];
    const node = player.play(part.take.x, part.first, part.last - part.first, n ? "这一次" : "上一次");
    control(!!node);
    if (!node) return;
    active = node;
    card.classList.add("is-playing");
    const began = node.context.currentTime;
    const quiet = document.body.classList.contains("quiet") || matchMedia("(prefers-reduced-motion: reduce)").matches;
    let shown;
    const tick = () => {
      if (active !== node) return;
      const fraction = Math.min(1, (node.context.currentTime - began) / node.buffer.duration);
      const position = quiet ? Math.floor(fraction * 10) / 10 : fraction;
      if (shown !== position) {
        card.style.setProperty("--played", position);
        shown = position;
      }
      frame = requestAnimationFrame(tick);
    };
    tick();
    node.addEventListener("ended", () => {
      if (active !== node) return;
      clearActive();
      if (together && n === 0) {
        status.textContent = "接着听这次…";
        gap = setTimeout(() => listen(1, true), 350);
      } else {
        control(false);
        if (together) status.textContent = "两遍都听完了";
      }
    }, { ...player.options, once: true });
  }
  control(false);
  player.options.signal.addEventListener("abort", clearActive, { once: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) stop();
  }, player.options);
  panel.onclick = e => {
    e.stopPropagation();
    const button = e.target.closest("button");
    if (!button) return;
    if (button.dataset.act === "unmuteRetry") {
      setVolume(volume);
      control(false);
      status.textContent = "声音已恢复，点一下回听";
      // The paired replay can still be available without a tempo verdict.
      (transport.hidden ? cards[0] : transport).focus();
      return;
    }
    if (button.dataset.act === "stopRetry") return stop();
    if (button.dataset.act === "retryBoth" && pair) return listen(0, true);
    if (button.hasAttribute("data-replay")) listen(Number(button.dataset.replay), false);
  };
  if (!match) return;
  const goal = panel.querySelector("select");
  goal.value = result.goal || "0";
  goal.onchange = () => {
    result.goal = goal.value;
    const target = Number(goal.value);
    const pitch = Math.abs(target) === 2;
    const direction = pitch ? match.transpose : retrySpeed(match);
    const title = document.createElement("strong");
    title.textContent = !target ? "先听开头和结尾" :
      !direction ? (pitch ? "整体音高接近" : "两遍速度接近") :
      direction * target > 0 ? "和目标方向一致" : "和目标方向相反";
    const tip = !target ? "连听两遍，哪一遍听起来更自然？" :
      pitch ? `挑同一个字，听听哪遍唱得更${target > 0 ? "高" : "低"}。` :
      `听相邻两个字，哪遍${target > 0 ? "跟得更紧" : "隔得更久"}？`;
    panel.querySelector(".retry-goal").replaceChildren(title, tip);
  };
  goal.onchange();
  const details = panel.querySelector("details");
  details.ontoggle = () => {
    // In a short dialog the summary can sit at the very bottom of the screen.
    if (details.open && details.isConnected && modal().open)
      details.scrollIntoView({ block: "nearest" });
  };
}

// Validate only the existing worker contract. A frame can extend less than
// one hop beyond the selection when its final 10 ms are incomplete.
function validRetryMatch(out, before, after) {
  const fits = (start, end, clip) => Number.isFinite(start) && Number.isFinite(end) &&
    start >= clip.first / 16000 && start < end && end < (clip.last + 160) / 16000;
  if (out.status !== "ok" || !fits(out.previousStart, out.previousEnd, before) ||
      !fits(out.start, out.end, after) || !Number.isFinite(out.rate) ||
      !Number.isFinite(out.comparedSeconds)) return false;
  // worker.js reports overlap in the new take's seconds. align.js keeps
  // notes >= 85 ms and needs >= 80 ms of overlap on the previous clock
  // per matched row. Allow for its microsecond rounding and the rate change.
  const previous = out.previousEnd - out.previousStart, current = out.end - out.start;
  const overlap = out.comparedSeconds * out.rate, epsilon = 3e-6;
  return Number.isInteger(out.transpose) && Math.abs(out.transpose) <= 12 &&
    out.rate >= 1 / 1.54 && out.rate <= 1 / .61 &&
    Number.isInteger(out.matchedNotes) && out.matchedNotes >= 7 &&
    out.matchedNotes * .085 <= Math.min(previous, current) + epsilon &&
    Number.isFinite(out.medianAbsCents) && out.medianAbsCents >= 0 && out.medianAbsCents <= 48 &&
    Number.isFinite(out.coverage) && out.coverage >= .7 && out.coverage <= 1 &&
    out.comparedSeconds <= current + epsilon && overlap <= previous + epsilon &&
    overlap + epsilon >= out.matchedNotes * (.08 - 1e-6);
}
function validRetryEvidence(out, clip, index) {
  const { first, last } = clip, start = first / 16000, end = last / 16000;
  const { metrics, frames, eligibility } = out, count = Math.ceil((last - first) / 160);
  if (out.source !== "retry-" + index || out.mode !== "dry" || out.sampleRate !== 16000 ||
      out.start !== start || out.end !== end || eligibility?.target?.start !== start ||
      eligibility.target.end !== end || !Array.isArray(eligibility.referenceRanges) ||
      metrics?.sampleCount !== last - first || metrics.frameCount !== count ||
      !Number.isInteger(metrics.voicedFrames) || metrics.voicedFrames < 0 || metrics.voicedFrames > count ||
      metrics.voicedPct !== Math.round(100 * metrics.voicedFrames / count) ||
      typeof metrics.clipped !== "boolean" || !Array.isArray(frames) || frames.length !== count) return false;
  for (const range of eligibility.referenceRanges) {
    if (!Number.isFinite(range?.start) || !Number.isFinite(range.end) ||
        range.start < start || range.start >= range.end || range.end > end) return false;
  }
  let voiced = 0;
  for (let i = 0; i < count; i++) {
    const f = frames[i];
    if (f?.t !== (first + 160 * i) / 16000 || !Number.isFinite(f.db) ||
        !Number.isFinite(f.f) || f.f < 0 || !Number.isFinite(f.conf)) return false;
    // Same dry-mode count as VoiceSection.run. Do not trust the summary alone.
    if (f.f > 50 && f.f <= 1650 && f.db > -70 && f.conf >= .53) voiced++;
  }
  return voiced === metrics.voicedFrames;
}
// One disposable worker for both the melody search and fresh evidence on each
// matched interval. Never publish its output to the selection report.
function compareRetryClips(before, after, done) {
  const fallback = (message, retryable = false) => done({ before, after, message, retryable });
  if (before.take.mode !== "dry" || after.take.mode !== "dry")
    return fallback("伴奏可能干扰比较，先听两遍");
  if (before.last - before.first > retryLimit * 16000) return fallback("上次选段太长，试试选一句再唱");
  if ([before, after].some(c => c.last - c.first < 16000)) return fallback("录音太短，先听两遍");
  const failure = "这次没能完成对比，两遍录音都还在";
  let job, timer, stopped = false;
  const cancel = () => {
    stopped = true;
    clearTimeout(timer);
    job?.terminate();
  };
  const slides = [];
  const finish = (message, match, clips, slide = 0) => {
    if (stopped) return;
    cancel();
    if (match) done({ before: clips[0], after: clips[1], message, match, slide });
    else fallback(message, message === failure);
  };
  try {
    job = makeWorker();
    timer = setTimeout(() => finish(failure), 20000);
    job.onerror = job.onmessageerror = () => finish(failure);
    let match, clips, checked = 0;
    job.onmessage = ({ data }) => {
      if (stopped) return;
      if (data?.error) return finish(failure);
      if (Number.isFinite(data?.p) && data.out == null) return;
      const out = data?.out;
      if (!out) return finish(failure);
      if (!match) {
        if (out.status === "ambiguous") return finish("有几处旋律相似。试着只唱一次这一句");
        if (out.status === "insufficient") return finish("两遍没能自动对上。选一句有高有低的，从同一处开始哼两遍试试");
        if (!validRetryMatch(out, before, after)) return finish(failure);
        match = out;
        clips = [retrySlice(before.take, out.previousStart, out.previousEnd), retrySlice(after.take, out.start, out.end)];
        clips[0].first = Math.max(clips[0].first, before.first);
        clips[0].last = Math.min(clips[0].last, before.last);
        if (clips.some(c => !Number.isFinite(c.last - c.first) || c.last - c.first < 16000)) return finish(failure);
      } else {
        const part = clips[checked];
        if (!validRetryEvidence(out, part, checked)) return finish(failure);
        if (out.metrics.clipped) return finish("录音可能失真。试着离麦克风远一点再唱");
        if (!out.eligibility.referenceRanges.length || out.metrics.voicedPct < 35)
          return finish("连续的歌声太少，先听两遍");
        slides.push(retrySlide(out, part));
        if (++checked === clips.length) {
          const slide = slides[0] === slides[1] ? slides[0] : 0;
          const message = slide ? (slide > 0 ? "这两段都像在往上滑" : "这两段都像在往下滑") : retryChange(match);
          return finish(message, match, clips, slide);
        }
      }
      const clip = clips[checked], x = clip.take.x.slice(clip.first, clip.last);
      try {
        job.postMessage({ recheck: true, x, first: clip.first, mode: "dry", entryNote: 67,
          ctx: { source: "retry-" + checked }, words: [], score: [] }, [x.buffer]);
      } catch {
        finish(failure);
      }
    };
    const previous = before.take.frames.filter(f => f.t >= before.first / 16000 && f.t < before.last / 16000);
    job.postMessage({ retryCompare: true, previous, current: after.take.frames });
  } catch {
    finish(failure);
  }
  return cancel;
}

// Both ranges are half-open sample intervals. Touching an endpoint does not
// mean the singer can see any of the matched audio in the current chart.
function retryWindow(part, first, last) {
  const from = Math.max(first, part.first), to = Math.min(last, part.last);
  if (from >= to) return { state: "apart" };
  if (first === part.first && last === part.last) return { state: "same" };
  return {
    state: from === part.first && to === part.last ? "inside" : "partial",
    left: (from - first) / (last - first),
    right: (last - to) / (last - first),
  };
}

function showRetry() {
  // The comparison belongs to this recording. Navigating its sections
  // only changes the analysis below, including while alignment is pending.
  const existing = $(".retry-summary");
  const visible = retryCards.get(existing);
  if (page === "feedback" && visible?.take === track) {
    visible.sync?.();
    return;
  }
  cancelRetry?.();
  cancelRetry = null;
  $(".retry-summary")?.remove();
  if (page !== "feedback" || isDemo()) return;
  const row = $(".feedback-plan .row");
  if (row && !row.querySelector(".retry-start")) {
    row.insertAdjacentHTML("beforeend", bt("retry", "再唱一次", "mic", "btn retry-start", true));
    row.querySelector(".retry-start").onclick = e => {
      e.stopPropagation();
      startQuickRecording(true);
    };
  }
  const take = track, pair = retryPairs.get(take);
  if (!pair) return;
  const title = $(".result-source, .feedback-plan h1");
  title.insertAdjacentHTML("afterend", `<div class="retry-summary">
    <div role="status"><small>和上一次比</small><strong>正在找两遍里相同的旋律…</strong></div>
    <button class="btn" disabled>${ic("head")}对比两遍</button></div>`);
  const card = title.nextElementSibling;
  const view = { take };
  retryCards.set(card, view);
  // Only an untouched first view may follow a verified match past a
  // pitchless intro. Even a seek back to zero counts as a manual choice.
  let untouched = !pair.visited && a === 0 && b === 5 && take.frames.length >= 500 &&
    take.frames.slice(0, 500).every(f => f.f === 0);
  pair.visited = true;
  const watch = new AbortController(), initial = version;
  if (untouched) for (const name of ["pointerdown", "keydown", "input", "click", "wheel"])
    document.addEventListener(name, () => { untouched = false; watch.abort(); },
      { signal: watch.signal, capture: true, passive: true });
  const render = result => {
    watch.abort();
    if (track !== take || !card.isConnected || page !== "feedback") return;
    pair.result = result;
    card.querySelector("strong").textContent = result.message;
    const button = card.querySelector("button");
    if (!result.match) button.innerHTML = ic("head") + "分别回听";
    button.disabled = false;
    const status = card.querySelector("[role=status]");
    if (result.retryable) {
      const again = document.createElement("button");
      again.className = "btn retry-again";
      again.innerHTML = ic("repeat") + "重新对比";
      again.onclick = e => {
        e.stopPropagation();
        if (!again.isConnected || page !== "feedback" || track !== take) return;
        again.remove();
        cancelRetry?.();
        untouched = false;
        pair.result = null;
        button.disabled = true;
        button.onclick = null;
        button.innerHTML = ic("head") + "对比两遍";
        status.querySelector("strong").textContent = "正在重新对比这两遍…";
        status.tabIndex = -1;
        status.focus({ preventScroll: true });
        compare();
      };
      card.append(again);
    }
    if (document.activeElement === status) button.focus({ preventScroll: true });
    if (result.match) {
      const part = result.after;
      const start = part.first / 16000, end = part.last / 16000;
      const locate = document.createElement("button");
      locate.className = "btn retry-locate";
      let undoVersion;
      view.sync = () => {
        const region = retryWindow(part, Math.round(a * 16000), Math.round(b * 16000));
        const here = region.state === "same", undo = undoVersion === version;
        const inside = region.state === "inside", overlap = inside || region.state === "partial";
        card.querySelector("small").textContent = here
          ? (undo ? "已跳过开头 · " : "两遍对比 · ") + "正在看对上的这句"
          : (inside ? "对比的是这段里的 " : overlap ? "只看到一部分 · 对比 " : "下方是另一段 · 对比 ") + retryRange(part);
        // The plot is replaced on each report. Keep the bounds on its stable parent.
        card.toggleAttribute("data-overlap", overlap);
        if (overlap) {
          card.parentElement.style.setProperty("--match-left", region.left * 100 + "%");
          card.parentElement.style.setProperty("--match-right", region.right * 100 + "%");
        }
        locate.hidden = here && !undo;
        locate.textContent = undo ? "回到开头" : inside ? "只看对上的这句" : "看对上的这句";
      };
      locate.onclick = e => {
        e.stopPropagation();
        if (track !== take || !card.isConnected) return;
        if (undoVersion === version) restoreSelection(true);
        else if (a !== start || b !== end) choose(start, end);
        $(".result-top h1").setAttribute("tabindex", "-1");
        $(".result-top h1").focus();
      };
      card.append(locate);
      card.classList.add("matched");
      if (untouched && initial === version && start >= b && !playing && !paused && !action &&
          pos === 0 && seekPreview == null && !$("dialog[open]") && !selections.has(take)) {
        choose(start, end);
        undoVersion = version;
      }
      view.sync();
    }
    button.onclick = e => {
      e.stopPropagation();
      retryDialog(result);
    };
  };
  function compare() {
    const stop = compareRetryClips(pair.before, retrySlice(take, 0, take.len), render);
    cancelRetry = () => { watch.abort(); stop?.(); };
  }
  if (pair.result) render(pair.result);
  else compare();
}

function showPhrases() {
  const wasPlaying = playing;
  pause();
  const current = Math.min(Math.floor(pos / 5), Math.ceil(track.len / 5) - 1);
  const rows = Array.from({ length: Math.ceil(track.len / 5) }, (_, i) => {
    const range = phraseRange(i);
    return `<div class="phraseRow" aria-current="${i === current}">
      <div><b>${i === current ? "当前 · " : ""}${isDemo() ? esc(track.lines[i]) : "片段 " + (i + 1)}</b>
        <small>${range}</small></div>
      <button data-audition="${i}" aria-label="试听第 ${i + 1} 句">试听</button>
      <button data-line="${i}" aria-label="定位第 ${i + 1} 句">定位</button>
    </div>`;
  });
  pop("乐句列表", `<div class="phrasePanel">
    ${compactTracks()}
    <div class="spread"><small role="status">试听保留选区，定位更换选区</small><button data-stop>停止</button></div>
    <div class="phraseList">${rows.join("")}</div>
  </div>`);
  const panel = $(".phrasePanel"), list = $(".phraseList");
  const { play, stop, options, closeAudition } = collectionAudition(panel, "[role=status]");
  dismissPhrases = closeAudition;
  options.signal.addEventListener("abort", () => { dismissPhrases = null; }, { once: true });
  const row = list.children[current];
  list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  panel.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    event.stopPropagation();
    const { line, audition, act } = button.dataset;
    if (act === "previousTrack" || act === "nextTrack") {
      closeAudition();
      modal().close();
      changeTrack(act === "previousTrack" ? -1 : 1, wasPlaying);
      return;
    }
    if (line != null) {
      closeAudition();
      modal().close();
      choose(+line * 5, +line * 5 + 5);
    } else if (audition != null) {
      const first = +audition * 5 * 16000;
      play(track.x, first, Math.min(5 * 16000, track.x.length - first), "第 " + (+audition + 1) + " 句");
    } else stop();
  }, options);
}
function similarCues() {
  const number = (m) => "VT-" + serial(tracks.indexOf(m.track));
  const range = (start, end) => tm(start, 1) + " – " + tm(end, 1);
  const caption = (e) => e.name + " · " + range(e.start, e.end);
  pop("同类技巧对听", `<div id="cuePanel">
    <p>选择一处滑音、转音或颤音，与其他音轨收藏里的同类候选对听。仅按事件类别查找，不评判唱法。</p>
    <label>从收藏开始<select id="cueMark">${marks.map((m, i) =>
      `<option value="${i}">${number(m)} · ${range(m.a, m.b)} · ${esc(m.track.name)}</option>`).join("")}</select></label>
    <label>技巧与位置<select id="cueEvent"></select></label>
    <button class="btn" id="cueRefresh">重新查找</button>
    <div id="cueMatches"></div>
    <div class="spread"><span id="cueStatus" role="status"></span><button id="cueStop" class="btn solid">停止</button></div>
  </div>`);
  const panel = $("#cuePanel"), origin = $("#cueMark"), events = $("#cueEvent");
  const { play, stop, options } = collectionAudition(panel, "#cueStatus");
  let rows = [];

  function display() {
    stop();
    const m = marks[origin.value], cue = m.cues[events.value];
    const matches = $("#cueMatches");
    rows = [];
    if (!cue) {
      matches.innerHTML = "<p>暂无可对听的技巧证据。请打开收藏片段，等待选区分析完成后再试。</p>";
      $("#cueStatus").textContent = "暂无候选";
      $("#cueStop").disabled = true;
      return;
    }
    rows.push({ mark: m, event: cue });
    for (const mark of marks) {
      if (mark.track === m.track) continue;
      for (const event of mark.cues) {
        if (event.family === cue.family) rows.push({ mark, event });
      }
    }
    matches.innerHTML = rows.map(({ mark, event }, i) => {
      const kind = mark.track.lines ? "合成示范" : mark.track.mode === "mix" ? "带伴奏" : "清唱";
      return `<section>
        <b>${caption(event)}</b>
        <small>${number(mark)} · ${kind} · ${esc(mark.track.name)}</small>
        <p>${esc(event.evidence)}</p>
        <button class="btn" data-cue="${i}">回听${i ? "候选 " + i : "起点"}</button>
      </section>`;
    }).join("") + (rows.length === 1 ? "<p>其他音轨的收藏中暂无同类候选。完成其他片段的选区分析后可重新查找。</p>" : "");
    $("#cueStop").disabled = false;
    $("#cueStatus").textContent = `同类候选 ${rows.length - 1} 处`;
  }
  function refresh() {
    const cues = marks[origin.value].cues;
    events.innerHTML = cues.length
      ? cues.map((e, i) => `<option value="${i}"${e === rows[0]?.event ? " selected" : ""}>${caption(e)}</option>`).join("")
      : "<option>暂无可用事件</option>";
    events.disabled = !cues.length;
    display();
  }
  origin.value = Math.max(0, marked());
  origin.addEventListener("change", refresh, options);
  events.addEventListener("change", display, options);
  panel.addEventListener("click", (e) => {
    e.stopPropagation();
    const button = e.target.closest("button");
    if (!button) return;
    if (button.id === "cueStop") stop();
    if (button.id === "cueRefresh") refresh();
    if (button.dataset.cue != null) {
      const i = +button.dataset.cue, { mark, event } = rows[i];
      const first = Math.round(event.start * 16000);
      play(mark.track.x, first, Math.round(event.end * 16000) - first, i ? "候选 " + i : "起点");
    }
  }, options);
  refresh();
  modal().scrollTop = 0;
  origin.focus({ preventScroll: true });
}
function blindTakes() {
  pop("收藏盲听", '<div id="blindPanel"></div>');
  const d = modal(), panel = $("#blindPanel");
  const { play, stop: stopTake, options } = collectionAudition(panel, "#blindStatus");
  let chosen = [], order = [], samples = 0;
  const describe = (m, end) =>
    `<span>${esc(m.track.name)}<small>${tm(m.a, 1)}–${tm(end, 1)}</small></span>`;
  function listen(i) {
    const m = order[i];
    play(m.track.x, Math.round(m.a * 16000), samples, pad(i + 1));
  }
  function show(html) {
    stopTake();
    panel.innerHTML = html;
    d.scrollTop = 0;
    panel.querySelector("input, button").focus({ preventScroll: true });
  }
  function select() {
    show(`<p>选择 2–5 个片段。从各段起点按最短片段的长度原速播放，保留原有响度差异。</p>
      ${marks.map((m, i) => `<label><input type="checkbox" value="${i}" ${chosen.includes(m) ? "checked" : ""}>${describe(m, m.b)}</label>`).join("")}
      <div class="spread"><span id="blindCount" role="status"></span><button class="btn solid" id="blindStart">开始盲听</button></div>`);
    update();
  }
  function update() {
    const boxes = [...panel.querySelectorAll("input")];
    chosen = boxes.filter((box) => box.checked).map((box) => marks[box.value]);
    for (const box of boxes) box.disabled = !box.checked && chosen.length >= 5;
    $("#blindCount").textContent = `已选 ${chosen.length} / 5`;
    $("#blindStart").disabled = chosen.length < 2 || chosen.length > 5;
  }
  function shuffle() {
    order = chosen.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    samples = Math.min(...order.map((m) => Math.round(m.b * 16000) - Math.round(m.a * 16000)));
    show(`<div class="blindAnonymous">
      <p>编号已打乱，可反复试听。选定偏好后揭晓来源。</p>
      ${order.map((_, i) => `<div class="blindPair">
        <button class="btn" data-hear="${i}">试听 ${pad(i + 1)}</button>
        <button class="btn" data-prefer="${i}">偏好 ${pad(i + 1)}</button>
      </div>`).join("")}
      <div class="spread"><span id="blindStatus" role="status">待试听</span><button class="btn solid" id="blindStop">停止</button></div>
    </div>`);
  }
  function reveal(pick) {
    show(`<p>本轮偏好 <b>${pad(pick + 1)}</b> · 仅本轮有效，不评分。</p>
      ${order.map((m, i) => `<div class="blindResult"><b>${pad(i + 1)}${i === pick ? " ✓" : ""}</b>${describe(m, m.a + samples / 16000)}</div>`).join("")}
      <div class="blindPair"><button class="btn solid" id="blindAgain">再来一轮</button><button class="btn" id="blindSelect">重选片段</button></div>`);
  }
  panel.addEventListener("change", update, options);
  panel.addEventListener("click", (e) => {
    e.stopPropagation();
    const button = e.target.closest("button");
    if (!button) return;
    if (button.id === "blindStart" || button.id === "blindAgain") shuffle();
    else if (button.id === "blindSelect") select();
    else if (button.id === "blindStop") stopTake();
    else if (button.dataset.hear != null) listen(+button.dataset.hear);
    else if (button.dataset.prefer != null) reveal(+button.dataset.prefer);
  }, options);
  select();
}
// One in-page handoff. Retain the actual bookmark, never its mutable list index.
let lesson = null;
function openLesson() {
  pause();
  pop("课堂作业", '<div id="lessonPanel"></div>');
  const d = modal(), panel = $("#lessonPanel");
  const events = new AbortController(), options = { signal: events.signal };
  const sample = (t) => Math.round(t * 16000);
  const same = (m, n) => m.track === n.track && sample(m.a) === sample(n.a) && sample(m.b) === sample(n.b);
  const available = (m) => marks.includes(m) && (!lesson ||
    (!same(m, lesson.example) && !lesson.takes.some((t) => same(m, t.clip))));
  const describe = (m) => esc(m.track.name) + " · " + tm(m.a, 1) + "–" + tm(m.b, 1);
  const status = (text) => { panel.querySelector("#lessonStatus").textContent = text; };
  let preview = null;

  function stopPreview() {
    if (!preview) return;
    preview.onended = null;
    preview.stop();
    preview.disconnect();
    preview = null;
    status("已停止");
  }
  function listen(m) {
    stopPreview();
    if (!marks.includes(m)) return status("该收藏已移除，无法回听。");
    if (muted || !volume) return status("音量已关闭，请先退出并调整音量。");
    const ac = engine(), node = ac.createBufferSource();
    const pcm = m.track.x.subarray(sample(m.a), sample(m.b));
    node.buffer = ac.createBuffer(1, pcm.length, 16000);
    node.buffer.copyToChannel(pcm, 0);
    node.connect(gain);
    node.onended = () => {
      if (preview !== node) return;
      node.disconnect();
      preview = null;
      status("已播完");
    };
    node.start();
    preview = node;
    status("正在原速回听");
  }
  function leave() {
    stopPreview();
    events.abort();
    panel.replaceChildren();
  }
  d.querySelector("[data-act=close]").addEventListener("click", leave, options);
  d.addEventListener("cancel", leave, options);
  d.addEventListener("close", () => { if (!d.open || !panel.isConnected) leave(); }, options);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopPreview(); }, options);
  panel.addEventListener("click", (event) => event.stopPropagation(), options);

  function render() {
    stopPreview();
    const phase = lesson?.phase || "setup", takes = lesson?.takes || [];
    const setup = phase === "setup", student = phase === "student", teacher = phase === "teacher";
    const title = { setup: "教师 · 布置作业", student: "学生 · 提交第 " + (takes.length + 1) + " 遍",
      teacher: "教师 · 复听第 " + takes.length + " 遍", done: "已确认完成", ended: "已结束" };
    const choices = setup || student ? marks.filter(available) : [];
    const clips = [];
    function clip(m, label) {
      const live = marks.includes(m);
      return `<div class="lessonClip"><span>${describe(m)}</span>
        <button class="btn" data-lesson-hear="${clips.push(m) - 1}" ${live ? "" : "disabled"}>${live ? label : "收藏已移除"}</button></div>`;
    }
    const history = takes.map((t, i) =>
      `<section><b>第 ${i + 1} 遍 · ${t.result || (phase === "ended" ? "未反馈" : "待教师反馈")}</b>
        ${clip(t.clip, "听第 " + (i + 1) + " 遍")}
        ${t.feedback ? '<p class="lessonText">教师反馈 · ' + esc(t.feedback) + '</p>' : ""}</section>`).reverse();
    panel.innerHTML = `<p>仅限师生在同一设备、同一页面手动交接。无登录或身份验证，不远程传输、不导入导出、不自动点评。仅本页临时保留，刷新或关闭页面即丢失。</p>
      <h3 tabindex="-1">${title[phase]}</h3>
      <div class="lessonActions"><span id="lessonStatus" role="status">回听不改动选区</span><button class="btn" id="lessonStop">停止</button></div>
      ${lesson ? '<section><b>教师范例</b>' + clip(lesson.example, "听范例") +
        '<p class="lessonText">练习要求 · ' + esc(lesson.task) + '</p></section>' : ""}
      ${teacher ? history.shift() : ""}
      ${setup || student ? `<label>${setup ? "选择范例" : "选择本遍录音"}<select id="lessonPick">
        <option value="">请选择收藏片段</option>${choices.map((m, i) => `<option value="${i}">${describe(m)}</option>`).join("")}</select></label>
        <button class="btn" id="lessonTry">试听所选片段</button>
        <p>${student ? "范例和已交过的片段不能重复提交。" : ""}可关闭弹窗，收藏新片段后再回到课堂。</p>` : ""}
      ${setup || teacher ? `<label>${setup ? "练习要求" : "本遍反馈"}<textarea id="lessonText" rows="3" required autocomplete="off" spellcheck="false"></textarea></label>` : ""}
      <div class="lessonActions">${setup || student ? `<button class="btn solid" id="lessonSend">${setup ? "布置并交给学生" : "提交并交给教师"}</button>` : ""}
      ${teacher ? '<button class="btn" id="lessonRetry">要求重唱</button><button class="btn solid" id="lessonDone">确认完成</button>' : ""}</div>
      ${history.join("")}
      <div class="lessonActions">${student || teacher ? '<button class="btn" id="lessonEnd">结束作业</button>' : ""}
      ${lesson ? '<button class="btn" id="lessonClear">清除作业</button>' : ""}</div>`;
    d.scrollTop = 0;
    panel.querySelector("h3").focus({ preventScroll: true });
    const pick = $("#lessonPick"), text = $("#lessonText");
    const latest = takes.at(-1);
    function validText() {
      text.setCustomValidity(text.value.trim() ? "" : setup ? "请填写练习要求。" : "请填写本遍反馈。");
      return text.reportValidity();
    }
    const selected = () => pick.value === "" ? null : choices[+pick.value];
    const bind = (selector, fn) => {
      const button = panel.querySelector(selector);
      if (button) button.onclick = () => { if (d.open && button.isConnected) fn(); };
    };
    bind("#lessonStop", stopPreview);
    clips.forEach((m, i) => bind(`[data-lesson-hear="${i}"]`, () => listen(m)));
    if (pick) {
      pick.onchange = () => {
        stopPreview();
        $("#lessonTry").disabled = $("#lessonSend").disabled = !selected();
      };
      pick.onchange();
    }
    bind("#lessonTry", () => listen(selected()));
    bind("#lessonSend", () => {
      const m = selected();
      if (!m || !available(m)) return status("请选择尚未使用的收藏片段。");
      if (setup) {
        if (!validText()) return;
        lesson = { example: m, task: text.value.trim(), takes: [], phase: "student" };
      } else {
        takes.push({ clip: m });
        lesson.phase = "teacher";
      }
      render();
    });
    function review(retry) {
      if (!validText()) return;
      latest.feedback = text.value.trim();
      latest.result = retry ? "要求重唱" : "已完成";
      lesson.phase = retry ? "student" : "done";
      render();
    }
    bind("#lessonRetry", () => review(true));
    bind("#lessonDone", () => review(false));
    bind("#lessonEnd", () => {
      if (!confirm("结束作业后不能继续提交或反馈。保留本页已有结果并结束？")) return;
      lesson.phase = "ended";
      render();
    });
    bind("#lessonClear", () => {
      if (!confirm("清除本页的作业和每遍反馈？个人收藏不受影响。")) return;
      lesson = null;
      render();
    });
  }
  render();
}
function keyHelp() {
  const dialog = modal();
  const fromSettings = dialog.open && dialog.querySelector(".prefs");
  const scroll = dialog.scrollTop;
  pop(
    "键盘快捷键",
    [
      ["播放 / 暂停", "Space"],
      ["切换视图（聚焦页签）", "←　→"],
      ["上一句 / 下一句（页签外）", "←　→"],
      ["上一首（播放历史） / 下一首", "[　]"],
      ["循环选区", "L"],
      ["听整个选区", "Enter"],
      ["缩放音轨", "+　−"],
      ["切换工作模式", "F"],
      ["收藏选区", "S"],
      ["导入音频", "I"],
    ]
      .map(([s, k]) => `<div class="line">${s}<kbd>${k}</kbd></div>`)
      .join(""),
  );
  if (fromSettings) {
    const back = document.createElement("button");
    back.className = "btn";
    back.textContent = "返回偏好设置";
    back.onclick = e => {
      e.stopPropagation();
      preferences();
      dialog.querySelector('[data-act="keys"]').focus({ preventScroll: true });
      dialog.scrollTop = scroll;
    };
    dialog.querySelector(".spread").after(back);
    dialog.scrollTop = 0;
    back.focus({ preventScroll: true });
  }
}
const screens = ["home", "sing", "library"];
const orders = [
  { name: "顺序播放", icon: "sequence" },
  { name: "单曲循环", icon: "single" },
  { name: "随机播放", icon: "shuffle" },
];
let order = 0;
const playedInRound = new Set();
// Library indices are stable. Imports only append, even after a reorder.
const queueOrder = [];
function sequentialQueue() {
  while (queueOrder.length < tracks.length) queueOrder.push(queueOrder.length);
  return queueOrder;
}
function showOrder() {
  const control = $("[data-act=order]");
  const { name, icon } = orders[order];
  control.innerHTML = ic(icon);
  control.title = "整曲 · " + name + "，点击切换";
  control.setAttribute("aria-label", control.title);
  syncScope();
}
function setOrder(value) {
  if (order !== value) {
    playedInRound.clear();
    if (value === 2) playedInRound.add(index);
  }
  order = value;
  showOrder();
}
function nextInQueue(manual = false) {
  // Repeat-one applies to automatic advances only.
  if (!manual && order === 1) return index;
  if (tracks.length === 1) return order === 2 ? index : null;
  if (order === 2) {
    // Sample without replacement from the current library. openTrack also
    // records manual choices, including the track opened after an import.
    let remaining = tracks.map((_, i) => i).filter(i => !playedInRound.has(i));
    if (!remaining.length) {
      playedInRound.clear();
      remaining = tracks.map((_, i) => i).filter(i => i !== index);
    }
    return remaining[Math.floor(Math.random() * remaining.length)];
  }
  const list = sequentialQueue();
  return list[list.indexOf(index) + 1] ?? null;
}
let queueSelection = "";
function showQueueSelection(message) {
  queueSelection = message;
  const row = $(".replaySelection");
  if (!row) return;
  row.hidden = !message;
  row.querySelector("b").textContent = message;
}
function playTrack(i) {
  const replay = i === index;
  if (!replay) switchDisc(i, 1, true);
  showQueueSelection(replay ? "保留选区" : "新曲选区");
  offset = 0;
  redraw();
  start(0, track.len, "all", 0);
  if (modal().open && $(".queueList")) showQueue();
}
function changeTrack(step, resume) {
  if (tracks.length < 2) return say("队列里只有一首曲目");
  let next;
  if (step < 0) {
    const onLatest = trackHistory.at(-1) === track;
    const previous = trackHistory.at(onLatest ? -2 : -1);
    if (!previous) return say("播放历史中没有更早的曲目");
    if (onLatest) trackHistory.pop();
    next = tracks.indexOf(previous);
  } else {
    next = nextInQueue(true);
    if (next == null) return say("已是队列最后一首");
  }
  if (resume ?? playing) return playTrack(next);
  switchDisc(next, step, true);
  paused = true;
  action = "all";
  until = track.len;
  listenFrom = 0;
  sync();
}
function compactTracks() {
  return `<div class="compactTracks">${bt("previousTrack", "上一首", "prev", "btn", true)}
    ${bt("nextTrack", "下一首", "next", "btn", true)}</div>`;
}
function moveQueued(i, move) {
  const list = sequentialQueue(), here = list.indexOf(index), from = list.indexOf(i);
  if (order !== 0 || from < 0 || from === here) return;
  if (move === "next") {
    list.splice(from, 1);
    list.splice(list.indexOf(index) + 1, 0, i);
  } else {
    const to = from + (move === "up" ? -1 : 1);
    if (from <= here || to <= here || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
  }
  showQueue();
  const action = $('[data-item="' + i + '"][data-move="' + move + '"]:enabled');
  (action || $('[data-queue="' + i + '"]')).focus();
}
function showQueue() {
  const list = sequentialQueue(), here = list.indexOf(index);
  const note = [
    "按此顺序整曲播放。调整待播曲目不会打断当前播放。",
    "单曲循环当前曲目。切回顺序播放后可调整待播顺序。",
    "每轮随机听完所有曲目。手动选择和新导入的曲目计入本轮，顺序调整暂不生效。",
  ][order];
  const rows = list.map((i, at) => {
    const t = tracks[i], current = i === index;
    const label = current ? "当前曲目" : order === 0 && at === here + 1 ? "下一首" : "";
    const move = (key, text, disabled) =>
      `<button data-move="${key}" data-item="${i}" aria-label="${text} · ${esc(t.name)}"${disabled ? " disabled" : ""}>${text}</button>`;
    const controls = current || order !== 0 ? "" :
      `<div class="queueTools">${move("next", "设为下一首", at === here + 1)}
        ${at > here ? move("up", "上移", at === here + 1) + move("down", "下移", at === list.length - 1) : ""}</div>`;
    return `<div class="queueRow"><button data-queue="${i}" aria-current="${current}">${image(t)}
      <span>${esc(t.name)}${label ? "<small>" + label + "</small>" : ""}</span>
      <time>${tm(t.len)}</time>${ic("play")}</button>${controls}</div>`;
  });
  pop("播放队列", `<p>共 ${list.length} 首　·　${orders[order].name}　·　点击曲目从头播放</p>
    <p>${note}</p>${compactTracks()}<div class="queueList">${rows.join("")}</div>`);
}

const lessMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches ||
  document.body.classList.contains("quiet");
// The browser keeps a snapshot of the outgoing page. Only the current request
// may replace the DOM, even when a second gesture arrives before capture.
let pageTransition = null;
function skipPageTransition() {
  if (!pageTransition) return;
  // Skipping before the animation starts rejects ready, even if the DOM
  // update succeeds. Only the deliberate cancellation is expected here.
  pageTransition.ready.catch(error => {
    if (error.name !== "AbortError") throw error;
  });
  pageTransition.skipTransition();
  pageTransition = null;
}
function transitionPage(update, reverse = false) {
  skipPageTransition();
  document.documentElement.classList.toggle("backwards", reverse);
  if (lessMotion() || !document.startViewTransition) {
    document.documentElement.classList.remove("backwards");
    return update();
  }
  const next = document.startViewTransition(() => {
    if (pageTransition === next) update();
  });
  pageTransition = next;
  next.finished.finally(() => {
    if (pageTransition !== next) return;
    pageTransition = null;
    document.documentElement.classList.remove("backwards");
  });
}
function reveal(node, transform) {
  if (!lessMotion()) node.animate([{ opacity: 0, transform }, { opacity: 1, transform: "none" }],
    { duration: 420, easing: "cubic-bezier(.19,.72,.23,1)" });
}
// Preview the built-in first lesson only. Never apply its caption to the active recording.
function homePitchPreview(demo) {
  const from = 15, until = 20;
  let pen = "M", path = "";
  for (const { t, f } of demo.frames || demoFrames(demo, null, from, until)) {
    if (t < from) continue;
    if (t >= until) break;
    if (!f) {
      pen = "M";
      continue;
    }
    const x = 600 * (t - from) / (until - from);
    const y = 20 + 14 * (72 - midi(f));
    path += pen + x.toFixed(1) + " " + y.toFixed(1);
    pen = "L";
  }
  return `<span class="sampleGraph">
    <span>尾音下滑</span>
    <svg viewBox="0 0 600 114" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 20H600 M0 55H600 M0 90H600" stroke="#ffffff28" stroke-dasharray="4 5"/>
      <rect x="516" width="84" height="114" rx="5" fill="#ffb07a20"/>
      <path d="M516 0v114" stroke="currentColor" stroke-dasharray="4 4"/>
      <path d="${path}" vector-effect="non-scaling-stroke" stroke-width="3" stroke-linejoin="round"
        stroke-linecap="round" stroke="currentColor" fill="none"/>
    </svg>
    <span class="sampleTimes">${Array.from({length: 6}, (_, j) => `<time>${tm(from + j)}</time>`).join("")}</span>
  </span>`;
}
// Keep old #cover bookmarks and the separate introduction available on demand.
function showCover() {
  // Preserve a real history entry for the first library, recording or
  // archive navigation, even when the underlying deck was never painted.
  document.body.dataset.screen ||= "home";
  pause();
  $(".discActions")?.remove();
  const cover = document.createElement("dialog"), demo = tracks[0];
  cover.id = "cover";
  cover.setAttribute("aria-label", "声迹练习首页");
  // The archive also ships independently of the in-page recorder and the guided lesson.
  const quick = typeof startQuickRecording === "function";
  cover.innerHTML = `<div class="startBar">
      <div class="sleeveTitle">${ic("studio")}<strong>VoiceTrace</strong><b>声迹</b></div>
      <div class="startTools">
        <button id="enterArchive"><span class="enterText">唱片档案</span></button>
        <button id="startLibrary">${ic("list")}音轨库</button>
        <button id="startHelp" aria-label="使用帮助">${ic("warn")}<span>使用帮助</span></button>
      </div>
    </div>
    <div class="jacket">
      <div class="startIntro">
        <h1>分析我的演唱</h1>
        <p>看音高变化，反复听想练的那一句。</p>
        <div class="startChoices">
          <button id="startImport" autofocus>${ic("up")}导入我的录音</button>
          ${quick ? `<button id="startRecord">${ic("mic")}录一段清唱</button>` :
            `<a href="#classic" target="_blank" rel="noopener">${ic("mic")}录清唱 · 经典版 ↗</a>`}
        </div>
        <small>${ic("ok")}声音只在这台设备上处理</small>
      </div>
      <div class="startSample">
        <span class="vinyl" aria-hidden="true"><span class="stamp">${image(demo,"centerArt")}<i></i></span></span>
        <button id="startDemo" aria-label="看 5 秒示范，${esc(demo.name)}">
          <span class="sampleHead">${image(demo,"sampleArt")}
            <span class="coverTrack"><b>${esc(demo.name)}</b><span>合成练声示范</span></span>
            <span class="sampleLabel">音高曲线</span>
          </span>
          ${homePitchPreview(demo)}
          <span class="sampleFoot">最后一个音往下滑了<strong>看 5 秒示范 ${ic("right")}</strong></span>
        </button>
      </div>
    </div>`;
  document.body.append(cover);
  cover.oncancel = e => {
    e.preventDefault();
    $("#enterArchive").click();
  };
  cover.showModal();
  // A bookmarked fragment can focus the dialog itself after autofocus.
  if (document.readyState !== "complete") window.addEventListener("load", () => {
    if (document.activeElement === cover) cover.querySelector("#startImport").focus();
  }, { once: true });
  if (!pageTransition) reveal(cover, "scale(1.015)");
  cover.onclick = e => {
    // The document handler dismisses open popups. A home action can open one itself.
    e.stopPropagation();
    const id = e.target.closest("button")?.id;
    if (!id) return;
    if (id === "startImport") return startImport();
    if (id === "startRecord") return startQuickRecording();
    if (id === "startHelp") return pop("怎么练一句？",
      `<p>1　导入已有的录音，或选择录清唱。还没有录音，可以先看五秒示范。</p>
       <p>2　线越高，唱的音越高。先听一处，再循环整句，试试另一种唱法。</p>
       <p>3　在唱片档案中打开完整分析。音轨库可以切换本次打开的录音，关闭页面后会清空。</p>`);
    if (id === "startDemo" && typeof startPitchLesson === "function") return startPitchLesson();
    transitionPage(() => {
      if (!cover.open) return;
      cover.close();
      cover.remove();
      if (id === "startDemo") {
        page = "studio";
        openTrack(0);
      } else {
        page = id === "startLibrary" ? "library" : "home";
        enterFromCover();
      }
      if (!e.detail) ($("#trackQuery") || $(".mast")).focus({ preventScroll: true });
    });
  };
}

function bindNavigation() {
  const paper = $(".paper"), lyrics = $(".lyrics");
  let pointer;
  function turn(step) {
    const next = screens[screens.indexOf(page) + step];
    if (next) act(next);
  }
  function moveLine(from, step) {
    const to = clamp(from + step, 0, Math.ceil(track.len / 5) - 1);
    if (to === from) return;
    if (browseLine !== null) return browseTo(to);
    const continuous = playing && action === "all";
    choose(to * 5, (to + 1) * 5, playing && !continuous);
    if (continuous) start(a, track.len, "all", 0);
  }
  $(".tabs").onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation(); // Arrow keys elsewhere still select the adjacent phrase.
    turn(e.key === "ArrowLeft" ? -1 : 1);
    $(".tabs .picked").focus();
  };
  bindDesk((lines, step) => lines ? moveLine(browseLine ?? lineAtPlayhead(), step) : turn(step));
  paper.onpointerdown = e => {
    if (!e.isPrimary || e.button || e.target.closest(".waveBox,input,select,a,.tabs")) return;
    const lyric = !!e.target.closest(".lyrics");
    if (!lyric && e.target.closest("button") && e.pointerType === "mouse") return;
    pointer = { id: e.pointerId, x: e.clientX, y: e.clientY, lyric, from: browseLine ?? lineAtPlayhead() };
  };
  paper.onpointermove = e => {
    if (pointer?.id !== e.pointerId) return;
    const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
    if (!pointer.axis && Math.max(Math.abs(dx), Math.abs(dy)) > 8) {
      if (Math.abs(dx) > Math.abs(dy) * 1.3) pointer.axis = "x";
      else if (pointer.lyric) pointer.axis = "y";
      else if (page === "home" && e.pointerType === "mouse") pointer.axis = "up";
      else { pointer = null; return; }
      paper.setPointerCapture(e.pointerId);
    }
    if (pointer.axis !== "y") return;
    if (!lessMotion()) lyrics.style.translate = "0 " + clamp(dy * .6, -50, 50) + "px";
    const step = Math.abs(dy) < 22 ? 0 : -Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) / 90));
    const target = clamp(pointer.from + step, 0, Math.ceil(track.len / 5) - 1);
    if (pointer.target === target) return;
    pointer.target = target;
    // Only the title changes while dragging. Selection and playback wait for release.
    const title = $(".lyTop b");
    title.classList.toggle("linePreview", target !== pointer.from);
    title.textContent = target === pointer.from ? track.name :
      "第 " + (target + 1) + " 句 · " + tm(target * 5) + "　" +
      (isDemo() ? track.lines[target] : "至 " + tm(Math.min(track.len, target * 5 + 5)));
  };
  function reset() {
    const preview = $(".lyTop .linePreview");
    if (preview) {
      preview.classList.remove("linePreview");
      preview.textContent = track.name;
    }
    pointer = null;
    if (lyrics) lyrics.style.translate = "";
  }
  // Touch starts with implicit capture on the lyric glyph. Its lost event
  // bubbles when the paper takes over and must not cancel the new drag.
  paper.onlostpointercapture = e => {
    if (e.target === paper && e.pointerId === pointer?.id) reset();
  };
  paper.onpointercancel = reset;
  paper.onpointerup = e => {
    if (pointer?.id !== e.pointerId) return;
    const { axis, x, y, from, target } = pointer;
    if (axis === "y" && target != null && target !== from) moveLine(from, target - from);
    reset();
    if (axis === "x" && Math.abs(x - e.clientX) >= 40) turn(Math.sign(x - e.clientX));
    if (axis === "up" && y - e.clientY > 65) act("studio");
  };
}

// Leave scrolling and chart gestures native until the desk itself reaches its edge.
let wheel;
function bindDesk(browse) {
  const desk = $("#content"), paper = $(".paper");
  const canTurn = delta => {
    if (!adjacentPage(Math.sign(delta))) return false;
    if (delta < 0) return scrollY <= 1 && (!paper || paper.scrollTop <= 1);
    return scrollY + innerHeight >= document.documentElement.scrollHeight - 2 &&
      (!paper || paper.scrollTop + paper.clientHeight >= paper.scrollHeight - 2);
  };
  const blocked = "canvas,.trace-seek,.case,.waveBox,.chart,.over,select,input,.lyrics,.library";
  desk.onwheel = e => {
    if (e.ctrlKey || modal().open || $("#cover")?.open || e.target.closest(".trace-seek,.waveBox,.case,.chart,.over,select,input")) return;
    // Wheel events are pixels, lines or pages. Lock a gesture to one axis,
    // including inertia that arrives after paint() has replaced the content.
    if (!wheel || e.timeStamp - wheel.time > 180) wheel = { x: 0, y: 0, direction: 0 };
    wheel.time = e.timeStamp;
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    wheel.x += e.deltaX * scale;
    wheel.y += e.deltaY * scale;
    if (!wheel.axis) {
      const x = Math.abs(wheel.x), y = Math.abs(wheel.y);
      if (Math.max(x, y) < 8 || Math.max(x, y) < Math.min(x, y) * 1.2) return;
      wheel.axis = x > y ? "x" : "y";
    }
    const sideways = wheel.axis === "x";
    const lines = !sideways && e.target.closest(".lyrics");
    const delta = wheel[wheel.axis], step = Math.sign(delta);
    if (!step || (sideways && !paper)) return;
    if (!lines && !sideways && (e.target.closest(blocked) || !canTurn(delta))) {
      // Let the browser scroll long content. Its tail must not flip a page.
      wheel.direction = step;
      wheel[wheel.axis] = 0;
      return;
    }
    e.preventDefault();
    // Drop the tail but accumulate actual reversals without a timeout.
    if (step === wheel.direction) {
      wheel[wheel.axis] = 0;
      return;
    }
    if (Math.abs(delta) < 16) return;
    wheel.direction = step;
    wheel[wheel.axis] = 0;
    if (lines || sideways) browse(lines, step);
    else act(adjacentPage(step));
  };
  let start;
  desk.ontouchcancel = () => { start = null; };
  desk.ontouchstart = e => {
    start = null;
    if (modal().open || $("#cover")?.open || e.touches.length !== 1 || e.target.closest(blocked + ",button,a")) return;
    const { clientX, clientY } = e.touches[0];
    start = { clientX, clientY, up: canTurn(1), down: canTurn(-1) };
  };
  // Stop native momentum only when a vertical gesture starts at a page boundary.
  desk.ontouchmove = e => {
    if (!start || !e.cancelable || e.touches.length !== 1) return;
    const { clientX, clientY } = e.touches[0], dy = start.clientY - clientY;
    if (Math.abs(dy) > Math.abs(start.clientX - clientX) * 1.5 &&
        (dy > 0 ? start.up : start.down)) e.preventDefault();
  };
  desk.ontouchend = e => {
    if (!start || modal().open || $("#cover")?.open) return;
    const t = e.changedTouches[0], dy = start.clientY - t.clientY;
    if (Math.abs(dy) > Math.max(60, Math.abs(start.clientX - t.clientX) * 1.5)) {
      if ((dy > 0 && start.up) || (dy < 0 && start.down)) act(adjacentPage(Math.sign(dy)));
    }
    start = null;
  };
}

// Read the built-in demo's own frames. Silent gaps break the trace; no user
// track, selection, scoring job or playback history is replaced by this lesson.
function lessonPitchChart(demo, first, end) {
  const frames = demo.frames.filter(f => f.t >= first && f.t < end);
  const notes = frames.filter(f => f.f > 0).map(f => midi(f.f));
  const low = Math.floor(Math.min(...notes)), high = Math.ceil(Math.max(...notes));
  let path = "", move = true;
  for (const f of frames) {
    if (!f.f) {
      move = true;
      continue;
    }
    const x = 600 * (f.t - first) / (end - first);
    const y = 12 + 100 * (high - midi(f.f)) / Math.max(1, high - low);
    path += `${move ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    move = false;
  }
  return `<div class="lessonPlot" role="img" aria-label="示范音高曲线，线越高表示唱的音越高。最后一秒已标出。">
    <svg viewBox="0 0 600 124" preserveAspectRatio="none" aria-hidden="true">
      <path d="M0 20H600 M0 48H600 M0 76H600 M0 104H600" stroke="currentColor" stroke-dasharray="3 4" opacity=".2"/>
      <rect x="480" y="0" width="120" height="124" fill="currentColor" opacity=".08" rx="5"/>
      <path d="M480 0V124" stroke="currentColor" stroke-dasharray="4 4" opacity=".7"/>
      <path d="${path}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg><i hidden></i></div>
    <div class="lessonTimes">${Array.from({ length: 6 }, (_, i) =>
      `<span style="left:${i * 20}%">${tm(first + i)}</span>`).join("")}</div>`;
}

// Keep the choice on this request only. Cancelling a lesson must never
// redirect a later import, or use the demo as the previous performance.
function recordFromLesson(event) {
  event.stopPropagation();
  startQuickRecording(false, true);
}

function startPitchLesson() {
  const demo = tracks[0], first = 15, end = 20;
  buildDemo(demo);
  const steps = [
    ["听一句", "听听最后一个音", "曲线越高，唱的音越高。听这五秒，留意最后一秒的声音。", "听这 5 秒"],
    ["看变化", "最后一个音往下滑了", "看右侧高亮处，约 00:19.3 开始下滑。这是示范里的收尾方式。", "听最后一秒"],
    ["跟着练", "换你来唱", "跟着唱，试试让最后一个音保持一样高。点「录下清唱」会停掉示范，允许麦克风后开始录音。", "循环练这句"],
  ];
  pop("五秒入门练习", `<section id="pitchLesson">
    <div class="lessonProgress" aria-hidden="true"><i></i></div>
    <div class="lessonSteps" role="group" aria-label="练习步骤">
    ${steps.map(([label], i) => `<button data-step="${i}"><small>0${i+1}</small>${label}</button>`).join("")}
    </div>
    <div class="lessonContent">
      <div class="lessonSource">${image(demo)}${esc(demo.name)} · 合成示范</div>
      <h3 aria-live="polite"></h3><p></p>
      ${lessonPitchChart(demo, first, end)}
      <div class="row lessonActions">
        <button class="btn solid" data-listen></button><button class="btn" data-advance></button>
        <button class="btn" data-lesson-record hidden>${ic("mic")}录下清唱</button>
      </div>
      <div role="status"></div>
    </div>
  </section>`);
  const panel = $("#pitchLesson"), status = panel.querySelector("[role=status]");
  const listen = panel.querySelector("[data-listen]"), advance = panel.querySelector("[data-advance]");
  const cursor = panel.querySelector(".lessonPlot i");
  const { play, stop, options, closeAudition } = collectionAudition(panel, "[role=status]");
  let step, active, frame;
  function reset() {
    active = null;
    cancelAnimationFrame(frame);
    cursor.hidden = true;
    listen.innerHTML = muted ? ic("vol") + "恢复到 " + Math.round(volume * 100) + "%"
      : ic(step === 2 ? "repeat" : "play") + steps[step][3];
  }
  function show(next) {
    stop();
    step = next;
    reset();
    panel.querySelectorAll("[data-step]").forEach((button, i) => {
      button.setAttribute("aria-current", i === step ? "step" : "false");
    });
    panel.querySelector("h3").textContent = steps[step][1];
    panel.querySelector("p").textContent = steps[step][2];
    advance.textContent = step === 2 ? "重新开始" : "下一步";
    panel.querySelector("[data-lesson-record]").hidden = step !== 2;
    panel.style.setProperty("--lesson-progress", (step + 1) / steps.length);
    if (!lessMotion()) reveal(panel.querySelector("h3"), "translateY(4px)");
    status.textContent = muted ? "声迹已静音，恢复后再点试听。" : "";
    modal().scrollTop = 0;
    listen.focus({ preventScroll: true });
  }
  function hear() {
    if (active) {
      stop();
      reset();
      return;
    }
    if (muted) {
      setVolume(volume);
      reset();
      status.textContent = "音量已恢复，再点一下播放。";
      return;
    }
    const from = step === 1 ? end - 1 : first, looped = step === 2;
    const label = looped ? "循环练习" : step === 1 ? "最后一秒" : "示范";
    const node = play(demo.x, from * 16000, (end - from) * 16000, label, looped);
    if (!node) return;
    active = node;
    listen.innerHTML = ic("pause") + (looped ? "停止循环" : "停止播放");
    node.addEventListener("ended", () => {
      if (active !== node || !panel.isConnected || !modal().open) return;
      if (step < 2) show(step + 1);
      else reset();
    }, { once: true, ...options });
    if (lessMotion()) return;
    const started = node.context.currentTime;
    cursor.hidden = false;
    function tick() {
      const elapsed = node.context.currentTime - started;
      const time = looped ? first + elapsed % (end - first) : Math.min(end, from + elapsed);
      cursor.style.left = 100 * (time - first) / (end - first) + "%";
      frame = requestAnimationFrame(tick);
    }
    tick();
  }
  panel.addEventListener("click", event => {
    event.stopPropagation();
    const button = event.target.closest("button");
    if (button === listen) hear();
    else if (button === advance) show((step + 1) % steps.length);
    else if (button?.hasAttribute("data-lesson-record") && step === 2) {
      closeAudition();
      recordFromLesson(event);
    }
    else if (button?.dataset.step != null) show(+button.dataset.step);
  }, options);
  document.addEventListener("visibilitychange", () => { if (document.hidden) reset(); }, options);
  window.addEventListener("pagehide", () => { stop(); reset(); }, options);
  dismissPhrases = closeAudition;
  options.signal.addEventListener("abort", () => {
    reset();
    if (dismissPhrases === closeAudition) dismissPhrases = null;
  }, { once: true });
  show(0);
}

function preferences() {
  pop("偏好设置", `<div class="prefs">
    <button class="btn" id="tryLesson">${ic("head")} 五秒入门练习</button>
    <p id="prefScope" role="status"></p>
    <label>整曲播放<select id="prefOrder">${orders.map((o,i) =>
      `<option value="${i}">${o.name}</option>`).join("")}</select></label>
    <label>选区循环偏好<input type="checkbox" id="prefLoop"></label>
    <label>播放速度<select id="prefRate">${$("#rate").innerHTML}</select></label>
    <label>音量 <output id="volumeValue"></output><input type="range" id="prefVol" min="0" max="1" step=".01"></label>
    <label>练唱文字<select id="prefSize"><option value="normal">标准</option><option value="large">大字</option></select></label>
    <div class="lyricSample" aria-label="练唱文字预览">
      <span>${isDemo() ? esc(track.lines[0]) : "00:00 – 00:05"}</span>
      <strong>${isDemo() ? esc(track.lines[1]) : "00:05 – 00:10"}</strong>
      <span>${isDemo() ? esc(track.lines[2]) : "00:10 – 00:15"}</span>
    </div>
    <label>减少动态效果<input type="checkbox" id="prefMotion"></label>
    <p>整曲播放按所选模式切歌。选区循环待用时，点“重听选区”才会循环。带前后听和片段回听只播一次。</p>
    <p>左右滑动切换档案、练唱和音轨库，上下拖动练唱文字换句。档案滑到底再向上划，打开分析工作台。</p>
    <p>示范显示唱名，本地音频按五秒分段。音频仅在本机处理，设置和收藏仅在本页有效。</p>
    <button class="btn" data-act="keys">${ic("key")} 键盘快捷键</button></div>`);
  $("#tryLesson").onclick = event => {
    event.stopPropagation();
    startPitchLesson();
  };
  const bind = (selector, value, change) => {
    const field = $(selector);
    field.value = value;
    field.onchange = () => change(field.value);
  };
  syncScope();
  bind("#prefOrder", order, v => setOrder(+v));
  bind("#prefRate", rate, v => speed(+v));
  $("#prefLoop").checked = loop;
  $("#prefLoop").onchange = () => act("loop");
  bind("#prefSize", document.body.dataset.lyricSize || "normal", v => document.body.dataset.lyricSize = v);
  const slider = $("#prefVol"), motion = $("#prefMotion");
  function display() {
    slider.value = muted ? 0 : volume;
    slider.style.setProperty("--pct", slider.value * 100 + "%");
    $("#volumeValue").value = Math.round(slider.value * 100) + "%";
  }
  display();
  slider.oninput = () => {
    setVolume(+slider.value);
    display();
  };
  motion.checked = lessMotion();
  motion.disabled = matchMedia("(prefers-reduced-motion: reduce)").matches;
  motion.onchange = () => document.body.classList.toggle("quiet", motion.checked);
}

// paint() replaces the header and the current view. Keep only a route and
// a selector for its trigger, never a detached button or any track data.
const focusTrail = [];
function keyboardAction(key, trigger) {
  if (key === page) return;
  const from = page;
  const scope = ["header", ".tabs", ".albumtop", ".actions", ".result-actions", ".result-more", ".lyTop", "footer"]
    .find(s => trigger.closest(s));
  const action = trigger.dataset.act;
  const selector = action && (scope || "") + ' [data-act="' + action + '"]';
  act(key, true);
  if (page === from || modal().open || $("#cover")?.open) return;
  const returning = focusTrail.findIndex(entry => entry.from === page);
  let target;
  if (returning < 0) focusTrail.push({ from, selector });
  else {
    const saved = focusTrail.splice(returning)[0].selector;
    if (saved) target = $(saved);
  }
  if (!target?.getClientRects().length || target.disabled)
    target = $(".tabs .picked, .albumtop h1, .feedback-page h1");
  if (!target?.getClientRects().length) target = $(".lyTop b, #content h1");
  if (!target) return;
  if (!target.matches("button")) target.tabIndex = -1;
  target.focus();

}

function act(key) {
  const keyboard = arguments[1] === true;
  if (page === "studio" && studioPlayback(key)) return play();
  switch (key) {
    case "cover":
      pause();
      if (page !== "home") act("home", keyboard);
      else window.scrollTo(0, 0);
      break;
    case "order":
      setOrder((order + 1) % orders.length);
      say("整曲播放 · " + orders[order].name);
      break;
    case "practiceMenu": {
      pop("练唱操作", `<div class="practiceMenu">
        ${bt("queue", "播放队列", "list", "btn", true)}
        <label>整曲播放<select id="practiceOrder">${orders.map((item, i) =>
          `<option value="${i}">${item.name}</option>`).join("")}</select></label>
        ${bt("cover", "返回首页", "note", "btn", true)}
      </div>`);
      const select = $("#practiceOrder");
      select.value = order;
      select.onchange = () => setOrder(+select.value);
      break;
    }
    case "queue":
      showQueue();
      break;
    case "previewDiscs":
      previewDiscs();
      break;
    case "lastDisc":
    case "nextDisc": {
      const direction = key === "nextDisc" ? 1 : -1;
      switchDisc((index + tracks.length + direction) % tracks.length, direction);
      break;
    }
    case "pageUp":
    case "pageDown": {
      const next = adjacentPage(key === "pageUp" ? -1 : 1);
      if (next) act(next, keyboard);
      break;
    }
    case "home":
    case "feedback":
    case "library":
    case "studio":
    case "sing":
    case "singToggle": {
      if (page !== "sing" && (key === "sing" || key === "singToggle")) singOrigin = page;
      const target = key === "singToggle" ? (page === "sing" ? singOrigin : "sing") : key;
      const render = () => {
        page = target;
        paint();
      };
      if (keyboard) {
        // Keep the keyboard focus on the new view within the same event.
        skipPageTransition();
        document.documentElement.classList.remove("backwards");
        render();
      } else if (pageTransition || page === "studio" || target === "studio") {
        transitionPage(render, target === "home");
      } else render();
      break;
    }

    case "browseLines":
      browseTo(browseLine === null ? wordPage : null);
      if (browseLine !== null) say("上下浏览，点击句子跳转");
      break;
    case "phrases":
      showPhrases();
      break;
    case "returnToSelection":
      stop();
      showQueueSelection("");
      pos = a;
      offset = (a + b - span()) / 2;
      redraw();
      sync();
      $(".ruler [data-act=studioOnce]").focus({ preventScroll: true });
      break;
    case "rounds":
      if (rounds) {
        stop();
        pos = a;
        sync();
        break;
      }
      pop("逐句跟练", `<div class="prefs">
        <p>跟练选区 ${tm(a, 1)} – ${tm(b, 1)}，每遍之间留出自己唱的时间。最后一遍结束后自动停止。</p>
        <label>重听次数<select id="roundCount">${[1, 2, 3, 5, 8].map(n =>
          `<option value="${n}" ${n === 3 ? "selected" : ""}>${n} 遍</option>`).join("")}</select></label>
        <label>句间留白<select id="roundGap">${[0, 1, 2, 3, 5, 10].map(n =>
          `<option value="${n}" ${n === 2 ? "selected" : ""}>${n} 秒</option>`).join("")}</select></label>
        <p>不录音，不更改选区循环。暂停或离开练唱会取消余下轮次。</p>
        <button class="btn solid" data-act="beginRounds">开始跟练</button></div>`);
      break;
    case "beginRounds":
      start(a, b, "round", a, { number: 1, count: +$("#roundCount").value, gap: +$("#roundGap").value });
      break;
    case "studioOnce":
      // A one-off audition never changes the preference used by Enter.
      start(a, b, "once", a);
      break;
    case "studioLoop":
      loop = true;
      start(a, b, "range", a);
      break;
    case "only":
      start(a, b, "range", a);
      break;
    case "loop": {
      loop = !loop;
      if (action === "once") action = "range";
      const preview = action === "context" || action === "spot";
      if (loop && paused && preview) {
        // Keep paused, but discard both boundaries of the one-off audition.
        action = "range";
        pos = listenFrom = a;
        until = b;
      } else if (loop && (pos < a || pos >= b || action === "all" || (playing && preview))) {
        if (playing) start(a, b);
        else {
          paused = false;
          pos = a;
        }
      }
      sync();
      say(loop ? "选区循环已开启" : "选区循环已关闭");
      break;
    }
    case "play":
      play();
      break;
    case "unmutePractice":
      if (muted) {
        setVolume(volume);
        const listen = $(".local-result [data-act=resultListen]") || $(".local-result [data-act=resultMore]");
        listen?.focus({ preventScroll: true });
      }
      break;
    case "mute":
      muted = !muted;
      level();
      break;
    case "previousTrack":
    case "nextTrack":
      changeTrack(key === "previousTrack" ? -1 : 1);
      break;
    case "prev":
      jump(-1);
      break;
    case "next":
      jump(1);
      break;
    case "context":
      start(Math.max(a - 1, 0), Math.min(track.len, b + 1), "context", a);
      break;
    case "spot":
      if (report?.spot) {
        start(...report.spot, "spot", a);
      } else start(a, b, "spot", a);
      break;
    case "retryPending":
      if (!report && sectionWait?.stalled) {
        checkSelection();
        readout();
        focusSectionListen();
      }
      break;
    case "sentence":
      extendSentence();
      break;
    case "reanalyze":
      if (report?.failed) {
        pause();
        checkSelection();
        readout();
        sync();
      }
      break;
    case "resultExpand": {
      // Include a short tail even if it is the last partial five-second block.
      const from = Math.max(0, Math.min(a, track.len - 5));
      choose(from, Math.min(from + 5, track.len));
      break;
    }
    case "resultListen":
    case "resultLoop":
      if (practicePlayback() === key) play();
      else act(key === "resultListen" ? "spot" : "practice");
      break;
    case "resultSpeed":
      speed(rate === 1 ? .75 : 1, true);
      break;
    case "resultMore":
      if ($(".local-result.show-tools")) {
        pause();
        showResultTools(false);
      } else showResultTools(true);
      break;
    case "practice":
      loop = true;
      start(a, b, "range", a);
      if (!$(".local-result")) say("跟着这一句反复练习，按空格暂停");
      break;
    case "ref":
      reference = !reference;
      redraw();
      break;
    case "focusRange":
      focusSelection();
      break;
    case "fit":
      zoomTo(10 / track.len);
      break;
    case "more":
      zoomTo(zoom * 2);
      break;
    case "less":
      zoomTo(zoom / 2);
      break;
    case "undoMark":
      undoRemoval();
      break;
    case "marks":
      if ($(".toast [data-act=undoMark]")) $(".toast").hidden = true;
      pop(
        "收藏片段",
        marks.length
          ? marks
              .map(
                (m, i) =>
                  `<div class="line"><button data-mark="${i}"><b>${esc(m.track.name)}</b><small>${tm(m.a, 1)}–${tm(m.b, 1)}</small></button><button class="ico" data-del="${i}" aria-label="移除收藏">${ic("close")}</button></div>`,
              )
              .join("") + "<p>仅保留至本次会话结束。</p>"
          : "<p>还没有收藏。拖选一段音频，点击收藏即可保留起止位置。</p>",
      );
      modal().querySelector(".spread").insertAdjacentHTML("afterend",
        `<button id="blindBegin" class="btn solid" ${marks.length < 2 ? "disabled" : ""}>盲听对比</button>
         <button id="cueBegin" class="btn" ${marks.length ? "" : "disabled"}>查找同类技巧</button>` +
          (marks.length < 2 ? "<p>至少收藏两段即可盲听。</p>" : ""),
      );
      if (lastRemoved) modal().querySelector(".spread").insertAdjacentHTML(
        "afterend", '<div class="undoRow" role="status">' + undoPrompt() + '</div>');
      $("#cueBegin").onclick = (e) => {
        e.stopPropagation();
        similarCues();
      };
      $("#blindBegin").onclick = (e) => {
        e.stopPropagation();
        blindTakes();
      };
      modal().insertAdjacentHTML("beforeend", '<button id="lessonOpen" class="btn">师生练习 · 布置与提交作业</button><p>共用一台设备时，老师选一段收藏作示范，学生提交自己的录音片段，老师回听并反馈。自练时可以跳过。刷新后作业会清空。</p>');
      $("#lessonOpen").onclick = (e) => {
        e.stopPropagation();
        openLesson();
      };
      break;
    case "undoSelection":
    case "redoSelection":
      restoreSelection(key === "undoSelection");
      break;
    case "save": {
      let i = marked();
      if (i >= 0) {
        removeMark(i);
      } else {
        if (lastRemoved && sameMark(lastRemoved.mark, { a, b, track })) {
          marks.push(lastRemoved.mark);
          lastRemoved = null;
        } else marks.push({ a, b, track, cues: currentCues });
        say("已收藏至本次会话");
      }
      updateMarkCount();
      sync();
      break;
    }
    case "keys":
      keyHelp();
      break;
    case "export":
      exportFile();
      break;
    case "sources":
      browseLocalSources();
      break;
    case "examples":
      showExamples();
      break;
    case "import":
      startImport(page === "feedback");
      break;
    case "practiceImport":
      startImport(true);
      break;
    case "quickRecord":
      startQuickRecording(false);
      break;
    case "pick":
      $("#choose").click();
      break;
    case "detail":
      if (report)
        pop(
          "判断依据",
          `<p>${tm(a, 1)} – ${tm(b, 1)}　${sec(b - a)}</p>
          ${report.clipped ? "<p>录音可能失真，请先听原声。下面的判断可能受录音音量影响。</p>" :
            track.mode === "mix" ? "<p>这里包含伴奏，曲线和判断也可能来自乐器。</p>" : ""}
          ${report.note && !report.highs ? `<details class="voiceInfo"><summary>查看高音、力度和音色</summary>
            <h3>${esc(report.title)}</h3>
            <div class="attrs"><span>${esc(report.note)}</span><span>力度 ${esc(report.strength || "暂不判断")}</span>
              <span>音色 ${esc(report.color || "暂不判断")}</span></div>
          </details>` : report.highs ? "" : `<h3>${esc(report.title)}</h3>`}
          ${reviewDetails(report.reviews) || `<p>${esc(report.issue)}。 ${esc(report.how)}</p>`}
          ${report.highs?.length ? "<h3>逐段听高音</h3>" : ""}
          ${(report.highs || []).map((row, i) =>
            `<section class="reviewHigh"><button class="hear" data-high="${i}" aria-label="回听${esc(row.label)}">${ic("play")}${esc(row.label)}</button>
            <details class="reviewEvidence"><summary>查看这段高音的依据</summary>
              <strong>${esc(row.description)}</strong><p>${esc(row.evidence)}</p>
            </details></section>`
          ).join("")}
          ${!report.reviews?.length && !report.info ? `<p>${esc(report.why)}</p>` : ""}
          ${report.info ? `<details class="reviewEvidence"><summary>查看整段的分析说明</summary>
            <p>${esc(report.info)}</p>
            <p>不足一秒的选段只保留回听。较长片段使用 VoiceTrace 2.4 引擎。力度和音色分开判断，偏头不代表力度弱。</p>
          </details>` : ""}`,
        );
      all("dialog[open] [data-feedback]").forEach((input) => {
        const row = report.reviews[+input.dataset.feedback];
        input.onchange = () => setFeedback(row, input.value);
      });
      break;
    case "mixMap":
      markWholeSong();
      break;
    case "clearMix":
      clearMixMap();
      updateMixButton();
      redraw();
      break;
    case "settings":
      preferences();
      break;
  }
}
document.addEventListener("click", (e) => {
  let btt = e.target.closest("button");
  if (!btt) return;
  let data = btt.dataset;
  if (data.move) return moveQueued(+data.item, data.move);
  if (data.review != null) return hearReview(btt);
  // Retry and file fallback replace the current practice step in place.
  if ((data.act === "quickRecord" || data.act === "import") &&
      modal().contains(btt) && captureDestination()) {
    act(data.act);
    return;
  }
  if (modal().open && data.act !== "pick" && data.act !== "keys" && data.act !== "undoMark" && data.del == null) modal().close();
  if (data.mixRow != null) {
    const row = mixRows?.[+data.mixRow];
    if (row && mixSource === track) {
      // Limit analysis and favorites to the candidate. Only playback gets margins.
      choose(row.start, row.end);
      act("context");
    }
    return;
  }
  if (data.high != null) {
    const row = report?.highs?.[+data.high];
    if (row) start(row.start, row.end, "spot", a);
    return;
  }
  if (data.queue != null) return playTrack(+data.queue);
  if (data.act) {
    if (e.detail === 0) keyboardAction(data.act, btt);
    else {
      focusTrail.length = 0;
      act(data.act);
    }
  }
  if (data.view) {
    $(".chart .hover").hidden = true;
    view = data.view;
    redraw();
  }
  if (data.track != null) {
    if (btt.closest(".library")) {
      const i = +data.track;
      const previous = i === index ? practicePosition() : practicePositions.get(tracks[i]);
      page = "home";
      return switchDisc(i, i > index ? 1 : -1, false, previous);
    }
    switchDisc(+data.track);
  }
  if (data.line != null) {
    let t = +data.line * 5;
    choose(t, t + 5, true);
  }
  const markIndex = data.mark ?? data.overviewMark;
  if (markIndex != null) {
    let m = marks[markIndex];
    page = "studio";
    openTrack(tracks.indexOf(m.track));
    choose(m.a, m.b);
  }
  if (data.del != null) {
    removeMark(+data.del);
    act("marks");
    updateMarkCount();
    sync();
  }
});
document.addEventListener("keydown", (e) => {
  if (modal().open || $("#cover")?.open || e.target.matches("input,select") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (
    e.target.closest("a") ||
    (e.key === " " && e.target.matches("button") && e.target.matches(":focus-visible"))
  )
    return;
  if (browseLine !== null && ["ArrowLeft", "ArrowRight", "Escape"].includes(e.key)) {
    e.preventDefault();
    browseTo(e.key === "Escape" ? null : browseLine + (e.key === "ArrowLeft" ? -1 : 1));
    return;
  }
  let k =
    {
      " ": "play",
      ArrowLeft: "prev",
      ArrowRight: "next",
      "[": "previousTrack",
      "]": "nextTrack",
      "+": "more",
      "=": "more",
      "-": "less",
      l: "loop",
      s: "save",
      i: "import",
      Enter: "only",
      "?": "keys",
    }[e.key] || { L: "loop", S: "save", I: "import" }[e.key];
  if (e.key === "Enter" && e.target.matches("button")) return;
  if (k) {
    e.preventDefault();
    if (!e.repeat || ["less", "more"].includes(k)) act(k);
  }
});
document.addEventListener("keydown", (e) => {
  if (
    e.key.toLowerCase() === "f" && !e.repeat && !e.altKey &&
    !modal().open && !$("#cover")?.open &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.target.matches("input,select")
  )
    keyboardAction("singToggle", e.target);
});
window.addEventListener("resize", () =>
  requestAnimationFrame(() => {
    redraw();
    drawWave();
  }),
);
window.addEventListener("popstate", () => {
  const next = !location.hash ? "home" : readView();
  // Unrelated anchors in the same document do not navigate the player.
  if (!next && location.hash !== "#cover") return;
  if (modal().open) modal().close();
  const cover = $("#cover");
  if (!next) {
    if (!cover) showCover();
    return;
  }
  if (cover) {
    cover.close();
    cover.remove();
  }
  if (next === "sing") singOrigin = practiceOrigin();
  page = next;
  enterFromCover();
});

function enterFromCover() {
  if ($("footer .play")) paint();
  else openTrack(0);
}
if (location.hash !== "#cover") openTrack(0);
else showCover();
document.fonts?.ready.then(() => redraw());
