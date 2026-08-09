import simulator
import matplotlib.pyplot as plt
import numpy as np

def run_comparison():
    print("========================================")
    print("Running BASELINE simulation...")
    print("========================================")
    base_completed, base_delay = simulator.main("baseline")
    
    print("\n========================================")
    print("Running AI (CP-SAT) simulation...")
    print("========================================")
    ai_completed, ai_delay = simulator.main("ai")
    
    print("\n========================================")
    print("Running RL (PPO) simulation...")
    print("========================================")
    rl_completed, rl_delay = simulator.main("rl")
    
    print("\n\n=============== RESULTS ===============")
    print(f"Throughput (Trains Completed):")
    print(f"  Baseline : {base_completed}")
    print(f"  AI       : {ai_completed}")
    print(f"  RL       : {rl_completed}")
    
    print(f"\nAverage Delay (minutes):")
    print(f"  Baseline : {base_delay:.2f}")
    print(f"  AI       : {ai_delay:.2f}")
    print(f"  RL       : {rl_delay:.2f}")
    
    if base_delay > 0:
        ai_reduction = ((base_delay - ai_delay) / base_delay) * 100
        print(f"\nAI Delay Reduction: {ai_reduction:.1f}%")
        
    # Plotting Bar Chart
    labels = ['Baseline (FCFS)', 'AI (CP-SAT)', 'RL (PPO scaffold)']
    delays = [base_delay, ai_delay, rl_delay]
    
    fig, ax = plt.subplots(figsize=(8, 6))
    bars = ax.bar(labels, delays, color=['gray', 'blue', 'orange'])
    
    ax.set_ylabel('Average Delay (minutes)')
    ax.set_title('Railway Throughput Comparison: Average Delay')
    
    for bar in bars:
        height = bar.get_height()
        ax.annotate(f'{height:.1f} min',
                    xy=(bar.get_x() + bar.get_width() / 2, height),
                    xytext=(0, 3),  
                    textcoords="offset points",
                    ha='center', va='bottom')
                    
    plt.tight_layout()
    plt.savefig("comparison.png", dpi=300)
    print("Saved comparison chart to comparison.png")

if __name__ == "__main__":
    run_comparison()
