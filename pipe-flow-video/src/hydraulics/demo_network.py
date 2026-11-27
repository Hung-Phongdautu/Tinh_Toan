"""Mạng demo nhỏ — chạy được ngay, không cần file INP."""
import wntr


def create_demo_network() -> wntr.network.WaterNetworkModel:
    wn = wntr.network.WaterNetworkModel()

    wn.add_reservoir("R1", base_head=50.0, coordinates=(0, 0))
    wn.add_junction("J1", base_demand=0.005, elevation=0, coordinates=(200, 100))
    wn.add_junction("J2", base_demand=0.003, elevation=2, coordinates=(400, 100))
    wn.add_junction("J3", base_demand=0.002, elevation=3, coordinates=(600, 200))
    wn.add_junction("J4", base_demand=0.002, elevation=5, coordinates=(800, 100))

    wn.add_pipe("P1", "R1", "J1", length=250, diameter=0.20, roughness=130)
    wn.add_pipe("P2", "J1", "J2", length=200, diameter=0.15, roughness=130)
    wn.add_pipe("P3", "J2", "J3", length=250, diameter=0.15, roughness=130)
    wn.add_pipe("P4", "J3", "J4", length=220, diameter=0.10, roughness=130)

    # Biểu đồ dùng nước theo giờ để thông số thay đổi trong video
    wn.add_pattern("DEMAND", [0.6, 0.9, 1.3, 1.6, 1.2, 0.8])
    wn.options.time.pattern_timestep = 1200
    for _, j in wn.junctions():
        j.demand_timeseries_list[0].pattern_name = "DEMAND"

    wn.options.time.duration = 2 * 3600
    wn.options.time.hydraulic_timestep = 600   # 10 phút -> 13 timestep
    wn.options.time.report_timestep = 600
    return wn
