import requests
import json

try:
    r = requests.get("http://127.0.0.1:8000/simulation/state")
    print(r.status_code)
    data = r.json()
    print("Mode:", data.get("mode"))
    trains = data.get("trains", {})
    print("Num Trains:", len(trains))
    for tid, t in trains.items():
        print(f"{tid}: state={t['state']} curr={t.get('current_station')} path_len={len(t.get('path', []))} path={t.get('path')}")
except Exception as e:
    print("Error:", e)
