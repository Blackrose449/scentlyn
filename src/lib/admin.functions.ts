import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { optionalSizePayload, productInput } from "./product-input";

type RpcCaller = (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;

export type AdminProductRow = Database["public"]["Tables"]["products"]["Row"] & {
  category: { id: string; name: string; slug: string } | null;
  images: { id: string; url: string; display_order: number }[];
  variants: Database["public"]["Tables"]["product_variants"]["Row"][];
};
export type AdminOrderRow = Database["public"]["Tables"]["orders"]["Row"] & {
  customer: { id: string; full_name: string; phone: string; email: string | null } | null;
  zone: { zone_name: string; delivery_fee: number } | null;
  items: Database["public"]["Tables"]["order_items"]["Row"][];
};

export const ORDER_STATUSES = ["pending", "paid", "packing", "delivered", "cancelled"] as const;
export const LOW_STOCK_THRESHOLD = 8;

/** Cash-on-delivery orders that are still live and whose money has not been collected yet. */
export const isCashDue = (order: { payment_method: string; payment_status: string; status: string }) =>
  order.payment_method === "cod" && order.payment_status !== "paid" && order.status !== "cancelled";

const productSelect =
  "*,category:categories(id,name,slug),images:product_images(id,url,display_order),variants:product_variants(*)";
const orderSelect =
  "*,customer:customers(id,full_name,phone,email),zone:delivery_zones(zone_name,delivery_fee),items:order_items(*)";

async function assertAdmin(context: { supabase: unknown; userId: string }) {
  const rpc = (context.supabase as { rpc: RpcCaller }).rpc.bind(context.supabase) as RpcCaller;
  const { data, error } = await rpc("is_admin", { _user_id: context.userId });
  if (error || data !== true) throw new Error("Forbidden: admin access required");
}

/* ---------------------------------- access --------------------------------- */

export const getAdminAccess = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const rpc = (context.supabase as unknown as { rpc: RpcCaller }).rpc.bind(context.supabase) as RpcCaller;
    const [isAdminResult, existsResult] = await Promise.all([
      rpc("is_admin", { _user_id: context.userId }),
      rpc("admin_exists"),
    ]);
    return {
      userId: context.userId,
      email: (context.claims as { email?: string }).email ?? null,
      isAdmin: isAdminResult.data === true,
      adminExists: existsResult.data === true,
    };
  });

export const claimFirstAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // Admin already set up: self-promotion is permanently closed. New admins are added by staff only.
    if (context) throw new Error("Admin setup is closed. Ask an existing admin for access.");
    return { isAdmin: false };
  });

/* --------------------------------- overview -------------------------------- */

export const getOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const since = new Date();
    since.setHours(0, 0, 0, 0);

    const [ordersResult, productsResult] = await Promise.all([
      context.supabase.from("orders").select(orderSelect).order("created_at", { ascending: false }).limit(200),
      context.supabase.from("products").select(productSelect).is("archived_at", null),
    ]);
    if (ordersResult.error) throw ordersResult.error;
    if (productsResult.error) throw productsResult.error;

    const orders = (ordersResult.data ?? []) as unknown as AdminOrderRow[];
    const products = (productsResult.data ?? []) as unknown as AdminProductRow[];

    const todays = orders.filter((order) => new Date(order.created_at) >= since);
    const lowStock: { id: string; name: string; label: string; quantity: number }[] = [];
    for (const product of products) {
      if (product.variants.length) {
        for (const variant of product.variants) {
          if (variant.stock_quantity <= LOW_STOCK_THRESHOLD)
            lowStock.push({
              id: variant.id,
              name: product.name,
              label: `${variant.variant_type}: ${variant.variant_value}`,
              quantity: variant.stock_quantity,
            });
        }
      } else if (product.stock_quantity <= LOW_STOCK_THRESHOLD) {
        lowStock.push({ id: product.id, name: product.name, label: "No variants", quantity: product.stock_quantity });
      }
    }
    lowStock.sort((a, b) => a.quantity - b.quantity);

    return {
      ordersToday: todays.length,
      revenueToday: todays
        .filter((order) => order.payment_status === "paid")
        .reduce((sum, order) => sum + Number(order.total), 0),
      cashToCollect: orders.filter(isCashDue).reduce((sum, order) => sum + Number(order.total), 0),
      cashOrdersCount: orders.filter(isCashDue).length,
      pendingFulfilment: orders.filter((order) => order.status === "paid" || order.status === "packing").length,
      lowStockCount: lowStock.length,
      recentOrders: orders.slice(0, 8),
      lowStock: lowStock.slice(0, 10),
    };
  });

