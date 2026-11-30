// Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền.
// Chỉ được xem; cấm sao chép, sửa đổi, phân phối hay sử dụng lại. Xem tệp LICENSE.

// Mạng mẫu cho tab Tính toán

// Đúng mạng đã chạy EPANET (pipe-flow-3d/data_exporter.py) — dùng để đối chứng bộ giải
export const DEMO = {
  name: 'Tuyến demo (đối chứng EPANET)',
  reservoirs: [{ id: 'R1', head: 50, x: 0, y: 0 }],
  junctions: [
    { id: 'J1', elev: 0, demand: 5, pattern: '', x: 200, y: 0 },
    { id: 'J2', elev: 2, demand: 3, pattern: '', x: 400, y: 0 },
  ],
  pipes: [
    { id: 'P1', from: 'R1', to: 'J1', length: 250, diam: 250, C: 130 },
    { id: 'P2', from: 'J1', to: 'J2', length: 200, diam: 150, C: 130 },
  ],
  patterns: { DEMAND: [0.4, 0.8, 1.2, 1.6, 1.8, 1.7, 1.7] },
  defaultPattern: 'DEMAND',
  time: { duration: 3600, hstep: 300, pstep: 600 },
};

// Mạng vòng hai nguồn, 6 nút — minh hoạ khu dân cư
export const LOOP = {
  name: 'Mạng vòng 2 nguồn',
  reservoirs: [{ id: 'R1', head: 62, x: 0, y: 300 }, { id: 'R2', head: 58, x: 1500, y: 0 }],
  junctions: [
    { id: 'J1', elev: 12, demand: 6, pattern: '', x: 400, y: 300 },
    { id: 'J2', elev: 14, demand: 8, pattern: '', x: 800, y: 450 },
    { id: 'J3', elev: 11, demand: 5, pattern: '', x: 1100, y: 300 },
    { id: 'J4', elev: 16, demand: 9, pattern: '', x: 800, y: 150 },
    { id: 'J5', elev: 13, demand: 7, pattern: '', x: 800, y: -150 },
    { id: 'J6', elev: 15, demand: 4, pattern: '', x: 1200, y: 0 },
  ],
  pipes: [
    { id: 'P1', from: 'R1', to: 'J1', length: 600, diam: 300, C: 130 },
    { id: 'P2', from: 'J1', to: 'J2', length: 400, diam: 200, C: 120 },
    { id: 'P3', from: 'J2', to: 'J3', length: 350, diam: 150, C: 110 },
    { id: 'P4', from: 'J1', to: 'J4', length: 450, diam: 250, C: 130 },
    { id: 'P5', from: 'J4', to: 'J3', length: 300, diam: 150, C: 110 },
    { id: 'P6', from: 'J4', to: 'J5', length: 500, diam: 200, C: 120 },
    { id: 'P7', from: 'J3', to: 'J6', length: 380, diam: 150, C: 110 },
    { id: 'P8', from: 'J5', to: 'J6', length: 420, diam: 100, C: 100 },
    { id: 'P9', from: 'R2', to: 'J6', length: 700, diam: 200, C: 120 },
  ],
  patterns: { '1': [0.6, 0.9, 1.3, 1.5, 1.1, 0.8] },
  defaultPattern: '1',
  time: { duration: 5 * 3600, hstep: 3600, pstep: 3600 },
};

export const clone = (net) => JSON.parse(JSON.stringify(net));
