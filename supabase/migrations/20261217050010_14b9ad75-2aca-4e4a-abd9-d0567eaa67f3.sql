ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS image_id uuid REFERENCES public.product_images(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS product_variants_image_id_idx ON public.product_variants(image_id);

-- Options whose labels all carry a number (22 washes, 450g) go back to automatic size order.
-- A saved custom order is kept for products with named options such as scents.
UPDATE public.product_variants v
SET display_order = 0
WHERE v.display_order <> 0
  AND NOT EXISTS (
    SELECT 1 FROM public.product_variants o
    WHERE o.product_id = v.product_id AND o.variant_value !~ '[0-9]'
  );