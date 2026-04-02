import type { CSSProperties } from 'react';
import type { OrderStatus, PaymentStatus } from '../../types/order';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type StatusValue = OrderStatus | PaymentStatus;

interface StatusBadgeProps {
  status: StatusValue;
  size?: 'sm' | 'md';
}

// ---------------------------------------------------------------------------
// Color & Label Maps
// ---------------------------------------------------------------------------

interface StatusStyle {
  color: string;
  backgroundColor: string;
}

const statusStyles: Record<StatusValue, StatusStyle> = {
  // Order statuses
  pending: {
    color: '#92400E',
    backgroundColor: '#FEF3C7',
  },
  confirmed: {
    color: '#1D4ED8',
    backgroundColor: '#DBEAFE',
  },
  preparing: {
    color: '#9A3412',
    backgroundColor: '#FFEDD5',
  },
  ready: {
    color: '#166534',
    backgroundColor: '#DCFCE7',
  },
  delivered: {
    color: '#4B5563',
    backgroundColor: '#F3F4F6',
  },
  cancelled: {
    color: '#991B1B',
    backgroundColor: '#FEE2E2',
  },
  // Payment statuses
  pending_verification: {
    color: '#6B21A8',
    backgroundColor: '#F3E8FF',
  },
  approved: {
    color: '#166534',
    backgroundColor: '#DCFCE7',
  },
  rejected: {
    color: '#991B1B',
    backgroundColor: '#FEE2E2',
  },
};

const statusLabels: Record<StatusValue, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'En Preparación',
  ready: 'Listo',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
  pending_verification: 'Verificar Pago',
  approved: 'Pagado',
  rejected: 'Pago Rechazado',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function StatusBadge({ status, size = 'md' }: StatusBadgeProps): JSX.Element {
  const styles = statusStyles[status];
  const label = statusLabels[status];

  const badgeStyle: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '4px',
    borderRadius: '9999px',
    fontFamily: 'var(--font-body)',
    fontWeight: 600,
    whiteSpace: 'nowrap',
    color: styles.color,
    backgroundColor: styles.backgroundColor,
    padding: size === 'sm' ? '2px 8px' : '3px 10px',
    fontSize: size === 'sm' ? 'var(--text-xs)' : 'var(--text-sm)',
  };

  return (
    <span style={badgeStyle} role="status" aria-label={label}>
      {label}
    </span>
  );
}
