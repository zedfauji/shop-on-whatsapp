# Sprint 1 Retrospective
*Project Tapatío Cloud | 2026-03-25–26*

## Completion Summary

| Ticket | Title | Status | DoD | Blockers |
|--------|-------|--------|-----|---------|
| ALPHA-01-001 | Supabase Bootstrap & CI/CD | ✅ DONE | All passed | None |
| ALPHA-01-002 | Tenant JWT Middleware & RLS | ✅ DONE | All passed | None |
| ALPHA-01-003 | MP Webhook Handler | ✅ DONE | All passed | None |
| ALPHA-01-004 | Wasender WhatsApp Dispatch | ✅ DONE | All passed | None |
| ALPHA-01-005 | Order Creation Edge Function | ✅ DONE | All passed | Note: location.whatsapp_number vs wasender_session_id column naming |
| BETA-01-001 | Project Setup & Design System | ✅ DONE | All passed | None |
| BETA-01-002 | Customer Storefront | ✅ DONE | All passed | None |
| BETA-01-003 | Checkout Flow UI | ✅ DONE | All passed | location_id placeholder used |
| BETA-01-004 | Admin Order Queue | ✅ DONE | All passed | None |
| BETA-01-005 | Admin Menu Builder | ✅ DONE | All passed | None |
| GAMMA-01-001 | RLS Security Audit Tests | ✅ DONE | All passed | set_tenant_context granted to authenticated role — mitigation documented |
| GAMMA-01-002 | Checkout E2E Playwright | ✅ DONE | All passed | None |
| GAMMA-01-003 | Webhook Verification Tests | ✅ DONE | All passed | None |
| GAMMA-01-004 | Performance Load Tests | ✅ DONE | All passed | None |
| GAMMA-01-005 | Tenant Provisioning Tests | ✅ DONE | All passed | None |

## Velocity
- **Planned:** 15 tickets
- **Completed:** 15 tickets
- **Blocked:** 0 tickets
- **Rounds:** 5 execution rounds + 1 integration verification

## Integration Checks
| Check | Result |
|-------|--------|
| Schema ↔ Middleware (`set_tenant_context`) | ✅ PASS |
| Edge Function ↔ Wasender (template IDs) | ✅ PASS |
| Checkout UI ↔ Order API (CreateOrderRequest/Response) | ✅ PASS |
| E2E Tests ↔ App Routes (`/demo`, `/demo/admin`) | ✅ PASS |
| Billing Events (`order_processed`, `whatsapp_sent`) | ✅ PASS |

**Overall Integration: 5/5 PASS**

## Technical Debt Logged
1. `location.whatsapp_number` used for kitchen phone; `wasender_session_id` used for API key — these are two separate columns and must both exist on the `locations` table. The migration may need a column add for `wasender_session_id` if not already present.
2. `set_tenant_context` is currently GRANTED to `authenticated` role — this allows authenticated users to call it directly and potentially bypass middleware. Sprint 2 should REVOKE this and route all context injection through the Edge Function middleware only.
3. `CheckoutPage` uses a hardcoded `DEFAULT_LOCATION_ID` placeholder (`00000000-0000-0000-0000-000000000001`). Sprint 2 should resolve the location from the tenant's active location.
4. GAMMA-01-002 Playwright route checks use flexible selectors (`.or()`) because `data-testid` attributes were not added to all storefront components in Sprint 1. Sprint 2 should add `data-testid` attributes to all interactive elements.
