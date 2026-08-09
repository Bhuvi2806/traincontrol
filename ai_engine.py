try:
    from ortools.sat.python import cp_model
    ORTOOLS_AVAILABLE = True
except Exception as e:
    print(f"\n[AI Engine] OR-Tools unavailable ({e}). Using Heuristic AI Fallback.")
    ORTOOLS_AVAILABLE = False

from typing import List, Dict

# The track resources corresponding to simulator.py
TRACK_RESOURCES = {
    frozenset(["S1", "S2"]): {"name": "T12", "type": "single"},
    frozenset(["S2", "S3"]): {"name": "T23", "type": "double"},
    frozenset(["S3", "S4"]): {"name": "T34", "type": "single"},
    frozenset(["S4", "S5"]): {"name": "T45", "type": "double"},
    frozenset(["S5", "S6"]): {"name": "T56", "type": "single"},
}

def get_track_resource_name(s1: str, s2: str, direction: str, train_id: str = None, manual_routes: Dict[str, str] = None) -> str:
    if manual_routes and train_id in manual_routes:
        mr = manual_routes[train_id]
        if s1.startswith("S") and s2.startswith("S"):
            idx1 = int(s1[1:])
            idx2 = int(s2[1:])
            seg_prefix = f"T{min(idx1, idx2)}{max(idx1, idx2)}"
            if mr.startswith(seg_prefix):
                return mr
                
    edge = frozenset([s1, s2])
    info = TRACK_RESOURCES.get(edge)
    if not info:
        return None
    if info["type"] == "single":
        return info["name"]
    else:
        return f'{info["name"]}_{direction}'

def fallback_heuristic(active_trains: List[Dict], maintenance_blocks: Dict[str, bool] = None, manual_routes: Dict[str, str] = None, red_zones: Dict[str, bool] = None) -> Dict[str, Dict]:
    decisions = {}
    if maintenance_blocks is None:
        maintenance_blocks = {}
    if manual_routes is None:
        manual_routes = {}
    local_manual_routes = manual_routes.copy()
    local_auto_reroutes = {}
    if red_zones is None:
        red_zones = {}
    
    # Track which tracks are currently occupied by traveling trains
    occupied_tracks = set()
    for t in active_trains:
        if t["state"] == "TRAVELING":
            # For TRAVELING, current_station is actually the destination station, path[0] is the destination.
            # We need to find the track it's currently on. But in our state, it just left a station.
            pass # Simplification for fallback: we'll just prioritize among waiters.
            
    # Group waiting trains by the track resource they want
    waiting_by_track = {}
    for t in active_trains:
        if t["state"] in ("WAITING", "HELD_AT_LOOP_LINE"):
            curr_s = t["current_station"]
            next_s = t["next_station"]
            res = get_track_resource_name(curr_s, next_s, t["direction"], t["id"], local_manual_routes)
            
            # Auto-reroute check for fallback
            if res in red_zones or res in maintenance_blocks:
                edge = frozenset([curr_s, next_s])
                info = TRACK_RESOURCES.get(edge)
                rerouted = False
                if info and info["type"] == "double":
                    alt_res = f'{info["name"]}_DOWN' if res.endswith('_UP') else f'{info["name"]}_UP'
                    if alt_res not in red_zones and alt_res not in maintenance_blocks:
                        res = alt_res
                        local_manual_routes[t["id"]] = alt_res # auto-override
                        local_auto_reroutes[t["id"]] = alt_res
                        rerouted = True
                
                if not rerouted:
                    # Check bypasses
                    if (curr_s == "S1" and t["direction"] == "UP") or (curr_s == "S3" and t["direction"] == "DOWN"):
                        if "T13_BYPASS" not in red_zones and "T13_BYPASS" not in maintenance_blocks:
                            res = "T13_BYPASS"
                            local_manual_routes[t["id"]] = "T13_BYPASS"
                            local_auto_reroutes[t["id"]] = "T13_BYPASS"
                    elif (curr_s == "S3" and t["direction"] == "UP") or (curr_s == "S5" and t["direction"] == "DOWN"):
                        if "T35_BYPASS" not in red_zones and "T35_BYPASS" not in maintenance_blocks:
                            res = "T35_BYPASS"
                            local_manual_routes[t["id"]] = "T35_BYPASS"
                            local_auto_reroutes[t["id"]] = "T35_BYPASS"
            
            if res not in waiting_by_track:
                waiting_by_track[res] = []
            waiting_by_track[res].append(t)
            
    for res, trains in waiting_by_track.items():
        # Sort by priority (1 is highest)
        trains.sort(key=lambda x: x["priority"])
        
        # Check if the track is under maintenance or red zone
        if maintenance_blocks.get(res, False) or red_zones.get(res, False):
            # Hold all trains
            for loser in trains:
                decisions[loser["id"]] = {
                    "action": "hold",
                    "reason": f"Track {res} blocked. Holding train.",
                    "tradeoff": None
                }
            continue

        # Grant proceed to the highest priority, hold the rest
        winner = trains[0]
        tradeoff_text = None
        
        if len(trains) > 1:
            loser = trains[1]
            winner_tt = (20.0 / winner["speed"]) * 60
            loser_tt = (20.0 / loser["speed"]) * 60
            net = loser_tt - winner_tt
            sign = "+" if net >= 0 else ""
            tradeoff_text = f"Delay avoided for {winner['id']}: {loser_tt:.0f} min | Delay added to {loser['id']}: {winner_tt:.0f} min — net benefit: {sign}{net:.0f} min"
            
        decisions[winner["id"]] = {
            "action": "proceed",
            "reason": f"AI Engine: {winner['id']} granted precedence on {res}.",
            "tradeoff": tradeoff_text
        }
        if winner["id"] in local_auto_reroutes:
            decisions[winner["id"]]["suggested_route"] = local_auto_reroutes[winner["id"]]
            decisions[winner["id"]]["reason"] += f" (Auto-rerouted to {local_auto_reroutes[winner['id']]})"
        
        for loser in trains[1:]:
            station = loser["current_station"]
            delay = (20.0 / winner["speed"]) * 60
            decisions[loser["id"]] = {
                "action": "hold",
                "reason": f"{loser['id']} held at {station} loop line — {winner['id']} given precedence, expected delay to {loser['id']}: {delay:.0f} min",
                "tradeoff": tradeoff_text
            }
            
    return decisions

