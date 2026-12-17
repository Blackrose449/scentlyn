import { LabeledField } from "@/components/ui/labeled-field";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowLeft, ArrowUp, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { AdminCard, PageHeading } from "@/components/admin/admin-shell";
import { ImageUploader, type UploadedImage } from "@/components/admin/image-uploader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { LabeledSwitch } from "@/components/ui/labeled-switch";
import { Textarea } from "@/components/ui/textarea";
import { getProductForm, saveProduct } from "@/lib/admin.functions";
import { sizeNumber } from "@/lib/product-options";

export const Route = createFileRoute("/admin/products/$productId")({ head: () => ({ meta: [{ title: "Product editor — Scentlyn admin" }, { name: "description", content: "Edit Scentlyn products, variants and photos." }, { property: "og:title", content: "Product editor — Scentlyn admin" }, { property: "og:description", content: "Edit Scentlyn products, variants and photos." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }, { name: "robots", content: "noindex" }] }), component: ProductFormPage });

type VariantRow = { key: string; id: string | null; value: string; price: string; stock: string; sku: string; imageUrl: string | null };
const emptyRow = (): VariantRow => ({ key: uid(), id: null, value: "", price: "", stock: "0", sku: "", imageUrl: null });
type Group = { key: string; type: string; rows: VariantRow[] };

const selectClass = "h-10 w-full rounded-md border border-input bg-background px-3 text-sm";
const uid = () => crypto.randomUUID();

