import type { CheckoutState } from '@/hooks/useCheckout';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface Props {
  state: CheckoutState;
  setField: <K extends keyof CheckoutState>(key: K, value: CheckoutState[K]) => void;
  onNext: () => void;
}

export function CustomerDetailsForm({ state, setField, onNext }: Props) {
  function validate(): boolean {
    if (!state.customer_name.trim()) return false;
    if (!/^\+52\d{10}$/.test(state.customer_phone)) return false;
    if (state.customer_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(state.customer_email)) return false;
    return true;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (validate()) onNext();
  }

  return (
    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
      <h2 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-text)', marginBottom: 'var(--space-2)' }}>
        Sus datos
      </h2>

      <Input
        label="Nombre completo *"
        value={state.customer_name}
        onChange={e => setField('customer_name', e.target.value)}
        placeholder="Ej. María González"
        required
      />

      <Input
        label="Teléfono *"
        value={state.customer_phone}
        onChange={e => setField('customer_phone', e.target.value)}
        placeholder="+521XXXXXXXXXX"
        required
        error={state.customer_phone && !/^\+52\d{10}$/.test(state.customer_phone)
          ? 'Ingrese un número mexicano válido: +521XXXXXXXXXX'
          : undefined}
      />

      <Input
        label="Correo electrónico"
        type="email"
        value={state.customer_email}
        onChange={e => setField('customer_email', e.target.value)}
        placeholder="correo@ejemplo.com"
      />

      <Input
        label="Dirección de entrega"
        value={state.delivery_address}
        onChange={e => setField('delivery_address', e.target.value)}
        placeholder="Calle, número, colonia"
      />

      <Input
        label="Notas especiales"
        value={state.notes}
        onChange={e => setField('notes', e.target.value)}
        placeholder="Sin cebolla, extra salsa..."
      />

      <Button type="submit" variant="primary" disabled={!validate()}>
        Continuar
      </Button>
    </form>
  );
}
