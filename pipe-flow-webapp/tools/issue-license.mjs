// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền. Xem LICENSE.
//
// Công cụ cấp mã License cho các tính năng chuyên sâu (tab Tính toán…).
// Mã License = base64url(nội dung JSON) + "." + base64url(chữ ký ECDSA P-256 / SHA-256).
// KHOÁ BÍ MẬT KHÔNG BAO GIỜ ĐƯỢC ĐƯA VÀO REPO.
//
// Tạo cặp khoá (một lần):
//   node tools/issue-license.mjs init --key ~/.thuyluc/private.pem
//   → in ra khoá công khai (JWK) để dán vào PUBLIC_KEY trong js/license.js
//
// Cấp License cho một người (mặc định hiệu lực 30 ngày kể từ hôm nay):
//   node tools/issue-license.mjs issue --key ~/.thuyluc/private.pem \
//        --id L0002 --name "Nguyễn Văn A" [--org "Công ty B"] [--days 30 | --expires 2027-12-31] [--features calc]
//
// Cấp hàng loạt N mã, mỗi mã một số hiệu riêng, tiếp nối số hiệu lớn nhất đã cấp:
//   node tools/issue-license.mjs batch --key ~/.thuyluc/private.pem --count 15 [--days 30] [--out ma_license.csv]
//
// Sổ đăng ký (mặc định licenses-registry.csv cạnh tệp khoá) ghi mọi mã đã cấp;
// công cụ từ chối cấp trùng số hiệu đã có trong sổ.
//
// Thu hồi: thêm mã id vào REVOKED trong js/license.js rồi đăng lại web app.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'crypto';
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, resolve, join } from 'path';
import os from 'os';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const expand = p => resolve(p.replace(/^~(?=\/|$)/, os.homedir()));
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const keyPath = opt('key') && expand(opt('key'));
if (!keyPath || !['init', 'issue', 'batch'].includes(cmd)) {
  console.error('Dùng: node tools/issue-license.mjs init|issue|batch --key <đường dẫn private.pem> [...]');
  process.exit(1);
}

if (cmd === 'init') {
  if (existsSync(keyPath)) { console.error(`Đã có khoá tại ${keyPath} — không ghi đè.`); process.exit(1); }
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  mkdirSync(dirname(keyPath), { recursive: true });
  writeFileSync(keyPath, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 });
  const jwk = publicKey.export({ format: 'jwk' });
  console.log('Đã tạo khoá bí mật:', keyPath, '(giữ kín, sao lưu an toàn)');
  console.log('Khoá công khai — dán vào PUBLIC_KEY trong js/license.js:');
  console.log(JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y }));
  process.exit(0);
}

// ---------- cấp mã ----------
const registryPath = expand(opt('registry', join(dirname(keyPath), 'licenses-registry.csv')));
const REG_HEAD = 'id,ten,to_chuc,ngay_cap,het_han,tinh_nang,ma_license';
const csvCell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
function readRegistry() {
  if (!existsSync(registryPath)) return [];
  return readFileSync(registryPath, 'utf8').split(/\r?\n/).slice(1).filter(Boolean).map(l => l.split(',')[0]);
}
function addDays(d, n) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }

const priv = createPrivateKey(readFileSync(keyPath));
const today = new Date().toISOString().slice(0, 10);
const used = new Set(readRegistry());

function issueOne({ id, name, org, days, expires, features }) {
  if (used.has(id)) throw new Error(`Số hiệu ${id} đã được cấp trước đây — không cấp trùng.`);
  const exp = expires || addDays(today, days);
  const payload = { v: 1, id, name, ...(org ? { org } : {}), features, issued: today, expires: exp };
  const body = b64u(JSON.stringify(payload));
  const sig = sign('sha256', Buffer.from(body), { key: priv, dsaEncoding: 'ieee-p1363' });
  const code = `${body}.${b64u(sig)}`;
  if (!existsSync(registryPath)) writeFileSync(registryPath, '\ufeff' + REG_HEAD + '\n', { mode: 0o600 });   // BOM để Excel/Numbers/iOS đọc đúng tiếng Việt
  appendFileSync(registryPath, [id, name, org || '', today, exp, features.join(' '), code].map(csvCell).join(',') + '\n');
  used.add(id);
  return { ...payload, code };
}

const features = opt('features', 'calc').split(',').map(s => s.trim()).filter(Boolean);
const days = Number(opt('days', 30));
const expires = opt('expires', '');
if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) { console.error('--expires phải có dạng YYYY-MM-DD'); process.exit(1); }
if (!expires && !(days > 0)) { console.error('--days phải là số ngày dương'); process.exit(1); }

try {
  if (cmd === 'issue') {
    const id = opt('id'), name = opt('name');
    if (!id || !name) { console.error('Thiếu --id hoặc --name'); process.exit(1); }
    const r = issueOne({ id, name, org: opt('org'), days, expires, features });
    console.log(r.code);
    console.error(`\nĐã cấp License ${id} cho ${name}, hết hạn ${r.expires} — tính năng: ${features.join(', ')}. Sổ: ${registryPath}`);
  } else {
    const count = Number(opt('count'));
    if (!(count >= 1 && count <= 100)) { console.error('--count phải từ 1 đến 100'); process.exit(1); }
    const prefix = opt('prefix', 'L');
    let n = Math.max(0, ...[...used].map(id => Number(id.slice(prefix.length))).filter(Number.isFinite)) + 1;
    const rows = [];
    for (let k = 0; k < count; k++, n++) {
      const id = prefix + String(n).padStart(4, '0');
      rows.push(issueOne({ id, name: `Người dùng ${id}`, days, expires, features }));
    }
    const out = opt('out');
    const lines = ['so_hieu,cap_cho,ngay_cap,het_han,ma_license', ...rows.map(r => [r.id, '', r.issued, r.expires, r.code].map(csvCell).join(','))];
    if (out) writeFileSync(expand(out), '﻿' + lines.join('\n') + '\n');
    else console.log(lines.join('\n'));
    console.error(`\nĐã cấp ${rows.length} mã ${rows[0].id}–${rows.at(-1).id}, hết hạn ${rows[0].expires}. Sổ: ${registryPath}${out ? `\nDanh sách: ${expand(out)}` : ''}`);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
