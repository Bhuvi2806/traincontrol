import simpy
from simulator import RailwayEnvironment
import asyncio

def run_test():
    print("--- Starting Accident Logic Test ---")
    env = simpy.Environment()
    railway = RailwayEnvironment(env, mode="ai")
    
    # Spawn two trains on the same track (T12) heading UP
    railway.active_trains_state["Train-1"] = {
        "id": "Train-1", "type": "Express", "priority": 1, "direction": "UP",
        "speed": 100, "state": "MOVING", "current_track_name": "T12", "current_km": 15.0
    }
    
    railway.active_trains_state["Train-2"] = {
        "id": "Train-2", "type": "Passenger", "priority": 2, "direction": "UP",
        "speed": 60, "state": "MOVING", "current_track_name": "T12", "current_km": 20.0
    }
    
    env.process(railway.heartbeat_process())
    
    # Run for a bit to see distance warning
    env.run(until=2)
    
    print("\n[Simulation Time: 2.0] Triggering Accident...")
    # Simulate API call logic
    t1 = railway.active_trains_state["Train-1"]
    t2 = railway.active_trains_state["Train-2"]
    
    t1["state"] = "ACCIDENT - STOPPED"
    t1["speed"] = 0
    t2["state"] = "ACCIDENT - STOPPED"
    t2["speed"] = 0
    railway.red_zones["T12"] = True
    
    msg = f"Accident occurred: {t1['id']} & {t2['id']} on T12 — track blocked"
    railway.incidents_log.append({
        "time": env.now, "type": "ACCIDENT", "message": msg
    })
    
    env.run(until=5)
    
    print("\n[Simulation Time: 5.0] Triggering Resume Recovery...")
    # Simulate /resume_accident API logic
    t1["state"] = "WAITING"
    t1["status_reason"] = "Resumed (Priority Recovery)"
    
    env.process(railway.accident_monitor_process(t1["id"], t2["id"], "T12"))
    
    # Move Train-1 away artificially to test monitor
    print("Moving Train-1 away (simulating travel)...")
    
    # Move a little bit
    t1["current_km"] = 10.0
    env.run(until=10)
    
    # Move past 10km distance
    print("Train-1 reaches >10km distance from Train-2...")
    t1["current_km"] = 5.0
    env.run(until=12)
    
    print("\n--- Incidents Log ---")
    for log in railway.incidents_log:
        print(f"[{log['time']:.1f}] {log['type']}: {log['message']}")
        
    print("\n--- Final States ---")
    print(f"Train-1 State: {railway.active_trains_state['Train-1']['state']}")
    print(f"Train-2 State: {railway.active_trains_state['Train-2']['state']}")
    print(f"Red Zone on T12: {railway.red_zones.get('T12', False)}")

if __name__ == "__main__":
    run_test()
