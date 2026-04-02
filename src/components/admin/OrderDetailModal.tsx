import { useState, useEffect, useCallback, type CSSProperties } from 'react';
import type { Order, OrderStatus, OrderUpdatePayload } from '../../types/order';
import { Button } from '../ui/Button';
import { StatusBadge } from './StatusBadge';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('es-MX', {
    style: 'currency',
    currency: 'MXN',
  }).format(amount);
}

function formatDateTime(isoString: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    timeZone: 'America/Mexico_City',
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(isoString));
}

const paymentMethodLabels: Record<string, string> = {
  spei: 'SPEI',
  oxxo: 'OXXO',
  cash: 'Efectivo',
  bank_transfer: 'Transferencia Bancaria',
};

// ---------------------------------------------------------------------------
// Status transition map
// ---------------------------------------------------------------------------

interface StatusTransition {
  label: string;
  nextStatus: OrderStatus;
}

const statusTransitions: Partial<Record<OrderStatus, StatusTransition>> = {
  pending: { label: 'Confirmar Pedido', nextStatus: 'confirmed' },
  confirmed: { label: 'Iniciar Preparación', nextStatus: 'preparing' },
  preparing: { label: 'Marcar Listo', nextStatus: 'ready' },
  ready: { label: 'Marcar Entregado', nextStatus: 'delivered' },
};

