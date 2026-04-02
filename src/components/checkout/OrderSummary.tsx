import { useCart } from '@/hooks/useCart';

export function OrderSummary() {
  const { state } = useCart();

  return (
    <div style={{ background: '#f9fafb', borderRadius: 'var(--radius-md)', padding: 'var(--space-4)', marginBottom: 'var(--space-4)' }}>
      <h3 style={{ fontFamily: 'Outfit, sans-serif', marginBottom: 'var(--space-3)', color: 'var(--color-text)' }}>
        Resumen del pedido
      </h3>
      {state.items.map((item, i) => (
        <div key={i} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 'var(--space-2)', fontSize: '0.9rem' }}>
          <div>
            <span style={{ fontWeight: 500 }}>{item.quantity}× {item.product_name}</span>
            {item.modifier_options.length > 0 && (
              <div style={{ color: '#6b7280', fontSize: '0.8rem' }}>
                {item.modifier_options.map(m => m.name).join(', ')}
              </div>
            )}
          </div>
          <span>${((item.unit_price_mxn + item.modifier_options.reduce((s, m) => s + m.price_delta, 0)) * item.quantity).toFixed(2)}</span>
        </div>
      ))}
      <div style={{ borderTop: '1px solid #e5e7eb', marginTop: 'var(--space-2)', paddingTop: 'var(--space-2)', display: 'flex', justifyContent: 'space-between', fontWeight: 700 }}>
        <span>Total</span>
        <span style={{ color: 'var(--color-primary)' }}>${state.total_mxn.toFixed(2)} MXN</span>
      </div>
    </div>
  );
}
