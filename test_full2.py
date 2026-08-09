import requests
import time

URL = "http://127.0.0.1:8001/simulation"

def run():
    print("Starting simulation...")
    requests.post(f"{URL}/start", json={"mode": "ai"})
    time.sleep(2)
    
    # get trains
    state = requests.get(f"{URL}/state").json()
    trains = state.get("trains", {})
    if not trains:
        return
    tid = list(trains.keys())[0]
    
    print(f"Setting bypass for {tid}")
    requests.post(f"{URL}/set_route", json={"train_id": tid, "route": "T13_BYPASS"})
    
    print(f"Setting priority for {tid}")
    requests.post(f"{URL}/priority", json={"train_id": tid, "priority": 1})
    
    time.sleep(2)
    
    print("Emergency stopping...")
    requests.post(f"{URL}/override_train", json={"train_id": tid, "action": "STOP"})
    
    time.sleep(2)
    
    print("Resuming...")
    requests.post(f"{URL}/override_train", json={"train_id": tid, "action": "RESUME"})
    
    # Check if loop crashes after 10 seconds
    for _ in range(10):
        time.sleep(1)
        state = requests.get(f"{URL}/state").json()
        print(f"[{state['status']}] Train-1: {state['trains'].get(tid, {}).get('state')} | Train-2: {state['trains'].get('Train-2', {}).get('state')}")
        if state['status'] != 'running':
            print("SIMULATION LOOP DEAD!")
            break
            
if __name__ == "__main__":
    run()
