import type { CreateOrderResponse } from '@/types/order';

interface Props { result: CreateOrderResponse; }

export function SpeiInstructions({ result }: Props) {
  return (
    <div style={{ background: '#EFF6FF', border: '1px solid #BFDBFE', borderRadius: 'var(--radius-md)', padding: 'var(--space-4)' }}>
      <h3 style={{ color: '#1D4ED8', marginBottom: 'var(--space-3)' }}>🏦 Instrucciones SPEI</h3>
      <p style={{ marginBottom: 'var(--space-2)', fontSize: '0.9rem', color: '#374151' }}>
        Realice su transferencia a los siguientes datos:
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        <div><strong>CLABE:</strong> <code style={{ background: '#fff', padding: '2px 8px', borderRadius: 4 }}>{result.payment_reference ?? '—'}</code></div>
        <div><strong>Banco:</strong> STP</div>
        <div><strong>Monto:</strong> ${result.total_mxn.toFixed(2)} MXN</div>
        <div><strong>Referencia:</strong> Pedido #{result.order_number}</div>
      </div>
      <p style={{ marginTop: 'var(--space-3)', fontSize: '0.85rem', color: '#6B7280' }}>
        Su pedido se confirmará automáticamente al recibir el pago.
      </p>
    </div>
  );
}
