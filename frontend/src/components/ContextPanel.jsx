import React, { useState, useEffect } from 'react';
import { Info, TrainTrack, MapPin, AlertTriangle, Hammer, Navigation } from 'lucide-react';

const API_BASE = "http://127.0.0.1:8000";

const ContextPanel = ({ selectedEntity, suggestions, maintenanceBlocks, trains, simTime, scenario, mode }) => {
  const [alerts, setAlerts] = useState([]);

  useEffect(() => {
    const handleAlerts = (e) => {
      setAlerts(e.detail);
    };
    document.addEventListener('lc_alerts', handleAlerts);
    return () => document.removeEventListener('lc_alerts', handleAlerts);
  }, []);

  const toggleMaintenance = async (segmentId) => {
    const currentStatus = maintenanceBlocks[segmentId] || false;
    try {
      await fetch(`${API_BASE}/simulation/maintenance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ segment_id: segmentId, status: !currentStatus })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const overrideTrain = async (trainId, action) => {
    try {
      await fetch(`${API_BASE}/simulation/override_train`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ train_id: trainId, action })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const resumeAccident = async (trackName) => {
    try {
      await fetch(`${API_BASE}/simulation/resume_accident`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track_name: trackName })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const renderContent = () => {
    if (!selectedEntity) {
      return (
        <div style={{ height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#475569' }}>
          <Info size={48} style={{ marginBottom: '16px', opacity: 0.5 }} />
          <p style={{ textAlign: 'center', padding: '0 20px', fontFamily: 'Inter' }}>
            Select a train, station, or track segment on the schematic map to view detailed telemetry.
          </p>
        </div>
      );
    }

    if (selectedEntity.type === 'train') {
      const trainsObj = trains || {};
      const liveTrain = trainsObj[selectedEntity.id] || selectedEntity;
      const stations = (mode === 'none' && scenario) ? scenario.stations : (scenario ? scenario.stations : ["S1", "S2", "S3", "S4", "S5", "S6"]);
      
      const currentKm = liveTrain.current_km || 0;
      // Map current_km (0-100) to a percentage height for the journey bar
      const journeyPercent = Math.max(0, Math.min(100, currentKm));

      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ border: '1px solid #334155', padding: '12px', borderRadius: '4px', backgroundColor: '#1e293b' }}>
            <div style={{ fontSize: '24px', color: '#e2e8f0', fontWeight: 'bold' }}>{liveTrain.id}</div>
            <div className="text-dim" style={{ fontSize: '12px' }}>Type: {liveTrain.priority === 1 ? 'Express' : liveTrain.priority === 2 ? 'Passenger' : 'Freight'}</div>
            <div className="text-dim" style={{ fontSize: '12px' }}>Direction: {liveTrain.direction}</div>
          </div>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div className="card" style={{ padding: '8px', border: (liveTrain.state === 'MANUAL_HOLD' || liveTrain.state === 'ACCIDENT - STOPPED') ? '1px solid #f43f5e' : '1px solid #1e293b' }}>
              <div className="text-dim" style={{ fontSize: '10px', textTransform: 'uppercase' }}>Status</div>
              <div style={{ fontSize: '14px', color: (liveTrain.state === 'MANUAL_HOLD' || liveTrain.state === 'ACCIDENT - STOPPED') ? '#f43f5e' : '#38bdf8', fontWeight: 'bold' }}>{liveTrain.state}</div>
              <div style={{ fontSize: '10px', color: '#fbbf24', marginTop: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{liveTrain.status_reason}</div>
            </div>
            <div className="card" style={{ padding: '8px' }}>
              <div className="text-dim" style={{ fontSize: '10px', textTransform: 'uppercase' }}>Speed</div>
              <div style={{ fontSize: '16px', color: '#e2e8f0' }}>{liveTrain.speed} km/h</div>
            </div>
          </div>
          
          <div style={{ display: 'flex', gap: '8px' }}>
            {liveTrain.state === 'ACCIDENT - STOPPED' ? (
              <button 
                onClick={() => resumeAccident(liveTrain.current_track_name)}
                style={{ flex: 1, padding: '8px', backgroundColor: '#eab308', color: '#000', border: '1px solid #ca8a04', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}
              >
                <AlertTriangle size={12} style={{ display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
                RESUME RECOVERY
              </button>
            ) : (
              <>
                <button 
                  onClick={() => overrideTrain(liveTrain.id, 'STOP')}
                  style={{ flex: 1, padding: '8px', backgroundColor: '#9f1239', color: '#fff', border: '1px solid #e11d48', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}
                >
                  EMERGENCY STOP
                </button>
                <button 
                  onClick={() => overrideTrain(liveTrain.id, 'RESUME')}
                  style={{ flex: 1, padding: '8px', backgroundColor: '#166534', color: '#fff', border: '1px solid #22c55e', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '12px' }}
                >
                  RESUME
                </button>
              </>
            )}
          </div>
          
          {/* Journey Progress Bar */}
          <div className="card" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h4 style={{ margin: 0, fontSize: '12px', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Navigation size={14} /> LIVE JOURNEY
            </h4>
            
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center', margin: '16px 12px 16px 12px', height: '4px', backgroundColor: '#334155', borderRadius: '2px' }}>
              
              {/* Completed track */}
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${journeyPercent}%`, backgroundColor: '#38bdf8', borderRadius: '2px' }} />
              
              {/* Station Dots */}
              {stations.map((stn, idx) => {
                const posPercent = (idx / (stations.length - 1)) * 100;
                const isPassed = journeyPercent >= posPercent;
                
                return (
                  <div key={stn} style={{ position: 'absolute', left: `${posPercent}%`, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
                    <div style={{ 
                      width: '12px', height: '12px', borderRadius: '50%', 
                      backgroundColor: isPassed ? '#38bdf8' : '#1e293b',
                      border: `2px solid ${isPassed ? '#38bdf8' : '#64748b'}`,
                      zIndex: 2
                    }} />
                    <span style={{ position: 'absolute', top: '16px', fontSize: '9px', color: isPassed ? '#e2e8f0' : '#94a3b8', fontWeight: 'bold' }}>{stn}</span>
                  </div>
                );
              })}
              
              {/* Live Train Indicator */}
              <div style={{
                position: 'absolute',
                left: `${journeyPercent}%`,
                transform: 'translate(-50%, -50%)',
                width: '16px', height: '16px',
                backgroundColor: '#f43f5e',
                borderRadius: '50%',
                border: '2px solid #fff',
                boxShadow: '0 0 10px #f43f5e',
                zIndex: 10,
                transition: 'left 0.3s linear'
              }} />
            </div>
            
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#94a3b8', marginTop: '12px' }}>
               <span>Prev: {liveTrain.current_station || '-'}</span>
               <span>Next: {liveTrain.next_station || '-'}</span>
            </div>
          </div>
          
          <div className="card" style={{ padding: '12px' }}>
            <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#94a3b8' }}>Recent AI Decisions</h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {suggestions.filter(s => s.train_id === liveTrain.id).length === 0 ? (
                <span className="text-dim" style={{ fontSize: '12px' }}>No decisions logged.</span>
              ) : (
                suggestions.filter(s => s.train_id === liveTrain.id).slice(-3).map((s, i) => (
                  <div key={i} style={{ fontSize: '11px', paddingLeft: '8px', borderLeft: '2px solid #38bdf8' }}>
                    <span className="text-dim">[{s.time.toFixed(1)}m]</span> {s.reason}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      );
    }

    if (selectedEntity.type === 'station') {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ border: '1px solid #334155', padding: '12px', borderRadius: '4px', backgroundColor: '#1e293b' }}>
            <div style={{ fontSize: '24px', color: '#e2e8f0', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <MapPin size={24} /> {selectedEntity.id}
            </div>
            <div className="text-dim" style={{ fontSize: '12px' }}>Status: Operational</div>
          </div>
          
          <div className="card" style={{ padding: '12px' }}>
            <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#94a3b8' }}>Infrastructure Info</h4>
            <p style={{ fontSize: '12px', color: '#cbd5e1', margin: 0 }}>
              Platforms: 2<br/>
              Loop Lines: Yes (UP/DOWN separate)<br/>
              Signals: Auto-block
            </p>
          </div>
        </div>
      );
    }

    if (selectedEntity.type === 'track') {
      const isUnderMaintenance = maintenanceBlocks[selectedEntity.id];
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ border: '1px solid #334155', padding: '12px', borderRadius: '4px', backgroundColor: '#1e293b' }}>
            <div style={{ fontSize: '24px', color: '#e2e8f0', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <TrainTrack size={24} /> {selectedEntity.id}
            </div>
            <div className="text-dim" style={{ fontSize: '12px' }}>Status: {isUnderMaintenance ? 'BLOCKED' : 'CLEAR'}</div>
          </div>
          
          <div className="card" style={{ padding: '12px' }}>
            <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#94a3b8' }}>Maintenance Control</h4>
            <p style={{ fontSize: '11px', color: '#94a3b8', marginBottom: '12px' }}>
              Mark this track as under maintenance. The AI will hold any approaching trains.
            </p>
            <button 
              className={`btn ${isUnderMaintenance ? 'primary' : 'danger'}`} 
              style={{ width: '100%', justifyContent: 'center' }}
              onClick={() => toggleMaintenance(selectedEntity.id)}
            >
              <Hammer size={14} /> 
              {isUnderMaintenance ? 'CLEAR MAINTENANCE' : 'START MAINTENANCE'}
            </button>
          </div>
          
          {Object.values(trains || {}).some(t => t.current_track_name === selectedEntity.id && t.state === 'ACCIDENT - STOPPED') && (
            <div className="card" style={{ padding: '12px', border: '1px solid #f43f5e' }}>
              <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#f43f5e', display: 'flex', alignItems: 'center', gap: '4px' }}><AlertTriangle size={14} /> Accident on Track</h4>
              <p style={{ fontSize: '11px', color: '#cbd5e1', marginBottom: '12px' }}>
                There is a stopped accident on this track.
              </p>
              <button 
                className="btn warning" 
                style={{ width: '100%', justifyContent: 'center', backgroundColor: '#eab308', color: '#000', fontWeight: 'bold' }}
                onClick={() => resumeAccident(selectedEntity.id)}
              >
                INITIATE RECOVERY
              </button>
            </div>
          )}
        </div>
      );
    }
  };

  return (
    <div className="panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '12px', borderBottom: '1px solid #1e293b', backgroundColor: '#0f172a' }}>
        <h3 style={{ margin: 0, fontSize: '14px', letterSpacing: '1px', textTransform: 'uppercase' }}>Telemetry & Context</h3>
      </div>
      
      <div style={{ flex: 1, overflowY: 'auto', padding: '16px' }}>
        {renderContent()}
      </div>

      {alerts.length > 0 && (
        <div style={{ padding: '16px', borderTop: '1px solid #334155', backgroundColor: '#451a03', flexShrink: 0 }}>
          <h4 style={{ margin: '0 0 8px 0', fontSize: '12px', color: '#fbbf24', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <AlertTriangle size={14} /> CROSSING ALERTS
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {alerts.map((a, i) => (
              <div key={i} style={{ fontSize: '11px', color: '#fef3c7', padding: '6px', backgroundColor: 'rgba(0,0,0,0.2)', borderRadius: '4px' }}>
                <strong>{a.train}</strong> approaching <strong>{a.lc}</strong> — ETA {a.eta}m — CLOSE GATE
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

export default ContextPanel;
