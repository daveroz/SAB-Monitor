import React from 'react';

/**
 * Nova's own icons (Nova_Visuals, icons/icons.js), drawn as Nova draws them: lines on the 24 grid, square ends, mitre
 * corners, 1.5 thick, and 2 when chosen. Only the ones the app uses; for another, copy its `d` from icons.js.
 */
const circle = (x: number, y: number, r: number) =>
  `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

export const NOVA_ICONS = {
  rain: [
    'M6.5 15.5a4 4 0 0 1-.4-8A6 6 0 0 1 17.5 8a3.8 3.8 0 0 1 0 7.5z',
    'M8 18.5l-1 2.5M12 18.5l-1 2.5M16 18.5l-1 2.5',
  ],
  thermo: ['M10 14.5V4.5h4v10', circle(12, 17.5, 3.5), 'M12 9v8'],
  drop: ['M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z'],
} as const;

export type NovaIconName = keyof typeof NOVA_ICONS;

export function NovaIcon({ name, on = false, className = '' }: { name: NovaIconName; on?: boolean; className?: string }) {
  return (
    <svg className={`nv-icon ${className}`.trim()} viewBox="0 0 24 24" aria-hidden="true">
      {NOVA_ICONS[name].map((d) => (
        <path
          key={d}
          d={d}
          fill="none"
          stroke="currentColor"
          strokeWidth={on ? 2 : 1.5}
          strokeLinecap="square"
          strokeLinejoin="miter"
          strokeMiterlimit={10}
        />
      ))}
    </svg>
  );
}
