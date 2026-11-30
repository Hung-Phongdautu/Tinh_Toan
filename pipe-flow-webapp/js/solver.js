// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.

// Bộ giải thủy lực mạng lưới cấp nước (chạy trong trình duyệt và Node, không phụ thuộc DOM)
// Phương pháp gradient toàn cục (Todini & Pilati 1988) — cùng phương pháp EPANET dùng.
// Tổn thất Hazen-Williams (SI): h = 10.667 · L · Q^1.852 / (C^1.852 · D^4.871)
//
// Mô hình mạng (đơn vị nhập):
//   reservoirs: [{ id, head (m), pattern? }]
//   junctions:  [{ id, elev (m), demand (L/s), pattern? }]
//   pipes:      [{ id, from, to, length (m), diam (mm), C }]
//   patterns:   { [id]: [hệ số...] }, defaultPattern?: id
//   time:       { duration (s), hstep (s), pstep (s) }

const N_HW = 1.852;
const K_HW = 10.667;
const Q_MIN = 1e-6;          // m³/s — chặn dưới để đạo hàm không vô cùng khi Q ≈ 0

export function pipeResistance(p) {
  const D = p.diam / 1000;
  return K_HW * p.length / (Math.pow(p.C, N_HW) * Math.pow(D, 4.871));
}

export function validateNetwork(net) {
  const errs = [];
  const ids = new Set();
  const nodes = new Map();
  for (const r of net.reservoirs || []) {
    if (ids.has(r.id)) errs.push(`Trùng mã nút "${r.id}".`);
    ids.add(r.id); nodes.set(r.id, 'R');
    if (!Number.isFinite(r.head)) errs.push(`Nguồn ${r.id}: cột nước không hợp lệ.`);
  }
  for (const j of net.junctions || []) {
    if (ids.has(j.id)) errs.push(`Trùng mã nút "${j.id}".`);
    ids.add(j.id); nodes.set(j.id, 'J');
    if (!Number.isFinite(j.elev) || !Number.isFinite(j.demand)) errs.push(`Nút ${j.id}: cao độ hoặc nhu cầu không hợp lệ.`);
  }
  if (!(net.reservoirs || []).length) errs.push('Cần ít nhất một nguồn (bể chứa / cột nước cố định).');
  const pids = new Set();
  for (const p of net.pipes || []) {
    if (pids.has(p.id)) errs.push(`Trùng mã ống "${p.id}".`);
    pids.add(p.id);
    if (!nodes.has(p.from) || !nodes.has(p.to)) errs.push(`Ống ${p.id}: nút đầu/cuối không tồn tại.`);
    if (p.from === p.to) errs.push(`Ống ${p.id}: nút đầu trùng nút cuối.`);
    if (!(p.length > 0 && p.diam > 0 && p.C > 0)) errs.push(`Ống ${p.id}: L, D, C phải lớn hơn 0.`);
  }
  // mọi nút phải nối được tới một nguồn
  if (!errs.length) {
    const adj = new Map([...nodes.keys()].map(k => [k, []]));
    for (const p of net.pipes) { adj.get(p.from).push(p.to); adj.get(p.to).push(p.from); }
    const seen = new Set(), stack = (net.reservoirs).map(r => r.id);
    while (stack.length) { const n = stack.pop(); if (seen.has(n)) continue; seen.add(n); stack.push(...adj.get(n)); }
    const lone = net.junctions.filter(j => !seen.has(j.id)).map(j => j.id);
    if (lone.length) errs.push(`Nút không nối tới nguồn nào: ${lone.slice(0, 8).join(', ')}${lone.length > 8 ? '…' : ''}.`);
  }
  return errs;
}

function patternValue(net, patId, t) {
  const id = patId || net.defaultPattern;
  const pat = id ? net.patterns?.[id] : null;
  if (!pat || !pat.length) return 1;
  const step = net.time?.pstep || 3600;
  return pat[Math.floor(t / step) % pat.length];
}

// Giải hệ tuyến tính dày (khử Gauss, chọn trụ) — đủ nhanh cho mạng vài trăm nút
function solveDense(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let piv = c, best = Math.abs(A[c][c]);
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > best) { best = Math.abs(A[r][c]); piv = r; }
    if (best < 1e-14) throw new Error('Ma trận suy biến — kiểm tra lại liên kết mạng.');
    if (piv !== c) { [A[c], A[piv]] = [A[piv], A[c]]; [b[c], b[piv]] = [b[piv], b[c]]; }
    const inv = 1 / A[c][c];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] * inv;
      if (f === 0) continue;
      const Ar = A[r], Ac = A[c];
      for (let k = c; k < n; k++) Ar[k] -= f * Ac[k];
      b[r] -= f * b[c];
    }
  }
  const x = new Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = b[r];
    for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k];
    x[r] = s / A[r][r];
  }
  return x;
}

