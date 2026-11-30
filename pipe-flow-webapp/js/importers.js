// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.
//
// Chuyển bản vẽ (CAD DXF, GIS GeoJSON / ArcGIS REST) thành mạng EPANET.
// Không phụ thuộc DOM — chạy được trong trình duyệt và Node.

// =====================================================================
// 1) ĐỌC DXF (AutoCAD / ZWCAD — Save As DXF)
// =====================================================================
const INSUNITS_M = { 1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 7: 1000, 14: 0.1 };

export function isDwg(bytes) {
  const head = String.fromCharCode(...bytes.slice(0, 6));
  return /^AC10\d\d$/.test(head);
}

export function parseDXF(text) {
  const lines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([parseInt(lines[i].trim(), 10), lines[i + 1].trim()]);
  if (!pairs.length || !pairs.some(p => p[0] === 0 && p[1] === 'SECTION')) throw new Error('Tệp không phải DXF hợp lệ (thiếu SECTION).');

  let insunits = 0;
  for (let i = 0; i < pairs.length - 2; i++) {
    if (pairs[i][0] === 9 && pairs[i][1] === '$INSUNITS') { insunits = parseInt(pairs[i + 1][1], 10); break; }
  }
  // tìm phần ENTITIES
  let start = -1, end = pairs.length;
  for (let i = 0; i < pairs.length - 1; i++) {
    if (pairs[i][0] === 0 && pairs[i][1] === 'SECTION' && pairs[i + 1][0] === 2 && pairs[i + 1][1] === 'ENTITIES') start = i + 2;
    else if (start >= 0 && pairs[i][0] === 0 && pairs[i][1] === 'ENDSEC') { end = i; break; }
  }
  if (start < 0) throw new Error('DXF không có phần ENTITIES.');

  // tách thực thể
  const ents = [];
  let cur = null;
  for (let i = start; i < end; i++) {
    const [c, v] = pairs[i];
    if (c === 0) { cur = { type: v, g: [] }; ents.push(cur); }
    else if (cur) cur.g.push([c, v]);
  }
  const get = (e, code, d = 0) => { const p = e.g.find(x => x[0] === code); return p ? p[1] : d; };
  const num = (e, code, d = 0) => { const p = e.g.find(x => x[0] === code); return p ? parseFloat(p[1]) : d; };

  const polylines = [], points = [], texts = [];
  const layers = new Map();
  const addLayer = (l, kind) => { const k = layers.get(l) || { lines: 0, points: 0 }; k[kind]++; layers.set(l, k); };
  for (let i = 0; i < ents.length; i++) {
    const e = ents[i], layer = get(e, 8, '0');
    if (e.type === 'LINE') {
      polylines.push({ layer, pts: [[num(e, 10), num(e, 20), num(e, 30, NaN)], [num(e, 11), num(e, 21), num(e, 31, NaN)]] });
      addLayer(layer, 'lines');
    } else if (e.type === 'LWPOLYLINE') {
      const pts = [], elev = num(e, 38, NaN);
      let x = null;
      for (const [c, v] of e.g) {
        if (c === 10) x = parseFloat(v);
        else if (c === 20 && x !== null) { pts.push([x, parseFloat(v), elev]); x = null; }
      }
      if (parseInt(get(e, 70, '0'), 10) & 1) pts.push(pts[0]);
      polylines.push({ layer, pts }); addLayer(layer, 'lines');
    } else if (e.type === 'POLYLINE') {
      const pts = [];
      const closed = parseInt(get(e, 70, '0'), 10) & 1;
      let j = i + 1;
      for (; j < ents.length && ents[j].type === 'VERTEX'; j++) pts.push([num(ents[j], 10), num(ents[j], 20), num(ents[j], 30, NaN)]);
      if (closed && pts.length) pts.push(pts[0]);
      i = j;   // bỏ qua SEQEND
      polylines.push({ layer, pts }); addLayer(layer, 'lines');
    } else if (e.type === 'ARC') {
      const cx = num(e, 10), cy = num(e, 20), r = num(e, 40);
      let a0 = num(e, 50) * Math.PI / 180, a1 = num(e, 51) * Math.PI / 180;
      if (a1 <= a0) a1 += 2 * Math.PI;
      const n = Math.max(4, Math.ceil((a1 - a0) / (Math.PI / 18)));
      const pts = [];
      for (let k = 0; k <= n; k++) { const a = a0 + (a1 - a0) * k / n; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), NaN]); }
      polylines.push({ layer, pts }); addLayer(layer, 'lines');
    } else if (e.type === 'POINT' || e.type === 'INSERT') {
      points.push({ layer, x: num(e, 10), y: num(e, 20), z: num(e, 30, NaN), name: e.type === 'INSERT' ? get(e, 2, '') : '' });
      addLayer(layer, 'points');
    } else if (e.type === 'TEXT' || e.type === 'MTEXT') {
      texts.push({ layer, x: num(e, 10), y: num(e, 20), text: String(get(e, 1, '')).replace(/\\[A-Za-z][^;]*;|[{}]/g, '') });
    }
  }
  return {
    polylines, points, texts,
    layers: [...layers.entries()].map(([name, k]) => ({ name, ...k })).sort((a, b) => b.lines - a.lines),
    insunits, unitScale: INSUNITS_M[insunits] || null,
  };
}

