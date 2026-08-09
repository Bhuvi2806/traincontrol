import simpy
import random
import matplotlib.pyplot as plt
import matplotlib.colors as mcolors
from dataclasses import dataclass
from typing import List, Dict

# --- Configuration ---
RANDOM_SEED = 42
random.seed(RANDOM_SEED)

# Distances in km
STATIONS = ["S1", "S2", "S3", "S4", "S5", "S6"]
STATION_DISTANCES = {
    "S1": 0, "S2": 20, "S3": 40, "S4": 60, "S5": 80, "S6": 100,
}

# Train types and their speeds (km/h)
TRAIN_TYPES = {
    "Express": {"speed": 100, "priority": 1, "color": "red"},
    "Passenger": {"speed": 60, "priority": 2, "color": "blue"},
    "Freight": {"speed": 40, "priority": 3, "color": "green"},
}

NUM_TRAINS = 15
SIM_TIME_WINDOW = 4 * 60 # 4 hours in minutes (giving it enough time for all trains to finish)

@dataclass
class TrainRecord:
    train_id: str
    train_type: str
    direction: str
    color: str
    times: List[tuple] # list of (station_name, time_min)

class RailwayEnvironment:
    def __init__(self, env):
        self.env = env
        
class RailwayEnvironment:
    def __init__(self, env, mode="baseline", scenario=None):
        self.env = env
        self.mode = mode
        self.scenario = scenario
        
        if scenario:
            global STATIONS, STATION_DISTANCES
            STATIONS = scenario.get("stations", STATIONS)
            # Assign even distances if custom stations provided
            STATION_DISTANCES = {s: i*20 for i, s in enumerate(STATIONS)}
            
        # Create resources
        self.stations = {s: simpy.Resource(self.env, capacity=4) for s in STATIONS}
        
        # Hardcoding the 6 station layout track resources (T12..T56)
        self.tracks = {
            "T12": simpy.Resource(env, capacity=1),
            "T23_UP": simpy.Resource(env, capacity=1),
            "T23_DOWN": simpy.Resource(env, capacity=1),
            "T34": simpy.Resource(env, capacity=1),
            "T45_UP": simpy.Resource(env, capacity=1),
            "T45_DOWN": simpy.Resource(env, capacity=1),
            "T56": simpy.Resource(env, capacity=1),
            "T13_BYPASS": simpy.Resource(env, capacity=1),
            "T35_BYPASS": simpy.Resource(env, capacity=1),
        }
        
        self.train_logs: List[TrainRecord] = []
        self.completed_trains = 0
        self.total_delay = 0.0
        self.safety_violations = 0
        self.active_violations = set()
        
        # Dispatcher state
        self.active_trains_state = {} 
        self.pending_requests = {} # train_id -> event
        self.train_processes = {} # train_id -> simpy.Process
        self.latest_suggestions = [] # stores latest decisions for API
        self.maintenance_blocks = {} # track_id -> bool
        self.manual_train_holds = {} # train_id -> bool
        self.manual_priorities = {} # train_id -> int
        self.weather = {"condition": "Clear", "wind": 12, "visibility": 10, "temperature": 28}
        self.signals = {
            "VNS-PRYJ": "Green",
            "PRYJ-CNB": "Green",
            "CNB-ETW": "Green",
            "ETW-ALJN": "Green",
            "ALJN-NDLS": "Green"
        }
        
        self.manual_routes = {} # train_id -> track_name
        self.proximity_alerts = [] # list of dicts
        self.red_zones = {} # track_name -> bool
        self.manual_speeds = {} # train_id -> float
        self.incidents_log = [] # list of dicts: time, type, message
        
        self.env.process(self.heartbeat_process())
        
        if self.mode in ["ai", "rl"]:
            self.env.process(self.dispatcher_process())

    def heartbeat_process(self):
        while True:
            # Update exact KM for moving trains
            for tid, t in self.active_trains_state.items():
                if t.get("state") in ["MOVING", "DELAYED", "EMERGENCY_BRAKE"] and t.get("current_station") and t.get("next_station"):
                    start_km = STATION_DISTANCES.get(t["current_station"], 0)
                    end_km = STATION_DISTANCES.get(t["next_station"], 0)
                    if t.get("speed", 0) > 0:
                        travel_time = (abs(end_km - start_km) / t["speed"]) * 60
                        if travel_time > 0 and t.get("arrival_time"):
                            start_time = t["arrival_time"] - travel_time
                            progress = (self.env.now - start_time) / travel_time
                            progress = max(0.0, min(1.0, progress))
                            t["current_km"] = start_km + (end_km - start_km) * progress
                    else:
                        # speed is 0 (emergency brake) - current_km remains unchanged
                        pass
                elif t.get("current_station"):
                    t["current_km"] = STATION_DISTANCES.get(t["current_station"], 0)
                else:
                    t["current_km"] = 0

            occupied_tracks = {}
            for tid, t in self.active_trains_state.items():
                if t.get("state") in ["MOVING", "DELAYED", "EMERGENCY_BRAKE"]:
                    t_name = t.get("current_track_name")
                    if t_name:
                        if t_name not in occupied_tracks:
                            occupied_tracks[t_name] = []
                        occupied_tracks[t_name].append(tid)
            
            # Reset proximity_speed_factor for all trains
            for tid, t in self.active_trains_state.items():
                t["proximity_speed_factor"] = 1.0

            for track_name, trains in occupied_tracks.items():
                if len(trains) > 1:
                    for i in range(len(trains)):
                        for j in range(i+1, len(trains)):
                            t1 = trains[i]
                            t2 = trains[j]
                            state1 = self.active_trains_state[t1]
                            state2 = self.active_trains_state[t2]
                            
                            km1 = state1.get("current_km", 0)
                            km2 = state2.get("current_km", 0)
                            dist = abs(km1 - km2)
                            
                            if dist <= 10.0:
                                # Proximity warning
                                msg = f"Proximity warning: {t1} & {t2} are within 10km on {track_name}"
                                # Only log once every few minutes to avoid spam (we check if recently logged)
                                if not any(log["message"] == msg for log in self.incidents_log[-30:]):
                                    self.incidents_log.append({
                                        "time": self.env.now,
                                        "type": "PROXIMITY_WARNING",
                                        "message": msg
                                    })
                                
                                # Graduated distance-based speed control
                                dir1 = state1.get("direction")
                                dir2 = state2.get("direction")
                                factor = max(0.0, dist / 10.0) # linear down to 0
                                
                                if dir1 == dir2:
                                    if dir1 == "UP": # UP is decreasing KM. Larger KM means it is following
                                        if km1 > km2:
                                            state1["proximity_speed_factor"] = min(state1.get("proximity_speed_factor", 1.0), factor)
                                        else:
                                            state2["proximity_speed_factor"] = min(state2.get("proximity_speed_factor", 1.0), factor)
                                    else: # DOWN is increasing KM. Smaller KM means it is following
                                        if km1 < km2:
                                            state1["proximity_speed_factor"] = min(state1.get("proximity_speed_factor", 1.0), factor)
                                        else:
                                            state2["proximity_speed_factor"] = min(state2.get("proximity_speed_factor", 1.0), factor)
                                else:
                                    # Converging head-on (should ideally not happen due to signals, but if it does)
                                    state1["proximity_speed_factor"] = min(state1.get("proximity_speed_factor", 1.0), factor)
                                    state2["proximity_speed_factor"] = min(state2.get("proximity_speed_factor", 1.0), factor)
            
            self.proximity_alerts = [] # Deprecated, using incidents_log now
            yield self.env.timeout(0.1)

    def accident_monitor_process(self, primary_train_id, secondary_train_id, track_name):
        """Monitors an accident recovery. Keeps secondary train stopped until primary is > 10km away."""
        while True:
            t1 = self.active_trains_state.get(primary_train_id)
            t2 = self.active_trains_state.get(secondary_train_id)
            
            if not t1 or not t2:
                break
                
            km1 = t1.get("current_km", 0)
            km2 = t2.get("current_km", 0)
            dist = abs(km1 - km2)
            
            if dist > 10.0:
                print(f"[{self.env.now:6.1f}] 🚦 ACCIDENT CLEARED: {primary_train_id} is >10km away. Resuming {secondary_train_id}.")
                if t2.get("state") == "ACCIDENT - STOPPED":
                    t2["state"] = "WAITING"
                    t2["status_reason"] = "Resumed automatically"
                if track_name in self.red_zones:
                    del self.red_zones[track_name]
                break
                
            yield self.env.timeout(1)


    def rogue_train_process(self, track_name, spawn_km, direction):
        rogue_id = f"ROGUE-{int(self.env.now)}"
        self.active_trains_state[rogue_id] = {
            "id": rogue_id,
            "type": "Freight",
            "priority": 0,
            "direction": direction,
            "speed": 80,
            "path": [],
            "state": "MOVING",
            "current_track_name": track_name,
            "current_km": spawn_km,
            "status_reason": "WARNING: WRONG WAY"
        }
        print(f"[{self.env.now:6.1f}] 🚨 ROGUE TRAIN SPAWNED on {track_name} at {spawn_km:.1f}km heading {direction}!")
        
        while True:
            t = self.active_trains_state[rogue_id]
            if t["state"] == "EMERGENCY_BRAKE":
                break
                
            # Move rogue train
            move_km = (t["speed"] / 60.0) * 1.0 # per minute
            if direction == "UP":
                t["current_km"] -= move_km
            else:
                t["current_km"] += move_km
                
            yield self.env.timeout(1)

    def get_track_resource(self, curr_station, next_station, direction, train_id, manual_override_track=None):
        idx_curr = STATIONS.index(curr_station)
        idx_next = STATIONS.index(next_station)
        
        target_track = manual_override_track
        
        if not target_track:
            if (idx_curr == 0 and idx_next == 1) or (idx_curr == 1 and idx_next == 0):
                target_track = "T12"
            elif (idx_curr == 1 and idx_next == 2) or (idx_curr == 2 and idx_next == 1):
                target_track = "T23_UP" if direction == "UP" else "T23_DOWN"
            elif (idx_curr == 2 and idx_next == 3) or (idx_curr == 3 and idx_next == 2):
                target_track = "T34"
            elif (idx_curr == 3 and idx_next == 4) or (idx_curr == 4 and idx_next == 3):
                target_track = "T45_UP" if direction == "UP" else "T45_DOWN"
            elif (idx_curr == 4 and idx_next == 5) or (idx_curr == 5 and idx_next == 4):
                target_track = "T56"
                
        if target_track and target_track in self.tracks:
            distance = 40.0 if "BYPASS" in target_track else 20.0
            return self.tracks[target_track], target_track, distance
        return None, None, 0.0

    def update_train_state(self, train_id, t_type, direction, state_status, current_station, next_station=None, arrival_time=None, path=None, status_reason=None, current_track_name=None, current_speed=None):
        base_speed = TRAIN_TYPES[t_type]["speed"]
        speed_kmh = self.manual_speeds.get(train_id, current_speed if current_speed is not None else base_speed)
        if state_status in ["EMERGENCY_BRAKE", "ACCIDENT - STOPPED", "MAINTENANCE_HOLD"]:
            speed_kmh = 0
            
        priority = self.manual_priorities.get(train_id, TRAIN_TYPES[t_type]["priority"])
        
        if train_id not in self.active_trains_state:
            self.active_trains_state[train_id] = {
                "id": train_id,
                "type": t_type,
                "priority": priority,
                "direction": direction,
                "speed": speed_kmh if state_status not in ["EMERGENCY_BRAKE", "ACCIDENT - STOPPED"] else 0,
                "path": path,
                "halt_start_time": None,
                "current_track_name": None
            }
            
        train = self.active_trains_state[train_id]
        
        # Track when a halt started
        if state_status in ["WAITING", "HELD_AT_LOOP_LINE", "MAINTENANCE_HOLD"]:
            if train.get("state") not in ["WAITING", "HELD_AT_LOOP_LINE", "MAINTENANCE_HOLD"]:
                train["halt_start_time"] = self.env.now
        else:
            train["halt_start_time"] = None
            
        # Preserve speed if in emergency brake or accident, otherwise reset it if it was 0
        if state_status not in ["EMERGENCY_BRAKE", "ACCIDENT - STOPPED"] and train.get("speed") == 0:
            train.update({
                "direction": direction,
                "state": state_status,
                "speed": speed_kmh,
                "priority": priority,
                "current_station": current_station,
                "next_station": next_station,
                "arrival_time": arrival_time,
                "status_reason": status_reason or state_status
            })
        else:
            train.update({
                "state": state_status,
                "priority": priority,
                "speed": speed_kmh,
                "current_station": current_station,
                "next_station": next_station,
                "arrival_time": arrival_time,
                "status_reason": status_reason or state_status
            })
        if current_track_name is not None:
            train["current_track_name"] = current_track_name
        if path is not None:
            train["path"] = path

    def remove_train_state(self, train_id):
        if train_id in self.active_trains_state:
            del self.active_trains_state[train_id]
            
    def dispatcher_process(self):
        while True:
            if not self.pending_requests:
                yield self.env.timeout(1)
                continue
                
            state = list(self.active_trains_state.values())
            
            if self.mode == "ai":
                # Only call AI if there's a decision to make
                if any(t.get("state") in ("WAITING", "HELD_AT_LOOP_LINE") for t in state):
                    import ai_engine
                    decisions = ai_engine.decide_precedence(self.env.now, state, self.maintenance_blocks, self.manual_routes, self.red_zones)
                else:
                    decisions = {}
            elif self.mode == "rl":
                import rl_engine
                decisions = rl_engine.decide_precedence(self.env.now, state, self.maintenance_blocks)
            else:
                decisions = {}
                
            for tid, decision in decisions.items():
                if decision.get("action") == "proceed":
                    if tid in self.pending_requests:
                        event = self.pending_requests.pop(tid)
                        if tid in self.active_trains_state:
                            self.active_trains_state[tid]["state"] = "QUEUED"
                        
                        if "suggested_route" in decision:
                            self.manual_routes[tid] = decision["suggested_route"]
                        
                        reason = decision.get("reason", "")
                        if reason and "Optimal" not in reason and "Fallback" not in reason:
                            print(f"[{self.env.now:6.1f}] Dispatcher ({self.mode}): {reason}")
                            
                        self.latest_suggestions.append({
                            "time": self.env.now,
                            "train_id": tid,
                            "action": decision.get("action"),
                            "reason": reason,
                            "tradeoff": decision.get("tradeoff")
                        })
                        
                        # Keep only the last 10 suggestions
                        if len(self.latest_suggestions) > 10:
                            self.latest_suggestions.pop(0)
                            
                        event.succeed()
                elif decision.get("action") == "hold":
                    if tid in self.active_trains_state:
                        # Update the reason in the state without changing anything else
                        self.active_trains_state[tid]["state"] = "HELD_AT_LOOP_LINE"
                        self.active_trains_state[tid]["status_reason"] = decision.get("reason", "Held by Dispatcher")
                        
                        # Add to suggestions so UI shows it in feed
                        reason = decision.get("reason", "Held by Dispatcher")
                        if not any(s["train_id"] == tid and s["reason"] == reason for s in self.latest_suggestions):
                            self.latest_suggestions.append({
                                "time": self.env.now,
                                "train_id": tid,
                                "action": "hold",
                                "reason": reason,
                                "tradeoff": decision.get("tradeoff")
                            })
                            if len(self.latest_suggestions) > 10:
                                self.latest_suggestions.pop(0)
                        
            yield self.env.timeout(1)

