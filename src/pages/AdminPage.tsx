import { useState, useEffect, type CSSProperties } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { useOrderRealtime } from '../hooks/useOrderRealtime';
import { useCatalog } from '../hooks/useCatalog';
import { OrderQueue } from '../components/admin/OrderQueue';
import { Spinner } from '../components/ui/Spinner';
import type { OrderFilter } from '../types/order';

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
};

// ---------------------------------------------------------------------------
// Connection indicator
// ---------------------------------------------------------------------------

interface ConnectionIndicatorProps {
  isConnected: boolean;
}

function ConnectionIndicator({ isConnected }: ConnectionIndicatorProps): JSX.Element {
  const dotStyle: CSSProperties = {
    width: '8px',
    height: '8px',
    borderRadius: '50%',
    backgroundColor: isConnected ? 'var(--color-success)' : 'var(--color-error)',
    flexShrink: 0,
    ...(isConnected
      ? {}
      : { animation: 'pulse 1.5s ease-in-out infinite' }),
  };

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 'var(--space-2)',
        backgroundColor: isConnected ? 'var(--color-success-light)' : 'var(--color-error-light)',
        color: isConnected ? 'var(--color-success)' : 'var(--color-error)',
        borderRadius: 'var(--radius-full)',
        padding: '4px 12px',
        fontSize: 'var(--text-xs)',
        fontWeight: 600,
      }}
      title={isConnected ? 'Tiempo real activo' : 'Reconectando…'}
    >
      <span style={dotStyle} aria-hidden="true" />
      {isConnected ? 'En vivo' : 'Reconectando…'}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function AdminPage(): JSX.Element {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();

  const [tenantId, setTenantId] = useState<string | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [activeFilter, setActiveFilter] = useState<OrderFilter>('all');

  // Fetch tenant info for display
  const { tenant, isLoading: isCatalogLoading } = useCatalog(slug ?? '');

  // Auth check — redirect to login placeholder if no session
  useEffect(() => {
    let cancelled = false;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (cancelled) return;

      if (!session) {
        // Redirect to login — in this project, we navigate to root as login placeholder
        navigate(`/login?redirect=/${slug ?? ''}/admin`, { replace: true });
        return;
      }

      setIsAuthChecking(false);
    }).catch((err) => {
      if (cancelled) return;
      console.error('[AdminPage] Error al verificar sesión', err);
      setIsAuthChecking(false);
    });

    return () => {
      cancelled = true;
    };
  }, [slug, navigate]);

  // Resolve tenant ID from catalog
  useEffect(() => {
    if (tenant?.id) {
      setTenantId(tenant.id);
    }
  }, [tenant]);

  // Realtime subscription
  const { isConnected } = useOrderRealtime(tenantId ?? '');

  // Loading states
  if (isAuthChecking || isCatalogLoading) {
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
        <Spinner size="lg" label="Cargando panel de administración…" />
        <p style={{ color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
          Cargando panel de administración…
        </p>
      </div>
    );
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
      {/* Header */}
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
              Panel de Administración — Cola de Pedidos
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
          <ConnectionIndicator isConnected={isConnected} />
        </div>
      </header>

      {/* Main content */}
      <main style={mainStyle}>
        <OrderQueue
          tenantId={tenantId}
          activeFilter={activeFilter}
          onFilterChange={setActiveFilter}
        />
      </main>
    </div>
  );
}