// Đoán đường kính (mm) từ tên lớp hoặc nhãn: D200, DN150, Ø110, PHI90…
export function guessDiameter(s) {
  const m = String(s || '').match(/(?:^|[^A-Za-z])(?:DN|D|Ø|PHI|OD)\s*[-_]?\s*(\d{2,4})(?!\d)/i);
  return m ? Number(m[1]) : null;
}
const SOURCE_RE = /NGUON|NGUỒN|BE_?CHUA|BỂ|RESERVOIR|SOURCE|TANK|TRAM_?BOM|NHA_?MAY/i;

// =====================================================================
// 2) ĐỌC GIS: GeoJSON, ArcGIS JSON, gọi API
// =====================================================================
export function parseGeoJSON(obj) {
  const polylines = [], points = [];
  const feats = obj.type === 'FeatureCollection' ? obj.features : obj.type === 'Feature' ? [obj] : obj.features || [];
  if (!Array.isArray(feats)) throw new Error('Dữ liệu GIS không có danh sách features.');
  for (const f of feats) {
    const g = f.geometry || {}, props = f.properties || f.attributes || {};
    // ArcGIS JSON (f=json): geometry.paths / geometry.x,y
    if (g.paths) { for (const p of g.paths) polylines.push({ props, pts: p.map(c => [c[0], c[1], c[2] ?? NaN]) }); continue; }
    if (Number.isFinite(g.x) && Number.isFinite(g.y)) { points.push({ props, x: g.x, y: g.y, z: g.z ?? NaN }); continue; }
    const add = (coords) => polylines.push({ props, pts: coords.map(c => [c[0], c[1], c[2] ?? NaN]) });
    if (g.type === 'LineString') add(g.coordinates);
    else if (g.type === 'MultiLineString') g.coordinates.forEach(add);
    else if (g.type === 'Point') points.push({ props, x: g.coordinates[0], y: g.coordinates[1], z: g.coordinates[2] ?? NaN });
    else if (g.type === 'MultiPoint') g.coordinates.forEach(c => points.push({ props, x: c[0], y: c[1], z: c[2] ?? NaN }));
  }
  const fields = new Set();
  for (const p of polylines.slice(0, 200)) Object.keys(p.props).forEach(k => fields.add(k));
  const pfields = new Set();
  for (const p of points.slice(0, 200)) Object.keys(p.props).forEach(k => pfields.add(k));
  return { polylines, points, fields: [...fields], pointFields: [...pfields] };
}

