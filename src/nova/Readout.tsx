import React from 'react';
import { FRAME_EDGES } from './kit';

/** A readout of the driver display: a small framed name over its value, on the display's left ('l') or right ('r'). */
export const Readout: React.FC<{ name: React.ReactNode; value: React.ReactNode; side: 'l' | 'r' }> = ({ name, value, side }) => (
  <div className={`readout${side === 'r' ? ' r' : ''}`}>
    {FRAME_EDGES(side === 'l' ? 'r' : 'l').map((e) => (
      <span key={e.cls} className={`fe ${e.cls}`} data-way={e.way} data-phase={e.phase} aria-hidden="true">
        <span className="fh" style={{ background: `linear-gradient(to ${e.to}, rgb(255 255 255 / 0), #FFFFFF)` }} />
      </span>
    ))}
    <span className="ro-name">{name}</span>
    <span className="ro-val">{value}</span>
  </div>
);
