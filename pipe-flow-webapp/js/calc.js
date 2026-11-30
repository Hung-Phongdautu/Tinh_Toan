// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.

// Tab "Tính toán": nhập mạng lưới, gọi bộ giải, xem kết quả trên sơ đồ mặt bằng
import { simulate } from './solver.js';
import { parseInp, toInp } from './inp.js';
import { DEMO, LOOP, clone, DXF_SAMPLE, GEOJSON_SAMPLE } from './samples.js';
import { parseDXF, isDwg, guessDiameter, parseGeoJSON, projectIfGeographic, fetchGis, guessField, FIELD_HINTS, buildNetwork, allocateDemandByLength } from './importers.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d) => (Number.isFinite(v) ? v.toFixed(d) : '–');
const mmss = (t) => `${Math.floor(t / 3600)}:${String(Math.floor(t % 3600 / 60)).padStart(2, '0')}`;

const COLS = {
  reservoirs: [['id', 'Mã', 'text'], ['head', 'Cột nước H (m)', 'num']],
  junctions: [['id', 'Mã', 'text'], ['elev', 'Cao độ z (m)', 'num'], ['demand', 'Nhu cầu (L/s)', 'num']],
  pipes: [['id', 'Mã', 'text'], ['from', 'Từ nút', 'text'], ['to', 'Đến nút', 'text'], ['length', 'L (m)', 'num'], ['diam', 'D (mm)', 'num'], ['C', 'C (H-W)', 'num']],
};
const PREFIX = { reservoirs: 'R', junctions: 'J', pipes: 'P' };

// Thang màu vận tốc (m/s) cho sơ đồ
function velColor(v, lim) {
  if (!Number.isFinite(v)) return '#94a3b8';
  if (v < lim.vmin) return '#f59e0b';
  if (v > lim.vmax) return '#ef4444';
  const t = Math.min(1, (v - lim.vmin) / Math.max(0.01, lim.vmax - lim.vmin));
  const a = [56, 189, 248], b = [37, 99, 235];
  return `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(',')})`;
}

