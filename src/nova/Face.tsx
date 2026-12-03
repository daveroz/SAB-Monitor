import React, { useEffect, useRef } from 'react';
import NovaFace from './face.js';

/**
 * The robot's face in its disc, as at the head of every Worldly page: two white eyes that blink, glance about, nod off
 * when left alone and answer what you do. faces.flash('wink') makes every face on screen react.
 */
const live = new Set<any>();

export const faces = {
  /** An expression for a while (wink for a new tab, glee for good news, saddown for a refusal), then back to rest. */
  flash(expression: string, ms = 1100) {
    live.forEach((f) => f.flash(expression, ms));
  },
  /** The expression the faces rest on. */
  rest(expression: string) {
    live.forEach((f) => f.rest(expression));
  },
};

export const Face: React.FC<{ expression?: string; className?: string }> = ({ expression = 'neutral', className = '' }) => {
  const el = useRef<HTMLDivElement>(null);
  const face = useRef<any>(null);

  useEffect(() => {
    if (!el.current) return;
    const f = new NovaFace(el.current, { expression, color: '#F5F4FA' });
    face.current = f;
    live.add(f);
    return () => {
      live.delete(f);
      f.destroy();
      face.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    face.current?.rest(expression);
  }, [expression]);

  return (
    <div className={`nv-face-disc nv-rim ${className}`}>
      <span className="nv-disc" />
      <div ref={el} className="nv-face" />
    </div>
  );
};
