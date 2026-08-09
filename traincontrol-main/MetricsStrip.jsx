import React, { useState } from 'react';
import { Activity, Clock, BarChart2, CheckCircle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts';

const MetricsStrip = ({ metrics }) => {
  const [showChart, setShowChart] = useState(false);
  
  const throughput = metrics?.throughput || 0;
  const avgDelay = metrics?.average_delay_mins || 0;
  
  // Demo comparison data
  const chartData = [
    { name: 'Baseline (FCFS)', delay: 131.2 },
    { name: 'AI (Heuristic)', delay: 131.9 } // Current engine result
  ];

  return (
    <div className="card" style={{ padding: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: '2rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ padding: '10px', backgroundColor: 'rgba(35, 134, 54, 0.2)', borderRadius: '8px', color: '#3fb950' }}>
              <CheckCircle size={24} />
            </div>
            <div>
              <div className="text-dim" style={{ fontSize: '12px', textTransform: 'uppercase' }}>Throughput</div>
              <div style={{ fontSize: '24px', fontWeight: 'bold' }}>{throughput} <span style={{fontSize: '14px', fontWeight: 'normal', color: '#8b949e'}}>/ 15 Trains</span></div>
            </div>
          </div>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ padding: '10px', backgroundColor: 'rgba(218, 54, 51, 0.2)', borderRadius: '8px', color: '#f85149' }}>
              <Clock size={24} />
            </div>
            <div>
              <div className="text-dim" style={{ fontSize: '12px', textTransform: 'uppercase' }}>Avg Delay</div>
              <div style={{ fontSize: '24px', fontWeight: 'bold' }}>{avgDelay.toFixed(1)} <span style={{fontSize: '14px', fontWeight: 'normal', color: '#8b949e'}}>mins</span></div>
            </div>
          </div>
        </div>
        
        <div>
          <button className="btn" style={{ display: 'flex', alignItems: 'center', gap: '6px' }} onClick={() => setShowChart(!showChart)}>
            <BarChart2 size={16} /> {showChart ? "Hide Comparison" : "Compare AI vs Baseline"}
          </button>
        </div>
      </div>
      
      {showChart && (
        <div style={{ marginTop: '1.5rem', height: '200px', width: '100%', borderTop: '1px solid #30363d', paddingTop: '1rem' }}>
          <h4 style={{ margin: '0 0 1rem 0', textAlign: 'center' }}>Average Delay (Lower is Better)</h4>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} layout="vertical" margin={{ top: 0, right: 30, left: 20, bottom: 0 }}>
              <XAxis type="number" />
              <YAxis dataKey="name" type="category" stroke="#8b949e" width={120} />
              <Tooltip contentStyle={{ backgroundColor: '#161b22', border: '1px solid #30363d' }} />
              <Bar dataKey="delay" fill="#58a6ff" radius={[0, 4, 4, 0]} barSize={32} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};

export default MetricsStrip;
