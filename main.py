from fastapi import FastAPI, WebSocket, WebSocketDisconnect, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import asyncio
import simpy
from typing import Dict, Any, List, Optional

import simulator

app = FastAPI(title="Railway Traffic Control Simulator API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class SimState:
    def __init__(self):
        self.env = None
        self.railway = None
        self.running = False
        self.task = None
        self.active_websockets: List[WebSocket] = []
        self.speed_multiplier = 1

sim_state = SimState()

class StartPayload(BaseModel):
    mode: str = "ai"
    scenario: Optional[Dict[str, Any]] = None

class DisruptPayload(BaseModel):
    train_id: str
    delay_mins: float

class MaintenancePayload(BaseModel):
    segment_id: str
    status: bool

class SpeedPayload(BaseModel):
    multiplier: int

class OverridePayload(BaseModel):
    train_id: str
    action: str # "STOP" or "RESUME"

class SignalPayload(BaseModel):
    signal_id: str
    status: bool # True = RED, False = GREEN

class SetRoutePayload(BaseModel):
    train_id: str
    route: str

class ResumeEmergencyPayload(BaseModel):
    track_name: str

class PriorityPayload(BaseModel):
    train_id: str
    priority: int

class AccidentPayload(BaseModel):
    t1_id: str
    t2_id: str
    track_name: str

class ResumeAccidentPayload(BaseModel):
    track_name: str

async def simulation_loop():
    """Background task to advance the SimPy environment and broadcast updates."""
    last_broadcast_time = -1
    
    while sim_state.running and sim_state.env.peek() != simpy.core.Infinity and sim_state.env.now < 1440:
        if sim_state.speed_multiplier == 0:
            await broadcast_state()
            await asyncio.sleep(0.5)
            continue
            
        try:
            sim_state.env.step()
        except Exception as e:
            import traceback
            traceback.print_exc()
            print("SIMULATION CRASHED:", e)
            sim_state.running = False
        # Broadcast state much more frequently (every ~0.1 sim minutes)
        if sim_state.env.now - last_broadcast_time >= 0.1:
            last_broadcast_time = sim_state.env.now
            await broadcast_state()
            
            # Base speed (1x) = 1 sim minute per 60 real seconds => 0.1 sim minute = 6 real seconds
            # But the user wants "realistic full day" so 1x can be faster (e.g. 1 sim minute = 1 real second).
            # Let's say 1x means 1 sim minute = 1 real second. So 0.1 sim minute = 0.1s sleep.
            # If speed is 10x, sleep is 0.01s.
            base_sleep = 0.1
            sleep_time = base_sleep / max(1, sim_state.speed_multiplier)
            await asyncio.sleep(sleep_time)
            
    sim_state.running = False
    await broadcast_state() # final state

async def broadcast_state():
    if not sim_state.active_websockets or not sim_state.railway:
        return
        
    # Calculate exact KM for moving trains right before sending
    enriched_trains = {}
    
    # We need to know station positions for KM calculation
    stations = getattr(simulator, 'STATIONS', [])
    station_distances = getattr(simulator, 'STATION_DISTANCES', {})
    
    for tid, t in sim_state.railway.active_trains_state.items():
        t_copy = dict(t)
        if t["state"] in ["MOVING", "DELAYED"] and t["current_station"] and t["next_station"]:
            start_km = station_distances.get(t["current_station"], 0)
            end_km = station_distances.get(t["next_station"], 0)
            
            if t.get("speed", 0) > 0:
                travel_time = (abs(end_km - start_km) / t["speed"]) * 60
                if travel_time > 0 and t.get("arrival_time"):
                    start_time = t["arrival_time"] - travel_time
                    progress = (sim_state.env.now - start_time) / travel_time
                    progress = max(0.0, min(1.0, progress))
                    t_copy["current_km"] = start_km + (end_km - start_km) * progress
                elif "current_km" in t:
                    t_copy["current_km"] = t["current_km"]
                else:
                    t_copy["current_km"] = start_km
            elif "current_km" in t:
                t_copy["current_km"] = t["current_km"]
            else:
                t_copy["current_km"] = start_km
        elif "current_km" in t:
            t_copy["current_km"] = t["current_km"]
        elif t["current_station"]:
            t_copy["current_km"] = station_distances.get(t["current_station"], 0)
        else:
            t_copy["current_km"] = 0
            
        enriched_trains[tid] = t_copy
        
    state_payload = {
        "time": sim_state.env.now,
        "mode": sim_state.railway.mode,
        "trains": enriched_trains,
        "completed": sim_state.railway.completed_trains,
        "total_delay": sim_state.railway.total_delay,
        "safety_violations": sim_state.railway.safety_violations,
        "maintenance_blocks": getattr(sim_state.railway, 'maintenance_blocks', {}),
        "speed_multiplier": sim_state.speed_multiplier,
        "proximity_alerts": getattr(sim_state.railway, 'proximity_alerts', []),
        "red_zones": getattr(sim_state.railway, 'red_zones', {}),
        "incidents_log": getattr(sim_state.railway, 'incidents_log', [])
    }
    
    disconnected = []
    for ws in sim_state.active_websockets:
        try:
            await ws.send_json(state_payload)
        except Exception:
            disconnected.append(ws)
            
    for ws in disconnected:
        if ws in sim_state.active_websockets:
            sim_state.active_websockets.remove(ws)

@app.post("/simulation/start")
async def start_simulation(payload: StartPayload):
    if sim_state.running:
        sim_state.running = False
        if sim_state.task:
            await sim_state.task
            
    sim_state.env = simpy.Environment()
    sim_state.railway = simulator.RailwayEnvironment(sim_state.env, mode=payload.mode, scenario=payload.scenario)
    sim_state.env.process(simulator.train_generator(sim_state.env, sim_state.railway))
    
    sim_state.running = True
    sim_state.task = asyncio.create_task(simulation_loop())
    
    return {"status": "started", "mode": payload.mode}

def run_sim(mode, scenario):
    env = simpy.Environment()
    railway = simulator.RailwayEnvironment(env, mode=mode, scenario=scenario)
    env.process(simulator.train_generator(env, railway))
    env.run(until=1440)
    comp = railway.completed_trains
    avg_del = (railway.total_delay / comp) if comp > 0 else 0
    return comp, avg_del

@app.post("/simulation/compare")
async def run_comparison(payload: StartPayload):
    # Run Baseline in background thread
    comp_base, avg_del_base = await asyncio.to_thread(run_sim, "baseline", payload.scenario)
    
    # Run AI in background thread
    comp_ai, avg_del_ai = await asyncio.to_thread(run_sim, "ai", payload.scenario)
    
    total_trains = len(payload.scenario.get("trains", [])) if payload.scenario else simulator.NUM_TRAINS
    
    return {
        "baseline": {
            "throughput": comp_base,
            "avg_delay": avg_del_base,
            "total_trains": total_trains
        },
        "ai": {
            "throughput": comp_ai,
            "avg_delay": avg_del_ai,
            "total_trains": total_trains
        }
    }

@app.get("/simulation/state")
async def get_state():
    if not sim_state.railway:
        return {"status": "not running"}
    return {
        "time": sim_state.env.now,
        "trains": sim_state.railway.active_trains_state,
        "signals": sim_state.railway.signals
    }

@app.get("/simulation/metrics")
async def get_metrics():
    if not sim_state.railway:
        return {"status": "not running"}
    
    avg_delay = 0
    if sim_state.railway.completed_trains > 0:
        avg_delay = sim_state.railway.total_delay / sim_state.railway.completed_trains
        
    return {
        "throughput": sim_state.railway.completed_trains,
        "average_delay_mins": avg_delay,
        "total_delay": sim_state.railway.total_delay,
        "safety_violations": sim_state.railway.safety_violations
    }

@app.get("/simulation/suggestions")
async def get_suggestions():
    if not sim_state.railway:
        return {"status": "not running"}
    return {"suggestions": sim_state.railway.latest_suggestions}

@app.post("/simulation/disrupt")
async def disrupt_simulation(payload: DisruptPayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
        
    train_id = payload.train_id
    if train_id in sim_state.railway.train_processes:
        process = sim_state.railway.train_processes[train_id]
        process.interrupt(cause=payload.delay_mins)
        return {"status": "disrupted", "train_id": train_id, "delay": payload.delay_mins}
        
    raise HTTPException(status_code=404, detail="Train not found or not active")

@app.post("/simulation/override_train")
async def override_train(payload: OverridePayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
        
    train_id = payload.train_id
    if train_id in sim_state.railway.active_trains_state:
        t = sim_state.railway.active_trains_state[train_id]
        if payload.action == "STOP":
            sim_state.railway.manual_train_holds[train_id] = True
            t["speed"] = 0
            t["state"] = "MANUAL_HOLD"
            t["status_reason"] = "EMERGENCY STOP (Manual)"
            return {"status": "success", "action": "stopped"}
        elif payload.action == "RESUME":
            sim_state.railway.manual_train_holds[train_id] = False
            
            if t.get("state") == "EMERGENCY_BRAKE":
                t["state"] = "WAITING"
                t["status_reason"] = "Resumed manually"
                track_name = t.get("current_track_name")
                if track_name and track_name in sim_state.railway.red_zones:
                    del sim_state.railway.red_zones[track_name]
                    
                # Also resume ANY OTHER train in emergency brake on this track, since red zone is cleared
                for other_tid, other_t in sim_state.railway.active_trains_state.items():
                    if other_t.get("state") == "EMERGENCY_BRAKE" and other_t.get("current_track_name") == track_name:
                        other_t["state"] = "WAITING"
                        other_t["status_reason"] = "Resumed manually"
            elif t.get("state") == "MANUAL_HOLD":
                # If current_station is not in path, it means it's midway on a track
                if t.get("path") and t.get("current_station") not in t.get("path"):
                    t["state"] = "MOVING"
                else:
                    t["state"] = "WAITING"
                t["status_reason"] = "Resumed manually"
                        
            return {"status": "success", "action": "resumed"}
            
    raise HTTPException(status_code=404, detail="Train not found")

@app.post("/simulation/spawn_rogue")
async def spawn_rogue():
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
        
    # Find a currently moving train to target
    target_train = None
    for tid, t in sim_state.railway.active_trains_state.items():
        if t.get("state") in ["MOVING", "DELAYED"] and t.get("current_track_name"):
            target_train = t
            break
            
    # Fallback to any train if none are moving
    if not target_train and sim_state.railway.active_trains_state:
        target_train = list(sim_state.railway.active_trains_state.values())[0]
            
    if not target_train:
        raise HTTPException(status_code=400, detail="No active trains to target")
        
    track_name = target_train.get("current_track_name", "Main_Track_1")
    
    # Calculate exact current_km
    stations = getattr(simulator, 'STATIONS', [])
    station_distances = getattr(simulator, 'STATION_DISTANCES', {})
    start_km = station_distances.get(target_train.get("current_station"), 0)
    end_km = station_distances.get(target_train.get("next_station", ""), 0)
    curr_km = start_km
    
    if target_train.get("speed", 0) > 0 and target_train.get("arrival_time"):
        travel_time = (abs(end_km - start_km) / target_train["speed"]) * 60
        if travel_time > 0:
            start_time = target_train["arrival_time"] - travel_time
            progress = (sim_state.env.now - start_time) / travel_time
            progress = max(0.0, min(1.0, progress))
            curr_km = start_km + (end_km - start_km) * progress
            
    # Spawn rogue train ~5km ahead, heading opposite
    rogue_dir = "DOWN" if target_train.get("direction") == "UP" else "UP"
    spawn_km = curr_km + 5.0 if target_train.get("direction") == "UP" else curr_km - 5.0
    
    sim_state.railway.env.process(sim_state.railway.rogue_train_process(track_name, spawn_km, rogue_dir))
    return {"status": "success", "message": f"Spawned rogue train on {track_name}"}

@app.post("/simulation/maintenance")
async def toggle_maintenance(payload: MaintenancePayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
    sim_state.railway.maintenance_blocks[payload.segment_id] = payload.status
    
    sim_state.railway.incidents_log.append({
        "time": sim_state.env.now,
        "type": "MAINTENANCE",
        "message": f"Maintenance on {payload.segment_id} {'activated' if payload.status else 'deactivated'}."
    })
    
    return {"status": "success", "segment": payload.segment_id, "state": payload.status}

class WeatherPayload(BaseModel):
    condition: str
    wind: float
    visibility: float
    temperature: float

@app.post("/simulation/weather")
async def update_weather(payload: WeatherPayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
    
    sim_state.railway.weather = {
        "condition": payload.condition,
        "wind": payload.wind,
        "visibility": payload.visibility,
        "temperature": payload.temperature
    }
    
    sim_state.railway.incidents_log.append({
        "time": sim_state.env.now,
        "type": "WEATHER",
        "message": f"Weather updated: {payload.condition}, visibility {payload.visibility}km"
    })
    return {"status": "success"}

class RTISPayload(BaseModel):
    train_id: str
    speed: float
    heading: float

@app.post("/simulation/rtis")
async def update_rtis(payload: RTISPayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
        
    sim_state.railway.manual_speeds[payload.train_id] = payload.speed
    return {"status": "success", "train_id": payload.train_id, "speed": payload.speed}

class SignalPayload(BaseModel):
    signal_id: str
    status: str # "Red", "Yellow", "Green"

@app.post("/simulation/signal")
async def toggle_signal(payload: SignalPayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
    sim_state.railway.signals[payload.signal_id] = payload.status
    
    sim_state.railway.incidents_log.append({
        "time": sim_state.env.now,
        "type": "SIGNAL",
        "message": f"Segment {payload.signal_id} turned {'RED' if payload.status else 'GREEN'}."
    })
    
    return {"status": "success", "signal": payload.signal_id, "blocked": payload.status}

@app.post("/simulation/priority")
async def override_priority(payload: PriorityPayload):
    if not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
    
    if payload.priority == 0:
        if payload.train_id in sim_state.railway.manual_priorities:
            del sim_state.railway.manual_priorities[payload.train_id]
        # Revert to default priority
        if payload.train_id in sim_state.railway.active_trains_state:
            t_type = sim_state.railway.active_trains_state[payload.train_id]["type"]
            default_pri = simulator.TRAIN_TYPES.get(t_type, {}).get("priority", 2)
            sim_state.railway.active_trains_state[payload.train_id]["priority"] = default_pri
    else:
        sim_state.railway.manual_priorities[payload.train_id] = payload.priority
        if payload.train_id in sim_state.railway.active_trains_state:
            old_pri = sim_state.railway.active_trains_state[payload.train_id]["priority"]
            sim_state.railway.active_trains_state[payload.train_id]["priority"] = payload.priority
            sim_state.railway.incidents_log.append({
                "time": sim_state.env.now,
                "type": "PRIORITY_CHANGE",
                "message": f"Train {payload.train_id} priority changed to {payload.priority}."
            })
        
    return {"status": "success", "train_id": payload.train_id, "priority": payload.priority}

@app.post("/simulation/speed")
async def change_speed(payload: SpeedPayload):
    if not sim_state.running:
        raise HTTPException(status_code=400, detail="Simulation not running")
    sim_state.speed_multiplier = payload.multiplier
    return {"status": "success", "speed_multiplier": sim_state.speed_multiplier}

@app.post("/simulation/set_route")
async def set_route(payload: SetRoutePayload):
    if not sim_state.running or not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
    sim_state.railway.manual_routes[payload.train_id] = payload.route
    return {"status": "success", "train": payload.train_id, "route": payload.route}

@app.post("/simulation/resume_emergency")
async def resume_emergency(payload: ResumeEmergencyPayload):
    if not sim_state.running or not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
    
    track_name = payload.track_name
    if track_name in sim_state.railway.red_zones:
        del sim_state.railway.red_zones[track_name]
        
    for tid, t in sim_state.railway.active_trains_state.items():
        if t.get("state") == "EMERGENCY_BRAKE" and t.get("current_track_name") == track_name:
            t["state"] = "WAITING"
            t["status_reason"] = "Resumed from Emergency"
            
    return {"status": "success", "track": track_name}

@app.post("/simulation/accident")
async def simulate_accident(payload: AccidentPayload):
    if not sim_state.running or not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
        
    t1 = sim_state.railway.active_trains_state.get(payload.t1_id)
    t2 = sim_state.railway.active_trains_state.get(payload.t2_id)
    
    if not t1 or not t2:
        raise HTTPException(status_code=404, detail="One or both trains not found")
        
    if t1.get("current_track_name") != payload.track_name or t2.get("current_track_name") != payload.track_name:
        raise HTTPException(status_code=400, detail="Trains must be on the specified track")
        
    t1["state"] = "ACCIDENT - STOPPED"
    t1["speed"] = 0
    t1["status_reason"] = "ACCIDENT - STOPPED"
    
    t2["state"] = "ACCIDENT - STOPPED"
    t2["speed"] = 0
    t2["status_reason"] = "ACCIDENT - STOPPED"
    
    sim_state.railway.red_zones[payload.track_name] = True
    
    msg = f"Accident occurred: {payload.t1_id} & {payload.t2_id} on {payload.track_name} — track blocked"
    sim_state.railway.incidents_log.append({
        "time": sim_state.env.now,
        "type": "ACCIDENT",
        "message": msg
    })
    
    return {"status": "success", "message": msg}

@app.post("/simulation/resume_accident")
async def resume_accident(payload: ResumeAccidentPayload):
    if not sim_state.running or not sim_state.railway:
        raise HTTPException(status_code=400, detail="Simulation not running")
        
    track_name = payload.track_name
    
    accident_trains = []
    for tid, t in sim_state.railway.active_trains_state.items():
        if t.get("state") == "ACCIDENT - STOPPED" and t.get("current_track_name") == track_name:
            accident_trains.append(t)
            
    if len(accident_trains) < 2:
        return {"status": "error", "message": "Could not find two accident trains on this track"}
        
    # Determine priority (lower number is higher priority, usually 1=Express, 2=Passenger, etc.)
    t1 = accident_trains[0]
    t2 = accident_trains[1]
    
    p1 = t1.get("priority", 99)
    p2 = t2.get("priority", 99)
    
    if p1 < p2:
        primary, secondary = t1, t2
    elif p2 < p1:
        primary, secondary = t2, t1
    else:
        primary, secondary = t1, t2 # equal priority, just pick first
        
    primary["state"] = "WAITING"
    primary["status_reason"] = "Resumed (Priority Recovery)"
    
    sim_state.railway.env.process(
        sim_state.railway.accident_monitor_process(primary["id"], secondary["id"], track_name)
    )
    
    msg = f"Recovery initiated: {primary['id']} resumed. {secondary['id']} waiting for clearance."
    sim_state.railway.incidents_log.append({
        "time": sim_state.env.now,
        "type": "RECOVERY",
        "message": msg
    })
    
    return {"status": "success", "primary": primary["id"], "secondary": secondary["id"]}

@app.websocket("/ws/live")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    sim_state.active_websockets.append(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        if websocket in sim_state.active_websockets:
            sim_state.active_websockets.remove(websocket)
