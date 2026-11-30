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

// ---------------------------------------------------------------------
// Bản vẽ CAD mẫu (DXF, đơn vị mét) — có đủ các tình huống nối:
//  • ống chính D200 gấp khúc; nhánh D110 nối chữ T vào thân ống chính (hở 2 cm)
//  • đường D110 cắt ngang nhánh trên mặt bằng (không có điểm chung)
//  • đoạn D160 nối tiếp ống chính, hở 3 cm ở đầu mút
//  • nguồn là điểm trên lớp NGUON; khung tên trên lớp KHUNG_TEN (không phải ống)
// ---------------------------------------------------------------------
function dxf(entities) {
  return ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '6', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES', ...entities.flat(), '0', 'ENDSEC', '0', 'EOF'].join('\n');
}
const LINE = (layer, x1, y1, x2, y2) => ['0', 'LINE', '8', layer, '10', x1, '20', y1, '30', 0, '11', x2, '21', y2, '31', 0];
const LWPOLY = (layer, pts) => ['0', 'LWPOLYLINE', '8', layer, '90', pts.length, '70', 0, ...pts.flatMap(([x, y]) => ['10', x, '20', y])];
const POINT = (layer, x, y) => ['0', 'POINT', '8', layer, '10', x, '20', y, '30', 0];
export const DXF_SAMPLE = dxf([
  LWPOLY('ONG_HDPE_D200', [[0, 0], [300, 0], [300, 200]]),
  LINE('ONG_HDPE_D110', 150, -0.02, 150, -160),
  LINE('ONG_HDPE_D110', 40, -80, 260, -80),
  LINE('ONG_HDPE_D160', 300.03, 200, 480, 200),
  LINE('ONG_HDPE_D110', 480, 200, 480, 40),
  POINT('NGUON', 0, 0),
  LWPOLY('KHUNG_TEN', [[-50, -250], [550, -250], [550, 260], [-50, 260], [-50, -250]]),
]);

// ---------------------------------------------------------------------
// Dữ liệu GIS mẫu (GeoJSON, kinh/vĩ độ WGS84) — có thuộc tính ống và điểm
// ---------------------------------------------------------------------
const LON = 105.8200, LAT = 21.0300, DLON = 1 / 104000, DLAT = 1 / 111000;   // ~1 m
const ll = (x, y) => [+(LON + x * DLON).toFixed(7), +(LAT + y * DLAT).toFixed(7)];
const line = (ma, dn, c, pts) => ({ type: 'Feature', properties: { ma_ong: ma, dn, c_hw: c }, geometry: { type: 'LineString', coordinates: pts.map(p => ll(...p)) } });
const pt = (props, x, y) => ({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: ll(x, y) } });
export const GEOJSON_SAMPLE = {
  type: 'FeatureCollection',
  features: [
    line('T01', 250, 130, [[0, 0], [400, 0]]),
    line('T02', 200, 130, [[400, 0], [700, 0], [700, 300]]),
    line('N01', 150, 120, [[400, 0], [400, 350]]),
    line('N02', 110, 120, [[400, 350], [700, 300]]),
    line('N03', 110, 120, [[200, 0], [200, -250]]),
    pt({ loai: 'nguon', cot_nuoc: 48 }, 0, 0),
    pt({ cao_do: 4.5, nhu_cau: 3.0 }, 400, 0),
    pt({ cao_do: 5.2, nhu_cau: 4.5 }, 700, 300),
    pt({ cao_do: 6.0, nhu_cau: 2.5 }, 400, 350),
    pt({ cao_do: 3.8, nhu_cau: 2.0 }, 200, -250),
  ],
};
