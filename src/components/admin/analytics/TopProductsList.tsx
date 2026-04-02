import type { CSSProperties } from 'react';
import type { TopProduct } from '../../../types/analytics';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatMXN(value: number): string {
  return value.toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
  });
}

function getRankColor(rank: number): { bg: string; color: string } {
  if (rank === 1) return { bg: '#FFF3CD', color: '#856404' };
  if (rank === 2) return { bg: '#E8E8E8', color: '#555555' };
  if (rank === 3) return { bg: '#FFE0CC', color: '#C0561A' };
  return { bg: 'var(--color-bg-secondary)', color: 'var(--color-text-muted)' };
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface TopProductsListProps {
  data: TopProduct[];
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function TopProductsList({ data }: TopProductsListProps): JSX.Element {
  if (data.length === 0) {
    return (
      <div
        style={{
          padding: 'var(--space-8)',
          textAlign: 'center',
          color: 'var(--color-text-muted)',
          fontSize: 'var(--text-sm)',
        }}
      >
        Sin datos para el período seleccionado
      </div>
    );
  }

  const maxQty = Math.max(...data.map((p) => p.total_quantity), 1);

  const listStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-2)',
  };

  return (
    <ol style={listStyle} aria-label="Productos más vendidos">
      {data.map((product, index) => {
        const rank = index + 1;
        const rankColors = getRankColor(rank);
        const barPercent = (product.total_quantity / maxQty) * 100;

        const rowStyle: CSSProperties = {
          display: 'grid',
          gridTemplateColumns: '36px 1fr auto',
          alignItems: 'center',
          gap: 'var(--space-3)',
          padding: 'var(--space-3) var(--space-2)',
          borderRadius: 'var(--radius-md)',
          backgroundColor: rank <= 3 ? 'var(--color-bg)' : 'transparent',
          transition: 'background-color 0.15s ease',
        };

        const rankBadgeStyle: CSSProperties = {
          width: '28px',
          height: '28px',
          borderRadius: '50%',
          backgroundColor: rankColors.bg,
          color: rankColors.color,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 'var(--text-xs)',
          fontWeight: 700,
          fontFamily: 'var(--font-heading)',
          flexShrink: 0,
        };

        const nameBlockStyle: CSSProperties = {
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
          minWidth: 0,
        };

        const nameStyle: CSSProperties = {
          fontSize: 'var(--text-sm)',
          fontWeight: 600,
          color: 'var(--color-text)',
          fontFamily: 'var(--font-body)',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        };

        const barTrackStyle: CSSProperties = {
          height: '4px',
          borderRadius: 'var(--radius-full)',
          backgroundColor: 'var(--color-border)',
          overflow: 'hidden',
        };

        const barFillStyle: CSSProperties = {
          height: '100%',
          width: `${barPercent}%`,
          borderRadius: 'var(--radius-full)',
          backgroundColor: 'var(--color-primary)',
          opacity: 0.7,
          transition: 'width 0.4s ease',
        };

        const statsStyle: CSSProperties = {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'flex-end',
          gap: '2px',
          flexShrink: 0,
        };

        const qtyBadgeStyle: CSSProperties = {
          display: 'inline-flex',
          alignItems: 'center',
          padding: '2px var(--space-2)',
          borderRadius: 'var(--radius-full)',
          backgroundColor: 'var(--color-primary-light)',
          color: 'var(--color-primary)',
          fontSize: 'var(--text-xs)',
          fontWeight: 700,
          fontFamily: 'var(--font-body)',
          whiteSpace: 'nowrap',
        };

        const revenueStyle: CSSProperties = {
          fontSize: 'var(--text-xs)',
          color: 'var(--color-text-muted)',
          fontFamily: 'var(--font-body)',
          whiteSpace: 'nowrap',
        };

        return (
          <li key={product.product_name} style={rowStyle}>
            <div style={rankBadgeStyle} aria-label={`Posición ${rank}`}>
              {rank}
            </div>
            <div style={nameBlockStyle}>
              <span style={nameStyle} title={product.product_name}>
                {product.product_name}
              </span>
              <div style={barTrackStyle} role="presentation">
                <div style={barFillStyle} />
              </div>
            </div>
            <div style={statsStyle}>
              <span style={qtyBadgeStyle} aria-label={`${product.total_quantity} unidades`}>
                {product.total_quantity.toLocaleString('es-MX')} uds.
              </span>
              <span style={revenueStyle}>{formatMXN(product.total_revenue_mxn)}</span>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