// Toạ độ kinh/vĩ độ → mét (phép chiếu cục bộ quanh tâm vùng, sai số rất nhỏ ở quy mô đô thị)
export function projectIfGeographic(data) {
  const all = [...data.polylines.flatMap(l => l.pts), ...data.points.map(p => [p.x, p.y])];
  if (!all.length) return { geographic: false };
  const geo = all.every(([x, y]) => Math.abs(x) <= 180 && Math.abs(y) <= 90);
  if (!geo) return { geographic: false };
  const lat0 = all.reduce((s, p) => s + p[1], 0) / all.length * Math.PI / 180;
  const lon0 = all.reduce((s, p) => s + p[0], 0) / all.length;
  const R = 6371008.8, kx = R * Math.cos(lat0) * Math.PI / 180, ky = R * Math.PI / 180;
  const latm = lat0 * 180 / Math.PI;
  const f = (x, y) => [(x - lon0) * kx, (y - latm) * ky];
  for (const l of data.polylines) l.pts = l.pts.map(([x, y, z]) => [...f(x, y), z]);
  for (const p of data.points) [p.x, p.y] = f(p.x, p.y);
  return { geographic: true };
}

// URL API GIS → URL lấy GeoJSON
export function normalizeGisUrl(url) {
  const u = url.trim();
  if (/\/(FeatureServer|MapServer)\/\d+\/?$/i.test(u)) return u.replace(/\/?$/, '') + '/query?where=1%3D1&outFields=*&outSR=4326&f=geojson';
  if (/service=WFS/i.test(u) && !/outputFormat=/i.test(u)) return u + (u.includes('?') ? '&' : '?') + 'outputFormat=application/json';
  return u;
}

export async function fetchGis(url) {
  const res = await fetch(normalizeGisUrl(url));
  if (!res.ok) throw new Error(`Máy chủ GIS trả lỗi ${res.status}.`);
  const obj = await res.json();
  if (obj.error) throw new Error(`Máy chủ GIS báo lỗi: ${obj.error.message || JSON.stringify(obj.error)}`);
  return obj;
}

// Tìm trường thuộc tính theo tên gợi ý
export function guessField(fields, re) { return fields.find(f => re.test(f)) || ''; }
export const FIELD_HINTS = {
  diam: /^(dn|d|diam|diameter|duong_?kinh|dk|d_?mm|size|kich_?thuoc)$/i,
  C: /^(c|c_?hw|hw|roughness|he_?so_?c|do_?nham)$/i,
  id: /^(id|ma|ma_?ong|pipe_?id|name|ten|objectid|fid)$/i,
  elev: /^(z|elev|elevation|cao_?do|cote)$/i,
  demand: /^(demand|q|nhu_?cau|luu_?luong|q_?ls)$/i,
  head: /^(head|cot_?nuoc|h)$/i,
  kind: /^(type|loai|kind|class|phan_?loai)$/i,
};