// Giải một trạng thái ổn định. Trả về { Q (m³/s theo ống), H (m theo nút), iterations, residual }
export function solveSteady(net, t = 0, opts = {}) {
  const maxIter = opts.maxIter || 200, tol = opts.tol || 1e-7;
  const J = net.junctions, P = net.pipes;
  const jIndex = new Map(J.map((j, i) => [j.id, i]));
  // cột nước nguồn: chỉ nhân hệ số khi nguồn có mẫu riêng (không dùng mẫu mặc định của nút)
  const fixed = new Map(net.reservoirs.map(r => [r.id, r.head * (r.pattern ? patternValue(net, r.pattern, t) : 1)]));
  const demand = J.map(j => j.demand / 1000 * patternValue(net, j.pattern, t));   // m³/s
  const r = P.map(pipeResistance);
  // khởi tạo: vận tốc 1 m/s
  let Q = opts.Q0 ? [...opts.Q0] : P.map(p => Math.PI * (p.diam / 1000) ** 2 / 4);
  let H = new Array(J.length).fill(0);
  let iterations = 0, residual = Infinity;
  for (let it = 0; it < maxIter; it++) {
    iterations = it + 1;
    const n = J.length;
    const A = Array.from({ length: n }, () => new Float64Array(n));
    const F = demand.map(d => -d);
    const pArr = new Array(P.length), yArr = new Array(P.length);
    P.forEach((p, i) => {
      const aq = Math.max(Math.abs(Q[i]), Q_MIN);
      const g = N_HW * r[i] * Math.pow(aq, N_HW - 1);
      const pi = 1 / g;
      const hq = r[i] * Math.pow(aq, N_HW - 1) * Q[i];
      pArr[i] = pi; yArr[i] = pi * hq;
      const a = jIndex.get(p.from), b = jIndex.get(p.to);
      const qy = Q[i] - yArr[i];
      if (a !== undefined) { A[a][a] += pi; F[a] -= qy; if (b !== undefined) A[a][b] -= pi; else F[a] += pi * fixed.get(p.to); }
      if (b !== undefined) { A[b][b] += pi; F[b] += qy; if (a !== undefined) A[b][a] -= pi; else F[b] += pi * fixed.get(p.from); }
    });
    H = n ? solveDense(A.map(row => Array.from(row)), F) : [];
    const head = id => (jIndex.has(id) ? H[jIndex.get(id)] : fixed.get(id));
    let sumD = 0, sumQ = 0;
    const Qn = P.map((p, i) => {
      const q = Q[i] - yArr[i] + pArr[i] * (head(p.from) - head(p.to));
      sumD += Math.abs(q - Q[i]); sumQ += Math.abs(q);
      return q;
    });
    Q = Qn;
    residual = sumD / Math.max(sumQ, 1e-12);
    if (residual < tol) break;
  }
  const Hall = new Map(net.reservoirs.map(r0 => [r0.id, fixed.get(r0.id)]));
  J.forEach((j, i) => Hall.set(j.id, H[i]));
  return { Q, H: Hall, iterations, residual, converged: residual < tol };
}

// Mô phỏng theo thời gian (extended period). Kết quả theo đơn vị hiển thị.
export function simulate(net, opts = {}) {
  const errs = validateNetwork(net);
  if (errs.length) return { ok: false, errors: errs };
  const dur = Math.max(0, net.time?.duration ?? 0), step = Math.max(60, net.time?.hstep || 3600);
  const steps = [];
  let Q0 = null;
  const t0 = performance.now ? performance.now() : Date.now();
  try {
    for (let t = 0; t <= dur + 1e-9; t += step) {
      const s = solveSteady(net, t, { ...opts, Q0 });
      Q0 = s.Q;
      const pipes = {};
      net.pipes.forEach((p, i) => {
        const A = Math.PI * (p.diam / 1000) ** 2 / 4;
        const q = s.Q[i];
        const hl = s.H.get(p.from) - s.H.get(p.to);
        pipes[p.id] = { q: q * 1000, v: Math.abs(q) / A, headloss: Math.abs(hl), unitHeadloss: Math.abs(hl) / p.length * 1000 };
      });
      const nodes = {};
      for (const j of net.junctions) {
        const H = s.H.get(j.id);
        nodes[j.id] = { head: H, pressure: H - j.elev, demand: j.demand * patternValue(net, j.pattern, t) };
      }
      for (const r of net.reservoirs) nodes[r.id] = { head: s.H.get(r.id), pressure: 0, demand: 0, reservoir: true };
      steps.push({ t, pipes, nodes, iterations: s.iterations, residual: s.residual, converged: s.converged });
      if (dur === 0) break;
    }
  } catch (e) {
    return { ok: false, errors: [e.message] };
  }
  const ms = (performance.now ? performance.now() : Date.now()) - t0;
  return { ok: true, steps, ms, unconverged: steps.filter(s => !s.converged).length };
}