/* ---------------------------------- orders --------------------------------- */

export const listOrders = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z.object({ status: z.string().max(20).optional(), search: z.string().max(80).optional() }).parse(data ?? {}),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    let query = context.supabase.from("orders").select(orderSelect).order("created_at", { ascending: false }).limit(300);
    const cashDue = data.status === "cash-due";
    if (data.status && data.status !== "all" && !cashDue) query = query.eq("status", data.status);
    const { data: rows, error } = await query;
    if (error) throw error;
    let orders = (rows ?? []) as unknown as AdminOrderRow[];
    if (cashDue) orders = orders.filter(isCashDue);
    const term = data.search?.trim().toLowerCase();
    if (term) {
      orders = orders.filter(
        (order) =>
          order.order_number.toLowerCase().includes(term) ||
          (order.customer?.full_name ?? "").toLowerCase().includes(term) ||
          (order.customer?.phone ?? "").toLowerCase().includes(term),
      );
    }
    return orders;
  });

export const getOrderDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ orderId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { data: order, error } = await context.supabase
      .from("orders")
      .select(orderSelect)
      .eq("id", data.orderId)
      .maybeSingle();
    if (error) throw error;
    return (order as unknown as AdminOrderRow | null) ?? null;
  });

export const updateOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        orderId: z.string().uuid(),
        status: z.enum(ORDER_STATUSES).optional(),
        payment_status: z.enum(["pending", "paid", "failed"]).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const patch: Database["public"]["Tables"]["orders"]["Update"] = {};
    if (data.status) patch.status = data.status;
    if (data.payment_status) patch.payment_status = data.payment_status;
    const { data: order, error } = await context.supabase
      .from("orders")
      .update(patch)
      .eq("id", data.orderId)
      .select(orderSelect)
      .maybeSingle();
    if (error) throw error;
    return (order as unknown as AdminOrderRow | null) ?? null;
  });

/**
 * Cash on delivery: the rider hands over the money, the admin confirms it once.
 * Marks the order paid + delivered and keeps an audit trail in payment_meta
 * (amount received, who collected it, when) — no schema change needed.
 */
export const confirmCashPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        orderId: z.string().uuid(),
        amountReceived: z.number().min(0).max(10_000_000),
        collectedBy: z.string().trim().max(60).optional(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { data: existing, error: readError } = await context.supabase
      .from("orders")
      .select("id,total,payment_method,payment_status,status,payment_meta")
      .eq("id", data.orderId)
      .maybeSingle();
    if (readError) throw readError;
    if (!existing) throw new Error("Order not found");
    if (existing.payment_method !== "cod") throw new Error("This order is not cash on delivery");
    if (existing.status === "cancelled") throw new Error("This order was cancelled");
    if (existing.payment_status === "paid") throw new Error("Cash was already confirmed for this order");

    const meta = (existing.payment_meta && typeof existing.payment_meta === "object" && !Array.isArray(existing.payment_meta)
      ? existing.payment_meta
      : {}) as Record<string, Json>;
    const expected = Number(existing.total);
    const cash: Record<string, Json> = {
      received: data.amountReceived,
      expected,
      difference: Math.round((data.amountReceived - expected) * 100) / 100,
      collected_by: data.collectedBy || null,
      collected_at: new Date().toISOString(),
      confirmed_by: context.userId,
    };
    const { data: order, error } = await context.supabase
      .from("orders")
      .update({ payment_status: "paid", status: "delivered", payment_meta: { ...meta, cash } })
      .eq("id", data.orderId)
      .select(orderSelect)
      .maybeSingle();
    if (error) throw error;
    return (order as unknown as AdminOrderRow | null) ?? null;
  });

/* --------------------------------- products -------------------------------- */

export const listProducts = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [productsResult, categoriesResult] = await Promise.all([
      context.supabase.from("products").select(productSelect).order("created_at", { ascending: false }),
      context.supabase.from("categories").select("*").order("display_order"),
    ]);
    if (productsResult.error) throw productsResult.error;
    if (categoriesResult.error) throw categoriesResult.error;
    return {
      products: (productsResult.data ?? []) as unknown as AdminProductRow[],
      categories: categoriesResult.data ?? [],
    };
  });

