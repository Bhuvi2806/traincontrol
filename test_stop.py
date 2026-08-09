import requests
import time

URL = "http://127.0.0.1:8000/simulation"

def run_test():
    # start sim
    r = requests.post(f"{URL}/start", json={"mode": "ai"})
    print("Start:", r.status_code)
    
    time.sleep(2)
    # get state
    r = requests.get(f"{URL}/state")
    state = r.json()
    trains = state.get("trains", {})
    if not trains:
        print("No trains!")
        return
    
    tid = list(trains.keys())[0]
    print(f"Selected train: {tid}, State: {trains[tid]['state']}")
    
    # emergency stop
    r = requests.post(f"{URL}/override_train", json={"train_id": tid, "action": "STOP"})
    print("Stop:", r.json())
    
    time.sleep(2)
    r = requests.get(f"{URL}/state")
    state = r.json()
    trains = state.get("trains", {})
    print(f"After stop, Train state: {trains[tid]['state']}")
    # check other trains
    other_tids = [k for k in trains.keys() if k != tid]
    if other_tids:
        print(f"Other train state: {trains[other_tids[0]]['state']}")
        
    # resume
    r = requests.post(f"{URL}/override_train", json={"train_id": tid, "action": "RESUME"})
    print("Resume:", r.json())
    
    time.sleep(2)
    r = requests.get(f"{URL}/state")
    state = r.json()
    trains = state.get("trains", {})
    print(f"After resume, Train state: {trains[tid]['state']}")

if __name__ == "__main__":
    run_test()
