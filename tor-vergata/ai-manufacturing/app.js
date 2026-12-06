// Runs the networks trained in MATLAB. Their weights are in data/*.json (written by research/build_web.py).
const $ = id => document.getElementById(id);
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const OFF = window.OFFLINE;                                                // only set in the single-file version
const load = f => OFF ? Promise.resolve(OFF[f]) : fetch('data/' + f).then(r => { if (!r.ok) throw Error(f + ' ' + r.status); return r.text(); });
const getData = f => load(f).then(JSON.parse), photo = f => OFF ? OFF['photos/' + f] : 'photos/' + f;
const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const f32 = s => new Float32Array(bytes(s).buffer), u16 = s => new Uint16Array(bytes(s).buffer);
const pct = (v, d = 1) => (100 * v).toFixed(d) + '%';
const fmt = v => { const a = Math.abs(v); return a >= 1e4 ? Math.round(v).toLocaleString('en') : a >= 100 ? v.toFixed(0) : a >= 10 ? v.toFixed(1) : v.toFixed(2); };
const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((v, i) => i ? `<td class="n">${v}</td>` : `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// ---------------------------------------------------------------- fitcnet / fitrnet network
function dense(net, x) {
  let a = net.mu.map((m, i) => (x[i] - m) / net.sd[i]);
  net.layers.forEach((l, k) => {
    const last = k === net.layers.length - 1;
    a = l.W.map((w, j) => {
      let s = l.b[j]; for (let i = 0; i < w.length; i++) s += w[i] * a[i];
      return last ? s : net.act === 'relu' ? Math.max(0, s) : net.act === 'tanh' ? Math.tanh(s) : 1 / (1 + Math.exp(-s));
    });
  });
  if (net.kind === 'cls') { const m = Math.max(...a), e = a.map(v => Math.exp(v - m)), t = e.reduce((p, c) => p + c); return e.map(v => v / t); }
  return a.map((v, i) => v * net.ys[i] + net.ym[i]);
}

function sliders(box, items, onChange) {
  const text = it => fmt(it.show ? it.show(it.value) : it.value) + (it.unit ? ' ' + it.unit : '');
  box.replaceChildren(...items.map(it => {
    const l = document.createElement('label'), s = document.createElement('input'), o = document.createElement('output');
    l.append(it.name, o, s); s.type = 'range'; s.min = 0; s.max = 1000;
    it.set = v => { it.value = v; s.value = 1000 * (it.log ? Math.log(v / it.lo) / Math.log(it.hi / it.lo) : (v - it.lo) / (it.hi - it.lo)); o.textContent = text(it); };
    s.oninput = () => { const f = s.value / 1000; it.value = it.log ? it.lo * (it.hi / it.lo) ** f : it.lo + f * (it.hi - it.lo); o.textContent = text(it); onChange(it); };
    return l;
  }));
  return items;
}

// ---------------------------------------------------------------- 1 extrusion
const PARULA = [[62, 38, 168], [72, 76, 239], [52, 122, 253], [33, 163, 227], [18, 190, 185], [92, 204, 118], [200, 193, 41], [254, 202, 51], [249, 251, 21]];   // parula(9) from MATLAB
function grainColour(g) {
  const f = Math.min(1, Math.max(0, (g - 10) / 30)) * (PARULA.length - 1), i = Math.min(PARULA.length - 2, Math.floor(f)), t = f - i;
  return `rgb(${[0, 1, 2].map(k => Math.round(PARULA[i][k] + t * (PARULA[i + 1][k] - PARULA[i][k])))})`;
}
const SETTING = /^(?:(LBT|HBT)-)?(\d+)mm\/s$/;
const niceSetting = c => { const m = c.match(SETTING); return m[1] ? `Profile A, ${m[1] === 'LBT' ? 450 : 500} °C, ${m[2]} mm/s` : `Profile B, 500 °C, ${m[2]} mm/s`; };
const order = c => { const m = c.match(SETTING); return (m[1] === 'LBT' ? 0 : m[1] === 'HBT' ? 100 : 200) + +m[2]; };
let ex, pts = [], picked = null, ctl1 = null;

async function initExtrusion() {
  ex = await getData('extrusion.json');
  const q = u16(ex.inputs), g = u16(ex.grain), row = bytes(ex.row), col = bytes(ex.col), pcg = bytes(ex.pcg), test = bytes(ex.test);
  ex.all = {}; let k = 0;
  for (const c of ex.conditions) {
    ex.all[c.name] = Array.from({ length: c.n }, () => { const i = k++; return { row: row[i], col: col[i], pcg: pcg[i], grain: g[i] / 10, test: test[i], x: ex.lo.map((l, j) => l + q[i * 8 + j] / 65535 * (ex.hi[j] - l)) }; });
  }
  if (k !== q.length / 8) throw Error('point count');
  const names = ex.conditions.map(c => c.name).sort((a, b) => order(a) - order(b));
  $('cond').replaceChildren(...names.map(c => new Option(niceSetting(c), c)));
  $('cond').value = 'LBT-10mm/s';
  $('ramp').style.background = `linear-gradient(90deg, ${PARULA.map(s => `rgb(${s})`).join(',')})`;
  const INPUTS = [{ name: 'Exit temperature', unit: '°C' }, { name: 'Strain', log: true }, { name: 'Maximum strain rate', unit: '1/s', log: true }, { name: 'Stored energy', log: true },
    { name: 'Dynamic recrystallisation', unit: '%', show: v => 100 * v }, { name: 'Effective stress', unit: 'MPa' }, { name: 'Exit velocity', unit: 'mm/s', show: v => -v }, { name: 'Velocity deviation' }];
  ctl1 = sliders($('sliders1'), INPUTS.map((t, i) => i === 6 ? { ...t, lo: ex.hi[i], hi: ex.lo[i] } : { ...t, lo: ex.lo[i], hi: ex.hi[i] }), () => { picked = null; drawMaps(); showPoint(ctl1.map(c => c.value)); });
  $('cond').onchange = $('which').onchange = () => { picked = null; update(); };
  for (const id of ['mapTrue', 'mapPred']) $(id).onclick = e => {
    const r = $(id).getBoundingClientRect(), s = layout(), c = Math.round((e.clientX - r.left) / r.width * (s.cols + 4) - 1.5), w = Math.round((e.clientY - r.top) / r.height * (s.rows + 4) - 1.5);
    const hit = pts.reduce((b, p) => { const d = (p.col - c) ** 2 + (p.row - w) ** 2; return d < b[0] ? [d, p] : b; }, [9, null])[1];
    if (hit) { picked = hit; drawMaps(); ctl1.forEach((t, i) => t.set(hit.x[i])); showPoint(hit.x, hit); }
  };
  addEventListener('resize', () => drawMaps());
  update();
}
const nets1 = () => $('which').value === 'paper' ? { pcg: ex.net_pcg, grain: ex.net_grain } : ex.never_seen[$('cond').value];
const layout = () => ({ cols: Math.max(...pts.map(p => p.col)), rows: Math.max(...pts.map(p => p.row)) });

function update() {
  pts = ex.all[$('cond').value]; const N = nets1();
  for (const p of pts) { p.prob = dense(N.pcg, p.x)[1]; p.says = p.prob > .5 ? 1 : 0; p.gp = p.says ? null : dense(N.grain, p.x)[0]; }
  drawMaps();
  const paper = $('which').value === 'paper', t = paper ? pts.filter(p => p.test) : pts, yes = t.filter(p => p.pcg), no = t.filter(p => !p.pcg);
  const miss = yes.filter(p => !p.says).length, fa = no.filter(p => p.says).length, gr = no.filter(p => !p.says).map(p => Math.abs(p.gp - p.grain));
  $('condStats').innerHTML = table([paper ? 'Test points' : 'Points', 'Defects', 'Missed', 'False alarms', 'Mean grain error'],
    [[t.length.toLocaleString('en'), yes.length.toLocaleString('en'), yes.length ? `${miss} (${pct(miss / yes.length)})` : '–', `${fa} (${pct(fa / no.length)})`, gr.length ? (gr.reduce((a, b) => a + b) / gr.length).toFixed(1) + ' µm' : '–']]);
  if (!picked) { const q = pts.filter(v => v.test && !v.pcg), p = q[Math.floor(q.length / 4)]; picked = p; ctl1.forEach((c, i) => c.set(p.x[i])); drawMaps(); showPoint(p.x, p); }
}

function drawMaps() {
  if (!pts.length) return;
  const s = layout();
  for (const [id, colour] of [['mapTrue', p => p.pcg ? '#000' : grainColour(p.grain)], ['mapPred', p => p.says ? '#000' : grainColour(p.gp)]]) {
    const cv = $(id), w = cv.clientWidth * (devicePixelRatio || 1), cell = Math.max(1, Math.floor(w / (s.cols + 4))); cv.width = cell * (s.cols + 4); cv.height = cell * (s.rows + 4);
    const c = cv.getContext('2d'); c.translate(2 * cell, 2 * cell);
    for (const p of pts) { c.fillStyle = colour(p); c.fillRect((p.col - 1) * cell, (p.row - 1) * cell, cell, cell); }
    if (picked) { c.strokeStyle = '#d95319'; c.lineWidth = Math.max(2, cell / 3); const m = cell * .9; c.strokeRect((picked.col - 1) * cell - m, (picked.row - 1) * cell - m, cell + 2 * m, cell + 2 * m); }
  }
}

function showPoint(x, p) {
  const N = nets1(), prob = dense(N.pcg, x)[1], g = dense(N.grain, x)[0];
  $('point').innerHTML = table(['', 'Predicted', 'Measured'], [
    ['PCG defect', `<span class="big">${prob > .5 ? 'yes' : 'no'}</span>`, p ? (p.pcg ? 'yes' : 'no') : ''],
    ['Probability of the defect', pct(prob), ''],
    ['Grain size', prob > .5 ? '–' : `<span class="big">${g.toFixed(1)} µm</span>`, p ? (p.pcg ? '–' : p.grain.toFixed(1) + ' µm') : '']]) +
    `<p class="howto">${p ? 'Point from the map.' : 'Values set with the sliders.'} The grain size is only predicted where there is no defect.</p>`;
}

// ---------------------------------------------------------------- 2 fabric
function conv(x, C, H, W, l) {                                             // 3x3 convolution with zero padding 1, batch normalisation folded in, then ReLU
  const s = l.stride, H2 = Math.ceil(H / s), W2 = Math.ceil(W / s), O = l.out, w = l.W, b = l.b, Pw = W + 2, Pn = Pw * (H + 2), P = new Float32Array(C * Pn), y = new Float32Array(O * H2 * W2);
  for (let c = 0; c < C; c++) for (let r = 0; r < H; r++) P.set(x.subarray(c * H * W + r * W, c * H * W + r * W + W), c * Pn + (r + 1) * Pw + 1);
  for (let o = 0; o < O; o++) for (let i = 0; i < H2; i++) for (let j = 0; j < W2; j++) {
    let v = b[o], q = o * C * 9;
    for (let c = 0; c < C; c++) { let p = c * Pn + i * s * Pw + j * s; for (let k = 0; k < 3; k++, p += Pw, q += 3) v += w[q] * P[p] + w[q + 1] * P[p + 1] + w[q + 2] * P[p + 2]; }
    y[o * H2 * W2 + i * W2 + j] = v > 0 ? v : 0;
  }
  return [y, O, H2, W2];
}
function pool(x, C, H, W) {                                                // 2x2 max pooling, stride 2
  const H2 = H >> 1, W2 = W >> 1, y = new Float32Array(C * H2 * W2);
  for (let c = 0; c < C; c++) for (let i = 0; i < H2; i++) for (let j = 0; j < W2; j++) { const p = c * H * W + 2 * i * W + 2 * j; y[c * H2 * W2 + i * W2 + j] = Math.max(x[p], x[p + 1], x[p + W], x[p + W + 1]); }
  return [y, C, H2, W2];
}
function fabricNet(x, net) {                                               // x: 3 x 192 x 192, pixel values 0..255
  const n = 192 * 192, z = new Float32Array(3 * n);
  for (let c = 0; c < 3; c++) { const s = net.std ? net.std[c] : 1; for (let i = 0; i < n; i++) z[c * n + i] = (x[c * n + i] - (net.meanImage ? net.meanImage[c * n + i] : net.mean[c])) / s; }
  let s = [z, 3, 192, 192];
  for (const l of net.layers) { s = conv(...s, l); if (l.pool) s = pool(...s); }
  const [f, C, H, W] = s, top = new Float32Array(C).fill(-Infinity); for (let c = 0; c < C; c++) for (let i = 0; i < H * W; i++) top[c] = Math.max(top[c], f[c * H * W + i]);
  const zz = Array.from(net.b, (b, k) => { let v = b; for (let c = 0; c < C; c++) v += net.W[k * C + c] * top[c]; return v; });
  const m = Math.max(...zz), e = zz.map(v => Math.exp(v - m)), t = e.reduce((a, b) => a + b);
  return { p: e.map(v => v / t), f, C, H, W };
}

// the resize of augmentedImageDatastore, as in MATLAB: bilinear with antialiasing, one dimension after the other, rounded to whole pixel values after each pass
const tri = x => { const a = Math.abs(x); return a <= 1 ? 1 - a : 0; };
function weights(inLen, outLen) {
  const sc = outLen / inLen, kw = sc < 1 ? 2 / sc : 2, h = sc < 1 ? v => sc * tri(sc * v) : tri, P = Math.ceil(kw) + 2, out = [];
  for (let u = 1; u <= outLen; u++) {
    const c = u / sc + .5 * (1 - 1 / sc), left = Math.floor(c - kw / 2), idx = [], w = []; let sum = 0;
    for (let p = 0; p < P; p++) { const j = left + p, m = ((j - 1) % (2 * inLen) + 2 * inLen) % (2 * inLen); idx.push(m < inLen ? m : 2 * inLen - 1 - m); const v = h(c - j); w.push(v); sum += v; }
    out.push([idx, w.map(v => v / sum)]);
  }
  return out;
}
function resize(src, S, T) {                                               // src: S x S x 4 RGBA bytes -> 3 x T x T
  const k = weights(S, T), a = new Float32Array(3 * T * S), out = new Float32Array(3 * T * T), r8 = v => Math.min(255, Math.max(0, Math.round(v)));
  for (let c = 0; c < 3; c++) for (let i = 0; i < T; i++) { const [idx, w] = k[i]; for (let j = 0; j < S; j++) { let v = 0; for (let q = 0; q < idx.length; q++) v += w[q] * src[4 * (idx[q] * S + j) + c]; a[(c * T + i) * S + j] = r8(v); } }
  for (let c = 0; c < 3; c++) for (let i = 0; i < T; i++) for (let j = 0; j < T; j++) { const [idx, w] = k[j]; let v = 0; for (let q = 0; q < idx.length; q++) v += w[q] * a[(c * T + i) * S + idx[q]]; out[(c * T + i) * T + j] = r8(v); }
  return out;
}
function crops(im) {                                                       // the whole photo if it is (almost) square, otherwise a square from each end
  const w = im.naturalWidth, h = im.naturalHeight, s = Math.min(w, h), sq = Math.abs(w - h) < .05 * s;
  const at = sq ? [[(w - s) / 2, (h - s) / 2]] : w > h ? [[0, 0], [w - s, 0]] : [[0, 0], [0, h - s]];
  return at.map(([x, y]) => {
    const cv = canvas(384, 384), c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingQuality = 'high'; c.drawImage(im, x, y, s, s, 0, 0, 384, 384);
    return { x, y, s, t: resize(c.getImageData(0, 0, 384, 384).data, 384, 192) };      // the example photos are 384 px, the size MATLAB used
  });
}
let fb = null;
async function initFabric() {
  fb = await getData('fabric.json');
  for (const n of fb.nets) { n.layers.forEach(l => { l.W = f32(l.W); l.b = f32(l.b); }); n.W = f32(n.W); n.b = f32(n.b); if (n.meanImage) n.meanImage = f32(n.meanImage); }
  $('thumbs').replaceChildren(...fb.photos.map(p => {
    const b = document.createElement('button'), i = new Image(); i.src = photo('small/' + p.file); i.alt = `${p.truth}, scene ${p.scene}`; b.append(i); b.type = 'button'; b.setAttribute('aria-pressed', 'false');
    b.onclick = () => { for (const q of $('thumbs').children) q.setAttribute('aria-pressed', q === b); $('file').value = ''; const im = new Image(); im.onload = () => check(im, p, [fb.nets[p.scene - 1]]); im.src = photo(p.file); };
    return b;
  }));
  $('file').onchange = e => {
    const f = e.target.files[0]; if (!f) return; for (const q of $('thumbs').children) q.setAttribute('aria-pressed', 'false');
    const im = new Image(); im.onload = () => check(im, null, fb.nets); im.onerror = () => { $('verdict').innerHTML = '<p class="wrong">This file could not be opened as a photo. Please try a JPG or PNG.</p>'; }; im.src = URL.createObjectURL(f);
  };
  $('thumbs').firstChild.click();
}
function check(im, ex1, nets) {                                            // own photos: average of the five networks
  const all = crops(im).map(c => { const r = nets.map(n => fabricNet(c.t, n)); return { ...c, r, p: [0, 1, 2].map(k => r.reduce((a, v) => a + v.p[k], 0) / r.length) }; });
  const best = all.reduce((a, b) => b.p[2] < a.p[2] ? b : a), k = best.p.indexOf(Math.max(...best.p)), { H, W, C } = best.r[0];
  const cv = $('photo'), c = cv.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(im, best.x, best.y, best.s, best.s, 0, 0, 384, 384);
  if (k !== 2) {                                                            // where the network found the defect: last feature maps weighted by the output layer
    const m = new Float32Array(H * W); best.r.forEach((r, n) => { for (let i = 0; i < m.length; i++) for (let q = 0; q < C; q++) m[i] += nets[n].W[k * C + q] * r.f[q * H * W + i]; });
    const hi = Math.max(...m), id = new ImageData(W, H); m.forEach((v, i) => { id.data.set([217, 83, 25, 255 * .6 * Math.max(0, v / hi - .35) / .65], 4 * i); });
    const o = canvas(W, H); o.getContext('2d').putImageData(id, 0, 0); c.drawImage(o, 0, 0, 384, 384);
  }
  const says = fb.classes[k], name = { 'No defect': 'No defect', Circle: 'Circle defect', Line: 'Line defect' }[says];
  const mark = ex1 === null ? '' : says === ex1.truth ? ' <span class="right">(right)</span>' : ` <span class="wrong">(wrong, it is ${ex1.truth.toLowerCase()})</span>`;
  $('verdict').innerHTML = `<p><span class="big">${name}</span>${mark}</p><div class="bars">${fb.classes.map((n, i) => `<div class="${i === k ? 'on' : ''}"><span>${n}</span><i style="width:${Math.max(1, 100 * best.p[i])}%"></i><span>${pct(best.p[i])}</span></div>`).join('')}</div>` +
    `<p class="howto">${ex1 ? `Scene ${ex1.scene}, judged by the network trained without it.` : 'Average of the five networks.'}${k === 2 ? '' : ' The orange area is where the network found the defect.'}</p>`;
  window.__last = { p: best.p, says };
}

// ---------------------------------------------------------------- 3 electroplating
let pl = null, ctl3 = null, meas = null;
async function initPlating() {
  pl = await getData('plating.json');
  const NAMES = [['Current density', 'A/dm²'], ['Plating time', 'min'], ['Bath temperature', '°C'], ['Concentration', 'g/L'], ['pH', ''], ['Stirring speed', 'rpm'], ['Bath age', 'h'], ['Additive', 'ppm']];
  ctl3 = sliders($('sliders3'), NAMES.map(([name, unit], i) => ({ name, unit, lo: pl.lo[i], hi: pl.hi[i] })), () => { meas = null; plating(); });
  ctl3.forEach((c, i) => c.set((pl.lo[i] + pl.hi[i]) / 2));
  let next = 0;
  $('testrow').onclick = () => { const k = next++ % pl.test.x.length; ctl3.forEach((c, i) => c.set(pl.test.x[k][i])); meas = { thick: pl.test.thick[k], res: pl.test.res[k], k: k + 1 }; plating(); };
  plating();
  addEventListener('resize', () => drawCurve(ctl3.map(c => c.value)));
}
function plating() {
  const x = ctl3.map(c => c.value), th = dense(pl.nets.thick, x)[0], re = dense(pl.nets.res, x)[0];
  $('platingResult').innerHTML = table(['', 'Predicted', meas ? `Measured (test ${meas.k} of ${pl.test.x.length})` : 'Measured'], [
    ['Coating thickness', `<span class="big">${th.toFixed(1)} µm</span>`, meas ? meas.thick.toFixed(1) + ' µm' : ''],
    ['Resistivity', `<span class="big">${re.toFixed(3)} µΩ·cm</span>`, meas ? meas.res.toFixed(3) + ' µΩ·cm' : '']]) +
    `<p class="howto">On the test set the typical error (RMSE) is ${pl.rmse.thick.toFixed(1)} µm for thickness and ${pl.rmse.res.toFixed(2)} µΩ·cm for resistivity.</p>`;
  drawCurve(x);
}
function drawCurve(x) {
  const cv = $('curve'), r = devicePixelRatio || 1, W = Math.round(cv.clientWidth) || 520, H = Math.round(W / 2); cv.width = W * r; cv.height = H * r; const c = cv.getContext('2d'); c.scale(r, r); c.clearRect(0, 0, W, H);   // drawn at the size it is shown, so the text keeps its size
  const [l, b, t, s] = [52, 44, 12, 12], t0 = pl.lo[1], t1 = pl.hi[1], ys = Array.from({ length: 61 }, (_, i) => dense(pl.nets.thick, x.map((v, k) => k === 1 ? t0 + (t1 - t0) * i / 60 : v))[0]), top = Math.max(20, Math.ceil(Math.max(...ys) / 20) * 20);
  const X = v => l + (W - l - s) * (v - t0) / (t1 - t0), Y = v => t + (H - t - b) * (1 - v / top);
  c.font = '13px Georgia, "Times New Roman", serif'; c.fillStyle = '#262626'; c.strokeStyle = '#dcdcdc'; c.lineWidth = 1; c.textAlign = 'right'; c.textBaseline = 'middle';
  for (let v = 0; v <= top; v += top / 4) { c.beginPath(); c.moveTo(l, Y(v)); c.lineTo(W - s, Y(v)); c.stroke(); c.fillText(v.toFixed(0), l - 7, Y(v)); }
  c.textAlign = 'center'; c.textBaseline = 'top'; for (let v = Math.ceil(t0 / 10) * 10; v <= t1; v += 10) c.fillText(v, X(v), H - b + 7); c.fillText('plating time (min)', l + (W - l - s) / 2, H - 17);
  c.save(); c.translate(13, t + (H - t - b) / 2); c.rotate(-Math.PI / 2); c.fillText('thickness (µm)', 0, -6); c.restore();
  c.strokeStyle = '#262626'; c.strokeRect(l, t, W - l - s, H - t - b);
  c.strokeStyle = '#0072bd'; c.lineWidth = 2; c.beginPath(); ys.forEach((v, i) => c[i ? 'lineTo' : 'moveTo'](X(t0 + (t1 - t0) * i / 60), Y(v))); c.stroke();
  c.fillStyle = '#d95319'; c.beginPath(); c.arc(X(x[1]), Y(dense(pl.nets.thick, x)[0]), 5, 0, 7); c.fill();
}

// ---------------------------------------------------------------- start
const fail = (id, e) => { $(id).insertAdjacentHTML('beforeend', `<p class="wrong">This part could not be loaded (${e.message}). Please reload the page.</p>`); console.error(e); };
const ready = Promise.all([initExtrusion().catch(e => fail('try1', e)), initFabric().catch(e => fail('try2', e)), initPlating().catch(e => fail('try3', e))]);
window.__app = { dense, fabricNet, crops, resize, data: () => ({ ex, fb, pl }), ready };
