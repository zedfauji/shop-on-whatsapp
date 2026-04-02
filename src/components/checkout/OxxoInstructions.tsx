import type { CreateOrderResponse } from '@/types/order';

interface Props { result: CreateOrderResponse; }

export function OxxoInstructions({ result }: Props) {
  const expiry = result.oxxo_expiry
    ? new Date(result.oxxo_expiry).toLocaleDateString('es-MX', { dateStyle: 'long' })
    : '48 horas';

  return (
    <div style={{ background: '#FFF7ED', border: '1px solid #FED7AA', borderRadius: 'var(--radius-md)', padding: 'var(--space-4)' }}>
      <h3 style={{ color: '#C2410C', marginBottom: 'var(--space-3)' }}>🏪 Instrucciones OXXO</h3>
      <p style={{ marginBottom: 'var(--space-2)', fontSize: '0.9rem', color: '#374151' }}>
        Pague en cualquier tienda OXXO con los siguientes datos:
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        <div><strong>Referencia:</strong></div>
        <code style={{ background: '#fff', padding: 'var(--space-2)', borderRadius: 4, fontSize: '1.1rem', letterSpacing: 2, textAlign: 'center' }}>
          {result.payment_reference ?? '—'}
        </code>
        <div><strong>Monto:</strong> ${result.total_mxn.toFixed(2)} MXN</div>
        <div><strong>Válido hasta:</strong> {expiry}</div>
      </div>
      <p style={{ marginTop: 'var(--space-3)', fontSize: '0.85rem', color: '#6B7280' }}>
        Presente este número en caja. La confirmación puede tardar hasta 48 horas.
      </p>
    </div>
  );
}
