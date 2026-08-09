import React, { useState, useEffect, useRef, useCallback } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Polyline, Circle, useMap, SVGOverlay } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Satellite, Radio, Signal, CloudRain, MapPin, Zap, RefreshCw,
  Train, AlertTriangle, CheckCircle, Clock, Wind, Eye, Thermometer,
  Activity, Navigation2, Layers, X, ChevronDown, ChevronUp
} from 'lucide-react';

// Fix default leaflet icon paths
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl:       'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl:     'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

// ─── Station Coordinates (lat/lng) along Varanasi–Delhi corridor ───
const STATION_COORDS = {
  VNS:  { lat: 25.3176, lng: 82.9739, name: 'Varanasi Junction' },
  PRYJ: { lat: 25.4358, lng: 81.8463, name: 'Prayagraj Junction' },
  CNB:  { lat: 26.4499, lng: 80.3319, name: 'Kanpur Central' },
  ETW:  { lat: 26.7786, lng: 79.0171, name: 'Etawah' },
  ALJN: { lat: 27.8974, lng: 78.0880, name: 'Aligarh Junction' },
  NDLS: { lat: 28.6139, lng: 77.2090, name: 'New Delhi' },
};

function getLatLnFromKm(km, trackName) {
  let startSt, endSt, startKm, endKm;
  if (trackName === 'T13_BYPASS') {
    startSt = STATION_COORDS.VNS; endSt = STATION_COORDS.CNB; startKm = 0; endKm = 40;
  } else if (trackName === 'T35_BYPASS') {
    startSt = STATION_COORDS.CNB; endSt = STATION_COORDS.ALJN; startKm = 40; endKm = 80;
  } else {
    if (km <= 20) { startSt = STATION_COORDS.VNS; endSt = STATION_COORDS.PRYJ; startKm = 0; endKm = 20; }
    else if (km <= 40) { startSt = STATION_COORDS.PRYJ; endSt = STATION_COORDS.CNB; startKm = 20; endKm = 40; }
    else if (km <= 60) { startSt = STATION_COORDS.CNB; endSt = STATION_COORDS.ETW; startKm = 40; endKm = 60; }
    else if (km <= 80) { startSt = STATION_COORDS.ETW; endSt = STATION_COORDS.ALJN; startKm = 60; endKm = 80; }
    else { startSt = STATION_COORDS.ALJN; endSt = STATION_COORDS.NDLS; startKm = 80; endKm = 100; }
  }
  if (endKm === startKm) return [startSt.lat, startSt.lng];
  let progress = Math.max(0, Math.min(1, (km - startKm) / (endKm - startKm)));
  return [
    startSt.lat + (endSt.lat - startSt.lat) * progress,
    startSt.lng + (endSt.lng - startSt.lng) * progress
  ];
}

// Weather conditions
const WEATHER_CONDITIONS = ['Clear', 'Cloudy', 'Rain', 'Heavy Rain', 'Fog', 'Storm'];

// Signal states
const SIGNAL_STATES = ['Green', 'Yellow', 'Red'];

// Train types for initial mock trains
const MOCK_TRAINS_INITIAL = [];

// Generate a custom SVG train marker
function createTrainIcon(id, type, status, heading) {
  const color = type === 'Express' ? '#f43f5e' : type === 'Freight' ? '#4ade80' : '#38bdf8';
  const glow  = status === 'delayed' ? '#fbbf24' : color;
  const rot   = heading || 0;
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="80" height="60" viewBox="-22 -10 80 60">
      <defs>
        <filter id="glow"><feGaussianBlur stdDeviation="2" result="blur"/>
          <feComposite in="SourceGraphic" in2="blur" operator="over"/></filter>
      </defs>
      <g transform="rotate(${rot} 18 18)" filter="url(#glow)">
        <!-- Body -->
        <rect x="9" y="14" width="18" height="9" rx="3" fill="${color}" opacity="0.95"/>
        <!-- Cab (front) -->
        <polygon points="27,14 32,18.5 27,23" fill="${color}"/>
        <!-- Windows -->
        <rect x="11" y="16" width="4" height="5" rx="1" fill="rgba(255,255,255,0.3)"/>
        <rect x="17" y="16" width="4" height="5" rx="1" fill="rgba(255,255,255,0.3)"/>
        <!-- Wheels -->
        <circle cx="13" cy="23" r="2" fill="${glow}"/>
        <circle cx="23" cy="23" r="2" fill="${glow}"/>
        <!-- Status ring -->
        <circle cx="18" cy="18" r="15" fill="none" stroke="${glow}" stroke-width="1.5" opacity="0.4"/>
      </g>
      <!-- Train ID label on top -->
      <text x="18" y="0" font-size="12" fill="#ffffff" font-family="monospace" font-weight="bold" text-anchor="middle" filter="url(#glow)">${id}</text>
    </svg>`;
  return L.divIcon({
    html: svg,
    className: '',
    iconSize: [80, 60],
    iconAnchor: [40, 30],
    popupAnchor: [0, -30],
  });
}

// Station icon
function createStationIcon(code) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="34" viewBox="0 0 28 34">
      <path d="M14 0 C8,0 3,5 3,12 C3,22 14,34 14,34 C14,34 25,22 25,12 C25,5 20,0 14,0 Z"
            fill="#0f172a" stroke="#38bdf8" stroke-width="2"/>
      <circle cx="14" cy="12" r="5" fill="#38bdf8"/>
      <text x="14" y="29" font-size="6" fill="#94a3b8" text-anchor="middle" font-family="monospace" font-weight="bold">${code}</text>
    </svg>`;
  return L.divIcon({ html: svg, className: '', iconSize: [28, 34], iconAnchor: [14, 34], popupAnchor: [0, -36] });
}

// Map recenter helper
function MapController({ center, zoom }) {
  const map = useMap();
  useEffect(() => { if (center) map.flyTo(center, zoom || map.getZoom(), { duration: 1.2 }); }, [center]);
  return null;
}