const canCancel = (status: OrderStatus): boolean =>
  status !== 'cancelled' && status !== 'delivered';

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface OrderDetailModalProps {
  order: Order;
  onClose: () => void;
  onUpdateStatus: (orderId: string, payload: OrderUpdatePayload) => Promise<void>;
  isUpdating: boolean;
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const overlayStyle: CSSProperties = {
  position: 'fixed',
  inset: 0,
  backgroundColor: 'rgba(0, 0, 0, 0.6)',
  display: 'flex',
  alignItems: 'flex-start',
  justifyContent: 'center',
  zIndex: 'var(--z-modal)' as CSSProperties['zIndex'],
  padding: 'var(--space-4)',
  overflowY: 'auto',
};

const modalStyle: CSSProperties = {
  backgroundColor: 'var(--color-bg-card)',
  borderRadius: 'var(--radius-lg)',
  boxShadow: 'var(--shadow-lg)',
  width: '100%',
  maxWidth: '600px',
  marginTop: 'var(--space-8)',
  marginBottom: 'var(--space-8)',
  display: 'flex',
  flexDirection: 'column',
};

const sectionHeaderStyle: CSSProperties = {
  fontSize: 'var(--text-sm)',
  fontWeight: 600,
  color: 'var(--color-text-secondary)',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  marginBottom: 'var(--space-3)',
};

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function OrderDetailModal({
  order,
  onClose,
  onUpdateStatus,
  isUpdating,
}: OrderDetailModalProps): JSX.Element {
  const [showCancelForm, setShowCancelForm] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  const transition = statusTransitions[order.status];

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

  const handleAdvanceStatus = async () => {
    if (!transition) return;
    await onUpdateStatus(order.id, { status: transition.nextStatus });
    onClose();
  };

  const handleCancel = async () => {
    setIsCancelling(true);
    try {
      await onUpdateStatus(order.id, {
        status: 'cancelled',
        cancellation_reason: cancellationReason.trim() || undefined,
      });
      onClose();
    } catch (err) {
      console.error('[OrderDetailModal] Error al cancelar pedido', err);
    } finally {
      setIsCancelling(false);
    }
  };

  return (
    <div
      style={overlayStyle}
      onClick={handleOverlayClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-detail-title"
    >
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)' }}>
            <h2
              id="order-detail-title"
              style={{
                fontFamily: 'var(--font-heading)',
                fontSize: 'var(--text-2xl)',
                color: 'var(--color-text)',
                margin: 0,
              }}
            >
              Pedido #{order.order_number}
            </h2>
            <StatusBadge status={order.status} size="md" />
          </div>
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
        <div style={{ padding: 'var(--space-5)', display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
          {/* Customer Info */}
          <section>
            <p style={sectionHeaderStyle}>Cliente</p>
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
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Nombre</span>
                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{order.customer_name}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Teléfono</span>
                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{order.customer_phone}</span>
              </div>
              {order.customer_email && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Correo</span>
                  <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>{order.customer_email}</span>
                </div>
              )}
              {order.delivery_address && (
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 'var(--space-4)' }}>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)', flexShrink: 0 }}>
                    Dirección
                  </span>
                  <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', textAlign: 'right' }}>
                    {order.delivery_address}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Order Items */}
          <section>
            <p style={sectionHeaderStyle}>Artículos del Pedido</p>
            <div
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                overflow: 'hidden',
              }}
            >
              {order.items && order.items.length > 0 ? (
                order.items.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      padding: 'var(--space-3) var(--space-4)',
                      borderBottom:
                        idx < (order.items?.length ?? 0) - 1
                          ? '1px solid var(--color-border)'
                          : 'none',
                      backgroundColor: idx % 2 === 0 ? 'var(--color-bg-card)' : 'var(--color-bg)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', color: 'var(--color-text)' }}>
                          {item.quantity} × {item.product_name}
                        </span>
                        {item.modifiers && item.modifiers.length > 0 && (
                          <div style={{ marginTop: 'var(--space-1)', display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {item.modifiers.map((mod) => (
                              <span
                                key={mod.id}
                                style={{
                                  fontSize: 'var(--text-xs)',
                                  color: 'var(--color-text-muted)',
                                  backgroundColor: 'var(--color-bg-secondary)',
                                  borderRadius: 'var(--radius-sm)',
                                  padding: '1px 6px',
                                }}
                              >
                                {mod.modifier_name}
                                {mod.price_delta !== 0 && (
                                  <span style={{ color: mod.price_delta > 0 ? 'var(--color-primary)' : 'var(--color-success)' }}>
                                    {' '}({mod.price_delta > 0 ? '+' : ''}{formatCurrency(mod.price_delta)})
                                  </span>
                                )}
                              </span>
                            ))}
                          </div>
                        )}
                        {item.notes && (
                          <p style={{ fontSize: 'var(--text-xs)', color: 'var(--color-text-muted)', marginTop: '4px', fontStyle: 'italic' }}>
                            Nota: {item.notes}
                          </p>
                        )}
                      </div>
                      <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', color: 'var(--color-text)', flexShrink: 0, marginLeft: 'var(--space-3)' }}>
                        {formatCurrency(item.unit_price_mxn * item.quantity)}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ padding: 'var(--space-4)', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--text-sm)' }}>
                  Sin artículos disponibles
                </div>
              )}
              {/* Total row */}
              <div
                style={{
                  padding: 'var(--space-3) var(--space-4)',
                  borderTop: '2px solid var(--color-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  backgroundColor: 'var(--color-bg-secondary)',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: 'var(--text-base)', color: 'var(--color-text)' }}>Total</span>
                <span style={{ fontWeight: 700, fontSize: 'var(--text-lg)', color: 'var(--color-primary)' }}>
                  {formatCurrency(order.total_mxn)}
                </span>
              </div>
            </div>
          </section>

          {/* Notes */}
          {order.notes && (
            <section>
              <p style={sectionHeaderStyle}>Notas del Pedido</p>
              <p
                style={{
                  fontSize: 'var(--text-sm)',
                  color: 'var(--color-text)',
                  backgroundColor: 'var(--color-accent-light)',
                  borderRadius: 'var(--radius-md)',
                  padding: 'var(--space-3) var(--space-4)',
                  fontStyle: 'italic',
                }}
              >
                {order.notes}
              </p>
            </section>
          )}

          {/* Payment Info */}
          <section>
            <p style={sectionHeaderStyle}>Información de Pago</p>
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
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Método</span>
                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  {paymentMethodLabels[order.payment_method] ?? order.payment_method}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Estado de pago</span>
                <StatusBadge status={order.payment_status} size="sm" />
              </div>
              {order.payment_reference && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Referencia</span>
                  <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', fontFamily: 'monospace' }}>
                    {order.payment_reference}
                  </span>
                </div>
              )}
              {order.payment_approved_at && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Pago aprobado</span>
                  <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', color: 'var(--color-success)' }}>
                    {formatDateTime(order.payment_approved_at)}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Timestamps */}
          <section>
            <p style={sectionHeaderStyle}>Registro de Tiempos</p>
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
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Recibido</span>
                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  {formatDateTime(order.created_at)}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>Última actualización</span>
                <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)' }}>
                  {formatDateTime(order.updated_at)}
                </span>
              </div>
              {order.whatsapp_sent_at && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 'var(--text-sm)', color: 'var(--color-text-secondary)' }}>WhatsApp enviado</span>
                  <span style={{ fontWeight: 600, fontSize: 'var(--text-sm)', color: 'var(--color-success)' }}>
                    {formatDateTime(order.whatsapp_sent_at)}
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Cancel form */}
          {showCancelForm && (
            <section>
              <p style={sectionHeaderStyle}>Motivo de Cancelación</p>
              <textarea
                value={cancellationReason}
                onChange={(e) => setCancellationReason(e.target.value)}
                placeholder="Indica el motivo de cancelación (opcional)"
                rows={3}
                style={{
                  width: '100%',
                  padding: 'var(--space-3)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 'var(--text-sm)',
                  color: 'var(--color-text)',
                  backgroundColor: 'var(--color-bg-card)',
                  border: '1.5px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  resize: 'vertical',
                  outline: 'none',
                }}
              />
              <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-3)' }}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setShowCancelForm(false);
                    setCancellationReason('');
                  }}
                >
                  Volver
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  isLoading={isCancelling}
                  disabled={isCancelling}
                  onClick={() => void handleCancel()}
                  style={{ backgroundColor: 'var(--color-error)', borderColor: 'var(--color-error)' }}
                >
                  Confirmar Cancelación
                </Button>
              </div>
            </section>
          )}
        </div>

        {/* Actions */}
        {!showCancelForm && (
          <div
            style={{
              padding: 'var(--space-5)',
              borderTop: '1px solid var(--color-border)',
              display: 'flex',
              gap: 'var(--space-3)',
              flexWrap: 'wrap',
            }}
          >
            {transition && (
              <Button
                variant="primary"
                size="md"
                isLoading={isUpdating}
                disabled={isUpdating}
                onClick={() => void handleAdvanceStatus()}
                style={{ flex: 1, minWidth: '160px' }}
              >
                {transition.label}
              </Button>
            )}
            {canCancel(order.status) && (
              <Button
                variant="secondary"
                size="md"
                disabled={isUpdating}
                onClick={() => setShowCancelForm(true)}
                style={{
                  borderColor: 'var(--color-error)',
                  color: 'var(--color-error)',
                  ...(transition ? { flex: '0 0 auto' } : { flex: 1 }),
                }}
              >
                Cancelar Pedido
              </Button>
            )}
            <Button
              variant="ghost"
              size="md"
              onClick={onClose}
              style={{ flex: '0 0 auto' }}
            >
              Cerrar
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
