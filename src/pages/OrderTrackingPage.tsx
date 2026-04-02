// ============================================================
// OrderTrackingPage — página pública de seguimiento de pedido
// ============================================================

import type { CSSProperties } from 'react';
import { useParams } from 'react-router-dom';
import type { Order } from '@/types/order';
import { useOrderTracking } from '@/hooks/useOrderTracking';
import { OrderTimeline } from '@/components/tracking/OrderTimeline';
import { Spinner } from '@/components/ui/Spinner';
import { Card } from '@/components/ui/Card';

// Extensión local para manejar el campo anidado location que puede provenir
// de un join futuro con la tabla locations.
type OrderWithLocation = Order & {
  location?: { whatsapp_number?: string };
};

export function OrderTrackingPage(): JSX.Element {
  const { slug = '', orderId = '' } = useParams<{ slug: string; orderId: string }>();
  const { order, isLoading, error, isConnected } = useOrderTracking(orderId);

  const containerStyle: CSSProperties = {
    maxWidth: 480,
    margin: '0 auto',
    padding: 'var(--space-4)',
    fontFamily: 'Inter, sans-serif',
  };

  // Estado de carga
  if (isLoading) {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <Spinner size="lg" label="Cargando estado del pedido…" />
        <p style={{ marginTop: 'var(--space-4)', color: '#6B7280' }}>
          Cargando estado del pedido…
        </p>
      </div>
    );
  }

  // Estado de error o pedido no encontrado
  if (error || !order) {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <div style={{ fontSize: '3rem' }}>🔍</div>
        <h2 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-text)' }}>
          Pedido no encontrado
        </h2>
        <p style={{ color: '#6B7280' }}>
          {error ??
            'No pudimos encontrar el pedido solicitado. Verifique el enlace o contacte al restaurante.'}
        </p>
      </div>
    );
  }

  const typedOrder = order as OrderWithLocation;

  // Construir URL de WhatsApp del restaurante si existe el número
  const whatsappNumber = typedOrder.location?.whatsapp_number;
  const waText = encodeURIComponent(
    `Hola, me gustaría consultar sobre mi pedido #${order.order_number}`
  );
  const waUrl = whatsappNumber
    ? `https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${waText}`
    : null;

  // ¿Se deben mostrar instrucciones de pago?
  const showPaymentInstructions =
    order.payment_status === 'pending' &&
    (order.payment_method === 'spei' || order.payment_method === 'oxxo') &&
    !!order.payment_reference;

  const paymentMethodLabel = order.payment_method === 'spei' ? 'SPEI' : 'OXXO';

  return (
    <div style={containerStyle}>
      {/* Indicador de reconexión en tiempo real */}
      {!isConnected && (
        <div
          style={{
            background: '#FFF7ED',
            border: '1px solid #FED7AA',
            borderRadius: '8px',
            padding: '8px 12px',
            fontSize: '0.8rem',
            color: '#92400E',
            marginBottom: 'var(--space-3)',
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
          }}
          role="status"
        >
          <span aria-hidden="true">⚠️</span>
          <span>Reconectando para actualizaciones en tiempo real…</span>
        </div>
      )}

      {/* Encabezado del pedido */}
      <Card shadow="md" style={{ marginBottom: 'var(--space-4)' }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ margin: 0, fontSize: '0.875rem', color: '#6B7280' }}>
            Pedido de <strong>{order.customer_name}</strong>
          </p>
          <h1
            style={{
              margin: 'var(--space-1) 0',
              fontFamily: 'Outfit, sans-serif',
              fontSize: '1.75rem',
              color: 'var(--color-primary)',
            }}
          >
            #{order.order_number}
          </h1>
          <p
            style={{
              margin: 0,
              fontSize: '1.25rem',
              fontWeight: 700,
              color: 'var(--color-text)',
            }}
          >
            ${order.total_mxn.toFixed(2)}{' '}
            <span style={{ fontWeight: 400, fontSize: '0.875rem', color: '#6B7280' }}>MXN</span>
          </p>
        </div>
      </Card>

      {/* Línea de tiempo */}
      <Card shadow="sm" style={{ marginBottom: 'var(--space-4)' }}>
        <h2
          style={{
            margin: '0 0 var(--space-4)',
            fontFamily: 'Outfit, sans-serif',
            fontSize: '1rem',
            color: 'var(--color-text)',
          }}
        >
          Estado de su pedido
        </h2>
        <OrderTimeline order={order} />
      </Card>

      {/* Panel de instrucciones de pago (SPEI / OXXO pendiente) */}
      {showPaymentInstructions && (
        <Card
          shadow="sm"
          style={{
            marginBottom: 'var(--space-4)',
            background: '#FFFBEB',
            border: '1px solid #FDE68A',
          }}
        >
          <h3
            style={{
              margin: '0 0 var(--space-3)',
              fontFamily: 'Outfit, sans-serif',
              fontSize: '1rem',
              color: '#92400E',
            }}
          >
            💳 Instrucciones de pago — {paymentMethodLabel}
          </h3>
          <p style={{ margin: '0 0 var(--space-2)', fontSize: '0.875rem', color: '#78350F' }}>
            Su pago aún no ha sido confirmado. Utilice la siguiente referencia para completar su
            pago:
          </p>
          <div
            style={{
              background: '#fff',
              border: '1px solid #FDE68A',
              borderRadius: '8px',
              padding: 'var(--space-3)',
              fontFamily: 'monospace',
              fontSize: '0.95rem',
              wordBreak: 'break-all',
              color: '#1F2937',
              fontWeight: 600,
            }}
          >
            {order.payment_reference}
          </div>
          {order.payment_method === 'oxxo' && (
            <p style={{ margin: 'var(--space-2) 0 0', fontSize: '0.8rem', color: '#92400E' }}>
              Presente esta referencia en cualquier tienda OXXO para realizar su pago.
            </p>
          )}
          {order.payment_method === 'spei' && (
            <p style={{ margin: 'var(--space-2) 0 0', fontSize: '0.8rem', color: '#92400E' }}>
              Realice una transferencia SPEI a la CLABE indicada. El monto exacto debe coincidir.
            </p>
          )}
        </Card>
      )}

      {/* Botón de WhatsApp */}
      {waUrl ? (
        <a
          href={waUrl}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--space-2)',
            background: '#25D366',
            color: '#fff',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3) var(--space-4)',
            fontWeight: 600,
            textDecoration: 'none',
            fontSize: '1rem',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          💬 Contactar al restaurante por WhatsApp
        </a>
      ) : (
        <div
          style={{
            background: '#F3F4F6',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3) var(--space-4)',
            textAlign: 'center',
            color: '#6B7280',
            fontSize: '0.875rem',
          }}
        >
          Para consultas, comuníquese directamente con el restaurante.
        </div>
      )}

      {/* Enlace de vuelta a la tienda */}
      <p style={{ textAlign: 'center', marginTop: 'var(--space-4)' }}>
        <a
          href={`/${slug}`}
          style={{
            color: 'var(--color-primary)',
            fontSize: '0.875rem',
            textDecoration: 'none',
          }}
        >
          ← Volver a la tienda
        </a>
      </p>
    </div>
  );
}
