// ============================================================
// Hook: useOrderTracking — seguimiento de pedido en tiempo real
// ============================================================
//
// NOTA DE SEGURIDAD / RLS:
// La tabla `orders` tiene Row Level Security habilitada. Para que
// el cliente anónimo pueda leer un pedido por su UUID público,
// se requiere una política SELECT de acceso público:
//
//   CREATE POLICY "public_select_by_id" ON orders
//     FOR SELECT USING (true);
//
// Si la política no existe, el fetch retornará null y `error` indicará
// el bloqueo. En ese caso, se recomienda crear la política anterior
// en una nueva migración de Supabase.
// ============================================================

import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import type { Order } from '@/types/order';
import type { RealtimeChannel } from '@supabase/supabase-js';

export interface UseOrderTrackingResult {
  order: Order | null;
  isLoading: boolean;
  error: string | null;
  isConnected: boolean;
}

export function useOrderTracking(orderId: string): UseOrderTrackingResult {
  const [order, setOrder] = useState<Order | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const channelRef = useRef<RealtimeChannel | null>(null);

  // Carga inicial del pedido
  useEffect(() => {
    if (!orderId) {
      setIsLoading(false);
      setError('ID de pedido no proporcionado');
      return;
    }

    let cancelled = false;

    async function fetchOrder(): Promise<void> {
      setIsLoading(true);
      setError(null);

      const { data, error: fetchError } = await supabase
        .from('orders')
        .select('*, items:order_items(*)')
        .eq('id', orderId)
        .single();

      if (cancelled) return;

      if (fetchError) {
        // RLS puede bloquear el acceso con código PGRST116 (no rows) o 42501 (permission denied)
        if (fetchError.code === 'PGRST116' || fetchError.code === '42501') {
          setError(
            'No se pudo acceder al pedido. Es posible que la política de acceso público no esté configurada en la base de datos.'
          );
        } else {
          setError('Pedido no encontrado');
        }
        setOrder(null);
      } else {
        setOrder(data as Order);
      }

      setIsLoading(false);
    }

    void fetchOrder();

    return () => {
      cancelled = true;
    };
  }, [orderId]);

  // Suscripción en tiempo real a cambios del pedido
  useEffect(() => {
    if (!orderId) return;

    const channelName = `order-tracking-${orderId}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `id=eq.${orderId}`,
        },
        (payload) => {
          const updated = payload.new as Order;
          setOrder((prev) => (prev ? { ...prev, ...updated } : updated));
        }
      )
      .subscribe((status) => {
        setIsConnected(status === 'SUBSCRIBED');
        if (status === 'CHANNEL_ERROR') {
          console.error('[useOrderTracking] Error en canal de tiempo real', { orderId });
        }
      });

    channelRef.current = channel;

    return () => {
      if (channelRef.current) {
        void supabase.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      setIsConnected(false);
    };
  }, [orderId]);

  return { order, isLoading, error, isConnected };
}
