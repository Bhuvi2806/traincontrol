import simpy
import simulator
from simulator import RailwayEnvironment, train_generator
import time

def run_test():
    env = simpy.Environment()
    railway = RailwayEnvironment(env, mode="ai", scenario=None)
    env.process(train_generator(env, railway))
    
    # Run for a bit
    env.run(until=10)
    
    # Get active train
    trains = railway.active_trains_state
    if not trains:
        print("No trains!")
        return
        
    tid = list(trains.keys())[0]
    t = trains[tid]
    print(f"[{env.now}] Selected train: {tid}, State: {t['state']}, at {t['current_station']}")
    
    # Apply emergency stop
    print("Applying MANUAL_HOLD...")
    railway.manual_train_holds[tid] = True
    t["speed"] = 0
    t["state"] = "MANUAL_HOLD"
    t["status_reason"] = "EMERGENCY STOP (Manual)"
    
    # Run a bit more to see if it crashes
    try:
        env.run(until=20)
        print(f"[{env.now}] Train state after stop: {t['state']}")
    except Exception as e:
        import traceback
        traceback.print_exc()
        print("CRASHED during stop:", e)
        return
        
    # Resume
    print("Resuming...")
    railway.manual_train_holds[tid] = False
    if t.get("state") == "MANUAL_HOLD":
        if t.get("path") and t.get("current_station") not in t.get("path"):
            t["state"] = "MOVING"
        else:
            t["state"] = "WAITING"
        t["status_reason"] = "Resumed manually"
        
    try:
        env.run(until=30)
        print(f"[{env.now}] Train state after resume: {t['state']}")
    except Exception as e:
        import traceback
        traceback.print_exc()
        print("CRASHED during resume:", e)
        
if __name__ == "__main__":
    run_test()