def train_process(env: simpy.Environment, name: str, t_type: str, direction: str, railway: RailwayEnvironment, scenario_train=None):
    speed_kmh = TRAIN_TYPES[t_type]["speed"]
    color = TRAIN_TYPES[t_type]["color"]
    
    record = TrainRecord(name, t_type, direction, color, [])
    railway.train_logs.append(record)
    
    while True:
        path = STATIONS if direction == "UP" else list(reversed(STATIONS))
        
        # If custom schedule is given, respect departure times on FIRST run only
        start_delay = 0
        if scenario_train and not hasattr(record, "started"):
            start_delay = scenario_train["schedule"].get(path[0], {}).get("dep", 0)
            record.started = True
        
        # 0. Initial state - if waiting for scheduled departure
        if start_delay > env.now:
            h = int(start_delay // 60)
            m = int(start_delay % 60)
            railway.update_train_state(
                name, t_type, direction, 
                state_status="HALTED_AT_STATION", 
                current_station=path[0], 
                next_station=path[1] if len(path) > 1 else None,
                path=path,
                status_reason=f"Scheduled dep at {h:02d}:{m:02d}"
            )
            yield env.timeout(start_delay - env.now)
        
        total_distance = abs(STATION_DISTANCES[path[-1]] - STATION_DISTANCES[path[0]])
        min_time_hr = total_distance / speed_kmh
        min_time_min = min_time_hr * 60.0
        
        start_time = env.now
        print(f"[{env.now:6.1f}] {name} ({t_type}, {direction}) starting journey at {path[0]}")
        record.times.append((path[0], env.now))
        
        if name in railway.active_trains_state:
            railway.active_trains_state[name]["start_time"] = start_time
        
        curr_station_req = railway.stations[path[0]].request()
        yield curr_station_req
        
        curr_idx = 0
        while curr_idx < len(path) - 1:
            curr_station = path[curr_idx]
            
            # Determine next_station based on route choice
            next_station = path[curr_idx + 1]
            target_track = None
            
            manual = railway.manual_routes.get(name)
            if manual == "T13_BYPASS" and ((curr_station == "S1" and direction == "UP") or (curr_station == "S3" and direction == "DOWN")):
                next_station = "S3" if direction == "UP" else "S1"
                target_track = "T13_BYPASS"
            elif manual == "T35_BYPASS" and ((curr_station == "S3" and direction == "UP") or (curr_station == "S5" and direction == "DOWN")):
                next_station = "S5" if direction == "UP" else "S3"
                target_track = "T35_BYPASS"
            elif manual in ["T23_UP", "T23_DOWN"] and ((curr_station == "S2" and path[curr_idx + 1] == "S3") or (curr_station == "S3" and path[curr_idx + 1] == "S2")):
                target_track = manual
            elif manual in ["T45_UP", "T45_DOWN"] and ((curr_station == "S4" and path[curr_idx + 1] == "S5") or (curr_station == "S5" and path[curr_idx + 1] == "S4")):
                target_track = manual
                
            track_res, track_name, distance = railway.get_track_resource(curr_station, next_station, direction, name, manual_override_track=target_track)
            travel_time_min = (distance / speed_kmh) * 60.0
            
            # 0. Manual Hold Check
            while railway.manual_train_holds.get(name, False) or railway.active_trains_state.get(name, {}).get("state") == "EMERGENCY_BRAKE":
                if railway.mode in ["ai", "rl"] and not railway.active_trains_state.get(name, {}).get("state") == "EMERGENCY_BRAKE":
                    railway.update_train_state(
                        name, t_type, direction, 
                        state_status="MANUAL_HOLD", 
                        current_station=curr_station, 
                        next_station=next_station,
                        path=path[curr_idx:],
                        status_reason="EMERGENCY STOP (Manual)",
                        current_track_name=track_name
                    )
                yield env.timeout(1)
    
            # 0.5. AI Dispatcher check
            if railway.mode in ["ai", "rl"]:
                railway.update_train_state(
                    name, t_type, direction, 
                    state_status="WAITING", 
                    current_station=curr_station, 
                    next_station=next_station,
                    path=path[curr_idx:],
                    status_reason="Waiting for Dispatch",
                    current_track_name=track_name
                )
                proceed_event = env.event()
                railway.pending_requests[name] = proceed_event
                yield proceed_event
                
                # Recalculate track_res and next_station in case AI changed the manual_route
                manual = railway.manual_routes.get(name)
                if manual == "T13_BYPASS" and ((curr_station == "S1" and direction == "UP") or (curr_station == "S3" and direction == "DOWN")):
                    next_station = "S3" if direction == "UP" else "S1"
                    target_track = "T13_BYPASS"
                elif manual == "T35_BYPASS" and ((curr_station == "S3" and direction == "UP") or (curr_station == "S5" and direction == "DOWN")):
                    next_station = "S5" if direction == "UP" else "S3"
                    target_track = "T35_BYPASS"
                elif manual in ["T23_UP", "T23_DOWN"] and ((curr_station == "S2" and path[curr_idx + 1] == "S3") or (curr_station == "S3" and path[curr_idx + 1] == "S2")):
                    target_track = manual
                elif manual in ["T45_UP", "T45_DOWN"] and ((curr_station == "S4" and path[curr_idx + 1] == "S5") or (curr_station == "S5" and path[curr_idx + 1] == "S4")):
                    target_track = manual
                    
                track_res, track_name, distance = railway.get_track_resource(curr_station, next_station, direction, name, manual_override_track=target_track)
                travel_time_min = (distance / speed_kmh) * 60.0
            
            # 1. Maintenance Check (Baseline & AI must both wait if blocked)
            track_name_real = [n for n, res in railway.tracks.items() if res == track_res][0]
            if railway.maintenance_blocks.get(track_name_real, False) or railway.red_zones.get(track_name_real, False):
                reason_text = f"Track segment {track_name_real} blocked."
                if railway.mode in ["ai", "rl"]:
                    railway.latest_suggestions.append({
                        "time": env.now,
                        "train_id": name,
                        "action": "hold",
                        "reason": f"Track segment {curr_station}-{next_station} ({track_name_real}) blocked — holding {name} at {curr_station}"
                    })
                
                railway.update_train_state(
                    name, t_type, direction, 
                    state_status="MAINTENANCE_HOLD", 
                    current_station=curr_station, 
                    next_station=next_station,
                    status_reason=reason_text,
                    current_track_name=track_name
                )
                yield env.timeout(1)
                continue
    
            # 2. Request the track segment
            track_req = track_res.request()
            yield track_req
            
            # 3. Release current station
            railway.stations[curr_station].release(curr_station_req)
            
            print(f"[{env.now:6.1f}] {name} departing {curr_station} -> {next_station}")
            
            # 4. Travel segment with manual hold checks and crossing checks
            remaining_time = travel_time_min
            while remaining_time > 0:
                current_train_state = railway.active_trains_state.get(name, {}).get("state")
                if current_train_state in ["EMERGENCY_BRAKE", "ACCIDENT - STOPPED"]:
                    yield env.timeout(1)
                    continue
                    
                if railway.manual_train_holds.get(name, False):
                    if railway.mode in ["ai", "rl"]:
                        railway.update_train_state(
                            name, t_type, direction, 
                            state_status="MANUAL_HOLD", 
                            current_station=curr_station, 
                            next_station=next_station,
                            arrival_time=None,
                            path=path[curr_idx+1:],
                            status_reason="EMERGENCY STOP (Manual)",
                            current_track_name=track_name
                        )
                    yield env.timeout(1)
                    continue
                    
                speed_modifier = 1.0
                if hasattr(railway, "weather") and railway.weather:
                    if railway.weather.get("visibility", 10) <= 5.0:
                        speed_modifier = min(50.0 / TRAIN_TYPES[t_type]["speed"], 1.0)
                        
                # 4.a Maintenance check while moving
                track_name_real = [n for n, res in railway.tracks.items() if res == track_res][0]
                while railway.maintenance_blocks.get(track_name_real, False):
                    reason_text = f"Track {track_name_real} blocked (Maintenance)"
                    if railway.mode in ["ai", "rl"]:
                        railway.update_train_state(
                            name, t_type, direction, 
                            state_status="MAINTENANCE_HOLD", 
                            current_station=curr_station, 
                            next_station=next_station,
                            status_reason=reason_text,
                            current_track_name=track_name,
                            current_speed=0
                        )
                    yield env.timeout(1)
                        
                step = min(1.0, remaining_time)
                
                waiting_at_signal = False
                signal_reason = ""
                st_codes = {"S1": "VNS", "S2": "PRYJ", "S3": "CNB", "S4": "ETW", "S5": "ALJN", "S6": "NDLS"}
                if curr_station in st_codes and next_station in st_codes:
                    seg_id1 = f"{st_codes[curr_station]}-{st_codes[next_station]}"
                    seg_id2 = f"{st_codes[next_station]}-{st_codes[curr_station]}"
                    if railway.signals.get(seg_id1) == "Red" or railway.signals.get(seg_id2) == "Red":
                        waiting_at_signal = True
                        signal_reason = f"Red signal on {seg_id1 if seg_id1 in railway.signals else seg_id2}"
                            
                if waiting_at_signal:
                    if railway.mode in ["ai", "rl"]:
                        railway.update_train_state(
                            name, t_type, direction, 
                            state_status="WAITING_AT_SIGNAL", 
                            current_station=curr_station, 
                            next_station=next_station,
                            arrival_time=None,
                            path=path[curr_idx+1:],
                            status_reason=signal_reason,
                            current_track_name=track_name
                        )
                    yield env.timeout(1)
                    continue
    
                prox_factor = railway.active_trains_state.get(name, {}).get("proximity_speed_factor", 1.0)
                combined_modifier = speed_modifier * prox_factor
                
                if combined_modifier < 0.01:
                    # Effectively stopped due to proximity or accident (if state changed externally)
                    if railway.mode in ["ai", "rl"] and railway.active_trains_state.get(name, {}).get("state") != "ACCIDENT - STOPPED":
                        railway.update_train_state(
                            name, t_type, direction, 
                            state_status="PROXIMITY_HOLD", 
                            current_station=curr_station, 
                            next_station=next_station,
                            arrival_time=None,
                            path=path[curr_idx+1:],
                            status_reason="Following too close (graduated stop)",
                            current_track_name=track_name,
                            current_speed=0
                        )
                    yield env.timeout(1)
                    continue
    
                if railway.mode in ["ai", "rl"]:
                    arrival_time_est = env.now + (remaining_time / combined_modifier)
                    actual_speed = TRAIN_TYPES[t_type]["speed"] * combined_modifier
                    railway.update_train_state(
                        name, t_type, direction, 
                        state_status="MOVING", 
                        current_station=curr_station, 
                        next_station=next_station,
                        arrival_time=arrival_time_est,
                        path=path[curr_idx+1:],
                        status_reason="Weather Reduced Speed" if speed_modifier < 1.0 else ("Proximity Reduced Speed" if prox_factor < 1.0 else "In Transit"),
                        current_track_name=track_name,
                        current_speed=actual_speed
                    )
                try:
                    yield env.timeout(step / combined_modifier)
                    remaining_time -= step
                except simpy.Interrupt as interrupt:
                    delay_mins = float(interrupt.cause)
                    print(f"[{env.now:6.1f}] ⚠️ DISRUPTION: {name} delayed by {delay_mins} mins!")
                    if railway.mode in ["ai", "rl"]:
                        railway.update_train_state(
                            name, t_type, direction,
                            state_status="DELAYED",
                            current_station=curr_station,
                            arrival_time=env.now + (remaining_time / combined_modifier) + delay_mins,
                            path=path[curr_idx:]
                        )
                    yield env.timeout(delay_mins)
            
            # 4. Request the next station (Home Signal)
            next_station_req = railway.stations[next_station].request()
            yield next_station_req
            
            # 5. Arrive at next station
            railway.tracks[track_name_real].release(track_req)
            curr_station_req = next_station_req
            
            print(f"[{env.now:6.1f}] {name} arrived at {next_station}")
            record.times.append((next_station, env.now))
            
            # Advance index
            if next_station in path:
                curr_idx = path.index(next_station)
            else:
                curr_idx += 1
            
            if curr_idx < len(path) - 1:
                if scenario_train:
                    halts = scenario_train.get("halts", path)
                    if next_station in halts:
                        railway.update_train_state(name, t_type, direction, "HALTED_AT_STATION", current_station=next_station, status_reason=f"Halted at {next_station}")
                        dep_time = scenario_train.get("schedule", {}).get(next_station, {}).get("dep", env.now)
                        if dep_time > env.now and not hasattr(record, f"halted_{next_station}"):
                            setattr(record, f"halted_{next_station}", True)
                            yield env.timeout(dep_time - env.now)
                        else:
                            yield env.timeout(1) # Minimum halt time
                    else:
                        # Skip halt
                        pass
                else:
                    pass # Baseline random trains do not halt
    
            
        railway.stations[path[-1]].release(curr_station_req)
        
        end_time = env.now
        actual_time_min = end_time - start_time
        delay = actual_time_min - min_time_min
        
        railway.completed_trains += 1
        railway.total_delay += delay
        print(f"[{env.now:6.1f}] {name} REACHED DESTINATION. Actual: {actual_time_min:.1f}m, Min: {min_time_min:.1f}m, Delay: {delay:.1f}m")
        
        # Endless loop logic: Wait 30 mins at destination and return
        railway.update_train_state(name, t_type, direction, "HALTED_AT_DESTINATION", current_station=path[-1], status_reason="Turnaround layover (30m)")
        yield env.timeout(30)
        
        # Reverse direction for the next loop iteration
        direction = "DOWN" if direction == "UP" else "UP"

def train_generator(env, railway):
    if railway.scenario:
        # Spawn trains according to the scenario configuration
        for train in railway.scenario.get("trains", []):
            name = train["id"]
            t_type = train["type"]
            direction = train["direction"]
            process = env.process(train_process(env, name, t_type, direction, railway, scenario_train=train))
            railway.train_processes[name] = process
        return

    # Set seed so all modes see the exact same train generation schedule
    random.seed(RANDOM_SEED)
    
    for i in range(NUM_TRAINS):
        t_type = random.choice(list(TRAIN_TYPES.keys()))
        direction = random.choice(["UP", "DOWN"])
        name = f"Train-{i+1}"
        
        process = env.process(train_process(env, name, t_type, direction, railway))
        railway.train_processes[name] = process
        
        inter_arrival = random.uniform(5, 25)
        yield env.timeout(inter_arrival)

def plot_schedule(train_logs: List[TrainRecord], mode: str):
    plt.figure(figsize=(12, 8))
    
    for record in train_logs:
        times = [t[1] for t in record.times]
        dists = [STATION_DISTANCES[t[0]] for t in record.times]
        
        if len(times) > 1:
            plt.plot(times, dists, marker='o', markersize=4, label=f"{record.train_type}", 
                     color=record.color, linewidth=2, alpha=0.7)
            
            plt.text(times[0], dists[0], record.train_id, fontsize=8, color=record.color,
                     verticalalignment='bottom', horizontalalignment='right')
    
    for s_name, dist in STATION_DISTANCES.items():
        plt.axhline(y=dist, color='gray', linestyle='--', linewidth=0.5)
        plt.text(-10, dist, s_name, verticalalignment='center')
        
    handles, labels = plt.gca().get_legend_handles_labels()
    by_label = dict(zip(labels, handles))
    plt.legend(by_label.values(), by_label.keys(), title="Train Types", loc="upper right")
    
    title_mode = mode.upper() if mode != "ai" else "AI (CP-SAT)"
    plt.title(f"Railway Train Schedule - {title_mode}")
    plt.xlabel("Simulation Time (minutes)")
    plt.ylabel("Distance (km)")
    plt.grid(True, alpha=0.3)
    plt.tight_layout()
    plt.savefig(f"schedule_{mode}.png", dpi=300)
    print(f"\nSaved stringline diagram to schedule_{mode}.png")

def main(mode="baseline"):
    print(f"\nInitializing Railway Simulator (Mode: {mode.upper()})...")
    env = simpy.Environment()
    railway = RailwayEnvironment(env, mode=mode)
    
    env.process(train_generator(env, railway))
    
    env.run(until=1440)
    
    print(f"\n--- Simulation Summary ({mode.upper()}) ---")
    print(f"Total Trains Generated: {NUM_TRAINS}")
    print(f"Completed Trains: {railway.completed_trains}")
    
    avg_delay = 0
    if railway.completed_trains > 0:
        avg_delay = railway.total_delay / railway.completed_trains
        print(f"Average Delay per Completed Train: {avg_delay:.2f} minutes")
    else:
        print("No trains completed their journey within the simulation window.")
        
    plot_schedule(railway.train_logs, mode)
    return railway.completed_trains, avg_delay

if __name__ == "__main__":
    import sys
    mode = sys.argv[1] if len(sys.argv) > 1 else "baseline"
    main(mode)
