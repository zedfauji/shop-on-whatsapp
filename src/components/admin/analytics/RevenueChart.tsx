import { useState, useId, type CSSProperties } from 'react';
import type { DailyMetric } from '../../../types/analytics';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface RevenueChartProps {
  data: DailyMetric[];
  height?: number;
}

// ---------------------------------------------------------------------------
// Tooltip state
// ---------------------------------------------------------------------------

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  date: string;
  revenue: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatDateLabel(dateStr: string): string {
  const [, month, day] = dateStr.split('-');
  return `${day}/${month}`;
}

function formatFullDate(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00`);
  return d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatKMXN(value: number): string {
  if (value >= 1000) {
    return `$${(value / 1000).toFixed(1)}K`;
  }
  return `$${value.toFixed(0)}`;
}

function formatMXN(value: number): string {
  return value.toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
  });
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function RevenueChart({ data, height = 260 }: RevenueChartProps): JSX.Element {
  const gradientId = useId();
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    date: '',
    revenue: 0,
  });

  if (data.length === 0) {
    return (
      <div
        style={{
          height: `${height}px`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--color-text-muted)',
          fontSize: 'var(--text-sm)',
        }}
      >
        Sin datos para el período seleccionado
      </div>
    );
  }

  const PADDING = { top: 20, right: 16, bottom: 40, left: 56 };
  const viewWidth = 800;
  const viewHeight = height;
  const chartW = viewWidth - PADDING.left - PADDING.right;
  const chartH = viewHeight - PADDING.top - PADDING.bottom;

  const maxRevenue = Math.max(...data.map((d) => d.revenue_mxn), 1);
  const yTicks = 4;

  const ptX = (i: number): number =>
    data.length === 1
      ? PADDING.left + chartW / 2
      : PADDING.left + (i / (data.length - 1)) * chartW;

  const ptY = (revenue: number): number =>
    PADDING.top + chartH - (revenue / maxRevenue) * chartH;

  // Build polyline points string
  const polylinePoints = data.map((d, i) => `${ptX(i)},${ptY(d.revenue_mxn)}`).join(' ');

  // Build filled area path: go along data points, then back along the bottom
  const areaPath = [
    `M ${ptX(0)},${PADDING.top + chartH}`,
    ...data.map((d, i) => `L ${ptX(i)},${ptY(d.revenue_mxn)}`),
    `L ${ptX(data.length - 1)},${PADDING.top + chartH}`,
    'Z',
  ].join(' ');

  const containerStyle: CSSProperties = {
    width: '100%',
    position: 'relative',
  };

  const svgStyle: CSSProperties = {
    width: '100%',
    display: 'block',
  };

  const tooltipStyle: CSSProperties = {
    position: 'absolute',
    top: `${tooltip.y - 8}px`,
    left: `${tooltip.x}px`,
    transform: 'translate(-50%, -100%)',
    backgroundColor: 'var(--color-text)',
    color: 'var(--color-text-inverse)',
    borderRadius: 'var(--radius-md)',
    padding: '6px 10px',
    fontSize: 'var(--text-xs)',
    fontFamily: 'var(--font-body)',
    pointerEvents: 'none',
    whiteSpace: 'nowrap',
    boxShadow: 'var(--shadow-md)',
    zIndex: 10,
    opacity: tooltip.visible ? 1 : 0,
    transition: 'opacity 0.15s ease',
  };

  return (
    <div style={containerStyle}>
      <svg
        viewBox={`0 0 ${viewWidth} ${viewHeight}`}
        style={svgStyle}
        role="img"
        aria-label="Gráfica de línea de ingresos diarios en MXN"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.1" />
            <stop offset="100%" stopColor="var(--color-primary)" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Y-axis grid lines and labels */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const value = (maxRevenue / yTicks) * i;
          const y = PADDING.top + chartH - (value / maxRevenue) * chartH;
          return (
            <g key={`y-${i}`}>
              <line
                x1={PADDING.left}
                y1={y}
                x2={PADDING.left + chartW}
                y2={y}
                stroke="var(--color-border)"
                strokeWidth="1"
                strokeDasharray={i === 0 ? undefined : '4 4'}
              />
              <text
                x={PADDING.left - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fill="var(--color-text-muted)"
                fontFamily="var(--font-body)"
              >
                {formatKMXN(value)}
              </text>
            </g>
          );
        })}

        {/* Filled area under line */}
        <path d={areaPath} fill={`url(#${gradientId})`} />

        {/* Polyline */}
        <polyline
          points={polylinePoints}
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="2.5"
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* Data point dots + X-axis labels + hover targets */}
        {data.map((d, i) => {
          const cx = ptX(i);
          const cy = ptY(d.revenue_mxn);
          const showLabel = data.length <= 7 || i % 7 === 0;

          return (
            <g key={d.date}>
              {/* Invisible larger hit area */}
              <circle
                cx={cx}
                cy={cy}
                r={12}
                fill="transparent"
                style={{ cursor: 'pointer' }}
                onMouseEnter={(e) => {
                  const svg = (e.currentTarget as SVGCircleElement).closest('svg');
                  const svgRect = svg?.getBoundingClientRect();
                  if (svgRect) {
                    const scaleX = svgRect.width / viewWidth;
                    const scaleY = svgRect.height / viewHeight;
                    setTooltip({
                      visible: true,
                      x: cx * scaleX,
                      y: cy * scaleY,
                      date: d.date,
                      revenue: d.revenue_mxn,
                    });
                  }
                }}
                onMouseLeave={() => {
                  setTooltip((prev) => ({ ...prev, visible: false }));
                }}
              />
              {/* Visible dot */}
              <circle
                cx={cx}
                cy={cy}
                r={4}
                fill="var(--color-bg-card)"
                stroke="var(--color-primary)"
                strokeWidth="2"
                style={{ pointerEvents: 'none' }}
              />
              {/* X-axis label */}
              {showLabel && (
                <text
                  x={cx}
                  y={PADDING.top + chartH + 16}
                  textAnchor="middle"
                  fontSize="10"
                  fill="var(--color-text-muted)"
                  fontFamily="var(--font-body)"
                >
                  {formatDateLabel(d.date)}
                </text>
              )}
            </g>
          );
        })}

        {/* X-axis baseline */}
        <line
          x1={PADDING.left}
          y1={PADDING.top + chartH}
          x2={PADDING.left + chartW}
          y2={PADDING.top + chartH}
          stroke="var(--color-border)"
          strokeWidth="1"
        />
      </svg>

      {/* Tooltip */}
      <div style={tooltipStyle} role="tooltip" aria-live="polite">
        <div style={{ fontWeight: 600 }}>{formatFullDate(tooltip.date)}</div>
        <div>{formatMXN(tooltip.revenue)}</div>
      </div>
    </div>
  );
}
