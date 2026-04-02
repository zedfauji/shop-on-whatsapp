import type { CreateOrderResponse } from '@/types/order';
import { SpeiInstructions } from './SpeiInstructions';
import { OxxoInstructions } from './OxxoInstructions';

interface Props {
  result: CreateOrderResponse;
  paymentMethod: 'spei' | 'oxxo' | 'cash' | 'bank_transfer';
  customerPhone: string;
  /** Slug del tenant, utilizado para construir el enlace de seguimiento del pedido. */
  slug?: string;
}

export function ConfirmationScreen({ result, paymentMethod, customerPhone, slug }: Props) {
  const waPhone = customerPhone.replace('+', '');
  const waText = encodeURIComponent(`Mi pedido #${result.order_number} — Total: $${result.total_mxn.toFixed(2)} MXN`);
  const waUrl = `https://wa.me/${waPhone}?text=${waText}`;

  const trackingUrl = slug ? `/${slug}/order/${result.order_id}` : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', padding: 'var(--space-4)' }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '3rem' }}>✅</div>
        <h2 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-text)' }}>¡Pedido recibido!</h2>
        <p style={{ color: '#6B7280' }}>Pedido <strong>#{result.order_number}</strong></p>
      </div>

      {paymentMethod === 'spei' && <SpeiInstructions result={result} />}
      {paymentMethod === 'oxxo' && <OxxoInstructions result={result} />}
      {(paymentMethod === 'cash' || paymentMethod === 'bank_transfer') && (
        <div style={{ background: '#F0FDF4', border: '1px solid #BBF7D0', borderRadius: 'var(--radius-md)', padding: 'var(--space-4)', textAlign: 'center', color: '#15803D' }}>
          ¡Pedido recibido! Nuestro equipo lo atenderá pronto.
        </div>
      )}

      {/* Enlace de seguimiento del pedido */}
      {trackingUrl && (
        <a
          href={trackingUrl}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 'var(--space-2)',
            background: 'var(--color-primary)',
            color: '#fff',
            borderRadius: 'var(--radius-md)',
            padding: 'var(--space-3) var(--space-4)',
            fontWeight: 600,
            textDecoration: 'none',
          }}
        >
          📦 Ver estado de mi pedido
        </a>
      )}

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
        }}
      >
        💬 Contactar por WhatsApp
      </a>
    </div>
  );
}
