import requests
import time

print("Starting simulation...")
try:
    r = requests.post("http://127.0.0.1:8000/simulation/start", json={"mode": "ai"}, timeout=2)
    print("Start:", r.status_code, r.text)
except Exception as e:
    print("Start Failed:", e)

time.sleep(1)

print("\nFetching state (REST)...")
try:
    r = requests.get("http://127.0.0.1:8000/simulation/state", timeout=2)
    print("State:", r.status_code)
    state = r.json()
    print("Trains active:", len(state.get("trains", {})))
except Exception as e:
    print("State Failed:", e)

print("\nSetting Weather to low visibility...")
try:
    r = requests.post("http://127.0.0.1:8000/simulation/weather", json={
        "condition": "Fog", "wind": 10, "visibility": 2, "temperature": 25
    }, timeout=2)
    print("Weather:", r.status_code, r.text)
except Exception as e:
    print("Weather Failed:", e)

print("\nSetting Signal VNS-PRYJ to Red...")
try:
    r = requests.post("http://127.0.0.1:8000/simulation/signal", json={
        "signal_id": "VNS-PRYJ", "status": "Red"
    }, timeout=2)
    print("Signal:", r.status_code, r.text)
except Exception as e:
    print("Signal Failed:", e)

print("\nSpawning Rogue Train...")
try:
    r = requests.post("http://127.0.0.1:8000/simulation/spawn_rogue", timeout=2)
    print("Spawn Rogue:", r.status_code, r.text)
except Exception as e:
    print("Spawn Rogue Failed:", e)

