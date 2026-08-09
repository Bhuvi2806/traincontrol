import numpy as np
import gymnasium as gym
from gymnasium import spaces
from stable_baselines3 import PPO
from typing import List, Dict

class RailwayEnv(gym.Env):
    """
    A simplified Gym environment to train a reinforcement learning agent for train dispatching.
    This is an experimental scaffold. A full implementation would step through the SimPy simulation.
    """
    def __init__(self):
        super(RailwayEnv, self).__init__()
        # Simplified observation space: e.g. tracks and stations occupation.
        # 5 track segments, 6 stations = 11 features.
        self.observation_space = spaces.Box(low=0, high=10, shape=(11,), dtype=np.float32)
        
        # Simplified action space: discrete decisions for up to 15 trains
        # E.g., which train to let proceed (0-15, where 0 is none)
        self.action_space = spaces.Discrete(16)
        
    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        return np.zeros(11, dtype=np.float32), {}

    def step(self, action):
        # Dummy step
        obs = np.zeros(11, dtype=np.float32)
        reward = 0.0
        done = False
        info = {}
        return obs, reward, done, False, info

# Scaffold for a trained model
_rl_model = None

def get_rl_model():
    global _rl_model
    if _rl_model is None:
        # In a real scenario, you would load a pre-trained model:
        # _rl_model = PPO.load("train_dispatcher_ppo")
        
        # For this demo, we initialize an untrained agent
        env = RailwayEnv()
        _rl_model = PPO("MlpPolicy", env, verbose=0)
    return _rl_model

def decide_precedence(current_time: float, active_trains: List[Dict]) -> Dict[str, Dict]:
    """
    Given the current simulation state, use the RL agent to decide actions.
    This is an experimental alternative to CP-SAT.
    """
    model = get_rl_model()
    
    # Construct a dummy observation from active_trains
    # (A real implementation would map state accurately to the Box space)
    obs = np.zeros(11, dtype=np.float32)
    
    # Predict action
    action, _states = model.predict(obs, deterministic=True)
    
    decisions = {}
    
    # For experimental purposes, we just apply a heuristic rule mixed with the RL action
    # If action maps to a train index, that train proceeds.
    selected_train_idx = int(action) - 1 
    
    waiting_trains = [t for t in active_trains if t["state"] == "WAITING"]
    
    for i, train in enumerate(waiting_trains):
        if i == selected_train_idx:
            decisions[train["id"]] = {
                "action": "proceed",
                "reason": "RL Agent selected this train to proceed."
            }
        else:
            # Fallback: if RL didn't select it, maybe it can still go if FCFS allows it, 
            # but to be safe we'll just say proceed (making it behave like FCFS) or hold.
            # We'll just let all proceed to avoid deadlocks in this untrained scaffold.
            decisions[train["id"]] = {
                "action": "proceed",
                "reason": "RL Engine fallback (untrained)."
            }
            
    return decisions
