import { useState } from 'react';
import type { CreateOrderRequest, CreateOrderResponse } from '@/types/order';
import { useCart } from '@/hooks/useCart';

export type CheckoutStep = 'details' | 'payment' | 'confirming' | 'confirmed' | 'error';

export interface CheckoutState {
  step: CheckoutStep;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  delivery_address: string;
  notes: string;
  payment_method: 'spei' | 'oxxo' | 'cash' | 'bank_transfer';
  order_result: CreateOrderResponse | null;
  error: string | null;
}

const INITIAL_STATE: CheckoutState = {
  step: 'details',
  customer_name: '',
  customer_phone: '',
  customer_email: '',
  delivery_address: '',
  notes: '',
  payment_method: 'cash',
  order_result: null,
  error: null,
};

export function useCheckout(slug: string, locationId: string) {
  const [state, setState] = useState<CheckoutState>(INITIAL_STATE);
  const { state: cartState, clearCart } = useCart();

  function setField<K extends keyof CheckoutState>(key: K, value: CheckoutState[K]) {
    setState(prev => ({ ...prev, [key]: value }));
  }

  function nextStep() {
    setState(prev => ({
      ...prev,
      step: prev.step === 'details' ? 'payment' : prev.step,
    }));
  }

  async function submitOrder() {
    setState(prev => ({ ...prev, step: 'confirming', error: null }));

    const body: CreateOrderRequest = {
      tenant_slug: slug,
      location_id: locationId,
      customer_name: state.customer_name,
      customer_phone: state.customer_phone,
      customer_email: state.customer_email || undefined,
      delivery_address: state.delivery_address || undefined,
      notes: state.notes || undefined,
      payment_method: state.payment_method,
      items: cartState.items.map(item => ({
        product_id: item.product_id,
        quantity: item.quantity,
        modifier_option_ids: item.modifier_options.map(m => m.id),
        notes: item.notes,
      })),
    };

    try {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
      const res = await fetch(`${supabaseUrl}/functions/v1/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Error al procesar el pedido' })) as { error?: string };
        throw new Error(err.error ?? 'Error al procesar el pedido');
      }

      const result = await res.json() as CreateOrderResponse;
      clearCart();
      setState(prev => ({ ...prev, step: 'confirmed', order_result: result }));
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Error desconocido';
      console.error({ context: 'submitOrder', error });
      setState(prev => ({ ...prev, step: 'error', error: message }));
    }
  }

  function retry() {
    setState(prev => ({ ...prev, step: 'payment', error: null }));
  }

  return { state, setField, nextStep, submitOrder, retry };
}
