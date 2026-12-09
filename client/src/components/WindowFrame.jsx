import React from 'react';

export default function WindowFrame({
  title,
  iconClass = 'fa-solid fa-window-maximize',
  onClose,
  headerExtra,
  children,
  maxWidth = '1220px'
}) {
  return (
    <div
      style={{
        width: '100%',
        maxWidth,
        margin: '0 auto',
        background: '#ffffff',
        border: '1px solid #7ba7d7',
        borderRadius: '8px',
        boxShadow: '0 16px 40px -10px rgba(15, 23, 42, 0.35)',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden'
      }}
    >
      <div
        style={{
          background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 65%, #0369a1 100%)',
          color: '#ffffff',
          padding: '8px 14px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700, fontSize: '14px' }}>
          <i className={iconClass} style={{ color: '#93c5fd' }} />
          <span>{title}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {headerExtra}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              style={{
                background: '#dc2626',
                color: '#fff',
                border: '1px solid #b91c1c',
                borderRadius: '4px',
                padding: '3px 10px',
                fontSize: '12px',
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <i className="fa-solid fa-xmark" /> Close
            </button>
          )}
        </div>
      </div>
      <div style={{ padding: '12px', overflow: 'auto', flex: 1 }}>{children}</div>
    </div>
  );
}
