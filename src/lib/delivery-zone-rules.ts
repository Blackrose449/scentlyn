export type DeliveryZoneDraft = {
  name: string;
  fee: string;
  note: string;
};

/** Shared admin rules: names are required and fees are whole Kenyan shillings. */
export function parseDeliveryZoneDraft(draft: DeliveryZoneDraft) {
  const name = draft.name.trim();
  if (!name) throw new Error("Every delivery area needs a name");
  if (name.length > 80) throw new Error("Delivery area names must be 80 characters or fewer");
  if (!/^\d+$/.test(draft.fee.trim()))
    throw new Error(`${name}: enter a whole-number fee of 0 or more`);
  const fee = Number(draft.fee);
  if (!Number.isSafeInteger(fee) || fee > 100_000)
    throw new Error(`${name}: enter a fee between 0 and 100,000`);
  const note = draft.note.trim();
  if (note.length > 160) throw new Error(`${name}: keep the note to 160 characters or fewer`);
  return { zone_name: name, delivery_fee: fee, note: note || null };
}

/** The order snapshot wins even if the area is later renamed or removed. */
export function orderDeliveryZoneName(order: {
  delivery_zone_name: string | null;
  zone?: { zone_name: string } | null;
}) {
  return order.delivery_zone_name ?? order.zone?.zone_name ?? "—";
}
