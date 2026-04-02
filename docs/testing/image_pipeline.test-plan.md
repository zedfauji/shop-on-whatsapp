# Image Pipeline — Test Plan
**Ticket:** ALPHA-02-003
**Date:** 2026-03-26
**Owner:** Backend/DevOps (Agent ALPHA)

---

## Scope

End-to-end validation of the image storage pipeline:

1. `supabase/migrations/003_storage_buckets.sql` — bucket creation and RLS policies
2. `src/supabase/functions/compress-image/index.ts` — Edge Function upload handler
3. `src/hooks/useMenuBuilder.ts → uploadProductImage()` — client-side orchestration

---

## Test Cases

### TC-01 — Valid image upload returns CDN URL

| Field | Value |
|---|---|
| **Priority** | P0 |
| **Preconditions** | `product-images` bucket exists; tenant UUID available |
| **Input** | JPEG file ≤ 5 MB, `tenant_id=<uuid>` query param, valid Bearer token |
| **Expected HTTP status** | `200 OK` |
| **Expected response body** | `{ "url": "https://<project>.supabase.co/storage/v1/object/public/product-images/<tenant_id>/<uuid>.jpg", "size_bytes": <n>, "note": "compression_pending" }` |
| **Storage assertion** | File exists at `product-images/<tenant_id>/<uuid>.jpg` |
| **Pass criteria** | Response URL is publicly reachable (HTTP 200 on GET) |

---

### TC-02 — File larger than 5 MB is rejected with 413

| Field | Value |
|---|---|
| **Priority** | P0 |
| **Input** | JPEG file of 5,242,881 bytes (1 byte over the limit) |
| **Expected HTTP status** | `413 Payload Too Large` |
| **Expected response body** | Plain text: `Archivo demasiado grande` |
| **Storage assertion** | No new object created in bucket |
| **Pass criteria** | `uploadProductImage()` throws `"El archivo es demasiado grande (máximo 5 MB)"` |

---

### TC-03 — Non-image MIME type is rejected with 415

| Field | Value |
|---|---|
| **Priority** | P0 |
| **Input** | PDF file (`application/pdf`) renamed to `.jpg` |
| **Expected HTTP status** | `415 Unsupported Media Type` |
| **Expected response body** | `{ "error": "Tipo de archivo no permitido: application/pdf. Se aceptan: image/jpeg, image/png, image/webp, image/gif" }` |
| **Storage assertion** | No new object created in bucket |
| **Pass criteria** | `uploadProductImage()` throws `"Tipo de archivo no permitido..."` |

---

### TC-04 — CDN URL stored in `products.image_url`

| Field | Value |
|---|---|
| **Priority** | P0 |
| **Preconditions** | TC-01 passed; product creation form ready |
| **Steps** | Upload valid image via `useCreateProduct` mutation with `data.image` set |
| **Expected DB state** | `products` row has `image_url` matching the CDN URL returned from TC-01 |
| **Pass criteria** | `SELECT image_url FROM products WHERE id = '<new-product-id>'` returns a non-null URL starting with the Supabase storage domain |

---

### TC-05 — Missing `tenant_id` query param returns 400

| Field | Value |
|---|---|
| **Priority** | P1 |
| **Input** | Valid JPEG, no `tenant_id` in query string |
| **Expected HTTP status** | `400 Bad Request` |
| **Expected response body** | `{ "error": "Parámetro tenant_id requerido" }` |

---

### TC-06 — Missing Authorization header returns 401

| Field | Value |
|---|---|
| **Priority** | P1 |
| **Input** | Valid JPEG, valid `tenant_id`, no `Authorization` header |
| **Expected HTTP status** | `401 Unauthorized` |
| **Expected response body** | `{ "error": "No autorizado" }` |

---

### TC-07 — Non-multipart content type returns 415

| Field | Value |
|---|---|
| **Priority** | P1 |
| **Input** | POST with `Content-Type: application/json` body |
| **Expected HTTP status** | `415 Unsupported Media Type` |
| **Expected response body** | `{ "error": "Se requiere multipart/form-data" }` |

---

### TC-08 — PNG and WebP formats accepted

