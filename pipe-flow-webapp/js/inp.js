// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.

// Đọc / ghi tệp EPANET .inp (tập con: nút, nguồn, bể, ống, mẫu hệ số, thời gian, toạ độ)

// Hệ số đổi lưu lượng về L/s; đường kính theo mm với hệ SI
const FLOW = { LPS: 1, LPM: 1 / 60, MLD: 1e6 / 86400, CMH: 1000 / 3600, CMD: 1000 / 86400 };   // MLD: 1 triệu lít/ngày = 11,574 L/s

function parseTime(v, unit) {
  if (v === undefined) return undefined;
  if (v.includes(':')) {
    const [h, m = 0, s = 0] = v.split(':').map(Number);
    return h * 3600 + m * 60 + s;
  }
  const x = Number(v), u = (unit || 'HOURS').toUpperCase();
  if (u.startsWith('SEC')) return x;
  if (u.startsWith('MIN')) return x * 60;
  if (u.startsWith('DAY')) return x * 86400;
  return x * 3600;
}

export function parseInp(text) {
  const sec = {};
  let cur = null;
  for (let raw of text.split(/\r?\n/)) {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line) continue;
    const m = line.match(/^\[([^\]]+)\]/);
    if (m) { cur = m[1].trim().toUpperCase(); sec[cur] = sec[cur] || []; continue; }
    if (cur) sec[cur].push(line.split(/\s+/));
  }
  const warn = [];
  const opt = {};
  for (const r of sec.OPTIONS || []) {
    const key = r[0].toUpperCase();
    if (key === 'UNITS') opt.units = (r[1] || '').toUpperCase();
    else if (key === 'HEADLOSS') opt.headloss = (r[1] || '').toUpperCase();
    else if (key === 'PATTERN') opt.pattern = r[1];
    else if (key === 'DEMAND' && (r[1] || '').toUpperCase() === 'MULTIPLIER') opt.mult = Number(r[2]);
  }
  const units = opt.units || 'GPM';
  if (!(units in FLOW)) throw new Error(`Đơn vị lưu lượng ${units} chưa hỗ trợ. Hãy dùng hệ SI: LPS, LPM, MLD, CMH hoặc CMD.`);
  if (opt.headloss && opt.headloss !== 'H-W') throw new Error(`Công thức tổn thất ${opt.headloss} chưa hỗ trợ — bộ giải dùng Hazen-Williams (H-W).`);
  const fq = FLOW[units] * (opt.mult || 1);

  for (const s of ['PUMPS', 'VALVES']) if ((sec[s] || []).length) warn.push(`Bỏ qua ${sec[s].length} ${s === 'PUMPS' ? 'máy bơm' : 'van'} (chưa hỗ trợ).`);

  const junctions = (sec.JUNCTIONS || []).map(r => ({ id: r[0], elev: Number(r[1]), demand: Number(r[2] || 0) * fq, pattern: r[3] || '' }));
  // nhu cầu ở mục [DEMANDS] ghi đè nhu cầu cơ sở
  const extra = new Map();
  for (const r of sec.DEMANDS || []) { if (!extra.has(r[0])) extra.set(r[0], []); extra.get(r[0]).push(r); }
  for (const j of junctions) if (extra.has(j.id)) {
    const rows = extra.get(j.id);
    j.demand = rows.reduce((s, r) => s + Number(r[1]) * fq, 0);
    if (rows[0][2]) j.pattern = rows[0][2];
    if (rows.length > 1) warn.push(`Nút ${j.id}: gộp ${rows.length} nhu cầu, dùng mẫu hệ số của nhu cầu đầu tiên.`);
  }
  const reservoirs = (sec.RESERVOIRS || []).map(r => ({ id: r[0], head: Number(r[1]), pattern: r[2] || '' }));
  for (const r of sec.TANKS || []) {
    reservoirs.push({ id: r[0], head: Number(r[1]) + Number(r[2]), pattern: '' });
    warn.push(`Bể ${r[0]} được coi là nguồn có mực nước cố định (cao độ + mực nước ban đầu).`);
  }
  const pipes = [];
  for (const r of sec.PIPES || []) {
    if ((r[7] || '').toUpperCase() === 'CLOSED') { warn.push(`Bỏ qua ống ${r[0]} đang đóng.`); continue; }
    pipes.push({ id: r[0], from: r[1], to: r[2], length: Number(r[3]), diam: Number(r[4]), C: Number(r[5]) });
    if (Number(r[6] || 0) > 0) warn.push(`Ống ${r[0]}: bỏ qua tổn thất cục bộ ${r[6]}.`);
  }
  const patterns = {};
  for (const r of sec.PATTERNS || []) { (patterns[r[0]] = patterns[r[0]] || []).push(...r.slice(1).map(Number)); }
  let defaultPattern = opt.pattern || (patterns['1'] ? '1' : '');
  const time = { duration: 0, hstep: 3600, pstep: 3600 };
  for (const r of sec.TIMES || []) {
    const key = r.slice(0, 2).join(' ').toUpperCase();
    if (r[0].toUpperCase() === 'DURATION') time.duration = parseTime(r[1], r[2]);
    else if (key === 'HYDRAULIC TIMESTEP') time.hstep = parseTime(r[2], r[3]);
    else if (key === 'PATTERN TIMESTEP') time.pstep = parseTime(r[2], r[3]);
  }
  const xy = new Map((sec.COORDINATES || []).map(r => [r[0], [Number(r[1]), Number(r[2])]]));
  // điểm gấp khúc của ống (để vẽ đúng hình tuyến)
  const vtx = new Map();
  for (const r of sec.VERTICES || []) { if (!vtx.has(r[0])) vtx.set(r[0], []); vtx.get(r[0]).push([Number(r[1]), Number(r[2])]); }
  for (const p of pipes) if (vtx.has(p.id)) p.vertices = vtx.get(p.id);
  for (const n of [...junctions, ...reservoirs]) { const c = xy.get(n.id); if (c) { n.x = c[0]; n.y = c[1]; } }
  return { net: { reservoirs, junctions, pipes, patterns, defaultPattern, time }, warnings: warn, units };
}

