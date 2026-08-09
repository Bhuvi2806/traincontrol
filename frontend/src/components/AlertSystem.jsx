import React, { useState, useEffect, useCallback } from 'react';
import { Bell, AlertTriangle, Info, CloudRain, X, Clock, AlertOctagon, ChevronDown, ChevronUp } from 'lucide-react';

/* ─── Helper: icon by alert type ─────────────────────────────────────────── */
const getIcon = (type) => {
  switch (type) {
    case 'Collision Risk':   return <AlertOctagon size={18} />;
    case 'Emergency Stop':   return <AlertTriangle size={18} />;
    case 'Delay Update':     return <Clock size={18} />;
    case 'Weather Advisory': return <CloudRain size={18} />;
    default:                 return <Info size={18} />;
  }
};

/* ─── Helper: accent colour by severity / type ───────────────────────────── */
const accentColor = (severity, alertType) => {
  if (severity === 'critical') return '#f43f5e';          // rose-500
  if (alertType === 'Weather Advisory') return '#f59e0b';  // amber-500
  if (alertType === 'Delay Update') return '#3b82f6';      // blue-500
  return '#06b6d4';                                        // cyan-500
};

/* ═══════════════════════════════════════════════════════════════════════════
   AlertSystem — mounted once, receives the full alerts array + dismiss fn
   ═══════════════════════════════════════════════════════════════════════════ */
