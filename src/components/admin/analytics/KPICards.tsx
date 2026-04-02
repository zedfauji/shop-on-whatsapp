import type { CSSProperties } from 'react';
import type { KPIData } from '../../../types/analytics';

// ---------------------------------------------------------------------------
// Formatters
// ---------------------------------------------------------------------------

function formatMXN(value: number): string {
  return value.toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

// ---------------------------------------------------------------------------
// Icons (pure SVG, inline)
// ---------------------------------------------------------------------------

function IconOrders(): JSX.Element {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconRevenue(): JSX.Element {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-2h2v2zm0-4h-2V7h2v6z"
        fill="currentColor"
      />
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" fill="none" />
      <path
        d="M12 6v2M12 16v2M8.5 9.5l1.5 1.5M14 13.5l1.5 1.5M6 12h2M16 12h2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function IconTicket(): JSX.Element {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function IconPending(): JSX.Element {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="2" />
      <path
        d="M12 6v6l4 2"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Single KPI card
// ---------------------------------------------------------------------------

interface KPICardProps {
  icon: JSX.Element;
  label: string;
  value: string;
  accentColor: string;
  accentBg: string;
  highlight?: boolean;
}

function KPICard({ icon, label, value, accentColor, accentBg, highlight = false }: KPICardProps): JSX.Element {
  const cardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: `1px solid ${highlight ? 'var(--color-accent)' : 'var(--color-border)'}`,
    padding: 'var(--space-5)',
    boxShadow: 'var(--shadow-sm)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-3)',
    position: 'relative',
    overflow: 'hidden',
  };

  const iconWrapperStyle: CSSProperties = {
    width: '44px',
    height: '44px',
    borderRadius: 'var(--radius-md)',
    backgroundColor: accentBg,
    color: accentColor,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  };

  const labelStyle: CSSProperties = {
    fontSize: 'var(--text-xs)',
    fontWeight: 600,
    color: 'var(--color-text-muted)',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    fontFamily: 'var(--font-body)',
    margin: 0,
  };

  const valueStyle: CSSProperties = {
    fontSize: 'var(--text-2xl)',
    fontWeight: 700,
    fontFamily: 'var(--font-heading)',
    color: highlight ? 'var(--color-accent-hover)' : 'var(--color-text)',
    margin: 0,
    lineHeight: 1.1,
  };

  const decorStyle: CSSProperties = {
    position: 'absolute',
    right: '-16px',
    top: '-16px',
    width: '80px',
    height: '80px',
    borderRadius: '50%',
    backgroundColor: accentBg,
    opacity: 0.4,
    pointerEvents: 'none',
  };

  return (
    <div style={cardStyle} role="group" aria-label={label}>
      <div style={decorStyle} aria-hidden="true" />
      <div style={iconWrapperStyle}>{icon}</div>
      <div>
        <p style={labelStyle}>{label}</p>
        <p style={valueStyle}>{value}</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// KPICards grid
// ---------------------------------------------------------------------------

interface KPICardsProps {
  data: KPIData;
}

export function KPICards({ data }: KPICardsProps): JSX.Element {
  const gridStyle: CSSProperties = {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: 'var(--space-4)',
  };

  // On large screens use 4 columns — applied via inline media-query trick using CSS custom prop
  // We achieve responsiveness via a wrapper that sets a max-width breakpoint class
  const gridOuterStyle: CSSProperties = {
    containerType: 'inline-size' as CSSProperties['containerType'],
  };

  return (
    <div style={gridOuterStyle}>
      <style>{`
        @container (min-width: 700px) {
          .kpi-grid { grid-template-columns: repeat(4, 1fr) !important; }
        }
      `}</style>
      <div style={gridStyle} className="kpi-grid">
        <KPICard
          icon={<IconOrders />}
          label="Pedidos hoy"
          value={data.orders_today.toLocaleString('es-MX')}
          accentColor="var(--color-primary)"
          accentBg="var(--color-primary-light)"
        />
        <KPICard
          icon={<IconRevenue />}
          label="Ingresos hoy"
          value={formatMXN(data.revenue_today_mxn)}
          accentColor="var(--color-success)"
          accentBg="var(--color-success-light)"
        />
        <KPICard
          icon={<IconTicket />}
          label="Ticket promedio"
          value={formatMXN(data.avg_ticket_mxn)}
          accentColor="var(--color-status-confirmed)"
          accentBg="var(--color-status-confirmed-bg)"
        />
        <KPICard
          icon={<IconPending />}
          label="Pendientes"
          value={data.pending_orders.toLocaleString('es-MX')}
          accentColor={data.pending_orders > 0 ? 'var(--color-accent-hover)' : 'var(--color-text-muted)'}
          accentBg={data.pending_orders > 0 ? 'var(--color-warning-light)' : 'var(--color-bg-secondary)'}
          highlight={data.pending_orders > 0}
        />
      </div>
    </div>
  );
}
