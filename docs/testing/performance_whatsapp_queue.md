# Performance Test Plan — WhatsApp Queue Under Load
*Project Tapatío Cloud*

## Objective
Verify the system can process 100 concurrent orders with all WhatsApp notifications dispatched within 30 seconds, with zero duplicate messages and less than 1% failure rate.

## Prerequisites
- `create-order` and `wasender-send` Edge Functions deployed to test project
- Test tenant `load-test` provisioned with 5 active products
- k6 installed: `brew install k6` or via Docker
- Wasender API mocked (intercept at network level to avoid real WhatsApp sends)
- Mercado Pago API mocked for OXXO/SPEI responses
- Baseline metrics captured from previous stable build

## Test Configuration

```javascript
// k6 options
export const options = {
  vus: 100,                     // 100 virtual users
  duration: '30s',
  thresholds: {
    http_req_duration: ['p(95)<5000'],   // 95% under 5 seconds
    http_req_duration: ['p(99)<10000'],  // 99% under 10 seconds
    http_req_failed: ['rate<0.01'],      // < 1% failure rate
    checks: ['rate>0.99'],               // > 99% checks pass
  },
};
```

## Test Cases

### Suite A: Throughput

**PERF-001: 100 concurrent OXXO orders**

| Metric | Target | Pass Threshold |
|--------|--------|---------------|
| Success rate | > 99% | ≥ 99 orders with HTTP 200 |
| p95 latency | < 5s | `http_req_duration['p(95)'] < 5000` |
| p99 latency | < 10s | `http_req_duration['p(99)'] < 10000` |
| WhatsApp sent rate | 100% | All 100 orders have `whatsapp_sent_at IS NOT NULL` within 30s |
| Duplicate messages | 0 | `billing_usage_events` shows exactly 1 `whatsapp_sent` per order |

**PERF-002: Mixed payment methods (25 each: OXXO, SPEI, Cash, Card)**
- Same throughput targets as PERF-001
- Verify each payment method path processed correctly

### Suite B: Deduplication

**PERF-003: No duplicate WhatsApp sends**

Post-load verification query:
```sql
SELECT order_id, COUNT(*) as send_count
FROM billing_usage_events
WHERE event_type = 'whatsapp_sent'
  AND created_at > NOW() - INTERVAL '5 minutes'
GROUP BY metadata->>'order_id'
HAVING COUNT(*) > 1;
-- Must return 0 rows
```

### Suite C: Rate Limit Handling

**PERF-004: Wasender 429 triggers retry without order failure**
- Mock Wasender: return 429 for first 10% of requests
- Assert: all affected orders eventually have `whatsapp_sent_at` set
- Assert: no order has `status='confirmed'` without `whatsapp_sent_at`

### Suite D: Database Performance

**PERF-005: DB query times under load**
- `create-order` DB transaction time < 500ms at p95
- `orders` table reads (admin queue) < 200ms at p95 with 100 concurrent orders
- No deadlocks: `SELECT * FROM pg_locks WHERE granted = false` → 0 persistent locks

## Baseline Metrics (Record After First Passing Run)

| Metric | Baseline Value | Date |
|--------|---------------|------|
| p50 `create-order` latency | ___ ms | |
| p95 `create-order` latency | ___ ms | |
| Wasender retry rate | ___% | |
| DB transaction time p95 | ___ ms | |

## Pass Criteria
- 100 orders created with ≤ 1 failure
- All 100 `whatsapp_sent_at` timestamps set within 30 seconds of test start
- Zero duplicate WhatsApp messages (query PERF-003 returns 0 rows)
- k6 HTML report saved and archived

## Rollback Procedure
1. Delete load test orders: `DELETE FROM orders WHERE tenant_id=(SELECT id FROM tenants WHERE slug='load-test')`
2. Delete billing events: `DELETE FROM billing_usage_events WHERE tenant_id=(SELECT id FROM tenants WHERE slug='load-test')`
3. k6 terminates automatically; no long-running processes to clean up