def decide_precedence(current_time: float, active_trains: List[Dict], maintenance_blocks: Dict[str, bool] = None, manual_routes: Dict[str, str] = None, red_zones: Dict[str, bool] = None) -> Dict[str, Dict]:
    """
    Given the current simulation state, determine optimal immediate actions.
    """
    if maintenance_blocks is None: maintenance_blocks = {}
    if manual_routes is None: manual_routes = {}
    local_manual_routes = manual_routes.copy()
    local_auto_reroutes = {}
    if red_zones is None: red_zones = {}
    
    if not ORTOOLS_AVAILABLE:
        return fallback_heuristic(active_trains, maintenance_blocks, manual_routes, red_zones)
        
    model = cp_model.CpModel()
    
    # Priority weights: Express (1) -> 10, Passenger (2) -> 5, Freight (3) -> 1
    priority_weights = {1: 10, 2: 5, 3: 1}
    
    # Large horizon to allow delays (e.g. 10 hours)
    HORIZON = int(current_time + 600) 
    
    # Variables
    # arrival_vars[train_id][station]
    arrival_vars = {}
    # departure_vars[train_id][station]
    departure_vars = {}
    # intervals per track resource for NoOverlap
    # resource_name -> list of interval variables
    track_intervals = {} 
    
    train_destinations = {}
    
    for train in active_trains:
        tid = train["id"]
        original_path = train["path"]
        speed = max(1.0, train.get("speed", 40.0))
        direction = train["direction"]
        
        mr = local_manual_routes.get(tid)
        path = []
        idx = 0
        while idx < len(original_path):
            curr_s = original_path[idx]
            path.append(curr_s)
            if mr == "T13_BYPASS" and ((curr_s == "S1" and direction == "UP") or (curr_s == "S3" and direction == "DOWN")):
                target = "S3" if direction == "UP" else "S1"
                if idx + 2 < len(original_path) and original_path[idx+2] == target:
                    idx += 2
                    continue
            elif mr == "T35_BYPASS" and ((curr_s == "S3" and direction == "UP") or (curr_s == "S5" and direction == "DOWN")):
                target = "S5" if direction == "UP" else "S3"
                if idx + 2 < len(original_path) and original_path[idx+2] == target:
                    idx += 2
                    continue
            idx += 1
            
        train["path"] = path
        
        arrival_vars[tid] = {}
        departure_vars[tid] = {}
        
        train_destinations[tid] = path[-1]
        
        for i in range(len(path)):
            station = path[i]
            
            # Arrival at this station
            if i == 0:
                if train["state"] in ("WAITING", "HELD_AT_LOOP_LINE"):
                    # Pre-check auto-reroute for CP-SAT
                    curr_s = train["current_station"]
                    next_s = train["next_station"]
                    if next_s:
                        res = get_track_resource_name(curr_s, next_s, train["direction"], tid, local_manual_routes)
                        if res in red_zones or res in maintenance_blocks:
                            edge = frozenset([curr_s, next_s])
                            info = TRACK_RESOURCES.get(edge)
                            rerouted = False
                            if info and info["type"] == "double":
                                alt_res = f'{info["name"]}_DOWN' if res.endswith('_UP') else f'{info["name"]}_UP'
                                if alt_res not in red_zones and alt_res not in maintenance_blocks:
                                    local_manual_routes[tid] = alt_res
                                    local_auto_reroutes[tid] = alt_res
                                    rerouted = True
                            if not rerouted:
                                if (curr_s == "S1" and train["direction"] == "UP") or (curr_s == "S3" and train["direction"] == "DOWN"):
                                    if "T13_BYPASS" not in red_zones and "T13_BYPASS" not in maintenance_blocks:
                                        local_manual_routes[tid] = "T13_BYPASS"
                                        local_auto_reroutes[tid] = "T13_BYPASS"
                                elif (curr_s == "S3" and train["direction"] == "UP") or (curr_s == "S5" and train["direction"] == "DOWN"):
                                    if "T35_BYPASS" not in red_zones and "T35_BYPASS" not in maintenance_blocks:
                                        local_manual_routes[tid] = "T35_BYPASS"
                                        local_auto_reroutes[tid] = "T35_BYPASS"

                    # Already here
                    arr = model.NewIntVar(int(current_time), int(current_time), f"arr_{tid}_{station}")
                else:
                    # Traveling to this station
                    arr_val = train.get("arrival_time")
                    arr_time = int(arr_val) if arr_val is not None else int(current_time)
                    arr = model.NewIntVar(arr_time, max(arr_time, HORIZON), f"arr_{tid}_{station}")
            else:
                arr = model.NewIntVar(int(current_time), HORIZON, f"arr_{tid}_{station}")
                
            arrival_vars[tid][station] = arr
            
            # Departure from this station
            if i < len(path) - 1:
                dep = model.NewIntVar(int(current_time), HORIZON, f"dep_{tid}_{station}")
                departure_vars[tid][station] = dep
                
                # Cannot depart before arriving
                model.Add(dep >= arr)
                
                # Link departure to arrival at next station
                next_station = path[i+1]
                distance = 20.0 # Fixed based on simulator
                travel_time = int((distance / speed) * 60.0)
                
                # Arrival at next = Departure from current + travel_time
                # We will link this in the next iteration when arr for next_station is created, 
                # but we can do it here by creating the next arr var if it doesn't exist? No, better to do it in one pass.
            
    # Second pass for travel time constraints and intervals
    for train in active_trains:
        tid = train["id"]
        path = train["path"]
        speed = max(1.0, train.get("speed", 40.0))
        direction = train["direction"]
        
        for i in range(len(path) - 1):
            curr_s = path[i]
            next_s = path[i+1]
            
            dep = departure_vars[tid][curr_s]
            arr_next = arrival_vars[tid][next_s]
            
            distance = 20.0
            travel_time = int((distance / speed) * 60.0)
            
            model.Add(arr_next == dep + travel_time)
            
            # Create interval for the track resource
            res_name = get_track_resource_name(curr_s, next_s, direction, tid, local_manual_routes)
            if res_name:
                # If it's completely blocked, solver must hold the train by pushing its departure beyond horizon,
                # but to ensure feasibility we just don't add it to track_intervals, or we force it if it's the current waiting train
                
                if res_name not in track_intervals:
                    track_intervals[res_name] = []
                
                interval = model.NewIntervalVar(dep, travel_time, arr_next, f"int_{tid}_{res_name}")
                track_intervals[res_name].append(interval)

    # Add NoOverlap constraints for each track resource (mutual exclusion)
    for res_name, intervals in track_intervals.items():
        if len(intervals) > 1:
            model.AddNoOverlap(intervals)
            
    # Objective: Minimize weighted sum of arrival times at destinations
    objective_terms = []
    for train in active_trains:
        tid = train["id"]
        dest = train_destinations[tid]
        weight = priority_weights.get(train["priority"], 1)
        objective_terms.append(weight * arrival_vars[tid][dest])
        
    model.Minimize(sum(objective_terms))
    
    # Solve
    solver = cp_model.CpSolver()
    # Limit time so it's fast
    solver.parameters.max_time_in_seconds = 0.1 
    status = solver.Solve(model)
    
    decisions = {}
    
    if status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        # find conflicts to generate tradeoff text
        waiting_by_track = {}
        for t in active_trains:
            if t["state"] in ("WAITING", "HELD_AT_LOOP_LINE"):
                curr_s = t["current_station"]
                next_s = t["next_station"]
                res = get_track_resource_name(curr_s, next_s, t["direction"], t["id"], local_manual_routes)
                if res:
                    if res not in waiting_by_track:
                        waiting_by_track[res] = []
                    waiting_by_track[res].append(t)
                    
        tradeoffs = {}
        for res, trains in waiting_by_track.items():
            if len(trains) > 1:
                winner = None
                losers = []
                for t in trains:
                    tid = t["id"]
                    opt_dep = solver.Value(departure_vars[tid][t["current_station"]])
                    if opt_dep <= int(current_time):
                        winner = t
                    else:
                        losers.append(t)
                
                if winner and losers:
                    loser = losers[0]
                    winner_tt = (20.0 / max(1.0, winner.get("speed", 40.0))) * 60
                    loser_tt = (20.0 / max(1.0, loser.get("speed", 40.0))) * 60
                    net = loser_tt - winner_tt
                    sign = "+" if net >= 0 else ""
                    t_text = f"Delay avoided for {winner['id']}: {loser_tt:.0f} min | Delay added to {loser['id']}: {winner_tt:.0f} min — net benefit: {sign}{net:.0f} min"
                    
                    tradeoffs[winner["id"]] = t_text
                    for l in losers:
                        tradeoffs[l["id"]] = t_text

        for train in active_trains:
            tid = train["id"]
            
            if train["state"] in ("WAITING", "HELD_AT_LOOP_LINE"):
                curr_s = train["current_station"]
                opt_dep = solver.Value(departure_vars[tid][curr_s])
                t_text = tradeoffs.get(tid)
                
                if opt_dep <= int(current_time):
                    # Proceed
                    # If track is red zone or maintenance, hold anyway unless it was rerouted
                    res_name = get_track_resource_name(curr_s, train["next_station"], train["direction"], tid, local_manual_routes)
                    if res_name in red_zones or res_name in maintenance_blocks:
                        decisions[tid] = {
                            "action": "hold",
                            "reason": f"Track {res_name} is blocked and no alternate route available. Emergency hold.",
                            "tradeoff": t_text
                        }
                    else:
                        decisions[tid] = {
                            "action": "proceed",
                            "reason": f"Optimal schedule allows immediate departure (Priority {train['priority']}).",
                            "tradeoff": t_text
                        }
                        if tid in local_auto_reroutes:
                            decisions[tid]["suggested_route"] = local_auto_reroutes[tid]
                            decisions[tid]["reason"] += f" (Auto-rerouted to {local_auto_reroutes[tid]})"
                else:
                    decisions[tid] = {
                        "action": "hold",
                        "reason": f"Held to avoid downstream conflict or yield to higher priority train.",
                        "tradeoff": t_text
                    }
    else:
        # Fallback to FCFS if solver fails
        for train in active_trains:
            if train["state"] in ("WAITING", "HELD_AT_LOOP_LINE"):
                decisions[train["id"]] = {
                    "action": "proceed", 
                    "reason": "Solver failed, falling back to FCFS.",
                    "tradeoff": None
                }
                
    return decisions
