// ============================================================
// Tipos de Seguimiento de Pedidos — WhatsApp POS
// ============================================================

import type { OrderStatus } from './order';

export interface TrackingStep {
  status: OrderStatus;
  label: string;
  icon: string;
  description: string;
}

export const TRACKING_STEPS: TrackingStep[] = [
  {
    status: 'pending',
    label: 'Recibido',
    icon: '📋',
    description: 'Pedido recibido, en espera de confirmación',
  },
  {
    status: 'confirmed',
    label: 'Confirmado',
    icon: '✅',
    description: 'Pago confirmado, preparando su pedido',
  },
  {
    status: 'preparing',
    label: 'En Preparación',
    icon: '👨‍🍳',
    description: 'Su pedido está siendo preparado',
  },
  {
    status: 'ready',
    label: 'Listo',
    icon: '🎉',
    description: 'Su pedido está listo para entrega',
  },
  {
    status: 'delivered',
    label: 'Entregado',
    icon: '✔️',
    description: '¡Pedido entregado! Gracias por su compra',
  },
];
