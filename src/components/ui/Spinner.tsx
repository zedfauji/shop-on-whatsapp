import type { CSSProperties } from 'react';

type SpinnerSize = 'sm' | 'md' | 'lg';

interface SpinnerProps {
  size?: SpinnerSize;
  color?: string;
  label?: string;
}

const sizeMap: Record<SpinnerSize, { width: string; height: string; borderWidth: string }> = {
  sm: { width: '16px', height: '16px', borderWidth: '2px' },
  md: { width: '24px', height: '24px', borderWidth: '3px' },
  lg: { width: '40px', height: '40px', borderWidth: '4px' },
};

export function Spinner({ size = 'md', color, label = 'Cargando…' }: SpinnerProps): JSX.Element {
  const dims = sizeMap[size];
  const borderColor = color ?? 'var(--color-primary)';

  const style: CSSProperties = {
    display: 'inline-block',
    width: dims.width,
    height: dims.height,
    borderRadius: 'var(--radius-full)',
    border: `${dims.borderWidth} solid var(--color-border)`,
    borderTopColor: borderColor,
    animation: 'spin 0.7s linear infinite',
    flexShrink: 0,
  };

  return (
    <span
      role="status"
      aria-label={label}
      style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <span style={style} />
      <span style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0,0,0,0)', whiteSpace: 'nowrap' }}>
        {label}
      </span>
    </span>
  );
}
