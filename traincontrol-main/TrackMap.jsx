import React from 'react';

const STATIONS = ["S1", "S2", "S3", "S4", "S5", "S6"];
const STATION_POS = {
  "S1": 10,
  "S2": 26,
  "S3": 42,
  "S4": 58,
  "S5": 74,
  "S6": 90
};

const TRAIN_COLORS = {
  1: "#f85149", // Express
  2: "#58a6ff", // Passenger
  3: "#3fb950"  // Freight
};

const TrackMap = ({ trains, simTime }) => {
  
  const renderTracks = () => {
    return (
      <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '4px', transform: 'translateY(-50%)' }}>
        {/* Main single track */}
        <div style={{ position: 'absolute', top: 0, left: '10%', right: '10%', height: '4px', backgroundColor: '#30363d' }} />
        
        {/* Double tracks (loop lines) at S2-S3 and S4-S5 */}
        <div style={{ position: 'absolute', top: '-16px', left: '26%', width: '16%', height: '4px', backgroundColor: '#30363d' }} />
        <div style={{ position: 'absolute', top: '-16px', left: '58%', width: '16%', height: '4px', backgroundColor: '#30363d' }} />
        
        {/* Connection lines for loop */}
        <div style={{ position: 'absolute', top: '-16px', left: '26%', width: '2px', height: '16px', backgroundColor: '#30363d' }} />
        <div style={{ position: 'absolute', top: '-16px', left: '42%', width: '2px', height: '16px', backgroundColor: '#30363d' }} />
        <div style={{ position: 'absolute', top: '-16px', left: '58%', width: '2px', height: '16px', backgroundColor: '#30363d' }} />
        <div style={{ position: 'absolute', top: '-16px', left: '74%', width: '2px', height: '16px', backgroundColor: '#30363d' }} />
      </div>
    );
  };

  const renderStations = () => {
    return STATIONS.map(s => (
      <div key={s} style={{ 
        position: 'absolute', 
        left: `${STATION_POS[s]}%`, 
        top: '50%',
        transform: 'translate(-50%, -50%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center'
      }}>
        <div style={{ width: '16px', height: '16px', borderRadius: '50%', backgroundColor: '#8b949e', border: '3px solid #0d1117', zIndex: 10 }} />
        <div style={{ marginTop: '8px', color: '#c9d1d9', fontWeight: 'bold' }}>{s}</div>
      </div>
    ));
  };

  const renderTrains = () => {
    return Object.values(trains).map(train => {
      let x = STATION_POS[train.current_station];
      let y = 0; // relative to center track
      
      if (train.state === "TRAVELING" || train.state === "DELAYED") {
        const startPos = STATION_POS[train.current_station];
        const endPos = STATION_POS[train.next_station];
        
        // Calculate interpolation
        const travelTime = (20 / train.speed) * 60; 
        const arrival = train.arrival_time;
        const start = arrival - travelTime;
        
        let progress = (simTime - start) / travelTime;
        progress = Math.max(0, Math.min(1, progress));
        
        x = startPos + (endPos - startPos) * progress;
        
        // If traveling on a double line and it's UP direction, maybe put it on the upper track?
        // Let's just put DOWN on main track, UP on upper track for T23 and T45
        if (train.direction === "UP" && 
            ((train.current_station === "S2" && train.next_station === "S3") || 
             (train.current_station === "S3" && train.next_station === "S2") ||
             (train.current_station === "S4" && train.next_station === "S5") ||
             (train.current_station === "S5" && train.next_station === "S4"))) {
          y = -16;
        }
      }
      
      const isDelayed = train.state === "DELAYED";
      const isWaiting = train.state === "WAITING" || train.state === "QUEUED";

      return (
        <div key={train.id} style={{
          position: 'absolute',
          left: `${x}%`,
          top: `calc(50% + ${y}px)`,
          transform: 'translate(-50%, -50%)',
          width: '12px',
          height: '12px',
          borderRadius: '50%',
          backgroundColor: TRAIN_COLORS[train.priority] || '#fff',
          boxShadow: `0 0 8px ${TRAIN_COLORS[train.priority]}`,
          zIndex: 20,
          transition: 'left 1s linear',
          animation: isWaiting ? 'pulse 2s infinite' : 'none',
          border: isDelayed ? '2px solid yellow' : 'none'
        }}>
          <div style={{ position: 'absolute', top: '-20px', left: '-10px', fontSize: '10px', color: '#fff', whiteSpace: 'nowrap' }}>
            {train.id} {isDelayed ? '⚠️' : ''}
          </div>
        </div>
      );
    });
  };

  return (
    <div className="card" style={{ padding: '2rem', marginBottom: '1rem', position: 'relative', height: '200px', overflow: 'hidden' }}>
      <h3 style={{ margin: '0 0 1rem 0' }}>Live Section Map</h3>
      <div style={{ position: 'relative', height: '120px', width: '100%' }}>
        {renderTracks()}
        {renderStations()}
        {renderTrains()}
      </div>
      <style dangerouslySetInnerHTML={{__html: `
        @keyframes pulse {
          0% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
          50% { opacity: 0.5; transform: translate(-50%, -50%) scale(0.8); }
          100% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
        }
      `}} />
    </div>
  );
};

export default TrackMap;
