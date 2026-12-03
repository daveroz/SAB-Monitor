import React from 'react';

export interface SegOption<T> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
  title?: string;
}

/**
 * Nova's segmented control: a recessed track, the options side by side, the chosen one white on a raised pill that
 * slides to it.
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
  return (
    <div
      className={`nv-seg ${small ? 'nv-small' : ''} ${className}`}
      style={{ '--n': options.length, '--at': at } as React.CSSProperties}
      role="group"
      aria-label={label}
    >
      <span className="nv-seg-pill" />
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={o.value === value}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