| Field | Value |
|---|---|
| **Priority** | P1 |
| **Input** | PNG file (run once), WebP file (run once), each ≤ 5 MB |
| **Expected HTTP status** | `200 OK` for both |
| **Expected response** | `url` ends with `.png` / `.webp` respectively |

---

### TC-09 — Cross-tenant isolation: path prefix enforced

| Field | Value |
|---|---|
| **Priority** | P0 (security) |
| **Steps** | Upload image with `tenant_id=tenant-A`. Attempt to read the object using an authenticated session for `tenant-B`. |
| **Expected** | RLS policy `"Tenants upload own images"` allows `tenant-A` session to upload; object path is `product-images/<tenant-A-uuid>/…` |
| **Pass criteria** | A malicious upload to `product-images/<tenant-B-uuid>/` from `tenant-A`'s session is rejected by the `WITH CHECK` policy |

---

## Manual Test Procedure

### Prerequisites

- Supabase CLI installed (`supabase --version`)
- Project linked: `supabase link --project-ref <ref>`
- Migration `003_storage_buckets.sql` applied: `supabase db push`
- Edge Function deployed: `supabase functions deploy compress-image`
- Environment variables set in Supabase Dashboard (or `.env.local`):
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `SUPABASE_ANON_KEY`

---

### Step-by-step: TC-01 (happy path)

```bash
# 1. Obtain a valid ANON or SERVICE_ROLE token
export ANON_KEY="<your-anon-key>"
export SUPABASE_URL="https://<project>.supabase.co"
export TENANT_ID="<valid-tenant-uuid>"

# 2. Prepare a test image (must be ≤ 5 MB)
cp ~/Downloads/test-product.jpg /tmp/test-product.jpg

# 3. POST to the edge function
curl -X POST \
  "${SUPABASE_URL}/functions/v1/compress-image?tenant_id=${TENANT_ID}" \
  -H "Authorization: Bearer ${ANON_KEY}" \
  -F "file=@/tmp/test-product.jpg;type=image/jpeg"

# Expected output:
# {"url":"https://<project>.supabase.co/storage/v1/object/public/product-images/<tenant_id>/<uuid>.jpg","size_bytes":<n>,"note":"compression_pending"}

# 4. Verify the URL is publicly reachable
curl -I "<url-from-step-3>"
# Expected: HTTP/2 200
```

---

### Step-by-step: TC-02 (file too large)

```bash
# Create a 5.1 MB dummy file
dd if=/dev/urandom bs=1024 count=5120 > /tmp/bigfile.jpg

curl -X POST \
  "${SUPABASE_URL}/functions/v1/compress-image?tenant_id=${TENANT_ID}" \
  -H "Authorization: Bearer ${ANON_KEY}" \
  -F "file=@/tmp/bigfile.jpg;type=image/jpeg"

# Expected: HTTP 413, body: "Archivo demasiado grande"
```

---

### Step-by-step: TC-03 (non-image rejected)

```bash
curl -X POST \
  "${SUPABASE_URL}/functions/v1/compress-image?tenant_id=${TENANT_ID}" \
  -H "Authorization: Bearer ${ANON_KEY}" \
  -F "file=@/tmp/document.pdf;type=application/pdf"

# Expected: HTTP 415, body contains "Tipo de archivo no permitido"
```

---

### Step-by-step: TC-04 (CDN URL in products table)

1. Open the admin UI product creation form.
2. Fill in product name, price, and upload a valid JPEG image.
3. Submit the form.
4. Query the database:

```sql
SELECT id, name, image_url
FROM products
ORDER BY created_at DESC
LIMIT 1;
```

5. Confirm `image_url` is not null and matches the Supabase CDN domain.

---

## Acceptance Criteria Checklist

- [ ] TC-01 passes — valid upload returns CDN URL
- [ ] TC-02 passes — 5 MB+ file rejected with 413
- [ ] TC-03 passes — non-image rejected with 415
- [ ] TC-04 passes — CDN URL stored in `products.image_url`
- [ ] TC-05 passes — missing `tenant_id` returns 400
- [ ] TC-06 passes — missing auth returns 401
- [ ] TC-07 passes — wrong content type returns 415
- [ ] TC-08 passes — PNG and WebP accepted
- [ ] TC-09 passes — cross-tenant path isolation enforced by RLS
