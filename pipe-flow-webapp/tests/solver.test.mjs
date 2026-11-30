// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.
// Kiểm tra bộ giải và bộ đọc .inp so với EPANET. Chạy: node tests/solver.test.mjs
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { simulate } from '../js/solver.js';
import { parseInp, toInp } from '../js/inp.js';

const here = dirname(fileURLToPath(import.meta.url));
const cases = JSON.parse(readFileSync(join(here, 'epanet_cases.json'), 'utf8'));
const TOL_Q = 0.01;    // L/s
const TOL_P = 0.01;    // m
let failed = 0;

function compare(label, net, ref) {
  const res = simulate(net);
  if (!res.ok) { console.log(`✗ ${label}: ${res.errors.join('; ')}`); failed++; return; }
  let dq = 0, dp = 0;
  res.steps.forEach((s, k) => {
    for (const p of net.pipes) dq = Math.max(dq, Math.abs(s.pipes[p.id].q - ref[k].q[p.id]));
    for (const j of net.junctions) dp = Math.max(dp, Math.abs(s.nodes[j.id].pressure - ref[k].p[j.id]));
  });
  const ok = res.steps.length === ref.length && dq < TOL_Q && dp < TOL_P && !res.unconverged;
  if (!ok) failed++;
  console.log(`${ok ? '✓' : '✗'} ${label.padEnd(16)} ${res.steps.length} bước  max|ΔQ| = ${dq.toFixed(4)} L/s  max|Δp| = ${dp.toFixed(4)} m`);
}

for (const [name, { net, epanet }] of Object.entries(cases)) compare(name, net, epanet);
const inp = parseInp(readFileSync(join(here, 'loop_lps.inp'), 'utf8'));
compare('loop (.inp)', inp.net, cases.loop.epanet);
compare('loop (ghi lại)', parseInp(toInp(inp.net)).net, cases.loop.epanet);

const bad = simulate({ reservoirs: [], junctions: [{ id: 'A', elev: 0, demand: 1 }], pipes: [] });
if (bad.ok) { failed++; console.log('✗ mạng không có nguồn phải báo lỗi'); } else console.log('✓ mạng không có nguồn bị từ chối');

if (failed) { console.log(`\n${failed} kiểm tra thất bại`); process.exit(1); }
console.log('\nTất cả kiểm tra đạt');