function ProductFormPage() {
  const { productId } = Route.useParams();
  const isNew = productId === "new";
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const formFn = useServerFn(getProductForm);
  const saveFn = useServerFn(saveProduct);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "product-form", productId],
    queryFn: () => formFn({ data: { productId: isNew ? null : productId } }),
  });

  const [name, setName] = useState("");
  const [brand, setBrand] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [extraIds, setExtraIds] = useState<string[]>([]);
  const [subcategory, setSubcategory] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("0");
  const [stock, setStock] = useState("0");
  const [sizeLabel, setSizeLabel] = useState("");
  const [badge, setBadge] = useState<"none" | "best_seller">("none");
  const [featured, setFeatured] = useState(false);
  const [status, setStatus] = useState<"active" | "draft">("draft");
  const [images, setImages] = useState<UploadedImage[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  // false = shoppers see options smallest to largest; true = the order of the rows below.
  const [customOrder, setCustomOrder] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const p = data?.product;
    if (!p) return;
    setName(p.name);
    setBrand(p.brand ?? "");
    setCategoryId(p.category_id ?? "");
    setExtraIds((p.extra_category_ids ?? []).filter((id): id is string => Boolean(id)));
    setSubcategory(p.subcategory ?? "");
    setDescription(p.description ?? "");
    setPrice(String(p.base_price));
    setStock(String(p.stock_quantity));
    setSizeLabel(p.size_label ?? "");
    setBadge(p.is_best_seller ? "best_seller" : "none");
    setFeatured(p.is_featured);
    setStatus(p.status === "active" ? "active" : "draft");
    setImages([...p.images].sort((a, b) => a.display_order - b.display_order).map((i) => ({ id: i.id, url: i.url })));
    const byType = new Map<string, Group>();
    const num = (value: string) => sizeNumber(value) ?? Number.POSITIVE_INFINITY;
    const ordered = [...p.variants].sort((a, b) => a.display_order - b.display_order || num(a.variant_value) - num(b.variant_value) || a.created_at.localeCompare(b.created_at));
    setCustomOrder(ordered.some((v) => v.display_order !== 0));
    for (const v of ordered) {
      const g = byType.get(v.variant_type) ?? { key: uid(), type: v.variant_type, rows: [] };
      g.rows.push({ key: uid(), id: v.id, value: v.variant_value, price: v.price_override === null ? "" : String(v.price_override), stock: String(v.stock_quantity), sku: v.sku ?? "", imageUrl: p.images.find((i) => i.id === v.image_id)?.url ?? null });
      byType.set(v.variant_type, g);
    }
    setGroups([...byType.values()]);
  }, [data]);

  useEffect(() => {
    if (isNew && data?.categories[0] && !categoryId) setCategoryId(data.categories[0].id);
  }, [data, isNew, categoryId]);

  function updateGroup(key: string, patch: (g: Group) => Group) {
    setGroups((gs) => gs.map((g) => (g.key === key ? patch(g) : g)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      const variants = groups.flatMap((g) =>
        g.rows
          .filter((r) => r.value.trim())
          .map((r) => ({
            id: r.id,
            variant_type: g.type.trim() || "Option",
            variant_value: r.value.trim(),
            price_override: r.price.trim() ? Number(r.price) : null,
            stock_quantity: Math.max(0, Math.floor(Number(r.stock) || 0)),
            sku: r.sku.trim() || null,
            image_url: r.imageUrl && images.some((i) => i.url === r.imageUrl) ? r.imageUrl : null,
          })),
      ).map((v, index) => ({ ...v, display_order: customOrder ? index : 0 }));
      const result = await saveFn({
        data: {
          id: isNew ? null : productId,
          name: name.trim(),
          brand: brand.trim() || null,
          category_id: categoryId || null,
          extra_category_ids: extraIds.filter((id) => id !== categoryId),
          subcategory: subcategory.trim() || null,
          description: description.trim() || null,
          base_price: Number(price) || 0,
          stock_quantity: Math.max(0, Math.floor(Number(stock) || 0)),
          size_label: sizeLabel.trim() || null,
          is_featured: featured,
          is_best_seller: badge === "best_seller",
          status,
          variants,
          images,
        },
      });
      toast.success("Product saved");
      await queryClient.invalidateQueries({ queryKey: ["admin"] });
      if (isNew) navigate({ to: "/admin/products/$productId", params: { productId: result.productId }, replace: true });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save product");
    } finally {
      setSaving(false);
    }
  }

  if (isLoading) return <Skeleton className="h-[600px] w-full" />;
  if (!isNew && !data?.product) return <p className="text-sm text-muted-foreground">Product not found.</p>;

  return (
    <form onSubmit={submit}>
      <Link to="/admin/products" className="mb-4 inline-flex items-center gap-1 text-sm font-semibold text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> All products
      </Link>
      <PageHeading
        title={isNew ? "Add product" : name || "Edit product"}
        action={<Button type="submit" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null}Save changes</Button>}
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <AdminCard className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="name">Name</Label><Input id="name" name="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="brand">Brand</Label><Input id="brand" name="brand" value={brand} onChange={(e) => setBrand(e.target.value)} /></div>
              <div className="space-y-1.5">
                <Label htmlFor="category">Main category</Label>
                <select id="category" name="category" className={selectClass} value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  {data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Also show in (optional)</Label>
                <div className="flex flex-wrap gap-2">
                  {data?.categories.filter((c) => c.id !== categoryId).map((c) => {
                    const on = extraIds.includes(c.id);
                    return (
                      <label htmlFor={`extra-category-${c.id}`} key={c.id} className={`flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2 text-sm font-semibold ${on ? "border-accent bg-accent/10 text-accent" : "border-border"}`}>
                        <input id={`extra-category-${c.id}`} name={`extraCategory-${c.id}`} type="checkbox" className="size-4" checked={on} onChange={() => setExtraIds((ids) => (on ? ids.filter((x) => x !== c.id) : [...ids, c.id]))} />
                        {c.name}
                      </label>
                    );
                  })}
                </div>
                <p className="text-xs text-muted-foreground">The product appears in its main category and every ticked one.</p>
              </div>
              <div className="space-y-1.5"><Label htmlFor="sub">Subcategory</Label><Input id="sub" name="sub" placeholder="e.g. Fabric softener" value={subcategory} onChange={(e) => setSubcategory(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="size">Size / option (main product)</Label><Input id="size" name="size" placeholder="e.g. 52 sheets, 2kg" value={sizeLabel} onChange={(e) => setSizeLabel(e.target.value)} /></div>
              <div className="space-y-1.5"><Label htmlFor="price">Base price (KSh)</Label><Input id="price" name="price" type="number" min={0} step="1" required value={price} onChange={(e) => setPrice(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label htmlFor="desc">Description</Label><Textarea id="desc" name="desc" rows={5} value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          </AdminCard>

          <AdminCard className="space-y-3">
            <h2 className="text-base font-bold">Photos</h2>
            <ImageUploader value={images} onChange={setImages} folder="products" hint="Select one or more photos from your device." />
          </AdminCard>

          <AdminCard className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-bold">Variants</h2>
                <p className="text-xs text-muted-foreground">Each value has its own stock, optional price and photo. Shoppers see just the value (e.g. “22 washes”); a group name such as “Scent” appears only when it adds meaning.</p>
                {groups.length ? (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {customOrder ? "Shoppers see the options in the order below. " : "Shoppers see the options smallest to largest. Use the arrows to set your own order. "}
                    {customOrder ? <button type="button" className="font-semibold text-foreground underline" onClick={() => setCustomOrder(false)}>Use automatic order</button> : null}
                  </p>
                ) : null}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setGroups((g) => [...g, { key: uid(), type: g.length ? "Scent" : "Size", rows: [emptyRow()] }])}>
                <Plus className="size-4" /> Add group
              </Button>
            </div>
            {groups.map((group) => (
              <div key={group.key} className="rounded-md border border-border p-3">
                <div className="mb-3 flex items-center gap-2">
                  <LabeledField label="Group name" hidden><Input aria-label="Group name" className="max-w-56 font-semibold" value={group.type} onChange={(e) => updateGroup(group.key, (g) => ({ ...g, type: e.target.value }))} /></LabeledField>
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove group" onClick={() => setGroups((gs) => gs.filter((g) => g.key !== group.key))}><Trash2 className="size-4" /></Button>
                </div>
                {group.rows.map((row, rowIndex) => {
                  const set = (patch: Partial<VariantRow>) => updateGroup(group.key, (g) => ({ ...g, rows: g.rows.map((r) => (r.key === row.key ? { ...r, ...patch } : r)) }));
                  const move = (by: number) => {
                    setCustomOrder(true);
                    updateGroup(group.key, (g) => {
                      const rows = [...g.rows];
                      const [moved] = rows.splice(rowIndex, 1);
                      if (moved) rows.splice(rowIndex + by, 0, moved);
                      return { ...g, rows };
                    });
                  };
                  const label = row.value.trim() || "this option";
                  return (
                    <div key={row.key} className="mt-2 rounded-md border border-border p-3">
                      <div className="grid grid-cols-2 gap-3 lg:grid-cols-[minmax(10rem,2fr)_minmax(8rem,1fr)_minmax(7rem,1fr)_minmax(7rem,1fr)]">
                        <div className="col-span-2 min-w-0 space-y-1 lg:col-span-1"><LabeledField label="Value"><Input className="w-full" placeholder="e.g. 22 washes, 450g" value={row.value} onChange={(e) => set({ value: e.target.value })} /></LabeledField></div>
                        <div className="min-w-0 space-y-1"><LabeledField label="Price (KSh)"><Input className="w-full" type="number" inputMode="numeric" min={0} placeholder="Base" value={row.price} onChange={(e) => set({ price: e.target.value })} /></LabeledField></div>
                        <div className="min-w-0 space-y-1"><LabeledField label="Stock"><Input className="w-full" type="number" inputMode="numeric" min={0} value={row.stock} onChange={(e) => set({ stock: e.target.value })} /></LabeledField></div>
                        <div className="col-span-2 min-w-0 space-y-1 lg:col-span-1"><LabeledField label="SKU (optional)"><Input className="w-full" value={row.sku} onChange={(e) => set({ sku: e.target.value })} /></LabeledField></div>
                      </div>
                      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium">Photo</p>
                          {images.length ? (
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              {images.map((image, i) => {
                                const on = row.imageUrl === image.url;
                                return (
                                  <button key={image.url} type="button" aria-pressed={on} aria-label={`Use photo ${i + 1} for ${label}`} onClick={() => set({ imageUrl: on ? null : image.url })}
                                    className={`size-12 shrink-0 overflow-hidden rounded-md border-2 bg-white ${on ? "border-accent" : "border-border opacity-70 hover:opacity-100"}`}>
                                    <img src={image.url} alt="" className="h-full w-full object-contain" />
                                  </button>
                                );
                              })}
                              <span className="text-xs text-muted-foreground">{row.imageUrl && images.some((i) => i.url === row.imageUrl) ? "Tap again to clear" : "None picked — the main photo is used"}</span>
                            </div>
                          ) : <p className="mt-1 text-xs text-muted-foreground">Upload photos above, then pick one here.</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <Button type="button" variant="outline" size="icon" disabled={rowIndex === 0} aria-label={`Move ${label} up`} onClick={() => move(-1)}><ArrowUp className="size-4" /></Button>
                          <Button type="button" variant="outline" size="icon" disabled={rowIndex === group.rows.length - 1} aria-label={`Move ${label} down`} onClick={() => move(1)}><ArrowDown className="size-4" /></Button>
                          <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${label}`} onClick={() => updateGroup(group.key, (g) => ({ ...g, rows: g.rows.filter((r) => r.key !== row.key) }))}><Trash2 className="size-4" /></Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => updateGroup(group.key, (g) => ({ ...g, rows: [...g.rows, emptyRow()] }))}>
                  <Plus className="size-4" /> Add value
                </Button>
              </div>
            ))}
          </AdminCard>
        </div>

        <div className="space-y-6">
          <AdminCard className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <select id="status" name="status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as "active" | "draft")}>
                <option value="active">Active — visible in shop</option>
                <option value="draft">Draft — hidden</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="stock">Stock {groups.length ? "(main product's own stock)" : ""}</Label>
              <Input id="stock" name="stock" type="number" min={0} value={stock} onChange={(e) => setStock(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="badge">Badge</Label>
              <select id="badge" name="badge" className={selectClass} value={badge} onChange={(e) => setBadge(e.target.value as "none" | "best_seller")}>
                <option value="none">None</option>
                <option value="best_seller">Best seller</option>
              </select>
              <p className="text-xs text-muted-foreground">Shoppers see “Out of stock” automatically when stock reaches 0.</p>
            </div>
            <div className="flex items-center justify-between gap-3 text-sm font-semibold">
              Featured product
              <LabeledSwitch checked={featured} onCheckedChange={setFeatured}  label="Featured product" />
            </div>
          </AdminCard>
        </div>
      </div>
    </form>
  );
}
