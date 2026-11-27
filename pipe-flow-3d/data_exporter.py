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
    
    wn.options.time.duration = 3600
    wn.options.time.hydraulic_timestep = 300
    wn.options.time.report_timestep = 300

    sim = wntr.sim.EpanetSimulator(wn)
    results = sim.run_sim()

    vel = results.link["velocity"]
    pres = results.node["pressure"]
    flow = results.link["flowrate"]

    scripts = [
        "Khởi động trạm bơm, nước bắt đầu được đẩy vào tuyến ống chính.",
        "Lưu lượng tăng dần, vận tốc dòng chảy ổn định trong giới hạn cho phép.",
        "Kiểm tra áp suất tại các điểm nút, đảm bảo không vượt ngưỡng an toàn.",
        "Hệ thống vận hành ổn định, cung cấp nước đến các khu vực tiêu thụ."
    ]

    timeline = []
    for i, t in enumerate(vel.index):
        v_val = float(vel.loc[t, "P1"]) if "P1" in vel.columns else 0.5
        p_val = float(pres.loc[t, "J1"]) if "J1" in pres.columns else 40.0
        q_val = float(flow.loc[t, "P1"]) * 1000 if "P1" in flow.columns else 0.0
        
        script_idx = min(int((i / len(vel.index)) * len(scripts)), len(scripts)-1)

        timeline.append({
            "time": i * 300,
            "description": scripts[script_idx],
            "pipe_data": {
                "diameter": 0.25,
                "velocity": round(v_val, 2),
                "pressure": round(p_val, 1),
                "flowrate": round(q_val, 1)
            }
        })

    output = {
        "project_info": {
            "title": "HỆ THỐNG CẤP NƯỚC KHU ĐÔ THỊ ABC",
            "category": "Hạng mục: Tuyến ống truyền tải chính (Giai đoạn 1)"
        },
        "timeline": timeline
    }

    os.makedirs("data", exist_ok=True)
    with open("data/simulation_data.json", "w", encoding="utf-8") as f:
        json.dump(output, f, ensure_ascii=False, indent=2)
    print("Đã xuất data/simulation_data.json thành công!")

if __name__ == "__main__":
    run_simulation()
