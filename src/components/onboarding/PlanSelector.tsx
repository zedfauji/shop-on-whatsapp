import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

interface Props {
  onSelect: () => void;
}

export function PlanSelector({ onSelect }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <h2 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-text)', margin: 0 }}>
        Elige tu plan
      </h2>
      <Card style={{ border: '2px solid var(--color-primary)', cursor: 'pointer' }} onClick={onSelect}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.25rem', fontWeight: 700, color: 'var(--color-primary)' }}>
              Starter
            </div>
            <div style={{ color: '#6B7280', fontSize: '0.875rem', marginTop: 'var(--space-1)' }}>
              Todo lo que necesita para comenzar
            </div>
            <ul style={{ margin: 'var(--space-3) 0 0', padding: '0 0 0 var(--space-4)', color: 'var(--color-text)', fontSize: '0.875rem', lineHeight: 1.6 }}>
              <li>Hasta 100 pedidos/mes incluidos</li>
              <li>Hasta 500 mensajes WhatsApp/mes incluidos</li>
              <li>Pagos SPEI, OXXO, Efectivo y Tarjeta</li>
              <li>Panel de administración completo</li>
            </ul>
          </div>
          <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 'var(--space-4)' }}>
            <div style={{ fontFamily: 'Outfit, sans-serif', fontSize: '1.75rem', fontWeight: 700, color: 'var(--color-primary)' }}>
              $299
            </div>
            <div style={{ color: '#6B7280', fontSize: '0.75rem' }}>MXN/mes</div>
          </div>
        </div>
      </Card>
      <Button variant="primary" onClick={onSelect}>
        Comenzar con Starter →
      </Button>
    </div>
  );
}
