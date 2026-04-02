# Multi-Tenancy Architecture
*Project Tapatío Cloud*

---

## Model: Shared Database, Shared Schema

All tenants share one Postgres database and one schema (`public`). Isolation is enforced at the database layer via **Row Level Security (RLS)** — not at the application layer.

This model was chosen over alternatives for the following reasons:

| Model | Pros | Cons | Decision |
|-------|------|------|----------|
| Shared DB, Shared Schema | Lowest ops overhead, easiest migrations, cost-efficient | Requires strict RLS discipline | ✅ **Chosen** |
| Shared DB, Per-tenant Schema | Schema-level isolation | Complex migrations, schema sprawl | ❌ |
| Per-tenant Database | Strongest isolation | 10× infrastructure cost, complex routing | ❌ |

---

## Tenant Identifier Propagation

Every HTTP request that touches tenant data follows this lifecycle:

```
HTTP Request
    │
    ▼
Supabase Auth (verify JWT)
    │
    ├── Extract: auth.uid(), app_metadata.tenant_id
    │                              app_metadata.role
    │                              app_metadata.location_ids
    ▼
Edge Function: withTenantContext() middleware
    │
    ├── Call: SET LOCAL app.current_tenant = '{tenant_uuid}'
    │         (transaction-scoped — expires when transaction ends)
    ▼
Postgres Query
    │
    ├── RLS policy evaluates: tenant_id = current_setting('app.current_tenant')::uuid
    │
    └── Returns only rows matching current tenant
```

### JWT Custom Claims

Supabase Auth is configured with a custom Auth Hook (`auth.users` → `public.users` lookup) that injects the following into `app_metadata`:

```json
{
  "tenant_id": "uuid",
  "role": "owner | manager | staff",
  "location_ids": ["uuid", "uuid"]
}
```

These claims are signed by Supabase and cannot be tampered with by the client.

---

## Tenant Isolation Guarantees

### What IS guaranteed
- Every SQL query issued by an authenticated user is filtered to their `tenant_id` automatically
- INSERT with a foreign `tenant_id` is rejected by RLS policy
- UPDATE/DELETE targeting another tenant's rows silently affects 0 rows
- Even direct Supabase REST API calls (bypassing Edge Functions) are RLS-protected

### What is NOT automatically prevented
- A rogue **service role key** holder can bypass RLS (`BYPASSRLS` privilege)
- Mitigation: service role key only used server-side (Edge Functions, CI/CD); never exposed to clients

---

## Tenant Provisioning

New tenants are created via the `provision_new_tenant(p_name, p_slug, p_owner_email)` Postgres function, which runs as a single atomic transaction. See [`database_schema.md`](./database_schema.md) for full specification.

### Post-provisioning: Auth Wiring
After `provision_new_tenant()` returns the new `tenant_id`:
1. Create Supabase Auth user via `supabase.auth.admin.createUser()`
2. Set `app_metadata.tenant_id = tenant_id` and `app_metadata.role = 'owner'`
3. Link `users.auth_user_id = auth_user.id`

---

## Multi-Location Under One Tenant

```
Tenant (e.g., "Tacos El Compa")
├── Location A: "Sucursal Centro"    (wasender_session_id: A, phone: +5215512340001)
├── Location B: "Sucursal Norte"     (wasender_session_id: B, phone: +5215512340002)
└── Location C: "Sucursal Sur"       (wasender_session_id: C, phone: +5215512340003)
```

- Each location has its own WhatsApp number and Wasender session
- Categories and products can be scoped to a specific location (`location_id`) or shared across all (`location_id IS NULL`)
- Orders are always assigned to exactly one location
- Admin users with `role='manager'` can be restricted to specific `location_ids` via JWT claim

---

## Data Architecture Diagram

```
┌─────────────────────────────────────────────────────────────┐
│                    Supabase Project                         │
│                                                             │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐        │
│  │  Tenant A   │  │  Tenant B   │  │  Tenant C   │        │
│  │  (Tacos)    │  │  (Burgers)  │  │  (Pizza)    │        │
│  │             │  │             │  │             │        │
│  │ orders ─────┼──┼─────────────┼──┼─ BLOCKED    │        │
│  │ products    │  │ orders      │  │ products    │        │
│  │ categories  │  │ products    │  │ categories  │        │
│  └─────────────┘  └─────────────┘  └─────────────┘        │
│                                                             │
│  RLS enforces: tenant_id = app.current_tenant (per-request)│
└─────────────────────────────────────────────────────────────┘
```

---

## Plan Tier Enforcement

Future billing enforcement (post-MVP) will compare `tenants.plan_tier` against usage in `tenant_monthly_usage` view:

| Tier | Orders/month | WhatsApp msgs | Locations |
|------|-------------|--------------|-----------|
| starter | 500 | 1,000 | 1 |
| growth | 2,000 | 5,000 | 3 |
| professional | Unlimited | 20,000 | 10 |
| enterprise | Unlimited | Unlimited | Unlimited |

Enforcement is planned as a Supabase Edge Function cron job that flags over-limit tenants and triggers in-app notifications.