// ── Railway crossties SVG overlay ─────────────────────────────────────────
// Projects the geographic track path into pixel space and renders
// authentic crossties (sleepers) perpendicular to the track direction.
function RailCrossties({ trackCoords, signalStates }) {
  const map = useMap();
  const svgRef = useRef(null);

  const draw = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;

    const size    = map.getSize();
    svg.setAttribute('width',  size.x);
    svg.setAttribute('height', size.y);

    // Clear previous
    while (svg.firstChild) svg.removeChild(svg.firstChild);

    // Defs: glow filter + gradients
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `
      <filter id="rail-glow" x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="1.5" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <filter id="ballast-blur" x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="2"/>
      </filter>
    `;
    svg.appendChild(defs);

    // Project lat/lng to pixel points
    const pts = trackCoords.map(([lat, lng]) => {
      const p = map.latLngToContainerPoint([lat, lng]);
      return { x: p.x, y: p.y };
    });

    const zoom = map.getZoom();
    const tieLen    = Math.max(6,  Math.min(18, zoom * 1.6));   // half-width of a sleeper
    const tieSpacing = Math.max(4, Math.min(14, zoom * 1.2));   // pixels between sleepers
    const railOffset = Math.max(2,  Math.min(6,  zoom * 0.55));  // rail offset from centre

    // ── Segment-level signal colour map ──────────────────────────────────
    const SEGMENT_SIGNAL = {
      'VNS-PRYJ':  signalStates?.['VNS-PRYJ'],
      'PRYJ-CNB':  signalStates?.['PRYJ-CNB'],
      'CNB-ETW':   signalStates?.['CNB-ETW'],
      'ETW-ALJN':  signalStates?.['ETW-ALJN'],
      'ALJN-NDLS': signalStates?.['ALJN-NDLS'],
    };
    const SEGMENT_KEYS = Object.keys(STATION_COORDS);

    const sigColor = (segIdx) => {
      const from = SEGMENT_KEYS[segIdx];
      const to   = SEGMENT_KEYS[segIdx + 1];
      const key  = `${from}-${to}`;
      const state = SEGMENT_SIGNAL[key];
      if (state === 'Red')    return '#f43f5e';
      if (state === 'Yellow') return '#fbbf24';
      return '#22c55e';
    };

    for (let si = 0; si < pts.length - 1; si++) {
      const p1 = pts[si];
      const p2 = pts[si + 1];
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const len = Math.sqrt(dx*dx + dy*dy);
      if (len < 1) continue;

      // Unit vectors along track and perpendicular
      const ux = dx / len;
      const uy = dy / len;
      const px = -uy;   // perpendicular
      const py =  ux;

      const sColor = sigColor(si);
      const glowAlpha = sColor === '#22c55e' ? '33' : '55';

      // ── 1. Ballast (shadow glow under whole track) ───────────────────
      const ballast = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      ballast.setAttribute('x1', p1.x); ballast.setAttribute('y1', p1.y);
      ballast.setAttribute('x2', p2.x); ballast.setAttribute('y2', p2.y);
      ballast.setAttribute('stroke', '#1a1000');
      ballast.setAttribute('stroke-width', (tieLen * 2 + 4).toString());
      ballast.setAttribute('stroke-linecap', 'round');
      ballast.setAttribute('opacity', '0.7');
      svg.appendChild(ballast);

      // ── 2. Crossties / Sleepers ──────────────────────────────────────
      const numTies = Math.floor(len / tieSpacing);
      for (let i = 0; i <= numTies; i++) {
        const t  = i / numTies;
        const cx = p1.x + t * dx;
        const cy = p1.y + t * dy;

        const tie = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        tie.setAttribute('x1', cx - px * tieLen);
        tie.setAttribute('y1', cy - py * tieLen);
        tie.setAttribute('x2', cx + px * tieLen);
        tie.setAttribute('y2', cy + py * tieLen);
        tie.setAttribute('stroke', '#4a3728');       // dark wood-brown sleeper
        tie.setAttribute('stroke-width', Math.max(1.5, zoom * 0.28).toString());
        tie.setAttribute('stroke-linecap', 'square');
        tie.setAttribute('opacity', '0.9');
        svg.appendChild(tie);
      }

      // ── 3. Left rail ─────────────────────────────────────────────────
      const rail1 = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      rail1.setAttribute('x1', p1.x - px * railOffset); rail1.setAttribute('y1', p1.y - py * railOffset);
      rail1.setAttribute('x2', p2.x - px * railOffset); rail1.setAttribute('y2', p2.y - py * railOffset);
      rail1.setAttribute('stroke', '#c0c0c0');
      rail1.setAttribute('stroke-width', Math.max(1, zoom * 0.2).toString());
      rail1.setAttribute('stroke-linecap', 'round');
      rail1.setAttribute('filter', 'url(#rail-glow)');
      svg.appendChild(rail1);

      // ── 4. Right rail ────────────────────────────────────────────────
      const rail2 = rail1.cloneNode();
      rail2.setAttribute('x1', p1.x + px * railOffset); rail2.setAttribute('y1', p1.y + py * railOffset);
      rail2.setAttribute('x2', p2.x + px * railOffset); rail2.setAttribute('y2', p2.y + py * railOffset);
      svg.appendChild(rail2);

      // ── 5. Signal colour glow overlay on top ─────────────────────────
      const glow = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      glow.setAttribute('x1', p1.x); glow.setAttribute('y1', p1.y);
      glow.setAttribute('x2', p2.x); glow.setAttribute('y2', p2.y);
      glow.setAttribute('stroke', sColor);
      glow.setAttribute('stroke-width', (railOffset * 2 + 2).toString());
      glow.setAttribute('stroke-linecap', 'round');
      glow.setAttribute('opacity', '0.22');
      svg.appendChild(glow);

      // Thin bright centre line to cap the glow
      const centre = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      centre.setAttribute('x1', p1.x); centre.setAttribute('y1', p1.y);
      centre.setAttribute('x2', p2.x); centre.setAttribute('y2', p2.y);
      centre.setAttribute('stroke', sColor);
      centre.setAttribute('stroke-width', '1');
      centre.setAttribute('stroke-linecap', 'round');
      centre.setAttribute('opacity', '0.6');
      svg.appendChild(centre);
    }
  }, [map, trackCoords, signalStates]);

  useEffect(() => {
    draw();
    map.on('zoom move zoomend moveend resize', draw);
    return () => map.off('zoom move zoomend moveend resize', draw);
  }, [draw, map]);

  return (
    <svg
      ref={svgRef}
      style={{
        position: 'absolute',
        top: 0, left: 0,
        pointerEvents: 'none',
        zIndex: 300,
      }}
    />
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Section Header
// ─────────────────────────────────────────────────────────────────────────────
function SectionHeader({ icon: Icon, label, color = 'var(--cyan)', collapsed, onToggle }) {
  return (
    <div
      onClick={onToggle}
      style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '8px 12px',
        background: 'rgba(14,165,233,0.05)',
        borderBottom: '1px solid var(--border-subtle)',
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <Icon size={13} color={color} />
        <span style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '1.5px', textTransform: 'uppercase', color }}>
          {label}
        </span>
      </div>
      {onToggle && (collapsed ? <ChevronDown size={12} color="var(--text-dim)" /> : <ChevronUp size={12} color="var(--text-dim)" />)}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Input Field
// ─────────────────────────────────────────────────────────────────────────────
function Field({ label, children }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
      <span className="label">{label}</span>
      {children}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// LiveTracking Page
// ─────────────────────────────────────────────────────────────────────────────
export default function LiveTracking() {
  // ── State ──────────────────────────────────────────────────────────────────
  const [trains, setTrains]     = useState(MOCK_TRAINS_INITIAL);
  const [simRunning, setSimRunning] = useState(false);
  const simRef = useRef(null);

  // GPS Input
  const [gpsInput, setGpsInput] = useState({ trainId: 'Express-1', lat: '25.3176', lng: '82.9739' });

  // RTIS Input
  const [rtisInput, setRtisInput] = useState({ trainId: 'Express-1', speed: '110', heading: '295' });

  // Signals
  const [signalStates, setSignalStates] = useState({ 'VNS-PRYJ': 'Green', 'PRYJ-CNB': 'Green', 'CNB-ETW': 'Yellow', 'ETW-ALJN': 'Green', 'ALJN-NDLS': 'Green' });

  // Station arrivals
  const [stationArrivals, setStationArrivals] = useState({ VNS: '00:00', PRYJ: '01:20', CNB: '03:10', ETW: '04:30', ALJN: '05:45', NDLS: '07:00' });

  // Weather
  const [weather, setWeather] = useState({ condition: 'Clear', wind: 12, visibility: 10, temperature: 28 });

  // Selected train
  const [selectedTrain, setSelectedTrain] = useState(null);

  // Map center
  const [mapCenter, setMapCenter] = useState([26.8, 80.5]);

  // Section collapse states
  const [collapsed, setCollapsed] = useState({ gps: false, rtis: false, signals: false, stations: false, weather: false, maintenance: false });
  const toggleSection = (key) => setCollapsed(p => ({ ...p, [key]: !p[key] }));
  
  // Maintenance Blocks
  const [maintenanceBlocks, setMaintenanceBlocks] = useState({
    'T12': false, 'T23_UP': false, 'T23_DOWN': false, 'T34': false, 'T45_UP': false, 'T45_DOWN': false, 'T56': false, 'T13_BYPASS': false, 'T35_BYPASS': false
  });

  // Train specific overrides
  const [manualRoutes, setManualRoutes] = useState({});
  const [trainPriorities, setTrainPriorities] = useState({});

  // Toasts & Modals
  const [toasts, setToasts] = useState([]);
  const lastIncidentCount = useRef(0);
  const [showAccidentModal, setShowAccidentModal] = useState(false);
  const [accTrack, setAccTrack] = useState('');
  const [accT1, setAccT1] = useState('');
  const [accT2, setAccT2] = useState('');

  // Fused position confidence
  const confidence = selectedTrain
    ? (selectedTrain.source === 'GPS' ? 97 : 82)
    : null;

  // ── Simulation WebSockets ──────────────────────────────────────────────────
  useEffect(() => {
    let ws = new WebSocket('ws://127.0.0.1:8000/ws/live');
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.trains) {
        const newTrains = Object.values(data.trains).map(t => {
          const [lat, lng] = getLatLnFromKm(t.current_km, t.current_track_name);
          return {
            id: t.id,
            type: t.type,
            lat,
            lng,
            speed: t.speed,
            heading: t.direction === 'UP' ? 295 : 115,
            status: t.state === 'EMERGENCY_BRAKE' ? 'delayed' : 'on-time',
            delay: 0,
            nextStation: t.next_station || 'None',
            eta: t.state,
            source: t.status_reason || 'AI',
            raw: t
          };
        });
        setTrains(newTrains);
      }
      if (data.maintenance_blocks) {
        setMaintenanceBlocks(prev => ({ ...prev, ...data.maintenance_blocks }));
      }
      if (data.incidents_log && data.incidents_log.length > lastIncidentCount.current) {
        const newIncidents = data.incidents_log.slice(lastIncidentCount.current);
        lastIncidentCount.current = data.incidents_log.length;
        
        const relevantIncidents = newIncidents.filter(inc => 
          ['PROXIMITY_WARNING', 'ACCIDENT', 'RECOVERY'].includes(inc.type)
        );
        
        relevantIncidents.forEach(inc => {
          const toastId = Math.random().toString(36).substring(2, 9);
          setToasts(prev => [...prev, { id: toastId, ...inc }]);
          setTimeout(() => {
            setToasts(prev => prev.filter(t => t.id !== toastId));
          }, 7000);
        });
      }
    };
    return () => ws.close();
  }, []);

  const toggleSimulation = async () => {
    if (!simRunning) {
      await fetch('http://127.0.0.1:8000/simulation/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ai' })
      });
      setSimRunning(true);
    } else {
      setSimRunning(false);
    }
  };

  // Weather Sync to backend
  useEffect(() => {
    if (simRunning) {
      fetch('http://127.0.0.1:8000/simulation/weather', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(weather)
      }).catch(err => console.error(err));
    }
  }, [weather, simRunning]);

  // ── Apply GPS ──────────────────────────────────────────────────────────────
  const applyGPS = () => {
    const lat = parseFloat(gpsInput.lat);
    const lng = parseFloat(gpsInput.lng);
    if (isNaN(lat) || isNaN(lng)) return;
    setTrains(prev => prev.map(t => t.id === gpsInput.trainId ? { ...t, lat, lng, source: 'GPS' } : t));
    setMapCenter([lat, lng]);
  };

  // ── Apply RTIS ─────────────────────────────────────────────────────────────
  const applyRTIS = async () => {
    const speed   = parseFloat(rtisInput.speed);
    const heading = parseFloat(rtisInput.heading);
    setTrains(prev => prev.map(t => t.id === rtisInput.trainId ? { ...t, speed: isNaN(speed) ? t.speed : speed, heading: isNaN(heading) ? t.heading : heading, source: 'RTIS' } : t));
    
    if (!isNaN(speed)) {
      try {
        await fetch('http://127.0.0.1:8000/simulation/rtis', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ train_id: rtisInput.trainId, speed: speed, heading: isNaN(heading) ? 0 : heading })
        });
      } catch (err) {
        console.error("Failed to apply RTIS:", err);
      }
    }
  };

  // ── Compute weather impact ─────────────────────────────────────────────────
  const weatherImpact = () => {
    if (weather.condition === 'Storm')      return { label: 'SEVERE — Speed reduced 70%', color: 'var(--red)' };
    if (weather.condition === 'Heavy Rain') return { label: 'HIGH — Speed reduced 50%', color: 'var(--red)' };
    if (weather.condition === 'Fog')        return { label: 'MODERATE — Speed reduced 30%', color: 'var(--amber)' };
    if (weather.condition === 'Rain')       return { label: 'LOW — Minor delays possible', color: 'var(--amber)' };
    return { label: 'NONE — Normal operations', color: 'var(--green)' };
  };

  const trackPath = Object.values(STATION_COORDS).map(s => [s.lat, s.lng]);
  const signalKeys = Object.keys(signalStates);

  // Group trains by track for accident modal
  const trainsByTrack = {};
  trains.forEach(t => {
    if (t.raw && t.raw.current_track_name) {
      if (!trainsByTrack[t.raw.current_track_name]) trainsByTrack[t.raw.current_track_name] = [];
      trainsByTrack[t.raw.current_track_name].push(t);
    }
  });

  const submitAccident = async () => {
    if (!accTrack || !accT1 || !accT2 || accT1 === accT2) {
      alert('Please select a track and two different trains.');
      return;
    }
    try {
      await fetch('http://127.0.0.1:8000/simulation/accident', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track_name: accTrack, t1_id: accT1, t2_id: accT2 })
      });
      setShowAccidentModal(false);
      setAccTrack(''); setAccT1(''); setAccT2('');
    } catch (e) {
      console.error(e);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────
  const wImpact = weatherImpact();

  return (
    <div style={{ display: 'flex', flex: 1, minHeight: 0, background: 'var(--bg-void)', animation: 'fade-in 0.3s ease', position: 'relative' }}>

      {/* ── Toasts Overlay ── */}
      <div style={{ position: 'absolute', top: '20px', right: '20px', zIndex: 9999, display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {toasts.map(t => (
          <div key={t.id} style={{
            background: t.type === 'ACCIDENT' ? 'var(--red)' : t.type === 'PROXIMITY_WARNING' ? 'var(--amber)' : 'var(--green)',
            color: t.type === 'PROXIMITY_WARNING' ? '#000' : '#fff',
            padding: '12px 16px', borderRadius: '6px', boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
            display: 'flex', alignItems: 'center', gap: '8px', minWidth: '300px',
            animation: 'slide-in-right 0.3s ease'
          }}>
            {t.type === 'ACCIDENT' ? <AlertTriangle size={18} /> : t.type === 'PROXIMITY_WARNING' ? <Activity size={18} /> : <CheckCircle size={18} />}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '12px', fontWeight: 'bold' }}>{t.type}</span>
              <span style={{ fontSize: '11px' }}>{t.message}</span>
            </div>
          </div>
        ))}
      </div>

      {/* ── Accident Modal ── */}
      {showAccidentModal && (
        <div style={{
          position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 10000,
          background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <div style={{
            background: 'var(--bg-surface)', padding: '24px', borderRadius: '8px',
            width: '400px', border: '1px solid var(--border-subtle)', boxShadow: '0 10px 25px rgba(0,0,0,0.5)'
          }}>
            <h3 style={{ margin: '0 0 16px 0', color: '#f1f5f9' }}>Simulate Accident</h3>
            
            <Field label="Select Track">
              <select value={accTrack} onChange={e => { setAccTrack(e.target.value); setAccT1(''); setAccT2(''); }} style={{ width: '100%', marginBottom: '12px' }}>
                <option value="">-- Choose Track --</option>
                {Object.keys(trainsByTrack).filter(k => trainsByTrack[k].length >= 2).map(k => (
                  <option key={k} value={k}>{k} ({trainsByTrack[k].length} trains)</option>
                ))}
              </select>
            </Field>

            {accTrack && trainsByTrack[accTrack] && (
              <>
                <Field label="Train 1">
                  <select value={accT1} onChange={e => setAccT1(e.target.value)} style={{ width: '100%', marginBottom: '12px' }}>
                    <option value="">-- Choose Train 1 --</option>
                    {trainsByTrack[accTrack].map(t => <option key={t.id} value={t.id}>{t.id}</option>)}
                  </select>
                </Field>
                <Field label="Train 2">
                  <select value={accT2} onChange={e => setAccT2(e.target.value)} style={{ width: '100%', marginBottom: '16px' }}>
                    <option value="">-- Choose Train 2 --</option>
                    {trainsByTrack[accTrack].map(t => <option key={t.id} value={t.id}>{t.id}</option>)}
                  </select>
                </Field>
              </>
            )}

            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setShowAccidentModal(false)}>Cancel</button>
              <button className="btn danger" onClick={submitAccident} disabled={!accTrack || !accT1 || !accT2 || accT1 === accT2}>Trigger Accident</button>
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════
          LEFT PANEL — Inputs
          ════════════════════════════════════════════ */}
      <div style={{
        width: '280px', flexShrink: 0,
        borderRight: '1px solid var(--border-subtle)',
        display: 'flex', flexDirection: 'column',
        overflowY: 'auto', background: 'var(--bg-surface)'
      }}>
        {/* GPS Section */}
        <SectionHeader icon={Satellite} label="GPS Feed" collapsed={collapsed.gps} onToggle={() => toggleSection('gps')} />
        {!collapsed.gps && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
            <Field label="Train ID">
              <select value={gpsInput.trainId} onChange={e => setGpsInput(p => ({ ...p, trainId: e.target.value }))} style={{ width: '100%' }}>
                {trains.map(t => <option key={t.id} value={t.id}>{t.id}</option>)}
              </select>
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <Field label="Latitude">
                <input type="text" value={gpsInput.lat} onChange={e => setGpsInput(p => ({ ...p, lat: e.target.value }))} style={{ width: '100%' }} />
              </Field>
              <Field label="Longitude">
                <input type="text" value={gpsInput.lng} onChange={e => setGpsInput(p => ({ ...p, lng: e.target.value }))} style={{ width: '100%' }} />
              </Field>
            </div>
            <button className="btn primary" style={{ width: '100%', justifyContent: 'center' }} onClick={applyGPS}>
              <MapPin size={11} /> Apply GPS Fix
            </button>
          </div>
        )}

        {/* RTIS Section */}
        <SectionHeader icon={Radio} label="RTIS Feed" color="var(--purple)" collapsed={collapsed.rtis} onToggle={() => toggleSection('rtis')} />
        {!collapsed.rtis && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px', borderBottom: '1px solid var(--border-subtle)' }}>
            <Field label="Train ID">
              <select value={rtisInput.trainId} onChange={e => setRtisInput(p => ({ ...p, trainId: e.target.value }))} style={{ width: '100%' }}>
                {trains.map(t => <option key={t.id} value={t.id}>{t.id}</option>)}
              </select>
            </Field>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <Field label="Speed (km/h)">
                <input type="text" value={rtisInput.speed} onChange={e => setRtisInput(p => ({ ...p, speed: e.target.value }))} style={{ width: '100%' }} />
              </Field>
              <Field label="Heading (°)">
                <input type="text" value={rtisInput.heading} onChange={e => setRtisInput(p => ({ ...p, heading: e.target.value }))} style={{ width: '100%' }} />
              </Field>
            </div>
            <button className="btn" style={{ width: '100%', justifyContent: 'center', borderColor: 'rgba(167,139,250,0.4)', color: 'var(--purple)' }} onClick={applyRTIS}>
              <Activity size={11} /> Apply RTIS Data
            </button>
          </div>
        )}

        {/* Signals Section */}
        <SectionHeader icon={Signal} label="Signal Status" color="var(--amber)" collapsed={collapsed.signals} onToggle={() => toggleSection('signals')} />
        {!collapsed.signals && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
            {signalKeys.map(seg => (
              <div key={seg} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>{seg}</span>
                <select
                  value={signalStates[seg]}
                  onChange={e => {
                    const val = e.target.value;
                    setSignalStates(p => ({ ...p, [seg]: val }));
                    fetch('http://127.0.0.1:8000/simulation/signal', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ signal_id: seg, status: val })
                    }).catch(err => console.error(err));
                  }}
                  style={{
                    fontSize: '10px', padding: '2px 6px', width: '80px',
                    color: signalStates[seg] === 'Green' ? '#4ade80' : signalStates[seg] === 'Yellow' ? '#fbbf24' : '#f43f5e',
                    borderColor: signalStates[seg] === 'Green' ? 'rgba(74,222,128,0.3)' : signalStates[seg] === 'Yellow' ? 'rgba(251,191,36,0.3)' : 'rgba(244,63,94,0.3)',
                  }}
                >
                  {SIGNAL_STATES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            ))}
          </div>
        )}

        {/* Maintenance Blocks */}
        <SectionHeader icon={AlertTriangle} label="Track Maintenance" color="#f97316" collapsed={collapsed.maintenance} onToggle={() => toggleSection('maintenance')} />
        {!collapsed.maintenance && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
            {Object.keys(maintenanceBlocks).map(track => (
              <div key={track} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>{track}</span>
                <button
                  onClick={() => {
                    const newVal = !maintenanceBlocks[track];
                    setMaintenanceBlocks(p => ({ ...p, [track]: newVal }));
                    fetch('http://127.0.0.1:8000/simulation/maintenance', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ segment_id: track, status: newVal })
                    }).catch(err => console.error(err));
                  }}
                  className={`btn ${maintenanceBlocks[track] ? 'danger' : ''}`}
                  style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '4px' }}
                >
                  {maintenanceBlocks[track] ? 'BLOCKED' : 'CLEAR'}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Station Data Section */}
        <SectionHeader icon={MapPin} label="Station Data" color="var(--teal)" collapsed={collapsed.stations} onToggle={() => toggleSection('stations')} />
        {!collapsed.stations && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
            {Object.entries(stationArrivals).map(([code, time]) => (
              <div key={code} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <div style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--teal)' }} />
                  <span style={{ fontSize: '11px', color: 'var(--text-primary)', fontWeight: 600 }}>{code}</span>
                  <span style={{ fontSize: '9px', color: 'var(--text-dim)', fontFamily: 'var(--font-mono)' }}>{STATION_COORDS[code]?.name.split(' ')[0]}</span>
                </div>
                <input
                  type="text"
                  value={time}
                  onChange={e => setStationArrivals(p => ({ ...p, [code]: e.target.value }))}
                  style={{ width: '60px', textAlign: 'right', fontSize: '11px' }}
                />
              </div>
            ))}
          </div>
        )}

        {/* Weather Section */}
        <SectionHeader icon={CloudRain} label="Weather" color="#60a5fa" collapsed={collapsed.weather} onToggle={() => toggleSection('weather')} />
        {!collapsed.weather && (
          <div style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <Field label="Condition">
              <select value={weather.condition} onChange={e => setWeather(p => ({ ...p, condition: e.target.value }))} style={{ width: '100%' }}>
                {WEATHER_CONDITIONS.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={`Wind Speed: ${weather.wind} km/h`}>
              <input type="range" min={0} max={100} value={weather.wind} onChange={e => setWeather(p => ({ ...p, wind: +e.target.value }))}
                style={{ width: '100%', accentColor: '#60a5fa' }} />
            </Field>
            <Field label={`Visibility: ${weather.visibility} km`}>
              <input type="range" min={0} max={10} step={0.5} value={weather.visibility} onChange={e => setWeather(p => ({ ...p, visibility: +e.target.value }))}
                style={{ width: '100%', accentColor: '#60a5fa' }} />
            </Field>
            <Field label={`Temperature: ${weather.temperature}°C`}>
              <input type="range" min={-5} max={48} value={weather.temperature} onChange={e => setWeather(p => ({ ...p, temperature: +e.target.value }))}
                style={{ width: '100%', accentColor: '#fb923c' }} />
            </Field>
          </div>
        )}
      </div>

      {/* ════════════════════════════════════════════
          CENTER — Map
          ════════════════════════════════════════════ */}
      <div style={{ flex: 1, position: 'relative', minWidth: 0 }}>
        {/* Map Controls Overlay */}
        <div style={{
          position: 'absolute', top: '12px', left: '50%', transform: 'translateX(-50%)',
          zIndex: 1000, display: 'flex', gap: '8px', alignItems: 'center',
          background: 'rgba(2,6,23,0.85)', backdropFilter: 'blur(12px)',
          border: '1px solid var(--border-muted)', borderRadius: '8px', padding: '6px 12px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <div className={`dot ${simRunning ? 'dot-online' : 'dot-offline'}`} />
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>
              {simRunning ? 'SIMULATION ACTIVE' : 'SIMULATION PAUSED'}
            </span>
          </div>
          <div className="divider-v" style={{ height: '18px' }} />
          <button
            className={`btn ${simRunning ? 'danger' : 'primary'}`}
            style={{ padding: '4px 10px' }}
            onClick={toggleSimulation}
          >
            {simRunning ? <><X size={10}/> Stop</> : <><Zap size={10}/> Start Live Feed</>}
          </button>
          <button className="btn" style={{ padding: '4px 10px' }} onClick={() => setTrains(MOCK_TRAINS_INITIAL)}>
            <RefreshCw size={10} /> Reset
          </button>
          <button className="btn danger" style={{ padding: '4px 10px', background: 'rgba(244,63,94,0.1)' }} onClick={() => setShowAccidentModal(true)}>
            <AlertTriangle size={10} /> Simulate Accident
          </button>
        </div>

        {/* Legend Overlay */}
        <div style={{
          position: 'absolute', bottom: '24px', left: '12px', zIndex: 1000,
          background: 'rgba(2,6,23,0.88)', backdropFilter: 'blur(12px)',
          border: '1px solid var(--border-muted)', borderRadius: '8px', padding: '10px 12px',
          display: 'flex', flexDirection: 'column', gap: '5px',
        }}>
          <span className="label" style={{ marginBottom: '4px' }}>Legend</span>
          {[['Express', '#f43f5e'], ['Passenger', '#38bdf8'], ['Freight', '#4ade80']].map(([t, c]) => (
            <div key={t} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{ width: 10, height: 10, borderRadius: '2px', background: c }} />
              <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>{t}</span>
            </div>
          ))}
          <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid var(--border-subtle)' }} />
          {/* Rail track legend */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <div style={{ width: 18, height: 7, position: 'relative', display: 'flex', alignItems: 'center', flexShrink: 0 }}>
              <div style={{ position: 'absolute', width: '100%', height: 7, background: '#2a2520', borderRadius: 1 }} />
              <div style={{ position: 'absolute', width: '100%', height: 1, background: '#c0c0c0', top: 1 }} />
              <div style={{ position: 'absolute', width: '100%', height: 1, background: '#c0c0c0', bottom: 1 }} />
            </div>
            <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>Rail track</span>
          </div>
          <hr style={{ margin: '4px 0', border: 'none', borderTop: '1px solid var(--border-subtle)' }} />
          {[['Signal: Clear', '#4ade80'], ['Signal: Caution', '#fbbf24'], ['Signal: Stop', '#f43f5e']].map(([s, c]) => (
            <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <div style={{ width: 14, height: 4, borderRadius: '2px', background: c, boxShadow: `0 0 4px ${c}88` }} />
              <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>{s}</span>
            </div>
          ))}
        </div>

        {/* Leaflet Map */}
        <MapContainer
          center={mapCenter}
          zoom={7}
          style={{ width: '100%', height: '100%' }}
          zoomControl={false}
          attributionControl={false}
        >
          <TileLayer
            url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            attribution='&copy; <a href="https://carto.com/">CARTO</a>'
            maxZoom={19}
          />

          <MapController center={mapCenter} />

          {/* ── Bypass Tracks (T13_BYPASS and T35_BYPASS) ── */}
          <Polyline
            positions={[[STATION_COORDS.VNS.lat, STATION_COORDS.VNS.lng], [STATION_COORDS.CNB.lat, STATION_COORDS.CNB.lng]]}
            color="#8b5cf6" weight={3} opacity={0.6} dashArray="5 5"
          />
          <Polyline
            positions={[[STATION_COORDS.CNB.lat, STATION_COORDS.CNB.lng], [STATION_COORDS.ALJN.lat, STATION_COORDS.ALJN.lng]]}
            color="#8b5cf6" weight={3} opacity={0.6} dashArray="5 5"
          />

          {/* ── Railway track — layered render via custom SVG overlay ── */}
          {/* Layer 1: Wide dark ballast shadow under track bed (Polyline for depth) */}
          <Polyline
            positions={trackPath}
            color="#0a0a0a"
            weight={18}
            opacity={0.55}
            lineCap="round"
            lineJoin="round"
          />
          {/* Layer 2: Mid stone-grey trackbed */}
          <Polyline
            positions={trackPath}
            color="#2a2520"
            weight={12}
            opacity={0.7}
            lineCap="round"
          />
          {/* Layer 3: Sleeper dash pattern (simulates wooden ties at low zoom) */}
          <Polyline
            positions={trackPath}
            color="#5c4a38"
            weight={9}
            opacity={0.5}
            dashArray="2 9"
            lineCap="square"
          />
          {/* Layer 4: Left rail */}
          <Polyline
            positions={trackPath}
            color="#9ca3af"
            weight={2}
            opacity={0.85}
            lineCap="round"
          />
          {/* Layer 5: Right rail (slightly offset via dashArray trick for visual split) */}
          <Polyline
            positions={trackPath}
            color="#d1d5db"
            weight={1.5}
            opacity={0.6}
            dashArray="none"
            lineCap="round"
          />

          {/* ── Crossties SVG overlay (full fidelity at zoom > 7) ── */}
          <RailCrossties trackCoords={trackPath} signalStates={signalStates} />

          {/* ── Signal block overlays (bright glow bands on top) ── */}
          {signalKeys.map((seg) => {
            const [from, to] = seg.split('-');
            const fromCoord = STATION_COORDS[from];
            const toCoord   = STATION_COORDS[to];
            if (!fromCoord || !toCoord) return null;
            const color = signalStates[seg] === 'Green' ? '#4ade80' : signalStates[seg] === 'Yellow' ? '#fbbf24' : '#f43f5e';
            return (
              <React.Fragment key={seg}>
                {/* Outer glow */}
                <Polyline
                  positions={[[fromCoord.lat, fromCoord.lng], [toCoord.lat, toCoord.lng]]}
                  color={color} weight={10} opacity={0.10} lineCap="round"
                />
                {/* Inner accent */}
                <Polyline
                  positions={[[fromCoord.lat, fromCoord.lng], [toCoord.lat, toCoord.lng]]}
                  color={color} weight={3} opacity={0.55} lineCap="round"
                />
              </React.Fragment>
            );
          })}

          {/* Station Markers */}
          {Object.entries(STATION_COORDS).map(([code, s]) => (
            <Marker key={code} position={[s.lat, s.lng]} icon={createStationIcon(code)}>
              <Popup>
                <div style={{ background: '#0f172a', color: '#e2e8f0', borderRadius: '6px', padding: '8px', minWidth: '160px', fontFamily: 'Inter, sans-serif' }}>
                  <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '4px' }}>{code}</div>
                  <div style={{ fontSize: '12px', color: '#94a3b8' }}>{s.name}</div>
                  <hr style={{ margin: '6px 0', borderColor: '#334155' }} />
                  <div style={{ fontSize: '11px' }}>Arrival: <b style={{ color: '#38bdf8' }}>{stationArrivals[code]}</b></div>
                </div>
              </Popup>
            </Marker>
          ))}

          {/* Train Markers */}
          {trains.map(train => {
            const color = train.type === 'Express' ? '#f43f5e' : train.type === 'Freight' ? '#4ade80' : '#38bdf8';
            return (
              <React.Fragment key={train.id}>
                {/* Accuracy circle */}
                <Circle
                  center={[train.lat, train.lng]}
                  radius={train.source === 'GPS' ? 500 : 2000}
                  color={color} fillColor={color} fillOpacity={0.08} weight={1} opacity={0.4}
                />
                <Marker
                  position={[train.lat, train.lng]}
                  icon={createTrainIcon(train.id, train.type, train.status, train.heading)}
                  eventHandlers={{ click: () => { setSelectedTrain(train); setMapCenter([train.lat, train.lng]); } }}
                >
                  <Popup>
                    <div style={{ background: '#0f172a', color: '#e2e8f0', borderRadius: '6px', padding: '10px', minWidth: '180px', fontFamily: 'Inter, sans-serif' }}>
                      <div style={{ fontWeight: 700, fontSize: '14px', marginBottom: '2px', color: train.raw && train.raw.state === 'ACCIDENT - STOPPED' ? '#f43f5e' : '#e2e8f0' }}>
                        {train.id} {train.raw && train.raw.state === 'ACCIDENT - STOPPED' ? ' (CRASHED)' : ''}
                      </div>
                      <div style={{ fontSize: '10px', color: '#94a3b8', marginBottom: '8px' }}>{train.type} · Source: {train.source}</div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '11px' }}>
                        <div>Speed: <b style={{ color: '#38bdf8' }}>{Math.round(train.speed)} km/h</b></div>
                        <div>Heading: <b style={{ color: '#e2e8f0' }}>{train.heading}°</b></div>
                        <div>Next: <b style={{ color: '#4ade80' }}>{train.nextStation}</b> in {train.eta}m</div>
                        <div>Delay: <b style={{ color: train.delay > 0 ? '#fbbf24' : '#4ade80' }}>{train.delay > 0 ? `+${train.delay}m` : 'On time'}</b></div>
                      </div>
                    </div>
                  </Popup>
                </Marker>
              </React.Fragment>
            );
          })}
        </MapContainer>
      </div>

      {/* ════════════════════════════════════════════
          RIGHT PANEL — Output & Analysis
          ════════════════════════════════════════════ */}
      <div style={{
        width: '260px', flexShrink: 0,
        borderLeft: '1px solid var(--border-subtle)',
        display: 'flex', flexDirection: 'column',
        background: 'var(--bg-surface)',
        overflowY: 'auto',
      }}>

        {/* Panel Header */}
        <div className="panel-header" style={{ borderBottom: '1px solid var(--border-subtle)', flexShrink: 0 }}>
          <Navigation2 size={13} color="var(--cyan)" />
          <h3 style={{ color: 'var(--text-secondary)' }}>LIVE ANALYSIS</h3>
        </div>

        {/* Train List */}
        <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px', borderBottom: '1px solid var(--border-subtle)' }}>
          <span className="label" style={{ marginBottom: '4px' }}>Active Trains</span>
          {trains.map(t => {
            const color = t.type === 'Express' ? '#f43f5e' : t.type === 'Freight' ? '#4ade80' : '#38bdf8';
            const isSelected = selectedTrain?.id === t.id;
            return (
              <div
                key={t.id}
                onClick={() => { setSelectedTrain(t); setMapCenter([t.lat, t.lng]); }}
                style={{
                  padding: '8px', borderRadius: '6px', cursor: 'pointer',
                  background: isSelected ? 'rgba(14,165,233,0.1)' : 'var(--bg-raised)',
                  border: `1px solid ${isSelected ? 'rgba(14,165,233,0.4)' : 'var(--border-muted)'}`,
                  transition: 'all 0.15s ease',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <div style={{ width: 8, height: 8, borderRadius: '2px', background: color }} />
                    <span style={{ fontSize: '11px', fontWeight: 700, color: '#f1f5f9' }}>{t.id}</span>
                  </div>
                  <span style={{ fontSize: '9px', padding: '2px 5px', borderRadius: '3px', background: (t.raw && t.raw.state === 'ACCIDENT - STOPPED') ? 'rgba(244,63,94,0.15)' : t.status === 'delayed' ? 'rgba(251,191,36,0.15)' : 'rgba(74,222,128,0.15)', color: (t.raw && t.raw.state === 'ACCIDENT - STOPPED') ? 'var(--red)' : t.status === 'delayed' ? 'var(--amber)' : 'var(--green)', fontWeight: 700 }}>
                    {(t.raw && t.raw.state === 'ACCIDENT - STOPPED') ? 'CRASHED' : t.status === 'delayed' ? `+${t.delay}m` : 'ON TIME'}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '10px', color: 'var(--text-dim)' }}>
                  <span>{Math.round(t.speed)} km/h</span>
                  <span>→ {t.nextStation}</span>
                  <span style={{ color: 'rgba(167,139,250,0.8)', fontSize: '9px' }}>{t.source}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Selected Train Detail */}
        {selectedTrain && (
          <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid var(--border-subtle)', animation: 'slide-in-right 0.2s ease' }}>
            <span className="label">Position Detail</span>
            <div style={{ padding: '10px', background: 'var(--bg-raised)', borderRadius: '6px', border: '1px solid var(--border-muted)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <Row label="Lat">{selectedTrain.lat.toFixed(5)}°N</Row>
              <Row label="Lng">{selectedTrain.lng.toFixed(5)}°E</Row>
              <Row label="Source">
                <span style={{ color: selectedTrain.source === 'GPS' ? 'var(--green)' : 'var(--purple)' }}>{selectedTrain.source}</span>
              </Row>
              <Row label="Confidence">
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flex: 1 }}>
                  <div style={{ flex: 1, height: 4, background: 'var(--border-muted)', borderRadius: 2 }}>
                    <div style={{ width: `${confidence}%`, height: '100%', background: confidence > 90 ? 'var(--green)' : 'var(--amber)', borderRadius: 2, transition: 'width 0.5s ease' }} />
                  </div>
                  <span style={{ fontSize: '10px', color: confidence > 90 ? 'var(--green)' : 'var(--amber)', fontWeight: 700 }}>{confidence}%</span>
                </div>
              </Row>
              <Row label="State">{selectedTrain.eta}</Row>
              <hr style={{ borderTop: '1px solid var(--border-subtle)', borderBottom: 'none', margin: '4px 0' }}/>
              <div style={{ display: 'flex', gap: '6px', flexDirection: 'column' }}>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button 
                    className="btn danger" 
                    onClick={() => fetch('http://127.0.0.1:8000/simulation/override_train', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ train_id: selectedTrain.id, action: 'STOP' }) })}
                    style={{ flex: 1, justifyContent: 'center' }}
                  >
                    <AlertTriangle size={12} /> Emergency Stop
                  </button>
                  <button 
                    className="btn" 
                    onClick={() => fetch('http://127.0.0.1:8000/simulation/override_train', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ train_id: selectedTrain.id, action: 'RESUME' }) })}
                    style={{ flex: 1, justifyContent: 'center', borderColor: 'var(--green)', color: 'var(--green)' }}
                  >
                    Resume
                  </button>
                </div>
                
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <select 
                    style={{ flex: 1, fontSize: '11px', padding: '4px' }}
                    value={manualRoutes[selectedTrain.id] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setManualRoutes(p => ({ ...p, [selectedTrain.id]: val }));
                      fetch('http://127.0.0.1:8000/simulation/set_route', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ train_id: selectedTrain.id, route: val }) });
                    }}
                  >
                    <option value="">Auto Route</option>
                    <option value="T13_BYPASS">Bypass: VNS to CNB</option>
                    <option value="T35_BYPASS">Bypass: CNB to ALJN</option>
                  </select>
                  <select 
                    style={{ flex: 1, fontSize: '11px', padding: '4px' }}
                    value={trainPriorities[selectedTrain.id] || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setTrainPriorities(p => ({ ...p, [selectedTrain.id]: val }));
                      fetch('http://127.0.0.1:8000/simulation/priority', { method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({ train_id: selectedTrain.id, priority: val ? parseInt(val) : 0 }) });
                    }}
                  >
                    <option value="">Priority: Auto</option>
                    <option value="1">High (1)</option>
                    <option value="2">Medium (2)</option>
                    <option value="3">Low (3)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Weather Impact */}
        <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
          <span className="label">Weather Impact</span>
          <div style={{ padding: '8px', background: 'var(--bg-raised)', borderRadius: '6px', border: `1px solid rgba(96,165,250,0.2)`, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CloudRain size={16} color="#60a5fa" />
              <span style={{ fontSize: '12px', fontWeight: 600, color: '#f1f5f9' }}>{weather.condition}</span>
            </div>
            <Row label="Impact"><span style={{ color: wImpact.color, fontSize: '10px' }}>{wImpact.label}</span></Row>
            <Row label="Wind"><Wind size={9} color="var(--text-dim)" /> {weather.wind} km/h</Row>
            <Row label="Visibility"><Eye size={9} color="var(--text-dim)" /> {weather.visibility} km</Row>
            <Row label="Temp"><Thermometer size={9} color="var(--text-dim)" /> {weather.temperature}°C</Row>
          </div>
        </div>

        {/* AI Prediction Mini-Widget */}
        <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="label">Live AI Prediction</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', background: 'rgba(168,85,247,0.15)', padding: '2px 6px', borderRadius: '4px' }}>
              <Zap size={10} color="#a855f7" />
              <span style={{ fontSize: '9px', color: '#a855f7', fontWeight: 700, letterSpacing: '0.5px' }}>LSTM ON</span>
            </div>
          </div>
          
          <div style={{ padding: '10px', background: 'var(--bg-raised)', borderRadius: '6px', border: '1px solid rgba(168,85,247,0.3)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {selectedTrain ? (
              <>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: '6px' }}>
                  <span style={{ fontSize: '24px', fontWeight: 800, color: '#f1f5f9', lineHeight: 1 }}>
                    {Math.max(0, Math.round(selectedTrain.delay + (weather.condition === 'Clear' ? 0 : 15) - (selectedTrain.speed > 100 ? 5 : 0)))}
                  </span>
                  <span style={{ fontSize: '11px', color: 'var(--text-dim)', marginBottom: '3px' }}>mins projected delay</span>
                </div>
                <div style={{ height: '4px', background: 'rgba(255,255,255,0.05)', borderRadius: '2px', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${Math.max(20, Math.min(100, (selectedTrain.delay / 30) * 100))}%`, background: 'linear-gradient(90deg, #a855f7, #ec4899)', borderRadius: '2px' }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: 'var(--text-secondary)' }}>
                  <span>Confidence: 89%</span>
                  <span>Next Update: 3s</span>
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-dim)', fontSize: '10px' }}>
                <Activity size={12} />
                <span>Select a train for AI insights</span>
              </div>
            )}
          </div>
        </div>

        {/* Signal Summary */}
        <div style={{ padding: '10px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <span className="label">Signal Summary</span>
          {signalKeys.map(seg => {
            const state = signalStates[seg];
            const color = state === 'Green' ? 'var(--green)' : state === 'Yellow' ? 'var(--amber)' : 'var(--red)';
            return (
              <div key={seg} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
                <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>{seg}</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <div style={{ width: 7, height: 7, borderRadius: '50%', background: color, boxShadow: `0 0 6px ${color}` }} />
                  <span style={{ fontSize: '10px', color, fontWeight: 700 }}>{state.toUpperCase()}</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── Small helper ────────────────────────────────────────────────────────────
function Row({ label, children }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
      <span style={{ fontSize: '10px', color: 'var(--text-dim)', flexShrink: 0 }}>{label}</span>
      <span style={{ fontSize: '11px', color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', textAlign: 'right', display: 'flex', alignItems: 'center', gap: '3px' }}>
        {children}
      </span>
    </div>
  );
}
