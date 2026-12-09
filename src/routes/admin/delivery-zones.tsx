import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, ArrowUp, CheckCircle2, Loader2, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminCard, PageHeading, StatusBadge } from "@/components/admin/admin-shell";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { LabeledField } from "@/components/ui/labeled-field";
import { LabeledSwitch } from "@/components/ui/labeled-switch";
import { Skeleton } from "@/components/ui/skeleton";
import { deleteDeliveryZone, getAdminDeliveryZones, saveDeliveryZone } from "@/lib/admin.functions";
import { parseDeliveryZoneDraft } from "@/lib/delivery-zone-rules";

export const Route = createFileRoute("/admin/delivery-zones")({
  head: () => ({
    meta: [
      { title: "Delivery areas — Scentlyn admin" },
      {
        name: "description",
        content: "Manage Scentlyn delivery areas, prices and checkout ordering.",
      },
      { property: "og:title", content: "Delivery areas — Scentlyn admin" },
      {
        property: "og:description",
        content: "Manage Scentlyn delivery areas, prices and checkout ordering.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DeliveryZonesPage,
});

type ZoneRow = {
  key: string;
  id: string | null;
  zone_name: string;
  fee: string;
  note: string;
  is_active: boolean;
};

function DeliveryZonesPage() {
  const loadFn = useServerFn(getAdminDeliveryZones);
  const { data, isLoading } = useQuery({
    queryKey: ["admin", "delivery-zones"],
    queryFn: () => loadFn(),
  });
  if (isLoading || !data) return <Skeleton className="h-[600px] w-full" />;
  return <DeliveryZonesEditor zones={data} />;
}

function DeliveryZonesEditor({
  zones,
}: {
  zones: Awaited<ReturnType<typeof getAdminDeliveryZones>>;
}) {
  const queryClient = useQueryClient();
  const saveFn = useServerFn(saveDeliveryZone);
  const deleteFn = useServerFn(deleteDeliveryZone);
  const [rows, setRows] = useState<ZoneRow[]>(() =>
    zones.map((zone) => ({
      key: zone.id,
      id: zone.id as string | null,
      zone_name: zone.zone_name,
      fee: String(Number(zone.delivery_fee)),
      note: zone.note ?? "",
      is_active: zone.is_active,
    })),
  );
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ZoneRow | null>(null);

  useEffect(() => {
    setRows(
      zones.map((zone) => ({
        key: zone.id,
        id: zone.id as string | null,
        zone_name: zone.zone_name,
        fee: String(Number(zone.delivery_fee)),
        note: zone.note ?? "",
        is_active: zone.is_active,
      })),
    );
  }, [zones]);

  const update = (key: string, patch: Partial<ZoneRow>) => {
    setSavedAt(null);
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };
  const move = (index: number, direction: -1 | 1) => {
    setSavedAt(null);
    setRows((current) => {
      const next = [...current];
      const target = index + direction;
      if (target < 0 || target >= next.length) return current;
      [next[index], next[target]] = [next[target]!, next[index]!];
      return next;
    });
  };

  async function save() {
    setSaving(true);
    try {
      for (const [index, row] of rows.entries()) {
        const parsed = parseDeliveryZoneDraft({
          name: row.zone_name,
          fee: row.fee,
          note: row.note,
        });
        await saveFn({
          data: { id: row.id, ...parsed, is_active: row.is_active, display_order: index },
        });
      }
      toast.success("Delivery areas saved");
      setSavedAt(Date.now());
      await queryClient.invalidateQueries();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save delivery areas");
    } finally {
      setSaving(false);
    }
  }

  async function remove(row: ZoneRow) {
    setConfirmDelete(null);
    if (!row.id) {
      setRows((current) => current.filter((item) => item.key !== row.key));
      return;
    }
    try {
      await deleteFn({ data: { zoneId: row.id } });
      setRows((current) => current.filter((item) => item.key !== row.key));
      toast.success("Delivery area deleted");
      await queryClient.invalidateQueries();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete this delivery area");
    }
  }

  return (
    <>
      <PageHeading
        title="Delivery areas"
        description="Set the areas, prices and order customers see at checkout. Existing orders keep their original area and fee."
        action={
          <div className="flex flex-wrap items-center gap-3">
            {savedAt && !saving ? (
              <span className="flex items-center gap-1.5 text-sm font-semibold text-status-paid">
                <CheckCircle2 className="size-4" /> Saved — live on the store
              </span>
            ) : null}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRows((current) => [
                  ...current,
                  {
                    key: crypto.randomUUID(),
                    id: null,
                    zone_name: "",
                    fee: "0",
                    note: "",
                    is_active: true,
                  },
                ])
              }
            >
              <Plus className="size-4" /> Add area
            </Button>
            <Button type="button" onClick={save} disabled={saving || !rows.length}>
              {saving ? <Loader2 className="size-4 animate-spin" /> : null}Save changes
            </Button>
          </div>
        }
      />

      <div className="space-y-4">
        {rows.map((row, index) => (
          <AdminCard key={row.key} className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-[auto_minmax(12rem,1fr)_9rem_minmax(14rem,1fr)_auto] lg:items-end">
              <div className="flex gap-1 lg:flex-col">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${row.zone_name || "area"} up`}
                  disabled={index === 0}
                  onClick={() => move(index, -1)}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Move ${row.zone_name || "area"} down`}
                  disabled={index === rows.length - 1}
                  onClick={() => move(index, 1)}
                >
                  <ArrowDown className="size-4" />
                </Button>
              </div>
              <LabeledField label="Area name">
                <Input
                  value={row.zone_name}
                  maxLength={80}
                  placeholder="e.g. Nairobi CBD"
                  onChange={(event) => update(row.key, { zone_name: event.target.value })}
                />
              </LabeledField>
              <LabeledField label="Fee (KSh)">
                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100000}
                  step={1}
                  value={row.fee}
                  onChange={(event) => update(row.key, { fee: event.target.value })}
                />
              </LabeledField>
              <LabeledField label="Note (optional)">
                <Input
                  value={row.note}
                  maxLength={160}
                  placeholder="e.g. Courier pickup point"
                  onChange={(event) => update(row.key, { note: event.target.value })}
                />
              </LabeledField>
              <div className="flex min-h-10 flex-wrap items-center gap-3">
                <LabeledSwitch
                  label={`${row.zone_name || "Area"} active`}
                  checked={row.is_active}
                  onCheckedChange={(checked) => update(row.key, { is_active: checked })}
                />
                <StatusBadge status={row.is_active ? "active" : "draft"} />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Delete ${row.zone_name || "area"}`}
                  onClick={() => setConfirmDelete(row)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          </AdminCard>
        ))}
        {!rows.length ? (
          <AdminCard>
            <p className="text-sm text-muted-foreground">
              No delivery areas. Add at least one active area so customers can check out.
            </p>
          </AdminCard>
        ) : null}
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Prefer switching an area off over deleting it. Areas used by past orders can only be
        deactivated.
      </p>

      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete “{confirmDelete?.zone_name || "this delivery area"}”?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. If the area appears on any past order, it will be kept and you
              should deactivate it instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep area</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelete && remove(confirmDelete)}>
              Delete area
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