export default function AlertSystem({ alerts, dismissAlert }) {
  const [showHistory, setShowHistory] = useState(false);

  /* ── split active / dismissed ──────────────────────────────────────────── */
  const active     = alerts.filter(a => !a.dismissed);
  const historical = alerts.filter(a =>  a.dismissed).sort((a, b) => b.timestamp - a.timestamp);

  /* ── auto-dismiss non-critical after 6 s ───────────────────────────────── */
  useEffect(() => {
    const ids = [];
    active.forEach(a => {
      if (a.severity !== 'critical') {
        const elapsed = Date.now() - (a._receivedAt || Date.now());
        const remaining = Math.max(0, 6000 - elapsed);
        ids.push(setTimeout(() => dismissAlert(a.id), remaining));
      }
    });
    return () => ids.forEach(clearTimeout);
  }, [active, dismissAlert]);

  /* ── nothing to render? still show history button if there is history ─── */
  if (active.length === 0 && historical.length === 0) return null;

  return (
    <div style={styles.container}>

      {/* ── Active Toast Stack ───────────────────────────────────────────── */}
      <div style={styles.toastStack}>
        {active.map(alert => {
          const color = accentColor(alert.severity, alert.alert_type);
          const isCritical = alert.severity === 'critical';
          return (
            <div
              key={alert.id}
              className={isCritical ? 'alert-toast alert-critical' : 'alert-toast'}
              style={{ ...styles.toast, borderColor: color }}
            >
              {/* icon */}
              <div style={{ ...styles.iconWrap, color }}>{getIcon(alert.alert_type)}</div>

              {/* body */}
              <div style={styles.body}>
                <div style={styles.headerRow}>
                  <span style={{ ...styles.badge, background: color }}>{alert.alert_type}</span>
                  <span style={styles.time}>
                    {new Date(alert.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div style={styles.trainLine}>
                  <span style={styles.trainName}>{alert.train_name}</span>
                  <span style={styles.trainNum}>{alert.train_number}</span>
                  <span style={styles.loc}>@ {alert.location}</span>
                </div>
                <div style={styles.message}>{alert.message}</div>
              </div>

              {/* close */}
              <div onClick={() => dismissAlert(alert.id)} style={styles.closeBtn} title="Dismiss">
                <X size={14} />
              </div>
            </div>
          );
        })}
      </div>

      {/* ── History Toggle ────────────────────────────────────────────────── */}
      <button onClick={() => setShowHistory(p => !p)} style={styles.historyBtn}>
        <Bell size={14} />
        <span>{historical.length} Past Alert{historical.length !== 1 ? 's' : ''}</span>
        {showHistory ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
      </button>

      {/* ── History Panel ─────────────────────────────────────────────────── */}
      {showHistory && (
        <div style={styles.historyPanel}>
          <div style={styles.historyTitle}>Alert History</div>
          {historical.length === 0 ? (
            <div style={styles.emptyHistory}>No dismissed alerts yet.</div>
          ) : (
            <div style={styles.historyScroll}>
              {historical.map(alert => {
                const color = accentColor(alert.severity, alert.alert_type);
                return (
                  <div key={alert.id} style={styles.historyRow}>
                    <div style={{ color, flexShrink: 0 }}>{getIcon(alert.alert_type)}</div>
                    <div style={{ flex: 1 }}>
                      <div style={styles.historyRowHeader}>
                        <span style={{ ...styles.badge, background: color, fontSize: '9px', padding: '1px 5px' }}>{alert.alert_type}</span>
                        <span style={styles.historyTime}>
                          {new Date(alert.timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div style={styles.historyMsg}>{alert.train_name} {alert.train_number} — {alert.message}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── Injected keyframe styles ─────────────────────────────────────── */}
      <style dangerouslySetInnerHTML={{ __html: alertKeyframes }} />
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════════════
   Styles
   ═══════════════════════════════════════════════════════════════════════════ */
const styles = {
  container: {
    position: 'fixed',
    top: 60,
    right: 16,
    zIndex: 9999,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: 8,
    pointerEvents: 'none',       // let clicks pass through gaps
  },
  toastStack: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    width: 340,
    pointerEvents: 'auto',
  },
  toast: {
    background: 'rgba(10, 12, 18, 0.96)',
    border: '1px solid',
    borderRadius: 8,
    padding: '10px 12px',
    display: 'flex',
    gap: 10,
    alignItems: 'flex-start',
    boxShadow: '0 6px 24px rgba(0,0,0,0.55)',
    backdropFilter: 'blur(12px)',
    animation: 'alertSlideIn 0.35s cubic-bezier(.22,1,.36,1)',
  },
  iconWrap: {
    marginTop: 2,
    flexShrink: 0,
  },
  body: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: 3,
  },
  headerRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badge: {
    fontSize: 10,
    fontWeight: 700,
    letterSpacing: '0.6px',
    padding: '2px 6px',
    borderRadius: 3,
    color: '#fff',
    textTransform: 'uppercase',
  },
  time: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.4)',
    fontFamily: 'monospace',
  },
  trainLine: {
    display: 'flex',
    gap: 6,
    alignItems: 'center',
    fontSize: 11,
  },
  trainName: {
    color: 'rgba(255,255,255,0.9)',
    fontWeight: 600,
  },
  trainNum: {
    color: 'rgba(255,255,255,0.5)',
    fontFamily: 'monospace',
    fontSize: 10,
  },
  loc: {
    color: 'rgba(255,255,255,0.35)',
    fontSize: 10,
  },
  message: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.55)',
    lineHeight: '1.4',
  },
  closeBtn: {
    cursor: 'pointer',
    color: 'rgba(255,255,255,0.35)',
    transition: 'color 0.15s',
    flexShrink: 0,
    marginTop: 2,
  },
  historyBtn: {
    pointerEvents: 'auto',
    background: 'rgba(22, 27, 34, 0.85)',
    border: '1px solid rgba(255,255,255,0.08)',
    color: 'rgba(255,255,255,0.6)',
    padding: '5px 10px',
    borderRadius: 5,
    fontSize: 11,
    display: 'flex',
    alignItems: 'center',
    gap: 5,
    cursor: 'pointer',
    backdropFilter: 'blur(8px)',
  },
  historyPanel: {
    pointerEvents: 'auto',
    width: 340,
    maxHeight: 360,
    background: 'rgba(10, 12, 18, 0.96)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 8,
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 6px 24px rgba(0,0,0,0.55)',
    backdropFilter: 'blur(12px)',
    animation: 'alertSlideIn 0.25s ease-out',
  },
  historyTitle: {
    padding: '10px 14px',
    borderBottom: '1px solid rgba(255,255,255,0.06)',
    fontSize: 12,
    fontWeight: 700,
    color: 'rgba(255,255,255,0.85)',
    letterSpacing: '0.5px',
  },
  historyScroll: {
    overflowY: 'auto',
    maxHeight: 300,
  },
  historyRow: {
    display: 'flex',
    gap: 8,
    padding: '8px 14px',
    borderBottom: '1px solid rgba(255,255,255,0.03)',
    alignItems: 'flex-start',
  },
  historyRowHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  historyTime: {
    fontSize: 9,
    color: 'rgba(255,255,255,0.3)',
    fontFamily: 'monospace',
  },
  historyMsg: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.45)',
    lineHeight: '1.35',
  },
  emptyHistory: {
    padding: 24,
    textAlign: 'center',
    fontSize: 11,
    color: 'rgba(255,255,255,0.3)',
  },
};

/* ── Keyframes injected via <style> ──────────────────────────────────────── */
const alertKeyframes = `
@keyframes alertSlideIn {
  from { transform: translateX(100%); opacity: 0; }
  to   { transform: translateX(0);    opacity: 1; }
}
@keyframes alertBorderPulse {
  0%   { box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.6); }
  70%  { box-shadow: 0 0 0 8px rgba(244, 63, 94, 0); }
  100% { box-shadow: 0 0 0 0 rgba(244, 63, 94, 0); }
}
.alert-critical {
  animation: alertSlideIn 0.35s cubic-bezier(.22,1,.36,1), alertBorderPulse 1.6s infinite !important;
}
.alert-toast .closeBtn:hover { color: rgba(255,255,255,0.9) !important; }
`;
