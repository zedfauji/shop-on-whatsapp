import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../lib/supabaseClient';
import type { Order } from '../types/order';
import type { RealtimeChannel } from '@supabase/supabase-js';

// ---------------------------------------------------------------------------
// Web Audio API notification — 200ms burst at 880Hz
// ---------------------------------------------------------------------------

function playNewOrderSound(): void {
  try {
    const ctx = new AudioContext();
    const oscillator = ctx.createOscillator();
    const gainNode = ctx.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(880, ctx.currentTime);

    gainNode.gain.setValueAtTime(0.4, ctx.currentTime);
    gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.2);

    oscillator.connect(gainNode);
    gainNode.connect(ctx.destination);

    oscillator.start(ctx.currentTime);
    oscillator.stop(ctx.currentTime + 0.2);

    oscillator.onended = () => {
      void ctx.close();
    };
  } catch (err) {
    // AudioContext may be blocked before user gesture — silently ignore
    console.warn('[useOrderRealtime] No se pudo reproducir sonido de notificación', err);
  }
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export interface UseOrderRealtimeResult {
  isConnected: boolean;
}

export function useOrderRealtime(tenantId: string): UseOrderRealtimeResult {
  const queryClient = useQueryClient();
  const [isConnected, setIsConnected] = useState(false);
  const channelRef = useRef<RealtimeChannel | null>(null);

  useEffect(() => {
    if (!tenantId) return;

    const channelName = `orders-realtime-${tenantId}`;

    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'orders',
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          const newOrder = payload.new as Order;

          // Play audio notification
          playNewOrderSound();

          // Prepend new order to all cached order lists for this tenant
          queryClient.setQueriesData<Order[]>(
            { queryKey: ['orders', tenantId], exact: false },
            (prev) => {
              if (!prev) return [newOrder];
              // Avoid duplicates
              const exists = prev.some((o) => o.id === newOrder.id);
              if (exists) return prev;
              return [newOrder, ...prev];
            }
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'orders',
          filter: `tenant_id=eq.${tenantId}`,
        },
        (payload) => {
          const updatedOrder = payload.new as Order;

          queryClient.setQueriesData<Order[]>(
            { queryKey: ['orders', tenantId], exact: false },
            (prev) => {
              if (!prev) return prev;
              return prev.map((o) => (o.id === updatedOrder.id ? { ...o, ...updatedOrder } : o));
            }
          );
        }
      )
      .subscribe((status) => {
        setIsConnected(status === 'SUBSCRIBED');
        if (status === 'CHANNEL_ERROR') {
          console.error('[useOrderRealtime] Error en canal de tiempo real', { tenantId });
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
  }, [tenantId, queryClient]);

  return { isConnected };
}
