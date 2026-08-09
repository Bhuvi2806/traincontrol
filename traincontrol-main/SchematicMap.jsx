import React, { useRef, useState, useEffect } from 'react';
import { MousePointer2, AlertTriangle, Search, Crosshair, Pause } from 'lucide-react';

const DEFAULT_STATIONS = ["S1", "S2", "S3", "S4", "S5", "S6"];
const STATION_KM = { "S1": 0, "S2": 20, "S3": 40, "S4": 60, "S5": 80, "S6": 100 };
const TRAIN_COLORS = { 1: "#f43f5e", 2: "#38bdf8", 3: "#4ade80" }; 

// Y coordinates for parallel lanes (percentages)
const LANES = {
  1: 20,
  2: 30,
  3: 40,
  4: 50,
  5: 60,
  6: 70,
  7: 80
};

const SchematicMap = ({ trains, simTime, selectedEntity, setSelectedEntity, maintenanceBlocks, signals, scenario, mode, setSimulationSpeed, simSpeed }) => {
  const containerRef = useRef(null);
  
  // Camera state
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [followedTrainId, setFollowedTrainId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");

  const overrideTrain = async (trainId, action) => {
    try {
      await fetch(`http://127.0.0.1:8000/simulation/override_train`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ train_id: trainId, action })
      });
    } catch (err) {
      console.error(err);
    }
  };

  const toggleSignal = async (signalId) => {
    try {
      const currentStatus = signals && signals[signalId] ? true : false;
      await fetch(`http://127.0.0.1:8000/simulation/signal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signal_id: signalId, status: !currentStatus }) // toggle
      });
    } catch (err) {
      console.error(err);
    }
  };

  const stations = (mode === 'none' && scenario) ? scenario.stations : (scenario ? scenario.stations : DEFAULT_STATIONS);
  
  // km to x% mapping
  const getX = (km) => 10 + (km / 100) * 80;

  // Auto-center camera if following a train
  useEffect(() => {
    if (followedTrainId && trains[followedTrainId]) {
      const train = trains[followedTrainId];
      const xPercent = getX(train.current_km || 0);
      
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const targetX = (xPercent / 100) * rect.width;
        const newOffsetX = (rect.width / 2) - (targetX * scale);
        
        setOffset({
          x: newOffsetX,
          y: 0 
        });
      }
    }
  }, [trains, followedTrainId, scale]);

  const handleWheel = (e) => {
    e.preventDefault();
    const zoomFactor = -e.deltaY * 0.002;
    let newScale = scale * (1 + zoomFactor);
    newScale = Math.max(0.5, Math.min(newScale, 4));
    setScale(newScale);
  };

  const handleMouseDown = (e) => {
    if (e.target.tagName === 'svg' || e.target.id === 'map-container') {
      setFollowedTrainId(null);
    }
    setIsDragging(true);
    setDragStart({ x: e.clientX - offset.x, y: e.clientY - offset.y });
  };

  const handleMouseMove = (e) => {
    if (isDragging && !followedTrainId) {
      setOffset({
        x: e.clientX - dragStart.x,
        y: e.clientY - dragStart.y
      });
    }
  };

  const handleMouseUp = () => setIsDragging(false);

  // Parse train list
  const trainsList = Object.values(trains || {}).filter(t => t.state !== 'COMPLETED');
  
  // Handle searching
  const searchedTrain = searchQuery 
    ? trainsList.find(t => t.id.toLowerCase().includes(searchQuery.toLowerCase()))
    : null;

  // Track Layout Paths (Rail Route Style)
  const renderTracks = () => {
    const ACTIVE_COLOR = "#0ea5e9"; // Bright blue
    const ACTIVE_UP = "#38bdf8"; 
    const ACTIVE_DOWN = "#2dd4bf";
    const INACTIVE_COLOR = "#1e293b"; // Dark grid lines
    const STATION_COLOR = "#334155";
    
    return (
      <svg width="100%" height="100%" style={{ position: 'absolute', top: 0, left: 0 }}>
        {/* Background Grid Pattern for Rail Route vibe */}
        <defs>
          <pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1" fill="#1e293b" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />

        {/* Legend */}
        <text x="1%" y="4%" fill="#64748b" fontSize="10" fontFamily="monospace">INTERLOCKING MAP v2.4</text>
        
        {/* Dummy parallel lines for dense network look */}
        {[10, 15, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90].map(y => (
           // We skip drawing full dummy lines on the active track lanes (40, 50, 60) to avoid overlap
           (![40, 50, 60].includes(y)) && 
           <line key={`lane-${y}`} x1="0%" y1={`${y}%`} x2="100%" y2={`${y}%`} stroke={INACTIVE_COLOR} strokeWidth="2" />
        ))}
        
        {/* Additional complex interlocking dummy cross-overs */}
        <path d={`M ${getX(10)}% 25% L ${getX(15)}% 35% L ${getX(30)}% 35%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />
        <path d={`M ${getX(45)}% 65% L ${getX(50)}% 75% L ${getX(70)}% 75%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />
        <path d={`M ${getX(5)}% 85% L ${getX(15)}% 75% L ${getX(35)}% 75%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />
        <path d={`M ${getX(60)}% 25% L ${getX(65)}% 15% L ${getX(85)}% 15%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />

        {/* --- MAIN ACTIVE ROUTES --- */}
        
        {/* S1 -> S2 (T12) Single line on Lane 4 */}
        <line x1={`${getX(0)}%`} y1={`${LANES[4]}%`} x2={`${getX(20)}%`} y2={`${LANES[4]}%`} stroke={ACTIVE_COLOR} strokeWidth="6" strokeLinecap="round" />
        {/* Cross-over dummy lines T12 */}
        <path d={`M ${getX(5)}% ${LANES[4]}% L ${getX(8)}% ${LANES[3]}% L ${getX(15)}% ${LANES[3]}% L ${getX(18)}% ${LANES[4]}%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />
        
        {/* S2 -> S3 (T23) Double line (UP=Lane 3, DOWN=Lane 5) */}
        {/* Split at S2 */}
        <path d={`M ${getX(20)}% ${LANES[4]}% L ${getX(22)}% ${LANES[3]}% L ${getX(40)}% ${LANES[3]}%`} stroke={ACTIVE_UP} strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d={`M ${getX(20)}% ${LANES[4]}% L ${getX(22)}% ${LANES[5]}% L ${getX(40)}% ${LANES[5]}%`} stroke={ACTIVE_DOWN} strokeWidth="6" fill="none" strokeLinejoin="round" />
        {/* Cross-overs T23 */}
        <path d={`M ${getX(25)}% ${LANES[5]}% L ${getX(28)}% ${LANES[6]}% L ${getX(37)}% ${LANES[6]}%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />
        <path d={`M ${getX(30)}% ${LANES[3]}% L ${getX(32)}% ${LANES[5]}%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />

        {/* S3 -> S4 (T34) Single line Lane 4 */}
        {/* Merge at S3 */}
        <path d={`M ${getX(40)}% ${LANES[3]}% L ${getX(42)}% ${LANES[4]}% L ${getX(60)}% ${LANES[4]}%`} stroke={ACTIVE_COLOR} strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d={`M ${getX(40)}% ${LANES[5]}% L ${getX(42)}% ${LANES[4]}%`} stroke={ACTIVE_COLOR} strokeWidth="6" fill="none" strokeLinejoin="round" />

        {/* S4 -> S5 (T45) Double line (UP=Lane 3, DOWN=Lane 5) */}
        <path d={`M ${getX(60)}% ${LANES[4]}% L ${getX(62)}% ${LANES[3]}% L ${getX(80)}% ${LANES[3]}%`} stroke={ACTIVE_UP} strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d={`M ${getX(60)}% ${LANES[4]}% L ${getX(62)}% ${LANES[5]}% L ${getX(80)}% ${LANES[5]}%`} stroke={ACTIVE_DOWN} strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d={`M ${getX(70)}% ${LANES[5]}% L ${getX(72)}% ${LANES[3]}%`} stroke={INACTIVE_COLOR} strokeWidth="2" fill="none" />

        {/* S5 -> S6 (T56) Single line Lane 4 */}
        <path d={`M ${getX(80)}% ${LANES[3]}% L ${getX(82)}% ${LANES[4]}% L ${getX(100)}% ${LANES[4]}%`} stroke={ACTIVE_COLOR} strokeWidth="6" fill="none" strokeLinejoin="round" />
        <path d={`M ${getX(80)}% ${LANES[5]}% L ${getX(82)}% ${LANES[4]}%`} stroke={ACTIVE_COLOR} strokeWidth="6" fill="none" strokeLinejoin="round" />

        {/* STATIONS */}
        {stations.map((s, idx) => {
          const px = getX(STATION_KM[s] || idx * 20);
          return (
            <React.Fragment key={`station-${s}`}>
              {/* Station Box */}
              <rect x={`${px - 1}%`} y={`${LANES[3]-2}%`} width="2%" height={`${LANES[5]-LANES[3]+4}%`} fill="rgba(15, 23, 42, 0.8)" border="1px solid #334155" rx="4" />
              <text x={`${px}%`} y={`${LANES[2]}%`} fill="#94a3b8" fontSize="10" fontWeight="bold" textAnchor="middle">{s}</text>
              {/* Platform markers */}
              <circle cx={`${px}%`} cy={`${LANES[4]}%`} r="4" fill="#f8fafc" />
              <circle cx={`${px}%`} cy={`${LANES[3]}%`} r="3" fill="#cbd5e1" />
              <circle cx={`${px}%`} cy={`${LANES[5]}%`} r="3" fill="#cbd5e1" />
            </React.Fragment>
          );
        })}
      </svg>
    );
  };

  const renderSignals = () => {
    // 4 Crossings/Signals: C1(15), C2(35), C3(55), C4(75)
    const sigMap = [
      { id: "C1", km: 15, lane: 4 },
      { id: "C2", km: 35, lane: 4 }, 
      { id: "C2_UP", linkId: "C2", km: 35, lane: 3 },
      { id: "C2_DOWN", linkId: "C2", km: 35, lane: 5 },
      { id: "C3", km: 55, lane: 4 },
      { id: "C4_UP", linkId: "C4", km: 75, lane: 3 },
      { id: "C4_DOWN", linkId: "C4", km: 75, lane: 5 },
    ];

    return sigMap.map(sig => {
      const isRed = signals && signals[sig.linkId || sig.id] === true;
      const isMasterSignal = !sig.linkId; // Only show the interactive button on the master signal for this crossing, not on the duplicate tracks
      
      return (
        <div 
          key={sig.id}
          style={{
            position: 'absolute',
            left: `${getX(sig.km)}%`,
            top: `${LANES[sig.lane]}%`,
            transform: 'translate(-50%, -50%)',
            zIndex: 30,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center'
          }}
        >
          {/* Physical Track Gate Representation */}
          <div style={{ width: '4px', height: '16px', backgroundColor: isRed ? '#ef4444' : '#22c55e', boxShadow: isRed ? '0 0 10px #ef4444' : '0 0 10px #22c55e', borderRadius: '2px', transition: 'all 0.3s' }} />
          
          {/* Signal Control Box (Only for master signals to avoid clutter) */}
          {isMasterSignal && (
            <div style={{
              marginTop: '12px',
              backgroundColor: '#0f172a',
              border: `1px solid ${isRed ? '#ef4444' : '#334155'}`,
              borderRadius: '6px',
              padding: '6px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.5)',
              pointerEvents: 'auto'
            }}>
              <div style={{ fontSize: '10px', color: '#94a3b8', fontWeight: 'bold', marginBottom: '4px' }}>CROSSING {sig.id}</div>
              <button 
                onClick={(e) => { e.stopPropagation(); toggleSignal(sig.id); }}
                style={{
                  backgroundColor: isRed ? '#7f1d1d' : '#14532d',
                  color: isRed ? '#fca5a5' : '#86efac',
                  border: `1px solid ${isRed ? '#ef4444' : '#22c55e'}`,
                  borderRadius: '4px',
                  padding: '4px 8px',
                  fontSize: '9px',
                  fontWeight: 'bold',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: isRed ? '#ef4444' : '#22c55e' }} />
                {isRed ? 'OPEN GATE' : 'CLOSE GATE'}
              </button>
            </div>
          )}
        </div>
      );
    });
  };

  const renderTrains = () => {
    return trainsList.map(train => {
      let realPosKm = train.current_km || 0;
      
      // Determine Y based on Lane logic
      let lane = 4; // default
      if (realPosKm > 20 && realPosKm < 40) {
        lane = train.direction === 'UP' ? 3 : 5;
      } else if (realPosKm > 60 && realPosKm < 80) {
        lane = train.direction === 'UP' ? 3 : 5;
      }

      const isSelected = selectedEntity?.id === train.id;
      const isFollowed = followedTrainId === train.id;
      const isMoving = train.state === 'MOVING';
      const isHalted = train.state === 'MANUAL_HOLD';
      const isDelayed = train.state === 'DELAYED';
      const color = TRAIN_COLORS[train.priority] || "#e2e8f0";

      return (
        <div 
          key={train.id}
          style={{
            position: 'absolute',
            left: `${getX(realPosKm)}%`,
            top: `${LANES[lane]}%`,
            transform: 'translate(-50%, -50%)',
            zIndex: isSelected ? 50 : 20,
            cursor: 'pointer'
          }}
          onClick={(e) => {
            e.stopPropagation();
            setSelectedEntity({ type: 'train', id: train.id });
          }}
        >
          {/* Locomotive Icon styled like Rail Route segments */}
          <div style={{ position: 'relative', width: '32px', height: '8px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {/* Glowing active segment */}
            <div style={{
              width: '100%',
              height: '100%',
              backgroundColor: '#fff',
              borderRadius: '2px',
              boxShadow: `0 0 12px ${color}, inset 0 0 4px ${color}`,
              border: `1px solid ${color}`,
              opacity: isHalted ? 0.5 : 1
            }} />
            
            {/* Direction Arrow inside */}
            <div style={{
              position: 'absolute',
              width: 0, height: 0,
              borderTop: '3px solid transparent',
              borderBottom: '3px solid transparent',
              borderLeft: train.direction === 'UP' ? '4px solid #000' : 'none',
              borderRight: train.direction === 'DOWN' ? '4px solid #000' : 'none',
              right: train.direction === 'UP' ? '4px' : 'auto',
              left: train.direction === 'DOWN' ? '4px' : 'auto',
            }} />
          </div>
          
          {/* Beautiful Tooltip when Selected */}
          {isSelected && (
            <div style={{
              position: 'absolute',
              top: '-80px',
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              border: `1px solid ${color}`,
              borderRadius: '8px',
              padding: '12px',
              display: 'flex',
              flexDirection: 'column',
              minWidth: '180px',
              boxShadow: `0 10px 15px -3px rgba(0,0,0,0.8), 0 0 20px ${color}40`,
              zIndex: 100,
              pointerEvents: 'auto',
              backdropFilter: 'blur(4px)'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', borderBottom: '1px solid #334155', paddingBottom: '4px' }}>
                <span style={{ fontSize: '14px', color: '#f8fafc', fontWeight: 'bold' }}>{train.id}</span>
                <span style={{ fontSize: '10px', padding: '2px 6px', borderRadius: '12px', backgroundColor: '#334155', color: '#e2e8f0', fontWeight: 'bold' }}>{train.type}</span>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '8px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '10px', color: '#94a3b8' }}>Status</span>
                  <span style={{ fontSize: '10px', color: isMoving ? '#4ade80' : '#fbbf24', fontWeight: 'bold' }}>{train.state}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '10px', color: '#94a3b8' }}>Speed</span>
                  <span style={{ fontSize: '10px', color: '#f8fafc' }}>{train.speed || 0} km/h</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '10px', color: '#94a3b8' }}>Reason</span>
                  <span style={{ fontSize: '10px', color: '#fca5a5', maxWidth: '100px', textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={train.status_reason}>{train.status_reason || 'N/A'}</span>
                </div>
              </div>
              
              <div style={{ display: 'flex', gap: '4px', marginTop: '4px', borderTop: '1px solid #334155', paddingTop: '8px' }}>
                <button 
                  onClick={(e) => { e.stopPropagation(); overrideTrain(train.id, 'STOP'); }}
                  style={{ flex: 1, padding: '6px 4px', backgroundColor: '#9f1239', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '10px', fontWeight: 'bold', transition: 'background-color 0.2s' }}
                >
                  EMERGENCY STOP
                </button>
                <button 
                  onClick={(e) => { e.stopPropagation(); overrideTrain(train.id, 'RESUME'); }}
                  style={{ flex: 1, padding: '6px 4px', backgroundColor: '#166534', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '10px', fontWeight: 'bold', transition: 'background-color 0.2s' }}
                >
                  RESUME
                </button>
              </div>
            </div>
          )}
          
          {/* Small Floating Data Label when NOT selected but moving (or just show minimal ID) */}
          {!isSelected && (
            <div style={{
              position: 'absolute',
              top: '-24px',
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'rgba(2, 6, 23, 0.8)',
              border: `1px solid ${color}`,
              borderRadius: '2px',
              padding: '2px 4px',
              pointerEvents: 'none',
              whiteSpace: 'nowrap',
            }}>
              <span style={{ fontSize: '9px', color: '#f8fafc', fontWeight: 'bold' }}>{train.id}</span>
            </div>
          )}
        </div>
      );
    });
  };

  return (
    <div 
      id="map-container"
      ref={containerRef}
      style={{ 
        width: '100%', 
        height: '100%', 
        backgroundColor: '#020617', // Very dark space background
        overflow: 'hidden',
        position: 'relative',
        cursor: isDragging ? 'grabbing' : 'grab'
      }}
      onWheel={handleWheel}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Top Left Controls */}
      <div style={{ position: 'absolute', top: '16px', left: '16px', zIndex: 1000, display: 'flex', gap: '8px', alignItems: 'center' }}>
        <div style={{ position: 'relative' }}>
          <Search size={14} color="#64748b" style={{ position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)' }} />
          <input 
            type="text" 
            placeholder="Search train..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ backgroundColor: 'rgba(15, 23, 42, 0.8)', border: '1px solid #334155', borderRadius: '4px', padding: '4px 8px 4px 28px', color: '#e2e8f0', fontSize: '12px', outline: 'none', width: '150px' }}
          />
        </div>
        {searchedTrain && (
          <button 
            onClick={() => setFollowedTrainId(searchedTrain.id)}
            style={{ backgroundColor: '#0ea5e9', color: '#fff', border: 'none', borderRadius: '4px', padding: '4px 8px', fontSize: '12px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}
          >
            <Crosshair size={12} /> Follow
          </button>
        )}
      </div>

      <div style={{
        width: '100%',
        height: '100%',
        position: 'absolute',
        transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
        transformOrigin: '0 0',
        transition: isDragging ? 'none' : 'transform 0.1s ease-out'
      }}>
        {renderTracks()}
        {renderSignals()}
        {renderTrains()}
      </div>
    </div>
  );
};

export default SchematicMap;