export const getProductForm = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ productId: z.string().uuid().nullable() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const categoriesResult = await context.supabase.from("categories").select("*").order("display_order");
    if (categoriesResult.error) throw categoriesResult.error;
    let product: AdminProductRow | null = null;
    if (data.productId) {
      const { data: row, error } = await context.supabase
        .from("products")
        .select(productSelect)
        .eq("id", data.productId)
        .maybeSingle();
      if (error) throw error;
      product = (row as unknown as AdminProductRow | null) ?? null;
    }
    return { product, categories: categoriesResult.data ?? [] };
  });

export const saveProduct = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => productInput.parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const db = context.supabase;
    const payload = {
      name: data.name,
      brand: data.brand,
      // Main category plus optional extra placements — the main category is never stored in the extras.
      category_id: data.category_id,
      extra_category_ids: data.extra_category_ids.filter((id) => id !== data.category_id),
      subcategory: data.subcategory,
      description: data.description,
      ...optionalSizePayload(data),
      base_price: data.base_price,
      stock_quantity: data.stock_quantity,
      is_featured: data.is_featured,
      is_best_seller: data.is_best_seller,
      status: data.status,
    };

    let productId = data.id;
    if (productId) {
      const { error } = await db.from("products").update(payload).eq("id", productId);
      if (error) throw error;
    } else {
      const { data: created, error } = await db.from("products").insert(payload).select("id").single();
      if (error) throw error;
      productId = created.id;
    }

    // variants: replace the set
    const keptVariantIds = data.variants.map((v) => v.id).filter((id): id is string => Boolean(id));
    const existingVariants = await db.from("product_variants").select("id").eq("product_id", productId);
    if (existingVariants.error) throw existingVariants.error;
    const removedVariants = (existingVariants.data ?? []).map((v) => v.id).filter((id) => !keptVariantIds.includes(id));
    if (removedVariants.length) {
      const { error } = await db.from("product_variants").delete().in("id", removedVariants);
      if (error) throw error;
    }
    const savedVariantIds: string[] = [];
    for (const [index, variant] of data.variants.entries()) {
      const row = {
        product_id: productId,
        variant_type: variant.variant_type,
        variant_value: variant.variant_value,
        price_override: variant.price_override,
        stock_quantity: variant.stock_quantity,
        sku: variant.sku,
        // 0 for every option means "automatic: smallest to largest"; otherwise the order the owner set in admin.
        display_order: variant.display_order ?? index,
      };
      if (variant.id) {
        const { error } = await db.from("product_variants").update(row).eq("id", variant.id);
        if (error) throw error;
        savedVariantIds.push(variant.id);
      } else {
        const { data: created, error } = await db.from("product_variants").insert(row).select("id").single();
        if (error) throw error;
        savedVariantIds.push(created.id);
      }
    }

    // images: replace the set, display_order follows array order
    const keptImageIds = data.images.map((image) => image.id).filter((id): id is string => Boolean(id));
    const existingImages = await db.from("product_images").select("id").eq("product_id", productId);
    if (existingImages.error) throw existingImages.error;
    const removedImages = (existingImages.data ?? []).map((i) => i.id).filter((id) => !keptImageIds.includes(id));
    if (removedImages.length) {
      const { error } = await db.from("product_images").delete().in("id", removedImages);
      if (error) throw error;
    }
    for (const [index, image] of data.images.entries()) {
      if (image.id) {
        const { error } = await db.from("product_images").update({ display_order: index }).eq("id", image.id);
        if (error) throw error;
      } else {
        const { error } = await db
          .from("product_images")
          .insert({ product_id: productId, url: image.url, display_order: index });
        if (error) throw error;
      }
    }

    // Each option's chosen photo, linked once the photos above have their saved ids.
    if (data.variants.some((variant) => variant.image_url !== undefined)) {
      const saved = await db.from("product_images").select("id,url").eq("product_id", productId);
      if (saved.error) throw saved.error;
      for (const [index, variant] of data.variants.entries()) {
        const variantId = savedVariantIds[index];
        if (variant.image_url === undefined || !variantId) continue;
        const imageId = variant.image_url ? (saved.data ?? []).find((image) => image.url === variant.image_url)?.id ?? null : null;
        const { error } = await db.from("product_variants").update({ image_id: imageId }).eq("id", variantId);
        if (error) throw error;
      }
    }

    return { productId };
  });

export const setProductArchived = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ productId: z.string().uuid(), archived: z.boolean() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { error } = await context.supabase
      .from("products")
      .update({
        archived_at: data.archived ? new Date().toISOString() : null,
        ...(data.archived ? { status: "draft" as const } : {}),
      })
      .eq("id", data.productId);
    if (error) throw error;
    return { ok: true };
  });

