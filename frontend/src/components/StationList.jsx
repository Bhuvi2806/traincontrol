import React, { useState } from 'react';
import { XCircle, CheckCircle, Clock } from 'lucide-react';

const TRAIN_COLORS = { 1: "#f43f5e", 2: "#38bdf8", 3: "#4ade80" }; // Express, Passenger, Freight

const TimetableEditor = ({ scenario, setScenario }) => {
  const [selectedTrainId, setSelectedTrainId] = useState(scenario.trains[0].id);
  
  const currentTrain = scenario.trains.find(t => t.id === selectedTrainId);
  const currentTrainIndex = scenario.trains.findIndex(t => t.id === selectedTrainId);

  const handleDepChange = (station, value) => {
    const newScenario = { ...scenario };
    const newTrains = [...newScenario.trains];
    const trainToUpdate = { ...newTrains[currentTrainIndex] };
    
    if (!trainToUpdate.schedule) trainToUpdate.schedule = {};
    if (!trainToUpdate.schedule[station]) trainToUpdate.schedule[station] = {};
    
    trainToUpdate.schedule[station].dep = Number(value);
    
    newTrains[currentTrainIndex] = trainToUpdate;
    newScenario.trains = newTrains;
    setScenario(newScenario);
  };

  const toggleHalt = (station) => {
    const newScenario = { ...scenario };
    const newTrains = [...newScenario.trains];
    const trainToUpdate = { ...newTrains[currentTrainIndex] };
    
    const halts = [...(trainToUpdate.halts || scenario.stations)];
    if (halts.includes(station)) {
      trainToUpdate.halts = halts.filter(s => s !== station);
    } else {
      trainToUpdate.halts = [...halts, station];
      // Keep it in order
      trainToUpdate.halts.sort((a, b) => scenario.stations.indexOf(a) - scenario.stations.indexOf(b));
    }
    
    newTrains[currentTrainIndex] = trainToUpdate;
    newScenario.trains = newTrains;
    setScenario(newScenario);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <div style={{ padding: '12px', borderBottom: '1px solid #334155', backgroundColor: '#1e293b' }}>
        <div style={{ fontSize: '10px', color: '#94a3b8', marginBottom: '4px', textTransform: 'uppercase' }}>Configure Train Schedule</div>
        <select 
          value={selectedTrainId}
          onChange={e => setSelectedTrainId(e.target.value)}
          style={{ width: '100%', padding: '6px', backgroundColor: '#0f172a', color: '#e2e8f0', border: '1px solid #38bdf8', borderRadius: '4px', outline: 'none' }}
        >
          {scenario.trains.map(t => (
            <option key={t.id} value={t.id}>{t.id} ({t.type})</option>
          ))}
        </select>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {scenario.stations.map((s, idx) => {
          const halts = currentTrain.halts || scenario.stations;
          const isHalt = halts.includes(s);
          const depValue = currentTrain.schedule?.[s]?.dep || 0;
          
          return (
            <div key={s} className="card" style={{ padding: '8px', opacity: isHalt ? 1 : 0.6, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: isHalt ? '#4ade80' : '#64748b' }} />
                <span style={{ fontWeight: 'bold', color: '#e2e8f0' }}>{s}</span>
              </div>
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span className="text-dim" style={{ fontSize: '10px' }}>DEP (min)</span>
                  <input 
                    type="number" 
                    value={depValue}
                    onChange={(e) => handleDepChange(s, e.target.value)}
                    style={{ width: '50px', backgroundColor: '#0f172a', border: '1px solid #334155', color: '#e2e8f0', padding: '2px 4px', fontSize: '12px' }}
                    disabled={!isHalt && idx !== 0} // Start station always has dep
                  />
                </div>
                
                <button 
                  className="btn-icon" 
                  onClick={() => toggleHalt(s)}
                  title={isHalt ? "Skip this station" : "Halt at this station"}
                  style={{ color: isHalt ? '#4ade80' : '#64748b' }}
                >
                  {isHalt ? <CheckCircle size={16} /> : <XCircle size={16} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      
      <div style={{ padding: '12px', backgroundColor: '#0f172a', borderTop: '1px solid #1e293b', fontSize: '11px', color: '#94a3b8', fontStyle: 'italic' }}>
        Click START AI above to simulate this exact timetable. The AI will hold lower-priority trains to ensure Express trains face minimal delay.
      </div>
    </div>
  );
};

const StationPanel = ({ station, activeTrains, simTime }) => {
  const trainsObj = activeTrains || {};
  const trainsAtStation = Object.values(trainsObj).filter(
    t => t.current_station === station && (t.state === 'WAITING' || t.state === 'QUEUED')
  );
  const trainsArriving = Object.values(trainsObj).filter(
    t => t.next_station === station && (t.state === 'TRAVELING' || t.state === 'DELAYED' || t.state === 'MOVING')
  );
  
  trainsArriving.sort((a, b) => (a.arrival_time || 0) - (b.arrival_time || 0));
  
  return (
    <div className="card" style={{ padding: '8px', marginBottom: '8px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #334155', paddingBottom: '4px', marginBottom: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <div style={{ width: '12px', height: '12px', borderRadius: '50%', backgroundColor: '#64748b' }} />
          <span style={{ fontWeight: 'bold', color: '#e2e8f0', fontFamily: 'Inter' }}>{station}</span>
        </div>
      </div>
      
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {trainsAtStation.map(t => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <div style={{ width: '6px', height: '100%', minHeight: '12px', backgroundColor: TRAIN_COLORS[t.priority] }} />
              <span style={{ color: '#e2e8f0' }}>{t.id}</span>
              <span className="text-dim">[{t.state}]</span>
            </div>
            <Clock size={12} color="#64748b" />
          </div>
        ))}

        {trainsArriving.map(t => {
          const arrTime = t.arrival_time || simTime;
          const eta = Math.max(0, arrTime - simTime);
          return (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                <div style={{ width: '6px', height: '100%', minHeight: '12px', backgroundColor: TRAIN_COLORS[t.priority] || '#fff', opacity: 0.5 }} />
                <span style={{ color: '#94a3b8' }}>{t.id}</span>
                <span className="text-highlight" style={{ fontSize: '10px' }}>ETA {eta ? eta.toFixed(1) : 0}m</span>
              </div>
              <Clock size={12} color="#64748b" />
            </div>
          );
        })}
        
        {trainsAtStation.length === 0 && trainsArriving.length === 0 && (
          <div className="text-dim" style={{ fontSize: '11px', fontStyle: 'italic', padding: '4px 0' }}>No scheduled traffic</div>
        )}
      </div>
    </div>
  );
};

const StationList = ({ trains, simTime, mode, scenario, setScenario }) => {
  return (
    <div className="panel" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div style={{ padding: '12px', borderBottom: '1px solid #1e293b', backgroundColor: '#0f172a' }}>
        <h3 style={{ margin: 0, fontSize: '14px', letterSpacing: '1px', textTransform: 'uppercase' }}>
          {mode === 'none' ? 'Timetable Editor' : 'Live Station Traffic'}
        </h3>
      </div>
      
      {mode === 'none' ? (
        <TimetableEditor scenario={scenario} setScenario={setScenario} />
      ) : (
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px' }}>
          {scenario.stations.map(s => (
            <StationPanel key={s} station={s} activeTrains={trains} simTime={simTime} />
          ))}
        </div>
      )}
    </div>
  );
};

export default StationList;
