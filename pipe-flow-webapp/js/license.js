// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền. Xem LICENSE.
//
// Kiểm tra mã License cho các tính năng chuyên sâu.
// Mã License do chủ sở hữu ký bằng khoá bí mật (tools/issue-license.mjs);
// web app chỉ giữ khoá công khai nên không thể tự tạo mã hợp lệ.

// Khoá công khai ECDSA P-256 của chủ sở hữu
const PUBLIC_KEY = {"kty":"EC","crv":"P-256","x":"G98p_SrVmmS7TN-mDgkQt8o2twyu4MfPagRdnVTIOx8","y":"KQHAZJzLNNjgr_nsnOp4vVCnMQvxlg2iYHMqNbMjVg0"};

// Mã License đã thu hồi (theo id)
const REVOKED = [];

const STORE_KEY = 'thuyluc.license';

function b64uDecode(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}

let keyPromise = null;
function publicKey() {
  keyPromise = keyPromise || crypto.subtle.importKey('jwk', PUBLIC_KEY, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  return keyPromise;
}

// Trả về { ok: true, license } hoặc { ok: false, reason }
export async function verifyLicense(code, feature = 'calc', today = new Date()) {
  if (!globalThis.crypto?.subtle) return { ok: false, reason: 'Trình duyệt chặn kiểm tra chữ ký vì trang không chạy qua HTTPS. Hãy mở web app bằng địa chỉ https:// (hoặc http://localhost).' };
  const raw = String(code || '').replace(/\s+/g, '');
  const parts = raw.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { ok: false, reason: 'Mã License không đúng định dạng.' };
  let payload;
  try { payload = JSON.parse(new TextDecoder().decode(b64uDecode(parts[0]))); }
  catch { return { ok: false, reason: 'Mã License không đúng định dạng.' }; }
  let valid = false;
  try {
    valid = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await publicKey(), b64uDecode(parts[1]), new TextEncoder().encode(parts[0]));
  } catch { valid = false; }
  if (!valid) return { ok: false, reason: 'Chữ ký không hợp lệ — mã License không do chủ sở hữu cấp hoặc đã bị sửa.' };
  if (REVOKED.includes(payload.id)) return { ok: false, reason: `License ${payload.id} đã bị thu hồi.` };
  if (payload.expires && today.toISOString().slice(0, 10) > payload.expires) return { ok: false, reason: `License ${payload.id} đã hết hạn ngày ${payload.expires}.` };
  if (!Array.isArray(payload.features) || !payload.features.includes(feature)) return { ok: false, reason: `License ${payload.id} không bao gồm tính năng này.` };
  return { ok: true, license: payload, code: raw };
}

export function savedLicense() {
  try { return localStorage.getItem(STORE_KEY) || ''; } catch { return ''; }
}
export function saveLicense(code) {
  try { localStorage.setItem(STORE_KEY, code); } catch {}
}
export function clearLicense() {
  try { localStorage.removeItem(STORE_KEY); } catch {}
}
