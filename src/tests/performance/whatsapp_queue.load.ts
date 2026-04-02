// k6 load test — WhatsApp Queue Performance
// Run: docker run --rm -i grafana/k6 run - <whatsapp_queue.load.ts -e BASE_URL=https://xxx.supabase.co

import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';

export const options = {
  vus: 100,
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<5000'],
    http_req_failed: ['rate<0.01'],
  },
};

interface OrderFixture {
  tenant_slug: string;
  location_id: string;
  customer_name: string;
  customer_phone: string;
  payment_method: string;
  items: Array<{ product_id: string; quantity: number; modifier_option_ids: string[] }>;
}

const orders = new SharedArray<OrderFixture>('orders', function () {
  return JSON.parse(open('./fixtures/bulk_orders.json')) as OrderFixture[];
});

export default function () {
  const order = orders[Math.floor(Math.random() * orders.length)];
  const res = http.post(
    `${__ENV.BASE_URL}/functions/v1/create-order`,
    JSON.stringify(order),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(res, {
    'order created': (r) => r.status === 200,
    'has order_id': (r) => {
      try {
        const body = JSON.parse(r.body as string) as { order_id?: string };
        return typeof body.order_id === 'string';
      } catch { return false; }
    },
  });
  sleep(0);
}
