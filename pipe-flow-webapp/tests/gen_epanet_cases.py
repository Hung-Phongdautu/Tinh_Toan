# Thủy lực tuyến ống — Copyright (C) 2026 Hung-Phongdautu. Bảo lưu mọi quyền. Xem tệp LICENSE.
# Sinh bộ số liệu đối chứng: chạy EPANET (qua WNTR) cho 3 mạng mẫu -> epanet_cases.json
# Cần: pip install wntr. Chạy: python gen_epanet_cases.py (trong thư mục tests/)
import json, random, os
import wntr

def to_wn(net):
    wn = wntr.network.WaterNetworkModel()
    for pid, mult in net['patterns'].items():
        wn.add_pattern(pid, mult)
    wn.options.time.pattern_timestep = net['time']['pstep']
    for r in net['reservoirs']:
        wn.add_reservoir(r['id'], base_head=r['head'], coordinates=(r.get('x', 0), r.get('y', 0)))
    for j in net['junctions']:
        wn.add_junction(j['id'], base_demand=j['demand'] / 1000, elevation=j['elev'],
                        demand_pattern=j.get('pattern') or net.get('defaultPattern'), coordinates=(j.get('x', 0), j.get('y', 0)))
    for p in net['pipes']:
        wn.add_pipe(p['id'], p['from'], p['to'], length=p['length'], diameter=p['diam'] / 1000, roughness=p['C'])
    wn.options.time.duration = net['time']['duration']
    wn.options.time.hydraulic_timestep = net['time']['hstep']
    wn.options.time.report_timestep = net['time']['hstep']
    wn.options.hydraulic.headloss = 'H-W'
    return wn

def run(net, name):
    wn = to_wn(net)
    res = wntr.sim.EpanetSimulator(wn).run_sim(file_prefix=name)
    for ext in ('.inp', '.rpt', '.bin'):
        if os.path.exists(name + ext) and ext != '.inp': os.remove(name + ext)
    q = res.link['flowrate'] * 1000; h = res.node['head']; pr = res.node['pressure']
    out = []
    for t in q.index:
        out.append({'t': int(t), 'q': q.loc[t].to_dict(), 'head': h.loc[t].to_dict(), 'p': pr.loc[t].to_dict()})
    return out

demo = {
    'reservoirs': [{'id': 'R1', 'head': 50.0}],
    'junctions': [{'id': 'J1', 'elev': 0, 'demand': 5}, {'id': 'J2', 'elev': 2, 'demand': 3}],
    'pipes': [{'id': 'P1', 'from': 'R1', 'to': 'J1', 'length': 250, 'diam': 250, 'C': 130},
              {'id': 'P2', 'from': 'J1', 'to': 'J2', 'length': 200, 'diam': 150, 'C': 130}],
    'patterns': {'DEMAND': [0.4, 0.8, 1.2, 1.6, 1.8, 1.7, 1.7]}, 'defaultPattern': 'DEMAND',
    'time': {'duration': 3600, 'hstep': 300, 'pstep': 600},
}
loop = {
    'reservoirs': [{'id': 'R1', 'head': 62.0}, {'id': 'R2', 'head': 58.0}],
    'junctions': [{'id': f'J{i}', 'elev': e, 'demand': d} for i, (e, d) in enumerate(
        [(12, 6), (14, 8), (11, 5), (16, 9), (13, 7), (15, 4)], start=1)],
    'pipes': [
        {'id': 'P1', 'from': 'R1', 'to': 'J1', 'length': 600, 'diam': 300, 'C': 130},
        {'id': 'P2', 'from': 'J1', 'to': 'J2', 'length': 400, 'diam': 200, 'C': 120},
        {'id': 'P3', 'from': 'J2', 'to': 'J3', 'length': 350, 'diam': 150, 'C': 110},
        {'id': 'P4', 'from': 'J1', 'to': 'J4', 'length': 450, 'diam': 250, 'C': 130},
        {'id': 'P5', 'from': 'J4', 'to': 'J3', 'length': 300, 'diam': 150, 'C': 110},
        {'id': 'P6', 'from': 'J4', 'to': 'J5', 'length': 500, 'diam': 200, 'C': 120},
        {'id': 'P7', 'from': 'J3', 'to': 'J6', 'length': 380, 'diam': 150, 'C': 110},
        {'id': 'P8', 'from': 'J5', 'to': 'J6', 'length': 420, 'diam': 100, 'C': 100},
        {'id': 'P9', 'from': 'R2', 'to': 'J6', 'length': 700, 'diam': 200, 'C': 120},
    ],
    'patterns': {'1': [0.6, 0.9, 1.3, 1.5, 1.1, 0.8]}, 'defaultPattern': '1',
    'time': {'duration': 5 * 3600, 'hstep': 3600, 'pstep': 3600},
}
random.seed(7)
grid = {'reservoirs': [{'id': 'R', 'head': 70.0}], 'junctions': [], 'pipes': [], 'patterns': {}, 'time': {'duration': 0, 'hstep': 3600, 'pstep': 3600}}
for i in range(5):
    for k in range(5):
        grid['junctions'].append({'id': f'N{i}{k}', 'elev': random.uniform(5, 20), 'demand': random.uniform(0.5, 4)})
pc = 0
def addp(a, b, d):
    global pc; pc += 1
    grid['pipes'].append({'id': f'L{pc}', 'from': a, 'to': b, 'length': random.uniform(150, 450), 'diam': d, 'C': random.choice([100, 110, 120, 130, 140])})
addp('R', 'N00', 350)
for i in range(5):
    for k in range(5):
        if k < 4: addp(f'N{i}{k}', f'N{i}{k+1}', random.choice([100, 150, 200]))
        if i < 4: addp(f'N{i}{k}', f'N{i+1}{k}', random.choice([100, 150, 200]))
cases = {}
for name, net in (('demo', demo), ('loop', loop), ('grid', grid)):
    cases[name] = {'net': net, 'epanet': run(net, name)}
json.dump(cases, open('epanet_cases.json', 'w'), separators=(',', ':'))
print({k: len(v['epanet']) for k, v in cases.items()})
