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
// Cấp License cho một người:
//   node tools/issue-license.mjs issue --key ~/.thuyluc/private.pem \
//        --id L0002 --name "Nguyễn Văn A" [--org "Công ty B"] [--expires 2027-12-31] [--features calc]
//
// Thu hồi: thêm mã id vào REVOKED trong js/license.js rồi đăng lại web app.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign } from 'crypto';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { dirname, resolve } from 'path';
import os from 'os';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const expand = p => resolve(p.replace(/^~(?=\/|$)/, os.homedir()));
const b64u = buf => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const keyPath = opt('key') && expand(opt('key'));
if (!keyPath || !['init', 'issue'].includes(cmd)) {
  console.error('Dùng: node tools/issue-license.mjs init|issue --key <đường dẫn private.pem> [...]');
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

// issue
const id = opt('id'), name = opt('name');
if (!id || !name) { console.error('Thiếu --id hoặc --name'); process.exit(1); }
const expires = opt('expires', '');
if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) { console.error('--expires phải có dạng YYYY-MM-DD'); process.exit(1); }
const payload = {
  v: 1,
  id,
  name,
  ...(opt('org') ? { org: opt('org') } : {}),
  features: opt('features', 'calc').split(',').map(s => s.trim()).filter(Boolean),
  issued: new Date().toISOString().slice(0, 10),
  ...(expires ? { expires } : {}),
};
const priv = createPrivateKey(readFileSync(keyPath));
const body = b64u(JSON.stringify(payload));
const sig = sign('sha256', Buffer.from(body), { key: priv, dsaEncoding: 'ieee-p1363' });
console.log(`${body}.${b64u(sig)}`);
console.error(`\nĐã cấp License ${id} cho ${name}${expires ? `, hết hạn ${expires}` : ', không thời hạn'} — tính năng: ${payload.features.join(', ')}`);