/* -------------------------------- customers -------------------------------- */

export const listCustomers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [customersResult, ordersResult] = await Promise.all([
      context.supabase.from("customers").select("*").order("created_at", { ascending: false }).limit(500),
      context.supabase.from("orders").select("id,customer_id,total,payment_status,created_at").limit(1000),
    ]);
    if (customersResult.error) throw customersResult.error;
    if (ordersResult.error) throw ordersResult.error;
    const orders = ordersResult.data ?? [];
    return (customersResult.data ?? []).map((customer) => {
      const own = orders.filter((order) => order.customer_id === customer.id);
      return {
        ...customer,
        orderCount: own.length,
        lifetimeSpend: own
          .filter((order) => order.payment_status === "paid")
          .reduce((sum, order) => sum + Number(order.total), 0),
        lastOrderAt: own.map((order) => order.created_at).sort().at(-1) ?? null,
      };
    });
  });

export const getCustomerDetail = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ customerId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const [customerResult, ordersResult] = await Promise.all([
      context.supabase.from("customers").select("*").eq("id", data.customerId).maybeSingle(),
      context.supabase
        .from("orders")
        .select(orderSelect)
        .eq("customer_id", data.customerId)
        .order("created_at", { ascending: false }),
    ]);
    if (customerResult.error) throw customerResult.error;
    if (ordersResult.error) throw ordersResult.error;
    if (!customerResult.data) return null;
    return { customer: customerResult.data, orders: (ordersResult.data ?? []) as unknown as AdminOrderRow[] };
  });

/* --------------------------------- settings -------------------------------- */

export const getAdminSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [settingsResult, categoriesResult, productsResult] = await Promise.all([
      context.supabase.from("site_settings").select("key,value"),
      context.supabase.from("categories").select("*").order("display_order"),
      context.supabase.from("products").select("id,name,brand,status").is("archived_at", null).order("name"),
    ]);
    if (settingsResult.error) throw settingsResult.error;
    if (categoriesResult.error) throw categoriesResult.error;
    if (productsResult.error) throw productsResult.error;
    const settings: Record<string, Json> = {};
    for (const row of settingsResult.data ?? []) settings[row.key] = row.value;
    return {
      settings,
      categories: categoriesResult.data ?? [],
      products: productsResult.data ?? [],
    };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        entries: z.array(z.object({ key: z.string().min(1).max(60), value: z.unknown() })).min(1).max(40),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    for (const entry of data.entries) {
      const { error } = await context.supabase
        .from("site_settings")
        .upsert({ key: entry.key, value: entry.value as NonNullable<Json> }, { onConflict: "key" });
      if (error) throw error;
    }
    return { ok: true };
  });

export const saveCategories = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        categories: z
          .array(
            z.object({
              id: z.string().uuid(),
              name: z.string().min(2).max(60),
              display_order: z.number().int().min(0).max(99),
              icon_url: z.string().max(2000).nullable(),
            }),
          )
          .min(1)
          .max(20),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    for (const category of data.categories) {
      const { error } = await context.supabase
        .from("categories")
        .update({ name: category.name, display_order: category.display_order, icon_url: category.icon_url })
        .eq("id", category.id);
      if (error) throw error;
    }
    return { ok: true };
  });

export const getAdminDeliveryZones = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const { data, error } = await context.supabase
      .from("delivery_zones")
      .select("id,zone_name,delivery_fee,is_active,display_order,note")
      .order("display_order")
      .order("created_at");
    if (error) throw error;
    return data ?? [];
  });

export const saveDeliveryZone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable(),
        zone_name: z.string().trim().min(1).max(80),
        delivery_fee: z.number().int().min(0).max(100_000),
        is_active: z.boolean(),
        display_order: z.number().int().min(0).max(999),
        note: z.string().trim().max(160).nullable(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const row = {
      zone_name: data.zone_name,
      delivery_fee: data.delivery_fee,
      is_active: data.is_active,
      display_order: data.display_order,
      note: data.note || null,
    };
    if (data.id) {
      const { error } = await context.supabase.from("delivery_zones").update(row).eq("id", data.id);
      if (error) throw error;
      return { zoneId: data.id };
    }
    const { data: created, error } = await context.supabase.from("delivery_zones").insert(row).select("id").single();
    if (error) throw error;
    return { zoneId: created.id };
  });

