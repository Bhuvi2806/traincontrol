import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock } from 'lucide-react';

const SuggestionsFeed = ({ suggestions }) => {
  const [overridden, setOverridden] = useState({});

  const handleOverride = (e, index) => {
    e.stopPropagation();
    setOverridden(prev => ({ ...prev, [index]: true }));
  };

  return (
    <div className="card" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '1rem', borderBottom: '1px solid #30363d' }}>
        <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertTriangle size={18} color="#e3b341" /> AI Suggestions
        </h3>
      </div>
      
      <div style={{ flex: 1, overflowY: 'auto', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {suggestions.length === 0 ? (
          <div className="text-dim" style={{ textAlign: 'center', marginTop: '2rem' }}>
            No suggestions yet...
          </div>
        ) : (
          [...suggestions].reverse().map((s, idx) => {
            const isOverridden = overridden[idx];
            
            return (
              <div key={idx} style={{ 
                backgroundColor: '#0d1117', 
                border: `1px solid ${isOverridden ? '#f85149' : '#30363d'}`,
                borderRadius: '6px',
                padding: '12px',
                position: 'relative',
                opacity: isOverridden ? 0.6 : 1
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                  <span style={{ fontSize: '12px', color: '#8b949e', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Clock size={12} /> {s.time.toFixed(1)}m
                  </span>
                  <span style={{ fontSize: '12px', fontWeight: 'bold', color: '#c9d1d9' }}>{s.train_id}</span>
                </div>
                
                <div style={{ fontSize: '14px', marginBottom: '12px' }}>
                  {isOverridden ? (
                    <span style={{ color: '#f85149' }}><strike>{s.reason}</strike><br/><b>Rejected by Controller</b></span>
                  ) : (
                    <span>{s.reason}</span>
                  )}
                </div>
                
                {!isOverridden && (
                  <button className="btn danger" style={{ width: '100%', fontSize: '12px', padding: '4px' }} onClick={(e) => handleOverride(e, idx)}>
                    Manual Override
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

export default SuggestionsFeed;
