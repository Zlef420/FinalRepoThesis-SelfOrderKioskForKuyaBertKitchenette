import test from "node:test";
import assert from "node:assert/strict";
import {
  localServerUrl,
  normalizeExport,
  pesosToCentavos,
} from "../scripts/import-menu.mjs";

test("legacy peso prices convert to exact integer centavos", () => {
  assert.equal(pesosToCentavos("10.01"), 1001);
  assert.equal(pesosToCentavos(0.29), 29);
  assert.equal(pesosToCentavos("250"), 25000);
  assert.equal(pesosToCentavos(0), 0);
  for (const value of [-1, "NaN", "1.005", null, "1e4", "12 pesos", "99999999"])
    assert.throws(() => pesosToCentavos(value));
});

test("both legacy export schemas are supported; missing availability is safely unavailable", () => {
  const result = normalizeExport([
    {
      prdct_name: "Adobo",
      prdct_price: "85.50",
      prdct_categ: "Meal",
      is_available: true,
    },
    {
      prod_name: "Rice",
      prod_price: 15,
      prod_description: "Steamed",
      prod_img: "/images/photos/1.jpg",
    },
  ]);
  assert.equal(result.products[0].price, 8550);
  assert.equal(result.products[0].available, true);
  assert.equal(result.products[1].available, false);
  assert.equal(result.products[1].image, "/images/photos/1.jpg");
});

test("remote and unsafe image URLs are omitted, not fetched", () => {
  for (const image of [
    "https://old.supabase.co/image.jpg",
    "/uploads/../../secret.png",
    "//example.com/a.jpg",
    "/images/%2e%2e/key.png",
    "/images//photo.jpg",
    "data:image/png;base64,test",
  ]) {
    const result = normalizeExport([
      { prdct_name: "Dish", prdct_price: 5, prdct_imgurl: image },
    ]);
    assert.equal(result.products[0].image, "");
    assert.equal(result.warnings.length, 1);
  }
});

test("invalid exports and ambiguous duplicate names fail before any writes", () => {
  for (const rows of [
    {},
    [null],
    [{ prdct_name: "", prdct_price: 20 }],
    [{ prdct_name: "Dish", prdct_price: 20, is_available: "true" }],
    [
      { prdct_name: "Dish", prdct_price: 20 },
      { prod_name: "dish", prod_price: 30 },
    ],
  ]) {
    assert.throws(() => normalizeExport(rows));
  }
});

test("importer accepts loopback origins only and rejects credentials or paths", () => {
  assert.equal(
    localServerUrl("http://localhost:3001"),
    "http://localhost:3001",
  );
  assert.equal(
    localServerUrl("http://127.0.0.1:3001/"),
    "http://127.0.0.1:3001",
  );
  for (const url of [
    "https://supabase.com",
    "http://192.168.1.1:3001",
    "http://localhost:3001/api",
    "http://user:pass@localhost:3001",
    "file:///tmp/db",
    "http://localhost:3001/?next=bad",
  ]) {
    assert.throws(() => localServerUrl(url));
  }
});