export const deleteDeliveryZone = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ zoneId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { data: orders, error: readError } = await context.supabase
      .from("orders")
      .select("id")
      .eq("delivery_zone_id", data.zoneId)
      .limit(1);
    if (readError) throw readError;
    if (orders?.length) throw new Error("This area has past orders. Turn it off instead of deleting it.");
    const { error } = await context.supabase.from("delivery_zones").delete().eq("id", data.zoneId);
    if (error) throw error;
    return { ok: true };
  });

/* -------------------------------- categories ------------------------------- */

export type AdminCategoryRow = Database["public"]["Tables"]["categories"]["Row"];
export type AdminProductTypeRow = Database["public"]["Tables"]["product_types"]["Row"];

export const getAdminCategories = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const [categoriesResult, typesResult, productsResult] = await Promise.all([
      context.supabase.from("categories").select("*").order("display_order"),
      context.supabase.from("product_types").select("*").order("display_order"),
      context.supabase.from("products").select("id,category_id,extra_category_ids").is("archived_at", null),
    ]);
    if (categoriesResult.error) throw categoriesResult.error;
    if (typesResult.error) throw typesResult.error;
    if (productsResult.error) throw productsResult.error;
    // A product counts towards a category when it is the main category or one of the extras.
    const counts: Record<string, number> = {};
    for (const product of productsResult.data ?? []) {
      const ids = new Set<string>([product.category_id, ...(product.extra_category_ids ?? [])].filter((id): id is string => Boolean(id)));
      for (const id of ids) counts[id] = (counts[id] ?? 0) + 1;
    }
    return {
      categories: (categoriesResult.data ?? []) as unknown as AdminCategoryRow[],
      types: (typesResult.data ?? []) as unknown as AdminProductTypeRow[],
      counts,
    };
  });

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const saveCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        id: z.string().uuid().nullable(),
        name: z.string().min(2).max(60),
        slug: z.string().min(2).max(60),
        display_order: z.number().int().min(0).max(99),
        icon_url: z.string().max(2000).nullable(),
        is_active: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    if (!SLUG_RE.test(data.slug)) throw new Error("The link can only contain lowercase letters, numbers and dashes.");
    const row = {
      name: data.name,
      slug: data.slug,
      display_order: data.display_order,
      icon_url: data.icon_url,
      is_active: data.is_active,
    };
    if (data.id) {
      const { data: clash } = await context.supabase.from("categories").select("id").eq("slug", data.slug).neq("id", data.id).maybeSingle();
      if (clash) throw new Error("Another category already uses this link.");
      const { error } = await context.supabase.from("categories").update(row).eq("id", data.id);
      if (error) throw error;
      return { categoryId: data.id };
    }
    const { data: existing } = await context.supabase.from("categories").select("id").eq("slug", data.slug).maybeSingle();
    if (existing) throw new Error("Another category already uses this link.");
    const { data: created, error } = await context.supabase.from("categories").insert(row).select("id").single();
    if (error) throw error;
    return { categoryId: created.id };
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => z.object({ categoryId: z.string().uuid() }).parse(data))
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    const { data: products, error } = await context.supabase.from("products").select("id,category_id,extra_category_ids").is("archived_at", null);
    if (error) throw error;
    const used = (products ?? []).filter(
      (p) => p.category_id === data.categoryId || (p.extra_category_ids ?? []).includes(data.categoryId),
    );
    if (used.length) throw new Error(`This category is used by ${used.length} product${used.length === 1 ? "" : "s"}. Move or remove them first.`);
    const { error: deleteError } = await context.supabase.from("categories").delete().eq("id", data.categoryId);
    if (deleteError) throw deleteError;
    return { ok: true };
  });

export const saveProductTypes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) =>
    z
      .object({
        categoryId: z.string().uuid(),
        types: z
          .array(z.object({ name: z.string().min(1).max(80), display_order: z.number().int().min(0).max(99) }))
          .max(30),
      })
      .parse(data),
  )
  .handler(async ({ context, data }) => {
    await assertAdmin(context);
    // Product types are only referenced by name, so replacing the set is safe.
    const { error: clearError } = await context.supabase.from("product_types").delete().eq("category_id", data.categoryId);
    if (clearError) throw clearError;
    const rows = data.types
      .map((t) => t.name.trim())
      .filter(Boolean)
      .map((name, index) => ({ category_id: data.categoryId, name, display_order: index }));
    if (rows.length) {
      const { error } = await context.supabase.from("product_types").insert(rows);
      if (error) throw error;
    }
    return { ok: true };
  });
