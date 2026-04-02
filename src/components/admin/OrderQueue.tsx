import { useRef, useEffect, type CSSProperties } from 'react';
import type { OrderFilter, OrderUpdatePayload } from '../../types/order';
import { useOrders } from '../../hooks/useOrders';
import { OrderCard } from './OrderCard';
import { Spinner } from '../ui/Spinner';

// ---------------------------------------------------------------------------
// Tab configuration
// ---------------------------------------------------------------------------

interface TabConfig {
  filter: OrderFilter;
  label: string;
}

const TABS: TabConfig[] = [
  { filter: 'all', label: 'Todos' },
  { filter: 'pending', label: 'Pendientes' },
  { filter: 'confirmed', label: 'Confirmados' },
  { filter: 'preparing', label: 'En Preparación' },
  { filter: 'ready', label: 'Listos' },
];

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface OrderQueueProps {
  tenantId: string;
  activeFilter: OrderFilter;
  onFilterChange: (filter: OrderFilter) => void;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const containerStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--space-5)',
  height: '100%',
};

const tabBarStyle: CSSProperties = {
  display: 'flex',
  gap: 'var(--space-2)',
  borderBottom: '2px solid var(--color-border)',
  overflowX: 'auto',
  paddingBottom: '1px',
};

const gridStyle: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
  gap: 'var(--space-4)',
  alignContent: 'start',
};

const emptyStateStyle: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'var(--space-16)',
  gap: 'var(--space-3)',
  color: 'var(--color-text-muted)',
};

// ---------------------------------------------------------------------------
// Tab button
// ---------------------------------------------------------------------------

interface TabButtonProps {
  config: TabConfig;
  count: number;
  isActive: boolean;
  onClick: () => void;
}

function TabButton({ config, count, isActive, onClick }: TabButtonProps): JSX.Element {
  const activeStyle: CSSProperties = {
    borderBottom: '2px solid var(--color-primary)',
    color: 'var(--color-primary)',
    marginBottom: '-2px',
  };

  const buttonStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 'var(--space-2)',
    padding: 'var(--space-2) var(--space-4)',
    background: 'none',
    border: 'none',
    cursor: 'pointer',
    fontFamily: 'var(--font-body)',
    fontSize: 'var(--text-sm)',
    fontWeight: isActive ? 700 : 500,
    color: isActive ? 'var(--color-primary)' : 'var(--color-text-secondary)',
    whiteSpace: 'nowrap',
    transition: 'color var(--transition-base)',
    ...(isActive ? activeStyle : {}),
  };

  const countBadgeStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '20px',
    height: '20px',
    padding: '0 6px',
    borderRadius: 'var(--radius-full)',
    fontSize: 'var(--text-xs)',
    fontWeight: 700,
    backgroundColor: isActive ? 'var(--color-primary)' : 'var(--color-bg-secondary)',
    color: isActive ? 'var(--color-text-inverse)' : 'var(--color-text-muted)',
    transition: 'background-color var(--transition-base), color var(--transition-base)',
  };

  return (
    <button style={buttonStyle} onClick={onClick} aria-pressed={isActive}>
      {config.label}
      {count > 0 && <span style={countBadgeStyle}>{count}</span>}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export function OrderQueue({ tenantId, activeFilter, onFilterChange }: OrderQueueProps): JSX.Element {
  const { orders, isLoading, error, updateOrderStatus, isUpdating } = useOrders(
    tenantId,
    activeFilter
  );

  // Fetch counts for each tab using 'all' filter to show global counts
  const { orders: allOrders } = useOrders(tenantId, 'all');

  const gridRef = useRef<HTMLDivElement>(null);
  const prevOrderCountRef = useRef<number>(orders.length);

  // Auto-scroll to top when new orders arrive
  useEffect(() => {
    if (orders.length > prevOrderCountRef.current && gridRef.current) {
      gridRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    prevOrderCountRef.current = orders.length;
  }, [orders.length]);

  const getCountForFilter = (filter: OrderFilter): number => {
    if (filter === 'all') return allOrders.length;
    return allOrders.filter((o) => o.status === filter).length;
  };

  const handleUpdateStatus = async (orderId: string, payload: OrderUpdatePayload): Promise<void> => {
    await updateOrderStatus(orderId, payload);
  };

  return (
    <div style={containerStyle}>
      {/* Tab bar */}
      <nav style={tabBarStyle} aria-label="Filtros de pedidos" role="tablist">
        {TABS.map((tab) => (
          <TabButton
            key={tab.filter}
            config={tab}
            count={getCountForFilter(tab.filter)}
            isActive={activeFilter === tab.filter}
            onClick={() => onFilterChange(tab.filter)}
          />
        ))}
      </nav>

      {/* Content */}
      {isLoading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: 'var(--space-12)' }}>
          <Spinner size="lg" label="Cargando pedidos…" />
        </div>
      ) : error ? (
        <div
          style={{
            padding: 'var(--space-6)',
            backgroundColor: 'var(--color-error-light)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-error)',
            fontSize: 'var(--text-sm)',
            fontWeight: 500,
          }}
        >
          Error al cargar pedidos: {error.message}
        </div>
      ) : orders.length === 0 ? (
        <div style={emptyStateStyle}>
          <span style={{ fontSize: '48px' }}>🍽️</span>
          <p style={{ fontSize: 'var(--text-lg)', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
            No hay pedidos
          </p>
          <p style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-muted)' }}>
            {activeFilter === 'all'
              ? 'Aún no hay pedidos registrados.'
              : 'No hay pedidos en este estado.'}
          </p>
        </div>
      ) : (
        <div ref={gridRef} style={gridStyle}>
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              onUpdateStatus={handleUpdateStatus}
              isUpdating={isUpdating}
            />
          ))}
        </div>
      )}
    </div>
  );
}
