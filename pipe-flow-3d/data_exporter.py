import json
import os
import wntr


def run_simulation():
    wn = wntr.network.WaterNetworkModel()
    wn.add_reservoir("R1", base_head=50.0, coordinates=(0, 0))
    wn.add_junction("J1", base_demand=0.005, elevation=0, coordinates=(200, 0))
    wn.add_junction("J2", base_demand=0.003, elevation=2, coordinates=(400, 0))

    wn.add_pipe("P1", "R1", "J1", length=250, diameter=0.25, roughness=130)
    wn.add_pipe("P2", "J1", "J2", length=200, diameter=0.15, roughness=130)

    # Biểu đồ dùng nước để thông số thay đổi theo thời gian (nhu cầu tăng dần rồi ổn định)
    wn.add_pattern("DEMAND", [0.4, 0.8, 1.2, 1.6, 1.8, 1.7, 1.7])
    wn.options.time.pattern_timestep = 600
    for _, j in wn.junctions():
        j.demand_timeseries_list[0].pattern_name = "DEMAND"

    wn.options.time.duration = 3600
    wn.options.time.hydraulic_timestep = 300
    wn.options.time.report_timestep = 300

    sim = wntr.sim.EpanetSimulator(wn)
    results = sim.run_sim(file_prefix="data/_epanet")
    for ext in (".inp", ".rpt", ".bin"):
        if os.path.exists("data/_epanet" + ext):
            os.remove("data/_epanet" + ext)

    vel = results.link["velocity"]
    pres = results.node["pressure"]
    flow = results.link["flowrate"]

    # Thuyết minh gắn với từng phần của cảnh 3D (cửa thu -> trạm bơm -> ống chính -> phân phối)
    scripts = [
        "Nước thô được lấy từ sông qua cửa thu nước có song chắn rác.",
        "Trạm bơm đẩy nước vào tuyến ống chính đường kính lớn.",
        "Tuyến ống chính đặt trên lớp đệm đá dăm, đang lắp đặt các đoạn ống mới.",
        "Nước được chia vào các tuyến ống phân phối đến khu dân cư."
    ]

    timeline = []
    for i, t in enumerate(vel.index):
        script_idx = min(int((i / len(vel.index)) * len(scripts)), len(scripts) - 1)
        timeline.append({
            "time": int(t),
            "description": scripts[script_idx],
            "pipe_data": {
                "diameter": wn.get_link("P1").diameter,
                "velocity": round(float(vel.loc[t, "P1"]), 2),
                "pressure": round(float(pres.loc[t, "J1"]), 1),
                "flowrate": round(float(flow.loc[t, "P1"]) * 1000, 1)
            },
            "branch_data": {
                "diameter": wn.get_link("P2").diameter,
                "velocity": round(float(vel.loc[t, "P2"]), 2),
                "pressure": round(float(pres.loc[t, "J2"]), 1),
                "flowrate": round(float(flow.loc[t, "P2"]) * 1000, 1)
            }
        })

    output = {
        "project_info": {
            "title": "HỆ THỐNG ĐƯỜNG ỐNG CẤP NƯỚC",
            "category": "Tuyến ống truyền tải chính (Giai đoạn 1)"
        },
        "labels": {
            "intake": ["Cửa thu nước", "điểm lấy nước từ sông"],
            "pump": ["Trạm bơm", "nhà đặt cụm máy bơm"],
            "dist_top": ["Tuyến ống phân phối", "ống nhánh nhỏ hơn"],
            "main": ["Tuyến ống chính", "ống đường kính lớn"],
            "dist_bottom": ["Ống phân phối", "ống nhánh chờ lắp đặt"]
        },
        "timeline": timeline
    }

    os.makedirs("data", exist_ok=True)
    with open("data/simulation_data.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)
    print("Đã xuất data/simulation_data.json thành công!")


if __name__ == "__main__":
    run_simulation()
