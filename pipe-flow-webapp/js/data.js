// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.

// Kết quả mô phỏng EPANET (WNTR) — sinh từ pipe-flow-3d/data_exporter.py
// Mạng: bể R1 (H = 50 m) → P1 DN250, L = 250 m → J1 → P2 DN150, L = 200 m → J2
// Mỗi dòng: [thời điểm (s), v_P1 (m/s), p_J1 (m), Q_P1 (L/s), v_P2 (m/s), p_J2 (m), Q_P2 (L/s)]
const ROWS = [
  [0, 0.07, 50.0, 3.2, 0.07, 48.0, 1.2], [300, 0.07, 50.0, 3.2, 0.07, 48.0, 1.2],
  [600, 0.13, 50.0, 6.4, 0.14, 47.9, 2.4], [900, 0.13, 50.0, 6.4, 0.14, 47.9, 2.4],
  [1200, 0.2, 49.9, 9.6, 0.2, 47.9, 3.6], [1500, 0.2, 49.9, 9.6, 0.2, 47.9, 3.6],
  [1800, 0.26, 49.9, 12.8, 0.27, 47.8, 4.8], [2100, 0.26, 49.9, 12.8, 0.27, 47.8, 4.8],
  [2400, 0.29, 49.9, 14.4, 0.31, 47.7, 5.4], [2700, 0.29, 49.9, 14.4, 0.31, 47.7, 5.4],
  [3000, 0.28, 49.9, 13.6, 0.29, 47.8, 5.1], [3300, 0.28, 49.9, 13.6, 0.29, 47.8, 5.1],
  [3600, 0.28, 49.9, 13.6, 0.29, 47.8, 5.1],
];

export const NETWORK = {
  main:   { id: 'P1', dn: 250, length: 250, node: 'J1' },
  branch: { id: 'P2', dn: 150, length: 200, node: 'J2' },
  duration: 3600,
  source: 'EPANET (WNTR) — tuyến demo',
};

export const TIMELINE = ROWS.map(r => ({
  t: r[0],
  main:   { v: r[1], p: r[2], q: r[3] },
  branch: { v: r[4], p: r[5], q: r[6] },
}));

// Bản gốc kết quả EPANET, giữ lại để đối chứng bộ giải ở tab Tính toán
export const EPANET_TIMELINE = TIMELINE.map(r => JSON.parse(JSON.stringify(r)));

// Thay số liệu của cảnh Tổng quan bằng kết quả từ tab Tính toán
export function setTimeline(rows, meta) {
  TIMELINE.splice(0, TIMELINE.length, ...rows);
  Object.assign(NETWORK.main, meta.main);
  Object.assign(NETWORK.branch, meta.branch);
  NETWORK.duration = meta.duration;
  NETWORK.source = meta.source;
}

// EPANET báo cáo theo bậc thang (giá trị giữ nguyên trong mỗi bước thời gian thuỷ lực)
export function sampleAt(t) {
  const tl = TIMELINE;
  let i = tl.length - 1;
  while (i > 0 && tl[i].t > t) i--;
  return tl[i];
}

export const COMPONENTS = [
  { key: 'intake', name: 'Cửa thu nước', note: 'Điểm lấy nước thô từ sông, có song chắn rác bằng thép.' },
  { key: 'pump', name: 'Trạm bơm', note: 'Ba tổ máy bơm ly tâm đẩy nước vào ống góp và ống chính.' },
  { key: 'main', name: 'Tuyến ống chính', note: 'Ống DN250 đặt trên lớp đệm đá dăm, nối bằng mặt bích.' },
  { key: 'branch', name: 'Tuyến ống phân phối', note: 'Ống nhánh DN150 dẫn nước tới khu dân cư.' },
  { key: 'spare', name: 'Ống chờ lắp đặt', note: 'Hai ống phân phối nhỏ lộ ra ở mặt cắt phía trước.' },
];