export function createCalc({ epanetTimeline, onOpenPipe, onApplyOverview, toast }) {
  let net = clone(DEMO);
  let netName = DEMO.name;
  let result = null;
  let stale = true;
  let stepIdx = 0;
  let selected = null;          // { kind: 'pipe'|'node', id }
  const lim = { pmin: 10, vmin: 0.3, vmax: 2.0 };

  // ------------------------- dữ liệu mạng -------------------------
  function loadNet(n, name, warnings = []) {
    net = n; netName = name;
    net.patterns = net.patterns || {};
    if (!net.defaultPattern) { net.defaultPattern = 'HS'; net.patterns.HS = net.patterns.HS || [1]; }
    result = null; stale = true; stepIdx = 0; selected = null;
    autoLayout();
    // điểm gấp khúc đọc từ .inp → đường vẽ đầy đủ
    const xy = new Map([...net.reservoirs, ...net.junctions].map(n => [n.id, [n.x, n.y]]));
    for (const p of net.pipes) if (!p.path && p.vertices?.length && xy.has(p.from) && xy.has(p.to)) p.path = [xy.get(p.from), ...p.vertices, xy.get(p.to)];
    renderTables(); renderTime(); renderInfo(warnings); renderResults(); draw();
  }

  function autoLayout() {
    const all = [...net.reservoirs, ...net.junctions];
    if (all.every(n => Number.isFinite(n.x) && Number.isFinite(n.y))) return;
    const adj = new Map(all.map(n => [n.id, []]));
    for (const p of net.pipes) { adj.get(p.from)?.push(p.to); adj.get(p.to)?.push(p.from); }
    const depth = new Map(), queue = net.reservoirs.map(r => r.id);
    queue.forEach(id => depth.set(id, 0));
    while (queue.length) { const id = queue.shift(); for (const nb of adj.get(id) || []) if (!depth.has(nb)) { depth.set(nb, depth.get(id) + 1); queue.push(nb); } }
    const rows = new Map();
    for (const n of all) {
      const d = depth.has(n.id) ? depth.get(n.id) : 0;
      const k = rows.get(d) || 0; rows.set(d, k + 1);
      n.x = d * 200; n.y = k * 140;
    }
  }

  function markStale() {
    stale = true;
    $('calc-run-state').className = 'chip warn';
    $('calc-run-state').textContent = result ? 'Dữ liệu đã đổi — chạy lại' : 'Chưa chạy';
  }

  function renderInfo(warnings = []) {
    $('calc-netname').textContent = netName;
    $('calc-netinfo').textContent = `${net.reservoirs.length} nguồn · ${net.junctions.length} nút · ${net.pipes.length} ống · ${Object.keys(net.patterns).length} mẫu hệ số`;
    const w = $('calc-warn');
    w.hidden = !warnings.length;
    w.innerHTML = warnings.map(x => `<li>${esc(x)}</li>`).join('');
  }

  function renderTables() {
    for (const kind of Object.keys(COLS)) {
      const cols = COLS[kind];
      const rows = net[kind];
      $(`calc-n-${kind}`).textContent = rows.length;
      $(`calc-t-${kind}`).innerHTML =
        `<thead><tr>${cols.map(c => `<th>${c[1]}</th>`).join('')}<th></th></tr></thead><tbody>` +
        rows.map((r, i) => `<tr>${cols.map(([k, , t]) =>
          `<td><input data-kind="${kind}" data-i="${i}" data-k="${k}" ${t === 'num' ? 'inputmode="decimal"' : ''} value="${esc(r[k] ?? '')}" aria-label="${esc(k)}"></td>`).join('')}
          <td class="acts">${kind === 'junctions' ? `<button class="mini" data-tores="${i}" title="Đặt nút này làm nguồn (bể chứa)">→ Nguồn</button>` : kind === 'reservoirs' ? `<button class="mini" data-tojun="${i}" title="Đổi nguồn thành nút tiêu thụ">→ Nút</button>` : ''}<button class="x" data-del="${kind}" data-i="${i}" aria-label="Xoá dòng">×</button></td></tr>`).join('') + '</tbody>';
    }
  }

  function renderTime() {
    $('calc-dur').value = net.time.duration / 60;
    $('calc-hstep').value = net.time.hstep / 60;
    $('calc-pstep').value = net.time.pstep / 60;
    $('calc-pattern').value = (net.patterns[net.defaultPattern] || [1]).join(', ');
    const n = Object.keys(net.patterns).length;
    $('calc-pattern-note').textContent = n > 1
      ? `Mẫu mặc định "${net.defaultPattern}". Tệp có ${n} mẫu; nút có mẫu riêng vẫn dùng mẫu của nút.`
      : `Mẫu mặc định "${net.defaultPattern}" áp cho mọi nút; mỗi hệ số kéo dài một bước mẫu.`;
    $('calc-pmin').value = lim.pmin; $('calc-vmin').value = lim.vmin; $('calc-vmax').value = lim.vmax;
  }

  // sửa ô trong bảng
  document.querySelector('#view-calc').addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.kind) {
      const { kind, i, k } = el.dataset;
      const col = COLS[kind].find(c => c[0] === k);
      const row = net[kind][Number(i)];
      if (col[2] === 'num') {
        const v = Number(String(el.value).replace(',', '.'));
        if (!Number.isFinite(v)) { el.value = row[k]; toast('Giá trị phải là số'); return; }
        row[k] = v;
      } else {
        const old = row[k], v = el.value.trim();
        row[k] = v;
        if (k === 'id' && kind !== 'pipes') for (const p of net.pipes) { if (p.from === old) p.from = v; if (p.to === old) p.to = v; }
        if (k === 'id' && kind !== 'pipes') renderTables();
      }
      renderInfo(); markStale(); draw();
    }
  });
  document.querySelector('#view-calc').addEventListener('click', (e) => {
    const tr = e.target.closest('[data-tores]'), tj = e.target.closest('[data-tojun]');
    if (tr) {
      const [j] = net.junctions.splice(Number(tr.dataset.tores), 1);
      const head = Number(String($('imp-head').value).replace(',', '.'));
      net.reservoirs.push({ id: j.id, head: Number.isFinite(head) && head > 0 ? head : j.elev + 40, x: j.x, y: j.y });
      renderTables(); renderInfo(); markStale(); draw(); $('calc-d-reservoirs').open = true;
      toast(`Đã đặt ${j.id} làm nguồn — sửa cột nước H trong bảng Nguồn`); return;
    }
    if (tj) {
      const [r] = net.reservoirs.splice(Number(tj.dataset.tojun), 1);
      net.junctions.push({ id: r.id, elev: 0, demand: 0, pattern: '', x: r.x, y: r.y });
      renderTables(); renderInfo(); markStale(); draw(); return;
    }
    const del = e.target.closest('[data-del]');
    if (del) { net[del.dataset.del].splice(Number(del.dataset.i), 1); renderTables(); renderInfo(); markStale(); draw(); return; }
    const add = e.target.closest('[data-add]');
    if (add) {
      const kind = add.dataset.add, rows = net[kind];
      let k = rows.length + 1;
      const ids = new Set([...net.reservoirs, ...net.junctions, ...net.pipes].map(r => r.id));
      while (ids.has(PREFIX[kind] + k)) k++;
      const id = PREFIX[kind] + k;
      const last = net.junctions[net.junctions.length - 1] || net.reservoirs[0];
      if (kind === 'reservoirs') rows.push({ id, head: 50, x: (last?.x ?? 0) - 150, y: (last?.y ?? 0) + 120 });
      if (kind === 'junctions') rows.push({ id, elev: last?.elev ?? 0, demand: 1, pattern: '', x: (last?.x ?? 0) + 150, y: last?.y ?? 0 });
      if (kind === 'pipes') rows.push({ id, from: net.junctions.at(-2)?.id || net.reservoirs[0]?.id || '', to: net.junctions.at(-1)?.id || '', length: 100, diam: 100, C: 120 });
      renderTables(); renderInfo(); markStale(); draw();
      $(`calc-d-${kind}`).open = true;
    }
  });

  function readTime() {
    const num = (id) => Number(String($(id).value).replace(',', '.'));
    const dur = num('calc-dur'), hs = num('calc-hstep'), ps = num('calc-pstep');
    if (!(dur >= 0 && hs > 0 && ps > 0)) throw new Error('Thời gian mô phỏng và bước thời gian phải là số dương.');
    if (dur / hs > 2000) throw new Error('Quá nhiều bước thời gian (tối đa 2000) — hãy tăng bước thủy lực.');
    const pat = $('calc-pattern').value.split(/[,;\s]+/).filter(Boolean).map(x => Number(x.replace(',', '.')));
    if (!pat.length || pat.some(x => !Number.isFinite(x) || x < 0)) throw new Error('Hệ số giờ phải là các số không âm, cách nhau bằng dấu phẩy.');
    net.time = { duration: dur * 60, hstep: hs * 60, pstep: ps * 60 };
    net.patterns[net.defaultPattern] = pat;
    lim.pmin = num('calc-pmin'); lim.vmin = num('calc-vmin'); lim.vmax = num('calc-vmax');
  }
  for (const id of ['calc-dur', 'calc-hstep', 'calc-pstep', 'calc-pattern']) $(id).addEventListener('change', markStale);
  for (const id of ['calc-pmin', 'calc-vmin', 'calc-vmax']) $(id).addEventListener('change', () => { try { readTime(); } catch {} renderResults(); draw(); });

  // ------------------------- chạy mô phỏng -------------------------
  function run() {
    try { readTime(); } catch (e) { showErrors([e.message]); return; }
    const res = simulate(net);
    if (!res.ok) { showErrors(res.errors); return; }
    result = res; stale = false;
    stepIdx = Math.min(stepIdx, res.steps.length - 1);
    $('calc-errors').hidden = true;
    const st = $('calc-run-state');
    if (res.unconverged) { st.className = 'chip bad'; st.textContent = `${res.unconverged} bước chưa hội tụ`; }
    else { st.className = 'chip ok'; st.textContent = `Hội tụ · ${res.steps.length} bước · ${res.ms.toFixed(0)} ms`; }
    renderResults(); draw();
    toast(`Đã chạy mô phỏng ${res.steps.length} bước thời gian`);
  }
  function showErrors(list) {
    const el = $('calc-errors');
    el.hidden = false;
    el.innerHTML = `<b>Chưa chạy được:</b><ul>${list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
    $('calc-run-state').className = 'chip bad'; $('calc-run-state').textContent = 'Lỗi dữ liệu';
  }
  $('calc-run').addEventListener('click', run);

  // ------------------------- kết quả -------------------------
  function renderResults() {
    const box = $('calc-results');
    box.hidden = !result;
    if (!result) return;
    const s = result.steps[stepIdx];
    const sl = $('calc-step');
    sl.max = result.steps.length - 1; sl.value = stepIdx;
    sl.disabled = result.steps.length < 2;
    $('calc-step-t').textContent = `${mmss(s.t)} giờ`;
    const nodes = net.junctions.map(j => ({ id: j.id, ...s.nodes[j.id] })).filter(n => Number.isFinite(n.pressure));
    const pipes = net.pipes.map(p => ({ id: p.id, p, ...s.pipes[p.id] })).filter(x => Number.isFinite(x.q));
    const pMin = nodes.reduce((a, b) => (b.pressure < a.pressure ? b : a), nodes[0] || { pressure: NaN });
    const vMax = pipes.reduce((a, b) => (b.v > a.v ? b : a), pipes[0] || { v: NaN });
    const lowP = nodes.filter(n => n.pressure < lim.pmin).length;
    const lowV = pipes.filter(x => x.v < lim.vmin).length, highV = pipes.filter(x => x.v > lim.vmax).length;
    $('calc-sum').innerHTML = `
      <div class="cell"><div class="k">Áp lực nhỏ nhất</div><span class="v num" style="color:${pMin.pressure < lim.pmin ? 'var(--bad)' : 'var(--fg)'}">${fmt(pMin.pressure, 1)}</span><span class="u">m · ${esc(pMin.id ?? '')}</span></div>
      <div class="cell"><div class="k">Vận tốc lớn nhất</div><span class="v num" style="color:${vMax.v > lim.vmax ? 'var(--bad)' : 'var(--fg)'}">${fmt(vMax.v, 2)}</span><span class="u">m/s · ${esc(vMax.id ?? '')}</span></div>
      <div class="cell"><div class="k">Tổng cấp từ nguồn</div><span class="v num">${fmt(nodes.reduce((a, n) => a + n.demand, 0), 1)}</span><span class="u">L/s</span></div>
      <div class="cell"><div class="k">Cảnh báo</div><span class="v num" style="color:${lowP + highV ? 'var(--bad)' : lowV ? 'var(--warn)' : 'var(--ok)'}">${lowP + lowV + highV}</span><span class="u">p &lt; ${lim.pmin} m: ${lowP} · v thấp: ${lowV} · v cao: ${highV}</span></div>`;
    const flagV = (v) => v < lim.vmin ? '<span class="chip warn">thấp</span>' : v > lim.vmax ? '<span class="chip bad">cao</span>' : '';
    $('calc-r-pipes').innerHTML = `<thead><tr><th>Ống</th><th>Q (L/s)</th><th>v (m/s)</th><th>i (m/km)</th><th></th></tr></thead><tbody>` +
      pipes.map(x => `<tr data-sel="pipe:${esc(x.id)}" class="${selected?.kind === 'pipe' && selected.id === x.id ? 'sel' : ''}">
        <td><b>${esc(x.id)}</b> <span class="dim">DN${x.p.diam}</span></td><td class="num">${fmt(x.q, 2)}</td>
        <td class="num">${fmt(x.v, 2)} ${flagV(x.v)}</td><td class="num">${fmt(x.unitHeadloss, 2)}</td>
        <td><button class="mini" data-open="${esc(x.id)}" title="Xem dòng chảy trong ống ${esc(x.id)}">Dòng chảy →</button></td></tr>`).join('') + '</tbody>';
    $('calc-r-nodes').innerHTML = `<thead><tr><th>Nút</th><th>H (m)</th><th>p (m)</th><th>q (L/s)</th></tr></thead><tbody>` +
      nodes.map(n => `<tr data-sel="node:${esc(n.id)}" class="${selected?.kind === 'node' && selected.id === n.id ? 'sel' : ''}">
        <td><b>${esc(n.id)}</b></td><td class="num">${fmt(n.head, 2)}</td>
        <td class="num">${fmt(n.pressure, 2)} ${n.pressure < 0 ? '<span class="chip bad">áp âm</span>' : n.pressure < lim.pmin ? '<span class="chip bad">thiếu áp</span>' : ''}</td>
        <td class="num">${fmt(n.demand, 2)}</td></tr>`).join('') + '</tbody>';
    // chọn ống cho tab Tổng quan
    const opts = net.pipes.map(p => `<option value="${esc(p.id)}">${esc(p.id)} · DN${p.diam}</option>`).join('');
    for (const [id, k] of [['calc-ov-main', 0], ['calc-ov-branch', 1]]) {
      const sel = $(id), keep = sel.value;
      sel.innerHTML = opts;
      sel.value = net.pipes.some(p => p.id === keep) ? keep : (net.pipes[k] || net.pipes[0])?.id || '';
    }
    $('calc-cmp-wrap').hidden = !isDemo();
  }
  $('calc-step').addEventListener('input', (e) => { stepIdx = Number(e.target.value); renderResults(); draw(); });
  $('calc-results').addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    if (open) {
      const p = net.pipes.find(x => x.id === open.dataset.open);
      const r = result.steps[stepIdx].pipes[p.id];
      onOpenPipe({ id: p.id, q: Math.abs(r.q), dn: p.diam, t: result.steps[stepIdx].t });
      return;
    }
    const row = e.target.closest('[data-sel]');
    if (row) { const [kind, id] = row.dataset.sel.split(':'); select(kind, id); }
  });

  function select(kind, id) {
    selected = selected && selected.kind === kind && selected.id === id ? null : { kind, id };
    renderResults(); draw();
  }

  function isDemo() {
    const sig = (n) => JSON.stringify([n.reservoirs.map(r => [r.id, r.head]), n.junctions.map(j => [j.id, j.elev, j.demand]),
      n.pipes.map(p => [p.id, p.from, p.to, p.length, p.diam, p.C]), n.patterns[n.defaultPattern], n.time]);
    return sig(net) === sig(DEMO);
  }

  // Đối chứng với kết quả EPANET nhúng sẵn (data.js)
  $('calc-cmp').addEventListener('click', () => {
    if (!result || stale) run();
    if (!result) return;
    let dq = 0, dv = 0, dp = 0, n = 0;
    for (const e of epanetTimeline()) {
      const s = result.steps.find(x => x.t === e.t);
      if (!s) continue;
      n++;
      dq = Math.max(dq, Math.abs(s.pipes.P1.q - e.main.q), Math.abs(s.pipes.P2.q - e.branch.q));
      dv = Math.max(dv, Math.abs(s.pipes.P1.v - e.main.v), Math.abs(s.pipes.P2.v - e.branch.v));
      dp = Math.max(dp, Math.abs(s.nodes.J1.pressure - e.main.p), Math.abs(s.nodes.J2.pressure - e.branch.p));
    }
    $('calc-cmp-out').hidden = false;
    $('calc-cmp-out').innerHTML = `Đối chiếu <b>${n}</b> bước thời gian với kết quả EPANET (WNTR):
      sai lệch lớn nhất <b class="num">ΔQ = ${dq.toFixed(3)} L/s</b>, <b class="num">Δv = ${dv.toFixed(3)} m/s</b>, <b class="num">Δp = ${dp.toFixed(3)} m</b>.
      <span class="dim">Số liệu EPANET được làm tròn 0,1 L/s · 0,01 m/s · 0,1 m nên sai lệch dưới mức làm tròn là khớp.</span>`;
  });

  // Đưa kết quả sang tab Tổng quan
  $('calc-ov-apply').addEventListener('click', () => {
    if (!result) return;
    const pm = net.pipes.find(p => p.id === $('calc-ov-main').value);
    const pb = net.pipes.find(p => p.id === $('calc-ov-branch').value) || pm;
    const rows = result.steps.map(s => ({
      t: s.t,
      main: { v: s.pipes[pm.id].v, q: Math.abs(s.pipes[pm.id].q), p: s.nodes[pm.to].pressure },
      branch: { v: s.pipes[pb.id].v, q: Math.abs(s.pipes[pb.id].q), p: s.nodes[pb.to].pressure },
    }));
    onApplyOverview({
      rows,
      main: { id: pm.id, dn: pm.diam, length: pm.length, node: pm.to },
      branch: { id: pb.id, dn: pb.diam, length: pb.length, node: pb.to },
      duration: Math.max(net.time.duration, net.time.hstep),
      source: netName,
    });
  });

  // Sao chép kết quả CSV (mọi bước thời gian)
  $('calc-csv').addEventListener('click', async () => {
    if (!result) return;
    const L = ['thoi_diem_s,loai,ma,Q_Ls,v_ms,i_mkm,H_m,p_m'];
    for (const s of result.steps) {
      for (const p of net.pipes) { const r = s.pipes[p.id]; L.push(`${s.t},ong,${p.id},${r.q.toFixed(3)},${r.v.toFixed(3)},${r.unitHeadloss.toFixed(3)},,`); }
      for (const j of net.junctions) { const r = s.nodes[j.id]; L.push(`${s.t},nut,${j.id},,,,${r.head.toFixed(3)},${r.pressure.toFixed(3)}`); }
    }
    await copyText(L.join('\n'), 'Đã sao chép kết quả CSV — dán vào Excel');
  });

  async function copyText(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg); }
    catch {
      const ta = $('calc-copy-fallback');
      ta.hidden = false; ta.value = text; ta.focus(); ta.select();
      toast('Trình duyệt chặn sao chép — văn bản đã được chọn sẵn, nhấn Ctrl+C');
    }
  }

  // ------------------------- nạp / xuất -------------------------
  $('calc-sample-demo').addEventListener('click', () => { loadNet(clone(DEMO), DEMO.name); toast('Đã nạp tuyến demo'); });
  $('calc-sample-loop').addEventListener('click', () => { loadNet(clone(LOOP), LOOP.name); toast('Đã nạp mạng vòng mẫu'); });
  $('calc-file').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const { net: n, warnings, units } = parseInp(await f.text());
      if (!n.pipes.length) throw new Error('Tệp không có ống nào.');
      loadNet(n, f.name, [`Đơn vị gốc: ${units} (đã đổi sang L/s).`, ...warnings]);
      toast(`Đã nạp ${f.name}`);
    } catch (err) {
      showErrors([err.message]);
    }
    e.target.value = '';
  });
  $('calc-export').addEventListener('click', async () => {
    try { readTime(); } catch {}
    const text = toInp(net, netName);
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      a.download = (netName.replace(/\.inp$/i, '').replace(/[^\w\-]+/g, '_') || 'mang_luoi') + '.inp';
      document.body.appendChild(a); a.click(); a.remove();
    } catch {}
    await copyText(text, 'Đã tải xuống và sao chép nội dung .inp');
  });


  // ------------------------- 4 cách nhập dữ liệu -------------------------
  let method = 'inp';
  function setMethod(m) {
    method = m;
    document.querySelectorAll('.methods [data-m]').forEach(b => { b.classList.toggle('on', b.dataset.m === m); b.setAttribute('aria-selected', String(b.dataset.m === m)); });
    for (const k of ['gis', 'cad', 'inp', 'manual']) $('m-' + k).hidden = k !== m;
    $('conv-opts').hidden = !(m === 'gis' && gisData) && !(m === 'cad' && cadData);
  }
  document.querySelectorAll('.methods [data-m]').forEach(b => b.addEventListener('click', () => setMethod(b.dataset.m)));
  const numIn = (id, d) => { const v = Number(String($(id).value).replace(',', '.')); return Number.isFinite(v) && String($(id).value).trim() !== '' ? v : d; };

  // ---- GIS ----
  let gisData = null, gisName = '';
  function fillSelect(id, fields, hint) {
    const sel = $(id);
    sel.innerHTML = '<option value="">(không dùng)</option>' + fields.map(f => `<option>${esc(f)}</option>`).join('');
    sel.value = guessField(fields, hint);
  }
  function loadGis(obj, name) {
    const d = parseGeoJSON(obj);
    if (!d.polylines.length) throw new Error('Dữ liệu GIS không có đối tượng dạng đường (LineString) để làm tuyến ống.');
    const proj = projectIfGeographic(d);
    gisData = d; gisName = name;
    fillSelect('gis-f-diam', d.fields, FIELD_HINTS.diam);
    fillSelect('gis-f-c', d.fields, FIELD_HINTS.C);
    fillSelect('gis-f-id', d.fields, FIELD_HINTS.id);
    fillSelect('gis-f-kind', d.pointFields, FIELD_HINTS.kind);
    fillSelect('gis-f-elev', d.pointFields, FIELD_HINTS.elev);
    fillSelect('gis-f-demand', d.pointFields, FIELD_HINTS.demand);
    $('gis-map').hidden = false;
    $('gis-info').textContent = `${name}: ${d.polylines.length} đường, ${d.points.length} điểm${proj.geographic ? ' · toạ độ kinh/vĩ độ đã đổi sang mét' : ' · toạ độ phẳng (m)'}.`;
    $('imp-tol').value = 0.5;
    setMethod('gis');
  }
  $('gis-sample').addEventListener('click', () => { loadGis(JSON.parse(JSON.stringify(GEOJSON_SAMPLE)), 'GIS mẫu'); toast('Đã nạp dữ liệu GIS mẫu'); });
  $('gis-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { loadGis(JSON.parse(await f.text()), f.name); toast(`Đã đọc ${f.name}`); } catch (err) { showErrors([err.message || 'Tệp không phải GeoJSON hợp lệ.']); }
    e.target.value = '';
  });
  $('gis-fetch').addEventListener('click', async () => {
    const url = $('gis-url').value.trim();
    if (!/^https?:\/\//i.test(url)) { showErrors(['Nhập địa chỉ API bắt đầu bằng https://']); return; }
    $('gis-fetch').disabled = true; $('gis-fetch').textContent = 'Đang gọi…';
    try { loadGis(await fetchGis(url), url.replace(/^https?:\/\//, '').split('/')[0]); toast('Đã nhận dữ liệu từ API GIS'); }
    catch (err) { showErrors([`Không lấy được dữ liệu: ${err.message}. Nếu máy chủ chặn truy cập chéo (CORS) hoặc trang đang chạy trong khung xem trước, hãy tải GeoJSON về rồi dùng "Chọn tệp GeoJSON".`]); }
    finally { $('gis-fetch').disabled = false; $('gis-fetch').textContent = 'Gọi API'; }
  });
  function gisInput() {
    const fd = $('gis-f-diam').value, fc = $('gis-f-c').value, fi = $('gis-f-id').value;
    const fk = $('gis-f-kind').value, fe = $('gis-f-elev').value, fq = $('gis-f-demand').value;
    const toNum = v => { const x = Number(String(v ?? '').replace(',', '.').replace(/[^\d.\-]/g, '')); return Number.isFinite(x) && String(v ?? '').trim() !== '' ? x : NaN; };
    const lines = gisData.polylines.map(l => {
      let d = toNum(l.props[fd]);
      if (Number.isFinite(d) && d < 5) d *= 1000;            // đường kính ghi theo mét
      if (!Number.isFinite(d)) d = guessDiameter(l.props[fd]) || NaN;
      return { pts: l.pts, diam: Number.isFinite(d) ? d : null, C: toNum(l.props[fc]) || null, id: fi ? l.props[fi] : '' };
    });
    const headField = guessField(gisData.pointFields, FIELD_HINTS.head);
    const points = gisData.points.map(p => ({
      x: p.x, y: p.y, z: p.z,
      source: fk ? /ngu[oồ]n|source|reservoir|b[eể]|tank/i.test(String(p.props[fk] ?? '')) : false,
      head: headField ? toNum(p.props[headField]) : NaN,
      elev: fe ? toNum(p.props[fe]) : NaN,
      demand: fq ? toNum(p.props[fq]) : NaN,
    }));
    return { lines, points, name: gisName };
  }

  // ---- CAD (DXF) ----
  let cadData = null, cadName = '';
  const PIPE_LAYER_RE = /ONG|ỐNG|PIPE|CAP_?NUOC|CẤP|HDPE|PVC|GANG|THEP|THÉP|TUYEN|TUYẾN|DN\d|D\d{2,3}/i;
  const SRC_LAYER_RE = /NGUON|NGUỒN|BE_?CHUA|BỂ|RESERVOIR|SOURCE|TANK|TRAM_?BOM|NHA_?MAY/i;
  function loadCad(text, name) {
    const d = parseDXF(text);
    if (!d.polylines.length) throw new Error('Bản vẽ không có đường (LINE / POLYLINE / ARC) nào.');
    cadData = d; cadName = name;
    const lineLayers = d.layers.filter(l => l.lines);
    const anyPipe = lineLayers.some(l => PIPE_LAYER_RE.test(l.name) || guessDiameter(l.name));
    $('cad-layers').innerHTML = `<thead><tr><th>Dùng</th><th>Lớp (layer)</th><th>Đường</th><th>D (mm)</th><th>C</th><th>Nguồn</th></tr></thead><tbody>` +
      d.layers.map((l, i) => {
        const use = l.lines && (!anyPipe || PIPE_LAYER_RE.test(l.name) || !!guessDiameter(l.name));
        return `<tr><td>${l.lines ? `<input type="checkbox" data-cl="${i}" data-k="use" ${use ? 'checked' : ''} aria-label="Dùng lớp ${esc(l.name)} làm ống">` : ''}</td>
          <td><b>${esc(l.name)}</b>${l.points ? ` <span class="dim">${l.points} điểm</span>` : ''}</td><td class="num">${l.lines || ''}</td>
          <td>${l.lines ? `<input data-cl="${i}" data-k="d" inputmode="decimal" value="${guessDiameter(l.name) || ''}" placeholder="mặc định">` : ''}</td>
          <td>${l.lines ? `<input data-cl="${i}" data-k="c" inputmode="decimal" value="" placeholder="mặc định">` : ''}</td>
          <td>${l.points ? `<input type="checkbox" data-cl="${i}" data-k="src" ${SRC_LAYER_RE.test(l.name) ? 'checked' : ''} aria-label="Điểm trên lớp ${esc(l.name)} là nguồn">` : ''}</td></tr>`;
      }).join('') + '</tbody>';
    $('cad-unit').value = String(d.unitScale && [1, 0.001, 0.01].includes(d.unitScale) ? d.unitScale : 1);
    $('cad-info').textContent = `${name}: ${d.polylines.length} đường, ${d.points.length} điểm, ${d.layers.length} lớp${d.insunits ? '' : ' · bản vẽ không ghi đơn vị, hãy chọn'}`;
    $('cad-map').hidden = false;
    $('imp-tol').value = 0.05;
    setMethod('cad');
  }
  $('cad-sample').addEventListener('click', () => { loadCad(DXF_SAMPLE, 'Bản vẽ mẫu.dxf'); toast('Đã nạp bản vẽ DXF mẫu'); });
  $('cad-file').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      if (isDwg(buf)) throw new Error('Đây là tệp DWG (định dạng đóng của Autodesk, trình duyệt không đọc được). Trong AutoCAD / ZWCAD chọn Save As → DXF rồi nạp tệp DXF.');
      loadCad(new TextDecoder('utf-8').decode(buf), f.name);
      toast(`Đã đọc bản vẽ ${f.name}`);
    } catch (err) { showErrors([err.message]); }
    e.target.value = '';
  });
  function cadInput() {
    const unit = Number($('cad-unit').value) || 1;
    const cfg = cadData.layers.map(() => ({}));
    document.querySelectorAll('#cad-layers [data-cl]').forEach(el => {
      const c = cfg[Number(el.dataset.cl)];
      if (el.type === 'checkbox') c[el.dataset.k] = el.checked;
      else { const v = Number(String(el.value).replace(',', '.')); c[el.dataset.k] = Number.isFinite(v) && el.value.trim() ? v : null; }
    });
    const byName = new Map(cadData.layers.map((l, i) => [l.name, cfg[i]]));
    const sc = (p) => [p[0] * unit, p[1] * unit, Number.isFinite(p[2]) ? p[2] * unit : NaN];
    const lines = cadData.polylines.filter(l => byName.get(l.layer)?.use)
      .map(l => ({ pts: l.pts.map(sc), diam: byName.get(l.layer).d || null, C: byName.get(l.layer).c || null }));
    if (!lines.length) throw new Error('Chưa chọn lớp nào làm ống — đánh dấu cột "Dùng" trong bảng lớp.');
    const points = cadData.points.filter(p => byName.get(p.layer)?.src).map(p => ({ x: p.x * unit, y: p.y * unit, source: true, head: NaN }));
    return { lines, points, name: cadName };
  }

  // ---- chuyển đổi ----
  $('conv-run').addEventListener('click', () => {
    try {
      const inp = method === 'gis' ? gisInput() : cadInput();
      const r = buildNetwork(inp.lines, inp.points, {
        tol: numIn('imp-tol', 0.05), splitCrossings: $('imp-cross').checked,
        defaultDiam: numIn('imp-d', 110), defaultC: numIn('imp-c', 140),
        defaultHead: numIn('imp-head', 45), sourceRadius: numIn('imp-snap', 5),
      });
      const q = numIn('imp-q', NaN);
      if (Number.isFinite(q) && q > 0) allocateDemandByLength(r.net, q);
      const st = r.stats;
      loadNet(r.net, `${inp.name} → EPANET`, r.warnings);
      $('conv-out').hidden = false;
      $('conv-out').innerHTML = `Đã chuyển <b>${st.linesIn}</b> đường thành <b>${st.pipes}</b> ống, <b>${st.nodes}</b> nút, tổng dài <b class="num">${Math.round(st.length).toLocaleString('vi-VN')} m</b>.
        Nút tại chỗ nối: gộp đầu mút <b>${st.merged}</b>, chữ T <b>${st.tees}</b>, điểm cắt trên mặt bằng <b>${st.crossings}</b>${st.crossingsSkipped ? ` (bỏ qua ${st.crossingsSkipped})` : ''}; nút cụt ${st.deadEnds}; nguồn ${st.sources}; ${st.components} cụm liên thông.
        <span class="dim">Kiểm tra bảng bên dưới, đặt nguồn và nhu cầu nếu còn thiếu, rồi Chạy mô phỏng hoặc Xuất .inp.</span>`;
      $('calc-errors').hidden = true;
      toast(`Đã chuyển đổi: ${st.pipes} ống, ${st.nodes} nút`);
    } catch (err) { showErrors([err.message]); }
  });

  // ---- thủ công ----
  $('man-new').addEventListener('click', () => {
    loadNet({ reservoirs: [{ id: 'R1', head: 50, x: 0, y: 0 }], junctions: [], pipes: [], patterns: { HS: [1] }, defaultPattern: 'HS', time: { duration: 0, hstep: 3600, pstep: 3600 } }, 'Mạng nhập thủ công');
    $('calc-d-junctions').open = true;
    toast('Đã tạo mạng trống — thêm nút và ống trong bảng');
  });

  // ---- phân bổ nhu cầu theo chiều dài ----
  $('alloc-run').addEventListener('click', () => {
    const q = numIn('alloc-q', NaN);
    if (!(q > 0)) { toast('Nhập tổng nhu cầu (L/s) lớn hơn 0'); return; }
    const per = allocateDemandByLength(net, q);
    renderTables(); markStale(); draw();
    toast(`Đã phân bổ ${q} L/s — ${(per * 1000).toFixed(3)} L/s trên 1 km ống`);
  });

  // ------------------------- sơ đồ mặt bằng (SVG) -------------------------
  const svg = $('plan-svg');
  function draw() {
    const all = [...net.reservoirs.map(r => ({ ...r, R: true })), ...net.junctions];
    const pos = new Map(all.map(n => [n.id, n]));
    if (!all.length) { svg.innerHTML = ''; return; }
    const vx = net.pipes.flatMap(p => (p.path || []).slice(1, -1));
    const xs = [...all.map(n => n.x), ...vx.map(v => v[0])], ys = [...all.map(n => n.y), ...vx.map(v => v[1])];
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const pad = span * 0.12;
    // trục y của toạ độ công trình hướng lên; SVG hướng xuống
    const vb = [minX - pad, -(maxY + pad), maxX - minX + 2 * pad, maxY - minY + 2 * pad];
    svg.setAttribute('viewBox', vb.join(' '));
    // đơn vị vẽ ~ 1% bề rộng mạng; màn hình điện thoại phóng to chữ và nút cho dễ đọc
    const u = span / 100 * (window.innerWidth < 760 ? 1.5 : 1);
    const s = result && !stale ? result.steps[stepIdx] : (result ? result.steps[stepIdx] : null);
    const dMin = Math.min(...net.pipes.map(p => p.diam), 100), dMax = Math.max(...net.pipes.map(p => p.diam), 100);
    // mũi tên chiều dòng chảy: kích thước theo đơn vị bản vẽ, không phóng theo bề dày ống
    let out = `<defs><marker id="flow" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="${3 * u}" markerHeight="${3 * u}" orient="auto"><path d="M0,1.5 L9,5 L0,8.5 z" fill="#f8fafc" stroke="#0a0f1a" stroke-width="1"/></marker></defs>`;
    for (const p of net.pipes) {
      const a = pos.get(p.from), b = pos.get(p.to);
      if (!a || !b) continue;
      const r = s?.pipes[p.id];
      const w = 0.5 + 1.3 * (p.diam - dMin) / Math.max(1, dMax - dMin);
      const col = r ? velColor(r.v, lim) : '#64748b';
      // hình tuyến: đầu mút theo toạ độ nút hiện tại, giữa là các điểm gấp khúc
      let pts = [[a.x, -a.y], ...(p.path || []).slice(1, -1).map(([x, y]) => [x, -y]), [b.x, -b.y]];
      if (r && r.q < 0) pts = pts.reverse();                        // mũi tên theo chiều dòng chảy thực
      const mi = Math.floor((pts.length - 1) / 2);                  // đoạn giữa để đặt nhãn và mũi tên
      let [x1, y1] = pts[mi], [x2, y2] = pts[mi + 1];
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
      const ptsStr = pts.map(q => q.join(',')).join(' ');
      // pháp tuyến hướng lên để đặt nhãn ống lệch khỏi đường ống
      const len = Math.hypot(x2 - x1, y2 - y1) || 1;
      let nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
      if (ny > 0) { nx = -nx; ny = -ny; }
      const isSel = selected?.kind === 'pipe' && selected.id === p.id;
      out += `<g class="pp" data-sel="pipe:${esc(p.id)}"><title>${esc(p.id)} · DN${p.diam} · L=${p.length} m${r ? ` · Q=${fmt(r.q, 2)} L/s · v=${fmt(r.v, 2)} m/s` : ''}</title>
        <polyline points="${ptsStr}" fill="none" stroke="transparent" stroke-width="${4 * u}"/>
        ${isSel ? `<polyline points="${ptsStr}" fill="none" stroke="#fde68a" stroke-width="${(w + 1.2) * u}" stroke-linecap="round" stroke-linejoin="round" opacity=".55"/>` : ''}
        <polyline points="${ptsStr}" fill="none" stroke="${col}" stroke-width="${w * u}" stroke-linecap="round" stroke-linejoin="round"/>
        ${r ? `<polyline points="${x1},${y1} ${mx},${my} ${x2},${y2}" fill="none" stroke="none" marker-mid="url(#flow)"/>` : ''}
        <text x="${mx + nx * 2.4 * u}" y="${my + ny * 2.4 * u + 0.7 * u}" font-size="${1.9 * u}" text-anchor="middle" class="lbl">${esc(p.id)}${r ? ` · ${fmt(r.v, 2)} m/s` : ` · DN${p.diam}`}</text></g>`;
    }
    for (const n of all) {
      const r = s?.nodes[n.id];
      const isSel = selected?.kind === 'node' && selected.id === n.id;
      const bad = r && !n.R && r.pressure < lim.pmin;
      const size = 1.6 * u;
      const shape = n.R
        ? `<rect x="${n.x - size * 1.3}" y="${-n.y - size * 1.3}" width="${size * 2.6}" height="${size * 2.6}" rx="${size * 0.4}" fill="#0ea5e9" stroke="#e0f2fe" stroke-width="${0.35 * u}"/>`
        : `<circle cx="${n.x}" cy="${-n.y}" r="${size}" fill="${bad ? '#ef4444' : '#0f172a'}" stroke="${isSel ? '#fde68a' : '#e2e8f0'}" stroke-width="${(isSel ? 0.6 : 0.35) * u}"/>`;
      const label = n.R ? `${n.id} · H=${fmt(r?.head ?? n.head, 1)} m` : `${n.id}${r ? ` · p=${fmt(r.pressure, 1)} m` : ''}`;
      out += `<g class="pp" data-sel="node:${esc(n.id)}"><title>${esc(label)}</title>${shape}
        <text x="${n.x}" y="${-n.y + 4.4 * u}" font-size="${2.1 * u}" text-anchor="middle" class="lbl ${bad ? 'bad' : ''}">${esc(label)}</text></g>`;
    }
    svg.innerHTML = out;
    $('plan-cap').textContent = s ? `Kết quả lúc ${mmss(s.t)} giờ${stale ? ' (dữ liệu đã đổi, chưa chạy lại)' : ''}` : 'Chưa chạy mô phỏng — màu ống hiển thị khi có kết quả';
  }
  svg.addEventListener('click', (e) => {
    const g = e.target.closest('[data-sel]');
    if (g) { const [kind, id] = g.dataset.sel.split(':'); select(kind, id); }
  });

  loadNet(clone(DEMO), DEMO.name);
  return { draw, run, get net() { return net; } };
}
