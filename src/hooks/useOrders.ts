import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { Order, OrderFilter, OrderUpdatePayload } from '../types/order';

// ---------------------------------------------------------------------------
// Fetcher
// ---------------------------------------------------------------------------

async function fetchOrders(tenantId: string, filter: OrderFilter, page: number): Promise<Order[]> {
  let query = supabase
    .from('orders')
    .select(
      `
      id,
      tenant_id,
      location_id,
      order_number,
      customer_name,
      customer_phone,
      customer_email,
      delivery_address,
      notes,
      status,
      payment_status,
      payment_method,
      payment_reference,
      payment_proof_url,
      payment_approved_at,
      whatsapp_sent_at,
      total_mxn,
      created_at,
      updated_at,
      items:order_items (
        id,
        order_id,
        product_name,
        quantity,
        unit_price_mxn,
        notes,
        modifiers:order_item_modifiers (
          id,
          modifier_name,
          price_delta
        )
      )
    `
    )
    .eq('tenant_id', tenantId)
    .order('created_at', { ascending: false })
    .range(page * 20, page * 20 + 19);

  if (filter !== 'all') {
    query = query.eq('status', filter);
  }

  const { data, error } = await query;

  if (error) {
    console.error('[useOrders] fetchOrders error', { tenantId, filter, error });
    throw new Error(`Error al cargar pedidos: ${error.message}`);
  }

  return (data ?? []) as Order[];
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseOrdersResult {
  orders: Order[];
  isLoading: boolean;
  error: Error | null;
  updateOrderStatus: (orderId: string, payload: OrderUpdatePayload) => Promise<void>;
  isUpdating: boolean;
}

export function useOrders(
  tenantId: string,
  filter: OrderFilter = 'all',
  page = 0
): UseOrdersResult {
  const queryClient = useQueryClient();
  const queryKey = ['orders', tenantId, filter, page];

  const { data, isLoading, error } = useQuery<Order[], Error>({
    queryKey,
    queryFn: () => fetchOrders(tenantId, filter, page),
    enabled: Boolean(tenantId),
    staleTime: 30_000,
  });

  const mutation = useMutation<void, Error, { orderId: string; payload: OrderUpdatePayload }>({
    mutationFn: async ({ orderId, payload }) => {
      const { error: updateError } = await supabase
        .from('orders')
        .update(payload)
        .eq('id', orderId);

      if (updateError) {
        throw new Error(`Error al actualizar pedido: ${updateError.message}`);
      }
    },
    // Optimistic update: patch matching order across all cached queries for this tenant
    onMutate: async ({ orderId, payload }) => {
      await queryClient.cancelQueries({ queryKey: ['orders', tenantId] });

      queryClient.setQueriesData<Order[]>(
        { queryKey: ['orders', tenantId], exact: false },
        (prev) => {
          if (!prev) return prev;
          return prev.map((o) =>
            o.id === orderId ? { ...o, ...payload, updated_at: new Date().toISOString() } : o
          );
        }
      );
    },
    onError: (err) => {
      console.error('[useOrders] updateOrderStatus error', err);
      // Invalidate to refetch fresh data on error
      void queryClient.invalidateQueries({ queryKey: ['orders', tenantId] });
    },
  });

  const updateOrderStatus = async (orderId: string, payload: OrderUpdatePayload): Promise<void> => {
    await mutation.mutateAsync({ orderId, payload });
  };

  return {
    orders: data ?? [],
    isLoading,
    error: error ?? null,
    updateOrderStatus,
    isUpdating: mutation.isPending,
  };
}
