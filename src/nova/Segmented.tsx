import React, { useRef } from 'react';
import { feel, Motion } from './kit';

export interface SegOption<T> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
}

/**
 * Nova's switch, after a car's mode selector: cells stepping from black to grey, a lit frame that slides to the
 * choice with a glint running through it, the chosen word in clay. Tap a word or swipe across; a change ticks.
 */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
  small,
  className = '',
  label,
}: {
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  small?: boolean;
  className?: string;
  label?: string;
}) {
  const at = Math.max(0, options.findIndex((o) => o.value === value));
  const pill = useRef<HTMLSpanElement>(null);
  const down = useRef<{ x: number; y: number } | null>(null);
  const swallow = useRef(false);

  const pick = (i: number) => {
    if (i === at || !options[i]) return;
    feel('switch');
    if (pill.current) Motion.glint(pill.current);
    onChange(options[i].value);
  };

  return (
    <div
      className={`nv-seg ${small ? 'nv-small' : ''} ${className}`}
      style={{ '--n': options.length, '--at': at } as React.CSSProperties}
      data-n={options.length}
      role="group"
      aria-label={label}
      onPointerDown={(e) => { down.current = e.isPrimary ? { x: e.clientX, y: e.clientY } : null; }}
      onPointerUp={(e) => {
        // a swipe across moves the frame one place towards it
        const d = down.current;
        down.current = null;
        if (!d) return;
        const dx = e.clientX - d.x, dy = e.clientY - d.y;
        if (Math.abs(dx) < 24 || Math.abs(dx) < Math.abs(dy)) return;
        swallow.current = true;
        setTimeout(() => { swallow.current = false; }, 350);
        pick(Math.max(0, Math.min(options.length - 1, at + (dx > 0 ? 1 : -1))));
      }}
    >
      <span className="nv-seg-pill" ref={pill} aria-hidden="true"><span className="glint" /></span>
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          title={o.title}
          onClick={() => { if (!swallow.current) pick(i); }}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
