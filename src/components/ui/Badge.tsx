import type { CSSProperties, ReactNode } from 'react';

type BadgeVariant =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled'
  | 'success'
  | 'error'
  | 'warning';

interface BadgeProps {
  variant: BadgeVariant;
  children: ReactNode;
  className?: string;
}

interface BadgeColors {
  color: string;
  backgroundColor: string;
}

const variantColors: Record<BadgeVariant, BadgeColors> = {
  pending: {
    color: 'var(--color-status-pending)',
    backgroundColor: 'var(--color-status-pending-bg)',
  },
  confirmed: {
    color: 'var(--color-status-confirmed)',
    backgroundColor: 'var(--color-status-confirmed-bg)',
  },
  preparing: {
    color: 'var(--color-status-preparing)',
    backgroundColor: 'var(--color-status-preparing-bg)',
  },
  ready: {
    color: 'var(--color-status-ready)',
    backgroundColor: 'var(--color-status-ready-bg)',
  },
  delivered: {
    color: 'var(--color-status-delivered)',
    backgroundColor: 'var(--color-status-delivered-bg)',
  },
  cancelled: {
    color: 'var(--color-status-cancelled)',
    backgroundColor: 'var(--color-status-cancelled-bg)',
  },
  success: {
    color: 'var(--color-success)',
    backgroundColor: 'var(--color-success-light)',
  },
  error: {
    color: 'var(--color-error)',
    backgroundColor: 'var(--color-error-light)',
  },
  warning: {
    color: 'var(--color-accent-hover)',
    backgroundColor: 'var(--color-warning-light)',
  },
};

const labelMap: Record<BadgeVariant, string> = {
  pending: 'Pendiente',
  confirmed: 'Confirmado',
  preparing: 'Preparando',
  ready: 'Listo',
  delivered: 'Entregado',
  cancelled: 'Cancelado',
  success: 'Exitoso',
  error: 'Error',
  warning: 'Advertencia',
};

export function Badge({ variant, children, className }: BadgeProps): JSX.Element {
  const colors = variantColors[variant];

  const style: CSSProperties = {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 'var(--space-1)',
    padding: '2px var(--space-2)',
    borderRadius: 'var(--radius-full)',
    fontSize: 'var(--text-xs)',
    fontWeight: 'var(--font-semibold)' as CSSProperties['fontWeight'],
    fontFamily: 'var(--font-body)',
    lineHeight: 1.5,
    color: colors.color,
    backgroundColor: colors.backgroundColor,
    whiteSpace: 'nowrap',
  };

  return (
    <span
      className={className}
      style={style}
      role="status"
      aria-label={labelMap[variant]}
    >
      {children}
    </span>
  );
}
