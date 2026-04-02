// ============================================================
// OrderTimeline — línea de tiempo vertical del estado del pedido
// ============================================================

import type { CSSProperties } from 'react';
import type { Order, OrderStatus } from '@/types/order';
import { TRACKING_STEPS } from '@/types/tracking';

interface Props {
  order: Order;
}

// Orden de los estados para determinar cuál paso es "actual"
const STATUS_ORDER: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'delivered',
];

function getStepIndex(status: OrderStatus): number {
  const idx = STATUS_ORDER.indexOf(status);
  return idx === -1 ? 0 : idx;
}

function formatTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export function OrderTimeline({ order }: Props): JSX.Element {
  const isCancelled = order.status === 'cancelled';
  const currentIndex = isCancelled ? -1 : getStepIndex(order.status);

  const containerStyle: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
    position: 'relative',
  };

  return (
    <div style={containerStyle} role="list" aria-label="Estado del pedido">
      {isCancelled && (
        <div
          style={{
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '8px',
            padding: '12px 16px',
            color: '#DC2626',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '16px',
          }}
          role="alert"
        >
          <span style={{ fontSize: '1.25rem' }}>❌</span>
          <span>Pedido cancelado</span>
        </div>
      )}

      {TRACKING_STEPS.map((step, index) => {
        const isCompleted = !isCancelled && index < currentIndex;
        const isCurrent = !isCancelled && index === currentIndex;
        const isFuture = isCancelled || index > currentIndex;
        const isLast = index === TRACKING_STEPS.length - 1;

        // Determinar colores según estado
        const circleBackground = isCompleted || isCurrent
          ? 'var(--color-primary, #10B981)'
          : '#E5E7EB';
        const circleColor = isCompleted || isCurrent ? '#fff' : '#9CA3AF';
        const labelColor = isFuture && !isCurrent ? '#9CA3AF' : 'var(--color-text, #111827)';
        const descColor = isFuture && !isCurrent ? '#D1D5DB' : '#6B7280';

        const rowStyle: CSSProperties = {
          display: 'flex',
          alignItems: 'flex-start',
          gap: '12px',
          position: 'relative',
        };

        const circleWrapStyle: CSSProperties = {
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          flexShrink: 0,
        };

        const circleStyle: CSSProperties = {
          width: '36px',
          height: '36px',
          borderRadius: '50%',
          background: circleBackground,
          border: isCurrent
            ? '2px solid var(--color-primary, #10B981)'
            : isCompleted
            ? 'none'
            : '2px solid #E5E7EB',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: isCompleted ? '14px' : '16px',
          color: circleColor,
          boxShadow: isCurrent ? '0 0 0 4px rgba(16,185,129,0.15)' : 'none',
          transition: 'all 0.3s ease',
          flexShrink: 0,
        };

        const lineStyle: CSSProperties = {
          width: '2px',
          flexGrow: 1,
          minHeight: '24px',
          background: isCompleted
            ? 'var(--color-primary, #10B981)'
            : '#E5E7EB',
          marginTop: '2px',
        };

        const contentStyle: CSSProperties = {
          paddingBottom: isLast ? 0 : '20px',
          flex: 1,
          paddingTop: '6px',
        };

        return (
          <div key={step.status} style={rowStyle} role="listitem">
            {/* Línea vertical + círculo */}
            <div style={circleWrapStyle}>
              <div style={circleStyle} aria-hidden="true">
                {isCompleted ? '✓' : step.icon}
              </div>
              {!isLast && <div style={lineStyle} aria-hidden="true" />}
            </div>

            {/* Contenido del paso */}
            <div style={contentStyle}>
              <p
                style={{
                  margin: 0,
                  fontWeight: isCurrent ? 700 : 500,
                  color: labelColor,
                  fontSize: 'var(--text-base, 1rem)',
                  lineHeight: 1.4,
                }}
              >
                {step.label}
                {isCurrent && (
                  <span
                    style={{
                      marginLeft: '8px',
                      fontSize: '0.7rem',
                      background: 'var(--color-primary, #10B981)',
                      color: '#fff',
                      borderRadius: '999px',
                      padding: '1px 8px',
                      verticalAlign: 'middle',
                      fontWeight: 600,
                    }}
                  >
                    Actual
                  </span>
                )}
              </p>
              <p
                style={{
                  margin: '2px 0 0',
                  fontSize: 'var(--text-sm, 0.875rem)',
                  color: descColor,
                  lineHeight: 1.4,
                }}
              >
                {step.description}
              </p>
              {/* Timestamp: mostramos updated_at solo para el paso actual o completados */}
              {(isCompleted || isCurrent) && order.updated_at && index === currentIndex && (
                <p
                  style={{
                    margin: '4px 0 0',
                    fontSize: '0.75rem',
                    color: '#9CA3AF',
                  }}
                >
                  {formatTimestamp(order.updated_at)}
                </p>
              )}
              {isCompleted && order.created_at && index === 0 && (
                <p
                  style={{
                    margin: '4px 0 0',
                    fontSize: '0.75rem',
                    color: '#9CA3AF',
                  }}
                >
                  {formatTimestamp(order.created_at)}
                </p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
