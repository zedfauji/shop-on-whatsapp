-- =============================================================================
-- Seed Data — Project Tapatío Cloud
-- Populates the database with one demo tenant for local development and testing.
-- Run: supabase db seed  (or: psql ... < supabase/seed.sql)
-- =============================================================================

-- Safety guard: only run against local / staging environments.
-- If SUPABASE_ENV is set to 'production', abort.
DO $$
BEGIN
  IF current_setting('app.supabase_env', TRUE) = 'production' THEN
    RAISE EXCEPTION 'seed.sql must NOT be run against a production database.';
  END IF;
END;
$$;

-- =============================================================================
-- Demo tenant bootstrap via provision_new_tenant()
-- Creates: 1 tenant + 1 owner user + 1 default location + 1 starter category
-- =============================================================================

DO $$
DECLARE
  v_tenant_id   UUID;
  v_location_id UUID;
  v_category_id UUID;
  v_product_id  UUID;
  v_mod_group_id UUID;
BEGIN
  -- Skip if demo tenant already exists (idempotent seed)
  IF EXISTS (SELECT 1 FROM tenants WHERE slug = 'demo') THEN
    RAISE NOTICE 'Demo tenant already exists — skipping seed.';
    RETURN;
  END IF;

  -- ----------------------------------------------------------------------------
  -- 1. Provision the demo tenant (tenant + owner user + location + category)
  -- ----------------------------------------------------------------------------
  SELECT provision_new_tenant(
    'Demo Tapatío',
    'demo',
    'demo@tapatiocloud.mx'
  ) INTO v_tenant_id;

  RAISE NOTICE 'Demo tenant created: %', v_tenant_id;

  -- Set tenant context for subsequent inserts (bypassed by SECURITY DEFINER above,
  -- but set here for RLS-aware queries that follow)
  PERFORM set_tenant_context(v_tenant_id);

  -- ----------------------------------------------------------------------------
  -- 2. Enrich the default location with WhatsApp details
  -- ----------------------------------------------------------------------------
  UPDATE locations
  SET
    address         = 'Av. Vallarta 1234, Guadalajara, Jalisco, México',
    phone           = '+523312345678',
    whatsapp_number = '+523312345678',
    settings        = jsonb_build_object(
      'opening_hours', jsonb_build_object(
        'monday',    jsonb_build_object('open', '09:00', 'close', '21:00'),
        'tuesday',   jsonb_build_object('open', '09:00', 'close', '21:00'),
        'wednesday', jsonb_build_object('open', '09:00', 'close', '21:00'),
        'thursday',  jsonb_build_object('open', '09:00', 'close', '21:00'),
        'friday',    jsonb_build_object('open', '09:00', 'close', '22:00'),
        'saturday',  jsonb_build_object('open', '10:00', 'close', '22:00'),
        'sunday',    jsonb_build_object('open', '10:00', 'close', '20:00')
      ),
      'delivery_zones',   '[]'::jsonb,
      'min_order_mxn',    150,
      'delivery_fee_mxn', 35
    )
  WHERE tenant_id = v_tenant_id
  RETURNING id INTO v_location_id;

  -- ----------------------------------------------------------------------------
  -- 3. Enrich the starter category created by provision_new_tenant()
  -- ----------------------------------------------------------------------------
  SELECT id INTO v_category_id
  FROM categories
  WHERE tenant_id = v_tenant_id AND name = 'Menú Principal';

  -- ----------------------------------------------------------------------------
  -- 4. Additional demo categories
  -- ----------------------------------------------------------------------------
  INSERT INTO categories (tenant_id, location_id, parent_id, name, description, sort_order, is_active)
  VALUES
    (v_tenant_id, v_location_id, v_category_id, 'Tacos',          'Los mejores tacos de Guadalajara',   1, TRUE),
    (v_tenant_id, v_location_id, v_category_id, 'Bebidas',        'Aguas frescas, refrescos y más',      2, TRUE),
    (v_tenant_id, v_location_id, v_category_id, 'Postres',        'Dulces tentaciones para terminar',    3, TRUE);

  -- Get the Tacos subcategory id for product assignment
  SELECT id INTO v_category_id
  FROM categories
  WHERE tenant_id = v_tenant_id AND name = 'Tacos';

  -- ----------------------------------------------------------------------------
  -- 5. Demo products (Tacos category)
  -- ----------------------------------------------------------------------------
  INSERT INTO products (id, tenant_id, category_id, name, description, base_price, original_price, sku, sort_order, is_active)
  VALUES
    (uuid_generate_v4(), v_tenant_id, v_category_id, 'Taco de Birria',
     'Taco de birria estilo Guadalajara con consomé, cilantro y cebolla',
     45.00, NULL, 'TACO-BIRRIA-001', 1, TRUE),
    (uuid_generate_v4(), v_tenant_id, v_category_id, 'Taco de Carnitas',
     'Carnitas de cerdo con salsas verde y roja, cebolla y cilantro',
     40.00, NULL, 'TACO-CARNITAS-001', 2, TRUE),
    (uuid_generate_v4(), v_tenant_id, v_category_id, 'Taco de Pastor',
     'Carne de cerdo marinada con piña, adobo y especias',
     38.00, 42.00, 'TACO-PASTOR-001', 3, TRUE)
  RETURNING id INTO v_product_id;  -- captures last inserted id (al pastor)

  -- Re-select al pastor for modifier attachment
  SELECT id INTO v_product_id
  FROM products WHERE tenant_id = v_tenant_id AND sku = 'TACO-BIRRIA-001';

  -- ----------------------------------------------------------------------------
  -- 6. Demo modifier group: Salsa (single-select, required)
  -- ----------------------------------------------------------------------------
  INSERT INTO modifier_groups (id, tenant_id, product_id, name, type, is_required, min_selections, max_selections, sort_order)
  VALUES (uuid_generate_v4(), v_tenant_id, v_product_id, 'Salsa', 'single', TRUE, 1, 1, 1)
  RETURNING id INTO v_mod_group_id;

  INSERT INTO modifier_options (tenant_id, modifier_group_id, name, price_delta, is_default, sort_order)
  VALUES
    (v_tenant_id, v_mod_group_id, 'Sin salsa',    0.00, TRUE,  1),
    (v_tenant_id, v_mod_group_id, 'Salsa verde',  0.00, FALSE, 2),
    (v_tenant_id, v_mod_group_id, 'Salsa roja',   0.00, FALSE, 3),
    (v_tenant_id, v_mod_group_id, 'Salsa habanero', 0.00, FALSE, 4);

  -- ----------------------------------------------------------------------------
  -- 7. Demo order (for testing the checkout flow)
  -- ----------------------------------------------------------------------------
  DECLARE
    v_order_id      UUID := uuid_generate_v4();
    v_order_item_id UUID := uuid_generate_v4();
    v_taco_id       UUID;
    v_opt_id        UUID;
  BEGIN
    SELECT id INTO v_taco_id FROM products WHERE sku = 'TACO-BIRRIA-001' AND tenant_id = v_tenant_id;
    SELECT id INTO v_opt_id  FROM modifier_options WHERE modifier_group_id = v_mod_group_id AND name = 'Salsa verde';

    INSERT INTO orders (
      id, tenant_id, location_id, customer_name, customer_phone, customer_email,
      delivery_address, notes, status, payment_status, payment_method,
      subtotal_mxn, delivery_fee_mxn, total_mxn
    ) VALUES (
      v_order_id, v_tenant_id, v_location_id,
      'Juan Pérez', '+523312345001', 'juan@ejemplo.mx',
      'Calle Morelos 456, Col. Centro, Guadalajara',
      'Sin cebolla por favor',
      'confirmed', 'approved', 'card',
      90.00, 35.00, 125.00
    );

    INSERT INTO order_items (id, tenant_id, order_id, product_id, product_name, quantity, unit_price_mxn, total_price_mxn)
    VALUES (v_order_item_id, v_tenant_id, v_order_id, v_taco_id, 'Taco de Birria', 2, 45.00, 90.00);

    INSERT INTO order_item_modifiers (tenant_id, order_item_id, modifier_option_id, modifier_name, option_name, price_delta_mxn)
    VALUES (v_tenant_id, v_order_item_id, v_opt_id, 'Salsa', 'Salsa verde', 0.00);
  END;

  -- ----------------------------------------------------------------------------
  -- 8. Billing usage events (for testing the view)
  -- ----------------------------------------------------------------------------
  INSERT INTO billing_usage_events (tenant_id, event_type, metadata)
  VALUES
    (v_tenant_id, 'order_processed', jsonb_build_object('note', 'seed demo order')),
    (v_tenant_id, 'whatsapp_sent',   jsonb_build_object('note', 'seed demo whatsapp notification'));

  RAISE NOTICE 'Seed complete. Demo tenant_id: %', v_tenant_id;
END;
$$;
