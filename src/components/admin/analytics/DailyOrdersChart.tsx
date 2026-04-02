import { useState, type CSSProperties } from 'react';
import type { DailyMetric } from '../../../types/analytics';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface DailyOrdersChartProps {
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
  count: number;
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

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function DailyOrdersChart({ data, height = 260 }: DailyOrdersChartProps): JSX.Element {
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    date: '',
    count: 0,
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

  const PADDING = { top: 20, right: 16, bottom: 40, left: 44 };
  const viewWidth = 800;
  const viewHeight = height;
  const chartW = viewWidth - PADDING.left - PADDING.right;
  const chartH = viewHeight - PADDING.top - PADDING.bottom;

  const maxCount = Math.max(...data.map((d) => d.count), 1);
  const yTicks = 4;
  const barWidth = Math.max((chartW / data.length) * 0.6, 4);
  const barStep = chartW / data.length;

  const barX = (i: number): number => PADDING.left + i * barStep + (barStep - barWidth) / 2;
  const barH = (count: number): number => (count / maxCount) * chartH;
  const barY = (count: number): number => PADDING.top + chartH - barH(count);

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
        aria-label="Gráfica de barras de pedidos diarios"
      >
        {/* Y-axis grid lines and labels */}
        {Array.from({ length: yTicks + 1 }, (_, i) => {
          const value = Math.round((maxCount / yTicks) * i);
          const y = PADDING.top + chartH - (value / maxCount) * chartH;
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
                {value}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {data.map((d, i) => {
          const x = barX(i);
          const bH = barH(d.count);
          const bY = barY(d.count);
          const showLabel = data.length <= 7 || i % 7 === 0;

          return (
            <g key={d.date}>
              <rect
                x={x}
                y={bH > 0 ? bY : PADDING.top + chartH - 1}
                width={barWidth}
                height={bH > 0 ? bH : 1}
                rx="3"
                fill="var(--color-primary)"
                opacity="0.85"
                style={{ cursor: 'pointer', transition: 'opacity 0.15s ease' }}
                onMouseEnter={(e) => {
                  const svg = (e.currentTarget as SVGRectElement).closest('svg');
                  const svgRect = svg?.getBoundingClientRect();
                  const elemRect = (e.currentTarget as SVGRectElement).getBoundingClientRect();
                  if (svgRect) {
                    const relX = elemRect.left - svgRect.left + elemRect.width / 2;
                    const relY = elemRect.top - svgRect.top;
                    setTooltip({ visible: true, x: relX, y: relY, date: d.date, count: d.count });
                  }
                  (e.currentTarget as SVGRectElement).setAttribute('opacity', '1');
                }}
                onMouseLeave={(e) => {
                  setTooltip((prev) => ({ ...prev, visible: false }));
                  (e.currentTarget as SVGRectElement).setAttribute('opacity', '0.85');
                }}
              />
              {/* X-axis label — every 7th to avoid crowding */}
              {showLabel && (
                <text
                  x={x + barWidth / 2}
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
        <div>{tooltip.count} pedido{tooltip.count !== 1 ? 's' : ''}</div>
      </div>
    </div>
  );
}