// Ghi mạng ra .inp (LPS, H-W) để mở lại bằng EPANET
export function toInp(net, title = 'Thuy luc tuyen ong') {
  const L = [];
  const pad = (a) => a.map(v => String(v).padEnd(14)).join(' ');
  L.push('[TITLE]', title, '', '[JUNCTIONS]', ';ID            Elev           Demand         Pattern');
  for (const j of net.junctions) L.push(pad([j.id, j.elev, +j.demand.toFixed(4), j.pattern || '']));
  L.push('', '[RESERVOIRS]', ';ID            Head           Pattern');
  for (const r of net.reservoirs) L.push(pad([r.id, r.head, r.pattern || '']));
  L.push('', '[PIPES]', ';ID            Node1          Node2          Length         Diameter       Roughness      MinorLoss      Status');
  for (const p of net.pipes) L.push(pad([p.id, p.from, p.to, p.length, p.diam, p.C, 0, 'Open']));
  L.push('', '[PATTERNS]');
  for (const [id, m] of Object.entries(net.patterns || {})) for (let i = 0; i < m.length; i += 6) L.push(pad([id, ...m.slice(i, i + 6)]));
  const hms = s => `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}`;
  L.push('', '[TIMES]', `Duration           ${hms(net.time.duration)}`, `Hydraulic Timestep ${hms(net.time.hstep)}`, `Pattern Timestep   ${hms(net.time.pstep)}`);
  L.push('', '[OPTIONS]', 'Units              LPS', 'Headloss           H-W');
  if (net.defaultPattern) L.push(`Pattern            ${net.defaultPattern}`);
  L.push('', '[COORDINATES]');
  for (const n of [...net.reservoirs, ...net.junctions]) if (Number.isFinite(n.x)) L.push(pad([n.id, n.x, n.y]));
  const withV = net.pipes.filter(p => p.path && p.path.length > 2);
  if (withV.length) {
    L.push('', '[VERTICES]', ';Link          X-Coord        Y-Coord');
    for (const p of withV) for (const [x, y] of p.path.slice(1, -1)) L.push(pad([p.id, x, y]));
  }
  L.push('', '[END]', '');
  return L.join('\n');
}
