import { useParams } from 'react-router-dom';
import { useCheckout } from '@/hooks/useCheckout';
import { CustomerDetailsForm } from '@/components/checkout/CustomerDetailsForm';
import { PaymentMethodSelector } from '@/components/checkout/PaymentMethodSelector';
import { OrderSummary } from '@/components/checkout/OrderSummary';
import { ConfirmationScreen } from '@/components/checkout/ConfirmationScreen';
import { Spinner } from '@/components/ui/Spinner';
import { Button } from '@/components/ui/Button';

// TODO: location_id should come from tenant config; using placeholder for now
const DEFAULT_LOCATION_ID = '00000000-0000-0000-0000-000000000001';

export function CheckoutPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const { state, setField, nextStep, submitOrder, retry } = useCheckout(slug, DEFAULT_LOCATION_ID);

  const containerStyle: React.CSSProperties = {
    maxWidth: 480,
    margin: '0 auto',
    padding: 'var(--space-4)',
    fontFamily: 'Inter, sans-serif',
  };

  if (state.step === 'confirming') {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <Spinner size="lg" />
        <p style={{ marginTop: 'var(--space-4)', color: '#6B7280' }}>Procesando su pedido...</p>
      </div>
    );
  }

  if (state.step === 'confirmed' && state.order_result) {
    return (
      <div style={containerStyle}>
        <ConfirmationScreen
          result={state.order_result}
          paymentMethod={state.payment_method}
          customerPhone={state.customer_phone}
          slug={slug}
        />
      </div>
    );
  }

  if (state.step === 'error') {
    return (
      <div style={{ ...containerStyle, textAlign: 'center', paddingTop: 80 }}>
        <div style={{ fontSize: '3rem' }}>❌</div>
        <h2 style={{ fontFamily: 'Outfit, sans-serif' }}>Error al procesar el pedido</h2>
        <p style={{ color: '#6B7280', marginBottom: 'var(--space-4)' }}>{state.error}</p>
        <Button variant="primary" onClick={retry}>Intentar de nuevo</Button>
      </div>
    );
  }

  return (
    <div style={containerStyle}>
      <h1 style={{ fontFamily: 'Outfit, sans-serif', color: 'var(--color-primary)', marginBottom: 'var(--space-4)' }}>
        Checkout
      </h1>

      <OrderSummary />

      {state.step === 'details' && (
        <CustomerDetailsForm state={state} setField={setField} onNext={nextStep} />
      )}

      {state.step === 'payment' && (
        <PaymentMethodSelector
          state={state}
          setField={setField}
          onSubmit={submitOrder}
          isLoading={false}
        />
      )}
    </div>
  );
}
