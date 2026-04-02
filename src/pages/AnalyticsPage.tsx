import { useState, useEffect, type CSSProperties, type ReactNode } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useCatalog } from '../hooks/useCatalog';
import { useAnalytics } from '../hooks/useAnalytics';
import { KPICards } from '../components/admin/analytics/KPICards';
import { DailyOrdersChart } from '../components/admin/analytics/DailyOrdersChart';
import { RevenueChart } from '../components/admin/analytics/RevenueChart';
import { TopProductsList } from '../components/admin/analytics/TopProductsList';
import { Spinner } from '../components/ui/Spinner';
import type { DateRange } from '../types/analytics';

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const pageStyle: CSSProperties = {
  minHeight: '100vh',
  backgroundColor: 'var(--color-bg)',
  display: 'flex',
  flexDirection: 'column',
};

const headerStyle: CSSProperties = {
  backgroundColor: 'var(--color-bg-card)',
  borderBottom: '1px solid var(--color-border)',
  boxShadow: 'var(--shadow-sm)',
  padding: 'var(--space-4) var(--space-6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  flexWrap: 'wrap',
  gap: 'var(--space-3)',
  position: 'sticky',
  top: 0,
  zIndex: 'var(--z-raised)' as CSSProperties['zIndex'],
};

const mainStyle: CSSProperties = {
  flex: 1,
  padding: 'var(--space-6)',
  maxWidth: '1400px',
  width: '100%',
  margin: '0 auto',
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-6)',
};

// ---------------------------------------------------------------------------
// Date range pill buttons
// ---------------------------------------------------------------------------

interface DateRangeSelectorProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
}

interface RangeOption {
  key: DateRange;
  label: string;
}

const RANGE_OPTIONS: RangeOption[] = [
  { key: 'today', label: 'Hoy' },
  { key: 'week', label: 'Esta semana' },
  { key: 'month', label: 'Este mes' },
];

