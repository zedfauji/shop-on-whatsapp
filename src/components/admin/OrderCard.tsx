import { useState, useEffect, useCallback, type CSSProperties } from 'react';
import type { Order, OrderUpdatePayload } from '../../types/order';
import { StatusBadge } from './StatusBadge';
import { OrderDetailModal } from './OrderDetailModal';
import { PaymentVerificationModal } from './PaymentVerificationModal';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(amount);
}

function getElapsedMinutes(createdAt: string): number {
  return Math.floor((Date.now() - new Date(createdAt).getTime()) / 60_000);
}

function getElapsedColor(minutes: number): string {
  if (minutes < 15) return 'var(--color-success)';
  if (minutes <= 30) return 'var(--color-accent-hover)';
  return 'var(--color-error)';
}

function formatElapsed(minutes: number): string {
  if (minutes < 1) return 'Ahora';
  if (minutes === 1) return '1 min';
  return `${minutes} min`;
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface OrderCardProps {
  order: Order;
  onUpdateStatus: (orderId: string, payload: OrderUpdatePayload) => Promise<void>;
  isUpdating: boolean;
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function OrderCard({ order, onUpdateStatus, isUpdating }: OrderCardProps): JSX.Element {
  const [elapsedMinutes, setElapsedMinutes] = useState(() => getElapsedMinutes(order.created_at));
  const [showDetail, setShowDetail] = useState(false);
  const [showPaymentVerification, setShowPaymentVerification] = useState(false);

  // Update elapsed time every minute
  useEffect(() => {
    const interval = setInterval(() => {
      setElapsedMinutes(getElapsedMinutes(order.created_at));
    }, 60_000);
    return () => clearInterval(interval);
  }, [order.created_at]);

  const handleApprovePayment = useCallback(
    async (orderId: string): Promise<void> => {
      await onUpdateStatus(orderId, {
        payment_status: 'approved',
        status: 'confirmed',
      });
    },
    [onUpdateStatus]
  );

  const handleRejectPayment = useCallback(
    async (orderId: string): Promise<void> => {
      await onUpdateStatus(orderId, { payment_status: 'rejected' });
    },
    [onUpdateStatus]
  );

  const elapsedColor = getElapsedColor(elapsedMinutes);

  const cardStyle: CSSProperties = {
    backgroundColor: 'var(--color-bg-card)',
    borderRadius: 'var(--radius-lg)',
    border: '1px solid var(--color-border)',
    boxShadow: 'var(--shadow-sm)',
    padding: 'var(--space-4)',
    cursor: 'pointer',
    transition: 'box-shadow var(--transition-base), transform var(--transition-base)',
    display: 'flex',
    flexDirection: 'column',
    gap: 'var(--space-3)',
    userSelect: 'none',
  };

  return (
    <>
      {/* Card */}
      <article
        style={cardStyle}
        onClick={() => setShowDetail(true)}
        onMouseEnter={(e) => {
          const el = e.currentTarget;
          el.style.boxShadow = 'var(--shadow-md)';
          el.style.transform = 'translateY(-2px)';
        }}
        onMouseLeave={(e) => {
          const el = e.currentTarget;
          el.style.boxShadow = 'var(--shadow-sm)';
          el.style.transform = 'translateY(0)';
        }}
        role="button"
        tabIndex={0}
        aria-label={`Pedido #${order.order_number} — ${order.customer_name}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setShowDetail(true);
          }
        }}
      >
        {/* Row 1: Order number + elapsed time */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 700,
              fontSize: 'var(--text-lg)',
              color: 'var(--color-text)',
            }}
          >
            Pedido #{order.order_number}
          </span>
          <span
            style={{
              fontSize: 'var(--text-sm)',
              fontWeight: 600,
              color: elapsedColor,
              backgroundColor: `${elapsedColor}18`,
              borderRadius: 'var(--radius-full)',
              padding: '2px 10px',
            }}
          >
            {formatElapsed(elapsedMinutes)}
          </span>
        </div>

        {/* Row 2: Customer name */}
        <p
          style={{
            fontSize: 'var(--text-base)',
            color: 'var(--color-text)',
            fontWeight: 500,
            margin: 0,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {order.customer_name}
        </p>

        {/* Row 3: Statuses */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', alignItems: 'center' }}>
          <StatusBadge status={order.status} size="sm" />
          <StatusBadge status={order.payment_status} size="sm" />
        </div>

        {/* Row 4: Total + payment verification button */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
          <span
            style={{
              fontFamily: 'var(--font-heading)',
              fontWeight: 700,
              fontSize: 'var(--text-xl)',
              color: 'var(--color-primary)',
            }}
          >
            {formatCurrency(order.total_mxn)}
          </span>

          {order.payment_status === 'pending_verification' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setShowPaymentVerification(true);
              }}
              style={{
                backgroundColor: '#F3E8FF',
                color: '#6B21A8',
                border: '1px solid #D8B4FE',
                borderRadius: 'var(--radius-md)',
                padding: 'var(--space-1) var(--space-3)',
                fontSize: 'var(--text-xs)',
                fontWeight: 700,
                cursor: 'pointer',
                fontFamily: 'var(--font-body)',
                transition: 'background-color var(--transition-base)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = '#EDE9FE';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = '#F3E8FF';
              }}
            >
              Verificar Pago
            </button>
          )}
        </div>
      </article>

      {/* Order Detail Modal */}
      {showDetail && (
        <OrderDetailModal
          order={order}
          onClose={() => setShowDetail(false)}
          onUpdateStatus={onUpdateStatus}
          isUpdating={isUpdating}
        />
      )}

      {/* Payment Verification Modal */}
      {showPaymentVerification && (
        <PaymentVerificationModal
          order={order}
          onClose={() => setShowPaymentVerification(false)}
          onApprove={handleApprovePayment}
          onReject={handleRejectPayment}
        />
      )}
    </>
  );
}
