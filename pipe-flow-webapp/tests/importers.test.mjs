// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.
// Kiểm tra chuyển đổi CAD (DXF) / GIS (GeoJSON) → mạng EPANET. Chạy: node tests/importers.test.mjs
import { parseDXF, parseGeoJSON, projectIfGeographic, buildNetwork, guessDiameter, allocateDemandByLength, normalizeGisUrl } from '../js/importers.js';
import { DXF_SAMPLE, GEOJSON_SAMPLE } from '../js/samples.js';
import { parseInp, toInp } from '../js/inp.js';
import { simulate } from '../js/solver.js';

let failed = 0;
const check = (label, cond, info = '') => { if (!cond) failed++; console.log(`${cond ? '✓' : '✗'} ${label}${info ? ' — ' + info : ''}`); };

// --- DXF ---
const d = parseDXF(DXF_SAMPLE);
check('DXF: đọc đủ lớp', d.layers.length === 5, d.layers.map(l => l.name).join(', '));
check('DXF: đơn vị mét từ $INSUNITS', d.unitScale === 1);
check('Đoán đường kính từ tên lớp', guessDiameter('ONG_HDPE_D200') === 200 && guessDiameter('DN150') === 150 && guessDiameter('Ø110') === 110 && guessDiameter('KHUNG_TEN') === null);
const lines = d.polylines.filter(p => guessDiameter(p.layer)).map(p => ({ pts: p.pts, diam: guessDiameter(p.layer), C: 140 }));
const pts = d.points.map(p => ({ ...p, source: /NGUON/.test(p.layer), head: 45 }));
const a = buildNetwork(lines, pts, { tol: 0.05, splitCrossings: false });
check('Nối đầu mút hở 3 cm và chữ T hở 2 cm', a.stats.tees === 1 && a.net.pipes.length === 6);
check('Không tạo nút tại chỗ cắt khi tắt tuỳ chọn', a.stats.crossings === 0 && a.stats.crossingsSkipped === 1 && a.stats.components === 2);
const b = buildNetwork(lines, pts, { tol: 0.05, splitCrossings: true });
check('Tạo nút tại chỗ cắt khi bật tuỳ chọn', b.stats.crossings === 1 && b.stats.components === 1 && b.net.pipes.length === 8);
check('Nguồn bắt từ điểm lớp NGUON', b.net.reservoirs.length === 1 && b.net.reservoirs[0].head === 45);
const total = b.net.pipes.reduce((s, p) => s + p.length, 0);
check('Tổng chiều dài giữ nguyên khi tách ống', Math.abs(total - a.net.pipes.reduce((s, p) => s + p.length, 0)) < 0.05, total.toFixed(2) + ' m');
allocateDemandByLength(b.net, 12);
check('Phân bổ nhu cầu theo chiều dài = tổng', Math.abs(b.net.junctions.reduce((s, j) => s + j.demand, 0) - 12) < 0.01);
const rb = simulate(b.net);
check('Mạng từ DXF chạy mô phỏng được', rb.ok && !rb.unconverged);
const back = parseInp(toInp(b.net)).net;
const rr = simulate(back);
const dp = Math.max(...b.net.junctions.map(j => Math.abs(rb.steps[0].nodes[j.id].pressure - rr.steps[0].nodes[j.id].pressure)));
check('Xuất .inp rồi đọc lại cho cùng kết quả', dp < 1e-6 && back.pipes.some(p => p.vertices?.length), `max|Δp| = ${dp.toExponential(1)} m`);

// --- GIS ---
const g = parseGeoJSON(JSON.parse(JSON.stringify(GEOJSON_SAMPLE)));
check('GIS: đọc đường và điểm', g.polylines.length === 5 && g.points.length === 5);
check('GIS: nhận toạ độ kinh/vĩ độ', projectIfGeographic(g).geographic);
const gn = buildNetwork(g.polylines.map(l => ({ pts: l.pts, diam: l.props.dn, C: l.props.c_hw, id: l.props.ma_ong })),
  g.points.map(p => ({ x: p.x, y: p.y, source: p.props.loai === 'nguon', head: p.props.cot_nuoc, elev: p.props.cao_do, demand: p.props.nhu_cau })),
  { tol: 0.5, splitCrossings: false });
const t01 = gn.net.pipes.filter(p => p.id.startsWith('T01')).reduce((s, p) => s + p.length, 0);
check('GIS: chiều dài sau khi đổi toạ độ đúng ±1%', Math.abs(t01 - 400) / 400 < 0.01, `T01 = ${t01.toFixed(1)} m (vẽ 400 m)`);
check('GIS: nút chữ T tách ống T01 thành 2', gn.net.pipes.filter(p => p.id.startsWith('T01-')).length === 2);
check('GIS: nhận nguồn, cao độ, nhu cầu từ điểm', gn.net.reservoirs[0]?.head === 48 && gn.net.junctions.reduce((s, j) => s + j.demand, 0) === 12);
check('GIS: mạng chạy mô phỏng được', simulate(gn.net).ok);
check('URL ArcGIS FeatureServer → truy vấn GeoJSON', normalizeGisUrl('https://x/arcgis/rest/services/CapNuoc/FeatureServer/0').endsWith('/0/query?where=1%3D1&outFields=*&outSR=4326&f=geojson'));

if (failed) { console.log(`\n${failed} kiểm tra thất bại`); process.exit(1); }
console.log('\nTất cả kiểm tra đạt');