function DateRangeSelector({ value, onChange }: DateRangeSelectorProps): JSX.Element {
  const containerStyle: CSSProperties = {
    display: 'flex',
    gap: 'var(--space-2)',
    flexWrap: 'wrap',
  };

  return (
    <div style={containerStyle} role="group" aria-label="Seleccionar período">
      {RANGE_OPTIONS.map(({ key, label }) => {
        const isActive = value === key;
        const pillStyle: CSSProperties = {
          padding: '6px 16px',
          borderRadius: 'var(--radius-full)',
          border: `1.5px solid ${isActive ? 'var(--color-primary)' : 'var(--color-border)'}`,
          backgroundColor: isActive ? 'var(--color-primary)' : 'var(--color-bg-card)',
          color: isActive ? 'var(--color-text-inverse)' : 'var(--color-text-secondary)',
          fontSize: 'var(--text-sm)',
          fontWeight: isActive ? 600 : 400,
          fontFamily: 'var(--font-body)',
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          outline: 'none',
          lineHeight: 1.4,
        };

        return (
          <button
            key={key}
            style={pillStyle}
            onClick={() => onChange(key)}
            aria-pressed={isActive}
            type="button"
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Chart section card
// ---------------------------------------------------------------------------

interface ChartCardProps {
  title: string;
  children: ReactNode;
}

function ChartCard({ title, children }: ChartCardProps): JSX.Element {
  const cardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-border)',
    padding: 'var(--space-5)',
    boxShadow: 'var(--shadow-sm)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-4)',
  };

  const titleStyle: CSSProperties = {
    fontSize: 'var(--text-base)',
    fontWeight: 700,
    fontFamily: 'var(--font-heading)',
    color: 'var(--color-text)',
    margin: 0,
  };

  return (
    <div style={cardStyle}>
      <h2 style={titleStyle}>{title}</h2>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Loading / error states
// ---------------------------------------------------------------------------

function CenteredSpinner({ label }: { label: string }): JSX.Element {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        backgroundColor: 'var(--color-bg)',
        flexDirection: 'column',
        gap: 'var(--space-4)',
      }}
    >
      <Spinner size="lg" label={label} />
      <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>{label}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main page
// ---------------------------------------------------------------------------

export function AnalyticsPage(): JSX.Element {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [tenantId, setTenantId] = useState<string | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const { tenant, isLoading: isCatalogLoading } = useCatalog(slug ?? '');

  // Auth check — same pattern as AdminPage
  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;

      if (!session) {
        navigate(`/login?redirect=/${slug ?? ''}/admin/analytics`, { replace: true });
        return;
      }

      setIsAuthChecking(false);
    }).catch((err) => {
      if (cancelled) return;
      console.error('[AnalyticsPage] Error al verificar sesión', err);
      setIsAuthChecking(false);
    });

    return () => {
      cancelled = true;
    };
  }, [slug, navigate]);

  // Resolve tenant ID
  useEffect(() => {
    if (tenant?.id) {
      setTenantId(tenant.id);
    }
  }, [tenant]);

  const {
    kpi,
    dailyMetrics,
    topProducts,
    isLoading: isAnalyticsLoading,
    error: analyticsError,
    dateRange,
    setDateRange,
  } = useAnalytics(tenantId ?? '', 'month');

  // Loading / error guards
  if (isAuthChecking || isCatalogLoading) {
    return <CenteredSpinner label="Cargando panel de analíticas…" />;
  }

  if (!tenantId) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          backgroundColor: 'var(--color-bg)',
          flexDirection: 'column',
          gap: 'var(--space-4)',
        }}
      >
        <p style={{ color: 'var(--color-error)', fontSize: 'var(--text-lg)', fontWeight: 600 }}>
          Restaurante no encontrado
        </p>
        <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
          No se encontró el tenant con identificador "{slug}".
        </p>
      </div>
    );
  }

  return (
    <div style={pageStyle}>
      {/* ── Header ── */}
      <header style={headerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-4)' }}>
          {tenant?.logo_url && (
            <img
              src={tenant.logo_url}
              alt={`Logo de ${tenant.name}`}
              style={{ width: '40px', height: '40px', borderRadius: 'var(--radius-md)', objectFit: 'cover' }}
            />
          )}
          <div>
            <h1
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'var(--text-xl)',
                fontWeight: 700,
                color: 'var(--color-text)',
                margin: 0,
                lineHeight: 1.2,
              }}
            >
              {tenant?.name ?? slug}
            </h1>
            <p
              style={{
                fontSize: 'var(--text-sm)',
                color: 'var(--color-text-muted)',
                margin: 0,
                lineHeight: 1.4,
              }}
            >
              Panel de Administración — Analíticas
            </p>
          </div>
        </div>

        {/* Navigation links */}
        <nav style={{ display: 'flex', gap: 'var(--space-3)', alignItems: 'center', flexWrap: 'wrap' }}>
          <a
            href={`/${slug}/admin`}
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--color-text-secondary)',
              textDecoration: 'none',
              padding: '6px 12px',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              fontFamily: 'var(--font-body)',
              transition: 'background-color 0.15s ease',
            }}
          >
            Pedidos
          </a>
          <span
            style={{
              fontSize: 'var(--text-sm)',
              color: 'var(--color-primary)',
              fontWeight: 600,
              padding: '6px 12px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-primary-light)',
              fontFamily: 'var(--font-body)',
            }}
          >
            Analíticas
          </span>
        </nav>
      </header>

      {/* ── Main ── */}
      <main style={mainStyle}>
        {/* Page title + date range selector */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 'var(--space-3)',
          }}
        >
          <h2
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-2xl)',
              fontWeight: 700,
              color: 'var(--color-text)',
              margin: 0,
            }}
          >
            Resumen de ventas
          </h2>
          <DateRangeSelector value={dateRange} onChange={setDateRange} />
        </div>

        {/* Error banner */}
        {analyticsError && (
          <div
            style={{
              padding: 'var(--space-4)',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-error-light)',
              color: 'var(--color-error)',
              fontSize: 'var(--text-sm)',
              fontFamily: 'var(--font-body)',
            }}
            role="alert"
          >
            Error al cargar datos: {analyticsError.message}
          </div>
        )}

        {/* KPI Cards — always show today's metrics */}
        {isAnalyticsLoading && !kpi ? (
          <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
            <Spinner size="md" label="Cargando métricas…" />
          </div>
        ) : kpi ? (
          <KPICards data={kpi} />
        ) : null}

        {/* Charts row — side by side on desktop, stacked on mobile */}
        <div>
          <style>{`
            @container charts-row (min-width: 700px) {
              .charts-row-grid {
                grid-template-columns: 1fr 1fr !important;
              }
            }
          `}</style>
          <div
            style={{ containerType: 'inline-size', containerName: 'charts-row' } as CSSProperties}
          >
            <div
              className="charts-row-grid"
              style={{
                display: 'grid',
                gridTemplateColumns: '1fr',
                gap: 'var(--space-5)',
              }}
            >
              <ChartCard title="Pedidos por día">
                {isAnalyticsLoading ? (
                  <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
                    <Spinner size="sm" label="Cargando gráfica…" />
                  </div>
                ) : (
                  <DailyOrdersChart data={dailyMetrics} />
                )}
              </ChartCard>

              <ChartCard title="Ingresos por día (MXN)">
                {isAnalyticsLoading ? (
                  <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
                    <Spinner size="sm" label="Cargando gráfica…" />
                  </div>
                ) : (
                  <RevenueChart data={dailyMetrics} />
                )}
              </ChartCard>
            </div>
          </div>
        </div>

        {/* Top products */}
        <ChartCard title="Top 10 productos más vendidos">
          {isAnalyticsLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-8)' }}>
              <Spinner size="sm" label="Cargando productos…" />
            </div>
          ) : (
            <TopProductsList data={topProducts} />
          )}
        </ChartCard>
      </main>
    </div>
  );
}
