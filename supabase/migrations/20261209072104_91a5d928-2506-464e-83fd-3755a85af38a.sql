ALTER TABLE public.delivery_zones
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS note text;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS delivery_zone_name text;

UPDATE public.delivery_zones
SET display_order = CASE id
  WHEN '1be29fd7-17c0-4bf6-a2fc-cebf2c4411d1'::uuid THEN 0
  WHEN 'fb8a1075-0288-4d59-96d6-a7ee2a105c42'::uuid THEN 1
  WHEN '63e2dea0-9005-41d0-b6fe-141709d504aa'::uuid THEN 2
  WHEN '05aa2df7-7464-4387-871d-c23087d2f231'::uuid THEN 3
  ELSE display_order
END;

UPDATE public.delivery_zones
SET note = 'Courier pickup point'
WHERE id = '05aa2df7-7464-4387-871d-c23087d2f231'::uuid
  AND note IS NULL;

UPDATE public.orders AS o
SET delivery_zone_name = z.zone_name
FROM public.delivery_zones AS z
WHERE z.id = o.delivery_zone_id
  AND o.delivery_zone_name IS NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'delivery_zones_fee_whole_nonnegative'
      AND conrelid = 'public.delivery_zones'::regclass
  ) THEN
    ALTER TABLE public.delivery_zones
      ADD CONSTRAINT delivery_zones_fee_whole_nonnegative
      CHECK (delivery_fee >= 0 AND delivery_fee = floor(delivery_fee));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.create_checkout_order(p_full_name text, p_phone text, p_email text, p_delivery_zone_id uuid, p_delivery_address_note text, p_payment_method text, p_mpesa_mode text, p_items jsonb, p_checkout_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_zone public.delivery_zones%ROWTYPE;
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_customer_id uuid;
  v_order_id uuid;
  v_order_number text;
  v_lines jsonb := '[]'::jsonb;
  v_line jsonb;
  v_subtotal numeric(12,2) := 0;
  v_delivery_fee numeric(12,2);
  v_total numeric(12,2);
  v_qty integer;
  v_product_id uuid;
  v_variant_id uuid;
  v_unit_price numeric(12,2);
  v_variant_label text;
  v_provider text := NULL;
  v_till_number text;
  v_existing public.orders%ROWTYPE;
BEGIN
  IF p_checkout_key IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Refresh checkout and try again.');
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_checkout_key::text, 0));
  SELECT * INTO v_existing FROM public.orders
  WHERE payment_meta->>'checkout_key' = p_checkout_key::text
  LIMIT 1;
  IF FOUND THEN
    RETURN jsonb_build_object('ok', true, 'order_id', v_existing.id, 'order_number', v_existing.order_number, 'subtotal', v_existing.subtotal, 'delivery_fee', v_existing.delivery_fee, 'total', v_existing.total, 'phone', p_phone, 'till_number', NULL, 'reused', true);
  END IF;

  IF length(trim(coalesce(p_full_name, ''))) < 2 OR length(trim(coalesce(p_full_name, ''))) > 120 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter your full name.');
  END IF;
  IF length(trim(coalesce(p_phone, ''))) < 9 OR length(trim(coalesce(p_phone, ''))) > 20 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Enter a valid phone number.');
  END IF;
  IF p_payment_method NOT IN ('mpesa', 'card', 'cod') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Choose a valid payment method.');
  END IF;
  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 50 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your cart is empty or too large.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_items) AS i(product_id uuid, variant_id uuid, quantity integer)
    GROUP BY i.product_id, i.variant_id HAVING count(*) > 1
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Your cart contains a repeated item. Please refresh and try again.');
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_items) AS i(product_id uuid, variant_id uuid, quantity integer)
    WHERE i.product_id IS NULL OR i.quantity IS NULL OR i.quantity < 1 OR i.quantity > 50
  ) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'One of the cart quantities is invalid.');
  END IF;

  SELECT * INTO v_zone FROM public.delivery_zones WHERE id = p_delivery_zone_id AND is_active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'Choose an available delivery area.');
  END IF;
  IF p_payment_method = 'mpesa' AND p_mpesa_mode = 'till' THEN
    IF NOT EXISTS (SELECT 1 FROM public.site_settings WHERE key = 'mpesa_till_enabled' AND value = 'true'::jsonb) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Till payments are not available right now. Please choose another M-Pesa option.');
    END IF;
    SELECT regexp_replace(value #>> '{}', '\D', '', 'g') INTO v_till_number FROM public.site_settings WHERE key = 'mpesa_till_number';
    IF coalesce(length(v_till_number), 0) < 5 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'Till payments are not available right now. Please choose another M-Pesa option.');
    END IF;
    v_provider := 'mpesa_till';
  END IF;

  PERFORM p.id
  FROM public.products p
  JOIN (SELECT DISTINCT product_id FROM jsonb_to_recordset(p_items) AS i(product_id uuid, variant_id uuid, quantity integer)) i ON i.product_id = p.id
  ORDER BY p.id FOR UPDATE OF p;
  PERFORM v.id
  FROM public.product_variants v
  JOIN (SELECT DISTINCT variant_id FROM jsonb_to_recordset(p_items) AS i(product_id uuid, variant_id uuid, quantity integer) WHERE variant_id IS NOT NULL) i ON i.variant_id = v.id
  ORDER BY v.id FOR UPDATE OF v;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_product_id := (v_item->>'product_id')::uuid;
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    SELECT * INTO v_product FROM public.products WHERE id = v_product_id AND status = 'active' AND archived_at IS NULL;
    IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'One of the items is no longer available.'); END IF;
    v_unit_price := v_product.base_price;
    v_variant_label := NULL;
    IF v_variant_id IS NOT NULL THEN
      SELECT * INTO v_variant FROM public.product_variants WHERE id = v_variant_id AND product_id = v_product_id;
      IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'One of the selected options is unavailable.'); END IF;
      IF v_variant.stock_quantity < v_qty THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sorry, we don''t have enough of ' || v_product.name || ' (' || v_variant.variant_value || ') in stock right now. Please reduce the quantity or remove it.');
      END IF;
      IF v_variant.price_override IS NOT NULL THEN v_unit_price := v_variant.price_override; END IF;
      v_variant_label := v_variant.variant_type || ': ' || v_variant.variant_value;
    ELSE
      IF v_product.stock_quantity < v_qty THEN
        RETURN jsonb_build_object('ok', false, 'error', 'Sorry, we don''t have enough of ' || v_product.name || ' in stock right now. Please reduce the quantity or remove it.');
      END IF;
    END IF;
    v_line := jsonb_build_object('product_id', v_product.id, 'variant_id', v_variant_id, 'product_name', v_product.name, 'variant_label', v_variant_label, 'quantity', v_qty, 'unit_price', v_unit_price, 'line_total', round(v_unit_price * v_qty, 2));
    v_lines := v_lines || jsonb_build_array(v_line);
    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
  END LOOP;

  v_delivery_fee := v_zone.delivery_fee;
  v_total := v_subtotal + v_delivery_fee;
  INSERT INTO public.customers(full_name, phone, email)
  VALUES (trim(p_full_name), trim(p_phone), nullif(trim(coalesce(p_email, '')), '')) RETURNING id INTO v_customer_id;
  INSERT INTO public.orders(customer_id, status, payment_method, payment_provider, payment_status, delivery_zone_id, delivery_zone_name, delivery_address_note, subtotal, delivery_fee, total, payment_meta)
  VALUES (v_customer_id, 'pending', p_payment_method, v_provider, 'pending', v_zone.id, v_zone.zone_name, nullif(trim(coalesce(p_delivery_address_note, '')), ''), v_subtotal, v_delivery_fee, v_total, jsonb_build_object('checkout_key', p_checkout_key::text))
  RETURNING id, order_number INTO v_order_id, v_order_number;
  INSERT INTO public.order_items(order_id, product_id, variant_id, product_name, variant_label, quantity, unit_price, line_total)
  SELECT v_order_id, (line->>'product_id')::uuid, nullif(line->>'variant_id', 'null')::uuid, line->>'product_name', nullif(line->>'variant_label', 'null'), (line->>'quantity')::integer, (line->>'unit_price')::numeric, (line->>'line_total')::numeric
  FROM jsonb_array_elements(v_lines) AS line;
  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    v_product_id := (v_item->>'product_id')::uuid;
    v_variant_id := nullif(v_item->>'variant_id', '')::uuid;
    v_qty := (v_item->>'quantity')::integer;
    IF v_variant_id IS NOT NULL THEN
      UPDATE public.product_variants SET stock_quantity = stock_quantity - v_qty WHERE id = v_variant_id;
    ELSE
      UPDATE public.products SET stock_quantity = stock_quantity - v_qty WHERE id = v_product_id;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('ok', true, 'order_id', v_order_id, 'order_number', v_order_number, 'subtotal', v_subtotal, 'delivery_fee', v_delivery_fee, 'total', v_total, 'phone', p_phone, 'till_number', v_till_number, 'reused', false);
END;
$function$;