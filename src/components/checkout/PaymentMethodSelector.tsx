import type { CheckoutState } from '@/hooks/useCheckout';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';

type PaymentMethod = 'spei' | 'oxxo' | 'cash' | 'bank_transfer';

interface PaymentOption {
  id: PaymentMethod;
  icon: string;
  label: string;
  description: string;
  eta: string;
}

const OPTIONS: PaymentOption[] = [
  { id: 'spei', icon: '🏦', label: 'SPEI', description: 'Transferencia interbancaria', eta: 'Confirmación inmediata' },
  { id: 'oxxo', icon: '🏪', label: 'OXXO', description: 'Pago en tienda', eta: 'Hasta 48 horas' },
  { id: 'cash', icon: '💵', label: 'Efectivo', description: 'Pago al entregar', eta: 'Al recibir el pedido' },
  { id: 'bank_transfer', icon: '💳', label: 'Transferencia', description: 'Transferencia bancaria', eta: 'Sujeto a verificación' },
];

interface Props {
  state: CheckoutState;
  setField: <K extends keyof CheckoutState>(key: K, value: CheckoutState[K]) => void;
  onSubmit: () => void;
  isLoading: boolean;
}

export function PaymentMethodSelector({ state, setField, onSubmit, isLoading }: Props) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <h2 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-text)' }}>
        Método de pago
      </h2>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-2)' }}>
        {OPTIONS.map(opt => {
          const selected = state.payment_method === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setField('payment_method', opt.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'var(--space-3)',
                padding: 'var(--space-3) var(--space-4)',
                border: selected ? '2px solid var(--color-primary)' : '2px solid #e5e7eb',
                borderRadius: 'var(--radius-md)',
                background: selected ? '#FFF1EE' : '#fff',
                cursor: 'pointer',
                textAlign: 'left',
                width: '100%',
              }}
            >
              <span style={{ fontSize: '1.5rem' }}>{opt.icon}</span>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 600, color: 'var(--color-text)' }}>{opt.label}</div>
                <div style={{ fontSize: '0.875rem', color: '#6b7280' }}>{opt.description}</div>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#6b7280', whiteSpace: 'nowrap' }}>{opt.eta}</div>
            </button>
          );
        })}
      </div>

      <Button
        variant="primary"
        onClick={onSubmit}
        disabled={isLoading}
        isLoading={isLoading}
      >
        {isLoading ? <Spinner size="sm" /> : 'Realizar pedido'}
      </Button>
    </div>
  );
}
