import test from "node:test";
import assert from "node:assert/strict";
import { validCart, validReceipt } from "../src/lib/storage.js";

const productId = "34465902-43ca-4960-b937-b05f3d24d3b4";
test("a saved cart retains UUID products on reload and rejects corrupt quantities", () => {
  const item = { id: productId, name: "Rice meal", price: 12550, quantity: 2 };
  assert.deepEqual(validCart(JSON.parse(JSON.stringify([item]))), [item]);
  for (const bad of [null, {}, "corrupt"]) assert.deepEqual(validCart(bad), []);
  assert.deepEqual(
    validCart([
      null,
      { ...item, id: 1 },
      { ...item, quantity: -1 },
      { ...item, quantity: 1.5 },
      { ...item, price: NaN },
      item,
    ]),
    [item],
  );
});

test("confirmation accepts a saved receipt and rejects damaged storage without rendering it", () => {
  const receipt = {
    id: productId,
    receiptToken: "a".repeat(64),
    number: 1,
    createdAt: "2026-09-27T06:00:00Z",
    total: 12550,
    items: [
      {
        id: productId,
        name: "Rice meal",
        price: 12550,
        quantity: 1,
        subtotal: 12550,
      },
    ],
  };
  assert.deepEqual(validReceipt(JSON.parse(JSON.stringify(receipt))), receipt);
  for (const bad of [
    null,
    [],
    {},
    { ...receipt, items: null },
    { ...receipt, items: [null] },
    { ...receipt, receiptToken: "bad" },
  ])
    assert.equal(validReceipt(bad), null);
});
