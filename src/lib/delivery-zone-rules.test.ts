import assert from "node:assert/strict";
import { test } from "node:test";
import { orderDeliveryZoneName, parseDeliveryZoneDraft } from "./delivery-zone-rules";

test("Nairobi CBD accepts its current KSh 100 whole-shilling fee", () => {
  assert.deepEqual(parseDeliveryZoneDraft({ name: " Nairobi CBD ", fee: "100", note: "" }), {
    zone_name: "Nairobi CBD",
    delivery_fee: 100,
    note: null,
  });
});

test("delivery fees reject negative and fractional shillings", () => {
  assert.throws(
    () => parseDeliveryZoneDraft({ name: "Nairobi CBD", fee: "-1", note: "" }),
    /whole-number fee/,
  );
  assert.throws(
    () => parseDeliveryZoneDraft({ name: "Nairobi CBD", fee: "100.50", note: "" }),
    /whole-number fee/,
  );
});

test("delivery area names are required", () => {
  assert.throws(() => parseDeliveryZoneDraft({ name: "  ", fee: "300", note: "" }), /needs a name/);
});

test("an order keeps its original area name after the zone is renamed", () => {
  assert.equal(
    orderDeliveryZoneName({
      delivery_zone_name: "Nairobi CBD",
      zone: { zone_name: "Central Nairobi" },
    }),
    "Nairobi CBD",
  );
});