// =====================================================================
// 3) DỰNG MẠNG TỪ CÁC ĐƯỜNG: nút tại đầu mút trùng nhau, chữ T, và (tuỳ chọn) điểm cắt
// =====================================================================
// lines:  [{ pts: [[x,y,z]…], diam, C, id }] — toạ độ đã ra mét
// points: [{ x, y, z, source, head, elev, demand, id }]
// opts:   { tol (m), splitCrossings, defaultDiam, defaultC, defaultHead, sourceRadius }
export function buildNetwork(lines, points, opts) {
  const tol = Math.max(1e-6, opts.tol ?? 0.05);
  const stats = { linesIn: lines.length, pipes: 0, nodes: 0, tees: 0, crossings: 0, crossingsSkipped: 0, merged: 0, deadEnds: 0, length: 0, components: 0, sources: 0 };
  const warnings = [];

  // làm sạch
  const L = [];
  for (const l of lines) {
    const pts = [];
    for (const p of l.pts) {
      if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) continue;
      const q = pts[pts.length - 1];
      if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9) pts.push(p);
    }
    if (pts.length < 2) continue;
    const cum = [0];
    for (let k = 1; k < pts.length; k++) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]));
    if (cum[cum.length - 1] < tol) continue;
    L.push({ ...l, pts, cum, len: cum[cum.length - 1], splits: [0, cum[cum.length - 1]] });
  }
  if (!L.length) throw new Error('Không có đường ống hợp lệ trong dữ liệu.');

  // lưới không gian cho các đoạn thẳng
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const l of L) for (const [x, y] of l.pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  const span = Math.max(maxX - minX, maxY - minY, tol);
  const cell = Math.max(tol * 4, span / 256);
  const grid = new Map();
  const key = (i, j) => i + ',' + j;
  const segs = [];
  L.forEach((l, li) => {
    for (let k = 0; k < l.pts.length - 1; k++) {
      const a = l.pts[k], b = l.pts[k + 1];
      const s = { li, k, a, b, s0: l.cum[k], len: l.cum[k + 1] - l.cum[k] };
      const id = segs.push(s) - 1;
      const i0 = Math.floor((Math.min(a[0], b[0]) - tol - minX) / cell), i1 = Math.floor((Math.max(a[0], b[0]) + tol - minX) / cell);
      const j0 = Math.floor((Math.min(a[1], b[1]) - tol - minY) / cell), j1 = Math.floor((Math.max(a[1], b[1]) + tol - minY) / cell);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const kk = key(i, j); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(id); }
    }
  });
  const isLineEnd = (l, P) => Math.hypot(P[0] - l.pts[0][0], P[1] - l.pts[0][1]) <= tol || Math.hypot(P[0] - l.pts.at(-1)[0], P[1] - l.pts.at(-1)[1]) <= tol;

  // (a) chữ T / chữ L: đầu mút của đường này nằm trên thân đường kia (kể cả hở ≤ tol)
  L.forEach((l, li) => {
    for (const E of [l.pts[0], l.pts.at(-1)]) {
      const ci = Math.floor((E[0] - minX) / cell), cj = Math.floor((E[1] - minY) / cell);
      const seen = new Set();
      for (const id of grid.get(key(ci, cj)) || []) {
        if (seen.has(id)) continue; seen.add(id);
        const s = segs[id];
        if (s.li === li) continue;
        const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], d2 = dx * dx + dy * dy;
        let t = ((E[0] - s.a[0]) * dx + (E[1] - s.a[1]) * dy) / d2;
        t = Math.max(0, Math.min(1, t));
        const px = s.a[0] + t * dx, py = s.a[1] + t * dy;
        if (Math.hypot(E[0] - px, E[1] - py) <= tol) {
          const pos = s.s0 + t * s.len;
          const other = L[s.li];
          if (pos > tol && pos < other.len - tol) { other.splits.push(pos); stats.tees++; }
        }
      }
    }
  });

  // (b) hai đường cắt nhau trên mặt bằng (không có điểm chung đầu mút)
  const pairDone = new Set();
  for (const ids of grid.values()) {
    for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) {
      const A = segs[ids[x]], B = segs[ids[y]];
      if (A.li === B.li) continue;
      const pk = ids[x] < ids[y] ? ids[x] + ':' + ids[y] : ids[y] + ':' + ids[x];
      if (pairDone.has(pk)) continue; pairDone.add(pk);
      const r = [A.b[0] - A.a[0], A.b[1] - A.a[1]], s = [B.b[0] - B.a[0], B.b[1] - B.a[1]];
      const den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-12) continue;            // song song / trùng phương
      const qp = [B.a[0] - A.a[0], B.a[1] - A.a[1]];
      const t = (qp[0] * s[1] - qp[1] * s[0]) / den, u = (qp[0] * r[1] - qp[1] * r[0]) / den;
      const et = tol / Math.max(A.len, 1e-9), eu = tol / Math.max(B.len, 1e-9);
      if (t < -et || t > 1 + et || u < -eu || u > 1 + eu) continue;
      const P = [A.a[0] + t * r[0], A.a[1] + t * r[1]];
      const la = L[A.li], lb = L[B.li];
      if (isLineEnd(la, P) || isLineEnd(lb, P)) continue;   // đã xử lý ở (a)
      if (!opts.splitCrossings) { stats.crossingsSkipped++; continue; }
      la.splits.push(A.s0 + Math.max(0, Math.min(1, t)) * A.len);
      lb.splits.push(B.s0 + Math.max(0, Math.min(1, u)) * B.len);
      stats.crossings++;
    }
  }

  // điểm trên đường theo chiều dài
  const pointAt = (l, pos) => {
    let k = 1;
    while (k < l.cum.length - 1 && l.cum[k] < pos) k++;
    const a = l.pts[k - 1], b = l.pts[k], seg = l.cum[k] - l.cum[k - 1];
    const t = seg > 0 ? (pos - l.cum[k - 1]) / seg : 0;
    const za = a[2], zb = b[2];
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), Number.isFinite(za) && Number.isFinite(zb) ? za + t * (zb - za) : (Number.isFinite(za) ? za : zb)];
  };

  // gom các vị trí tách gần nhau, gom nút trùng trong dung sai
  const nodeList = [];                // { x, y, zs: [], refs }
  const ngrid = new Map();
  function nodeFor(P) {
    const ci = Math.floor(P[0] / tol), cj = Math.floor(P[1] / tol);
    let best = -1, bd = Infinity;
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) {
      for (const n of ngrid.get(key(i, j)) || []) {
        const d = Math.hypot(nodeList[n].x - P[0], nodeList[n].y - P[1]);
        if (d <= tol && d < bd) { bd = d; best = n; }
      }
    }
    if (best >= 0) { stats.merged++; if (Number.isFinite(P[2])) nodeList[best].zs.push(P[2]); return best; }
    const id = nodeList.push({ x: P[0], y: P[1], zs: Number.isFinite(P[2]) ? [P[2]] : [] }) - 1;
    const kk = key(ci, cj);
    if (!ngrid.has(kk)) ngrid.set(kk, []);
    ngrid.get(kk).push(id);
    return id;
  }

  const pipes = [];
  const usedIds = new Set();
  for (const l of L) {
    const sp = [...new Set(l.splits.map(v => Math.round(v / (tol / 4)) * (tol / 4)))].sort((a, b) => a - b);
    const cuts = [sp[0]];
    for (const v of sp.slice(1)) if (v - cuts.at(-1) > tol) cuts.push(v);
    if (l.len - cuts.at(-1) <= tol) cuts[cuts.length - 1] = l.len; else cuts.push(l.len);
    cuts[0] = 0;
    const pieces = cuts.length - 1;
    for (let k = 0; k < pieces; k++) {
      const s0 = cuts[k], s1 = cuts[k + 1];
      const A = pointAt(l, s0), B = pointAt(l, s1);
      const n0 = nodeFor(A), n1 = nodeFor(B);
      if (n0 === n1) continue;
      const path = [[A[0], A[1]]];
      for (let v = 1; v < l.pts.length - 1; v++) if (l.cum[v] > s0 + 1e-9 && l.cum[v] < s1 - 1e-9) path.push([l.pts[v][0], l.pts[v][1]]);
      path.push([B[0], B[1]]);
      let id = l.id ? String(l.id) + (pieces > 1 ? '-' + (k + 1) : '') : '';
      if (!id || usedIds.has(id)) id = 'P' + (pipes.length + 1);
      while (usedIds.has(id)) id += '_';
      usedIds.add(id);
      pipes.push({ id, n0, n1, length: s1 - s0, diam: l.diam || opts.defaultDiam || 100, C: l.C || opts.defaultC || 120, path });
      stats.length += s1 - s0;
    }
  }

  // bậc nút, nút cụt, số thành phần liên thông
  const deg = new Array(nodeList.length).fill(0);
  const parent = nodeList.map((_, i) => i);
  const find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const p of pipes) { deg[p.n0]++; deg[p.n1]++; parent[find(p.n0)] = find(p.n1); }
  const used = nodeList.map((_, i) => deg[i] > 0);
  stats.deadEnds = deg.filter(d => d === 1).length;
  stats.components = new Set(nodeList.map((_, i) => used[i] ? find(i) : -1).filter(v => v >= 0)).size;

  // gắn nguồn và thuộc tính nút từ điểm
  const nodes = nodeList.map((n, i) => ({ i, id: 'J' + (i + 1), x: n.x, y: n.y, elev: n.zs.length ? n.zs.reduce((a, b) => a + b, 0) / n.zs.length : 0, demand: 0, reservoir: false, head: null }));
  const R = Math.max(opts.sourceRadius ?? tol * 20, tol);
  const nearest = (P) => {
    let best = -1, bd = Infinity;
    nodes.forEach((n, i) => { if (!used[i]) return; const d = Math.hypot(n.x - P.x, n.y - P.y); if (d < bd) { bd = d; best = i; } });
    return bd <= R ? best : -1;
  };
  for (const p of points || []) {
    const n = nearest(p);
    if (n < 0) continue;
    const node = nodes[n];
    if (p.source) { node.reservoir = true; node.head = Number.isFinite(p.head) ? p.head : (opts.defaultHead ?? 50); if (p.id) node.id = String(p.id); }
    else {
      if (Number.isFinite(p.elev)) node.elev = p.elev; else if (Number.isFinite(p.z)) node.elev = p.z;
      if (Number.isFinite(p.demand)) node.demand += p.demand;
      if (p.id && !nodes.some(o => o.id === String(p.id))) node.id = String(p.id);
    }
  }
  stats.sources = nodes.filter((n, i) => used[i] && n.reservoir).length;
  if (stats.components > 1) warnings.push(`Mạng gồm ${stats.components} cụm không nối với nhau — kiểm tra dung sai nối hoặc các đoạn hở.`);
  if (!stats.sources) warnings.push('Chưa có nguồn — chọn một nút trong bảng Nút và bấm "→ Nguồn".');
  if (stats.crossingsSkipped) warnings.push(`${stats.crossingsSkipped} chỗ hai ống cắt nhau trên mặt bằng nhưng không tạo nút (ống vượt qua nhau). Bật "Tạo nút tại điểm cắt" nếu đó là chỗ nối thật.`);

  // đánh số lại nút đang dùng, theo vị trí cho dễ đọc
  const order = nodes.filter((n, i) => used[i]).sort((a, b) => (a.x - b.x) || (a.y - b.y));
  let jn = 1, rn = 1;
  const taken = new Set(order.filter(n => !/^J\d+$/.test(n.id)).map(n => n.id));
  for (const n of order) {
    if (/^J\d+$/.test(n.id)) {
      let id;
      do { id = n.reservoir ? 'R' + rn++ : 'J' + jn++; } while (taken.has(id));
      n.id = id; taken.add(id);
    }
  }
  const idOf = i => nodes[i].id;
  const r2 = v => Math.round(v * 100) / 100;
  const net = {
    reservoirs: order.filter(n => n.reservoir).map(n => ({ id: n.id, head: r2(n.head), x: r2(n.x), y: r2(n.y) })),
    junctions: order.filter(n => !n.reservoir).map(n => ({ id: n.id, elev: r2(n.elev), demand: r2(n.demand), pattern: '', x: r2(n.x), y: r2(n.y) })),
    pipes: pipes.map(p => ({ id: p.id, from: idOf(p.n0), to: idOf(p.n1), length: r2(p.length), diam: p.diam, C: p.C, path: p.path.length > 2 ? p.path.map(([x, y]) => [r2(x), r2(y)]) : undefined })),
    patterns: { HS: [1] }, defaultPattern: 'HS',
    time: { duration: 0, hstep: 3600, pstep: 3600 },
  };
  stats.pipes = net.pipes.length;
  stats.nodes = net.reservoirs.length + net.junctions.length;
  return { net, stats, warnings };
}

// =====================================================================
// 4) PHÂN BỔ NHU CẦU THEO CHIỀU DÀI ỐNG (lưu lượng dọc đường quy về nút)
// =====================================================================
export function allocateDemandByLength(net, totalLs) {
  const half = new Map(net.junctions.map(j => [j.id, 0]));
  let total = 0;
  for (const p of net.pipes) {
    for (const n of [p.from, p.to]) if (half.has(n)) half.set(n, half.get(n) + p.length / 2);
    total += p.length;
  }
  const sum = [...half.values()].reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return 0;
  const q = totalLs / sum;                 // L/s trên mỗi mét ống gán cho nút tiêu thụ
  for (const j of net.junctions) j.demand = Math.round(half.get(j.id) * q * 1000) / 1000;
  return q;
}
