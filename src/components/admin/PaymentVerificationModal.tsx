import { useState, useEffect, useCallback, type CSSProperties } from 'react';
import type { Order } from '../../types/order';
import { Button } from '../ui/Button';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const paymentMethodLabels: Record<string, string> = {
  spei: 'SPEI',
  oxxo: 'OXXO',
  cash: 'Efectivo',
  bank_transfer: 'Transferencia Bancaria',
};

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(amount);
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface PaymentVerificationModalProps {
  order: Order;
  onClose: () => void;
  onApprove: (orderId: string) => Promise<void>;
  onReject: (orderId: string) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(0, 0, 0, 0.6)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 'var(--z-modal)' as CSSProperties['zIndex'],
  padding: 'var(--space-4)',
};

const modalStyle: CSSProperties = {
  backgroundColor: 'var(--color-bg-card)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-lg)',
  width: '100%',
  maxWidth: '480px',
  maxHeight: '90vh',
  overflowY: 'auto',
  display: 'flex',
  flexDirection: 'column',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function PaymentVerificationModal({
  order,
  onClose,
  onApprove,
  onReject,
}: PaymentVerificationModalProps): JSX.Element {
  const [isApproving, setIsApproving] = useState(false);
  const [isRejecting, setIsRejecting] = useState(false);

  const handleOverlayClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.target === e.currentTarget) {
        onClose();
      }
    },
    [onClose]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    },
    [onClose]
  );

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleApprove = async () => {
    setIsApproving(true);
    try {
      await onApprove(order.id);
      onClose();
    } catch (err) {
      console.error('[PaymentVerificationModal] Error al aprobar pago', err);
    } finally {
      setIsApproving(false);
    }
  };

  const handleReject = async () => {
    setIsRejecting(true);
    try {
      await onReject(order.id);
      onClose();
    } catch (err) {
      console.error('[PaymentVerificationModal] Error al rechazar pago', err);
    } finally {
      setIsRejecting(false);
    }
  };

  return (
    <div style={overlayStyle} onClick={handleOverlayClick} role="dialog" aria-modal="true" aria-labelledby="payment-modal-title">
      <div style={modalStyle}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: 'var(--space-5)',
            borderBottom: '1px solid var(--color-border)',
          }}
        >
          <h2
            id="payment-modal-title"
            style={{
              fontFamily: 'var(--font-heading)',
              fontSize: 'var(--text-xl)',
              color: 'var(--color-text)',
              margin: 0,
            }}
          >
            Verificar Pago — Pedido #{order.order_number}
          </h2>
          <button
            onClick={onClose}
            aria-label="Cerrar"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 'var(--space-1)',
              color: 'var(--color-text-muted)',
              fontSize: 'var(--text-xl)',
              lineHeight: 1,
              display: 'flex',
              alignItems: 'center',
            }}
          >
            ✕
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-5)' }}>
          {/* Payment details */}
          <div
            style={{
              backgroundColor: 'var(--color-bg)',
              borderRadius: 'var(--radius-md)',
              padding: 'var(--space-4)',
              display: 'flex',
              flexDirection: 'column',
              gap: 'var(--space-2)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Método de pago</span>
              <span style={{ fontWeight: 600, color: 'var(--color-text)', fontSize: 'var(--text-sm)' }}>
                {paymentMethodLabels[order.payment_method] ?? order.payment_method}
              </span>
            </div>
            {order.payment_reference && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Referencia</span>
                <span
                  style={{
                    fontWeight: 600,
                    color: 'var(--color-text)',
                    fontSize: 'var(--text-sm)',
                    fontFamily: 'monospace',
                    letterSpacing: '0.05em',
                  }}
                >
                  {order.payment_reference}
                </span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Monto</span>
              <span style={{ fontWeight: 700, color: 'var(--color-primary)', fontSize: 'var(--text-lg)' }}>
                {formatCurrency(order.total_mxn)}
              </span>
            </div>
          </div>

          {/* Payment proof image */}
          <div>
            <p
              style={{
                fontSize: 'var(--text-sm)',
                fontWeight: 600,
                color: 'var(--color-text-secondary)',
                marginBottom: 'var(--space-2)',
              }}
            >
              Comprobante de pago
            </p>
            {order.payment_proof_url ? (
              <a href={order.payment_proof_url} target="_blank" rel="noopener noreferrer">
                <img
                  src={order.payment_proof_url}
                  alt="Comprobante de pago"
                  style={{
                    width: '100%',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    objectFit: 'contain',
                    maxHeight: '300px',
                    cursor: 'pointer',
                  }}
                />
              </a>
            ) : (
              <div
                style={{
                  width: '100%',
                  height: '160px',
                  backgroundColor: 'var(--color-bg-secondary)',
                  borderRadius: 'var(--radius-md)',
                  border: '2px dashed var(--color-border)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 'var(--space-2)',
                  color: 'var(--color-text-muted)',
                }}
              >
                <span style={{ fontSize: '32px' }}>🧾</span>
                <span style={{ fontSize: 'var(--text-sm)' }}>Sin comprobante adjunto</span>
              </div>
            )}
          </div>
        </div>

        {/* Actions */}
        <div
          style={{
            padding: 'var(--space-5)',
            borderTop: '1px solid var(--color-border)',
            display: 'flex',
            gap: 'var(--space-3)',
          }}
        >
          <Button
            variant="secondary"
            size="md"
            isLoading={isRejecting}
            disabled={isApproving || isRejecting}
            onClick={() => void handleReject()}
            style={{ flex: 1, borderColor: 'var(--color-error)', color: 'var(--color-error)' }}
          >
            Rechazar Pago
          </Button>
          <Button
            variant="primary"
            size="md"
            isLoading={isApproving}
            disabled={isApproving || isRejecting}
            onClick={() => void handleApprove()}
            style={{ flex: 1, backgroundColor: 'var(--color-success)', borderColor: 'var(--color-success)' }}
          >
            Confirmar Pago
          </Button>
        </div>
      </div>
    </div>
  );
}
