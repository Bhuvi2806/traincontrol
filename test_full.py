import requests
import time

URL = "http://127.0.0.1:8000/simulation"

def run():
    print("Starting simulation...")
    requests.post(f"{URL}/start", json={"mode": "ai"})
    time.sleep(2)
    
    # get trains
    state = requests.get(f"{URL}/state").json()
    trains = state.get("trains", {})
    if not trains:
        print("No trains!")
        return
    tid = list(trains.keys())[0]
    
    # set bypass
    print(f"Setting bypass for {tid}")
    requests.post(f"{URL}/set_route", json={"train_id": tid, "route": "T13_BYPASS"})
    
    # set priority
    print(f"Setting priority for {tid}")
    requests.post(f"{URL}/priority", json={"train_id": tid, "priority": 1})
    
    time.sleep(2)
    
    print("Emergency stopping...")
    requests.post(f"{URL}/override_train", json={"train_id": tid, "action": "STOP"})
    
    time.sleep(2)
    state = requests.get(f"{URL}/state").json()
    print("State after stop:", state["trains"][tid]["state"])
    
    print("Resuming...")
    requests.post(f"{URL}/override_train", json={"train_id": tid, "action": "RESUME"})
    
    time.sleep(2)
    state = requests.get(f"{URL}/state").json()
    print("State after resume:", state["trains"][tid]["state"])
    
if __name__ == "__main__":
    run()
