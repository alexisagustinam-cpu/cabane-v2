// "Los más pedidos": la marca de la chica sale de las ventas reales.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { salesByProduct, topSellers, withPopular, MIN_UNITS } from "../app/menu/popular.ts";

const sections = [
  { slug: "sanduches", items: [{ id: "a", name: "El de la Casa" }, { id: "b", name: "Chori" }, { id: "c", name: "Clásico" }, { id: "d", name: "Sloppy Joe", recommended: true }] },
  { slug: "postres", items: [{ id: "p", name: "Cheesecake" }, { id: "p2", name: "Tiramisú" }, { id: "p3", name: "Brownie" }, { id: "p4", name: "Flan" }] },
  { slug: "clasicos", items: [{ id: "k1", name: "Chori-Lomo" }, { id: "k2", name: "Pollo Clásico" }] },
  { slug: "extras", items: [{ id: "x", name: "Papas" }] },
];

test("sales add up per product and ignore rows without product or quantity", () => {
  const m = salesByProduct([
    { product_id: "a", quantity: 2 }, { product_id: "a", quantity: 3 },
    { product_id: null, quantity: 9 }, { product_id: "b", quantity: null }, { product_id: "c", quantity: -4 },
  ]);
  assert.equal(m.get("a"), 5);
  assert.equal(m.has("b"), false);
  assert.equal(m.has("c"), false);
});

test("the 2 most ordered of each category get the mark; few sales or Extras do not", () => {
  const sales = new Map([["a", 40], ["b", 12], ["c", 30], ["d", 3], ["p", MIN_UNITS - 1], ["x", 500], ["k1", 99], ["k2", 80]]);
  assert.deepEqual([...topSellers(sections, sales)].sort(), ["a", "c"]); // Clásicos tiene 2 platos: no marca
});

test("ties are broken by name, so the menu does not flicker", () => {
  const sales = new Map([["a", 10], ["b", 10], ["c", 10]]);
  assert.deepEqual([...topSellers(sections, sales)].sort(), ["b", "c"]); // Chori, Clásico
});

test("with sales the mark follows them; without sales the official menu mark stays", () => {
  const withSales = withPopular(sections, new Map([["a", 40], ["c", 30]]));
  assert.equal(withSales.mark, "popular");
  assert.deepEqual(withSales.sections[0].items.map(i => i.recommended), [true, false, true, false]);

  const none = withPopular(sections, null);
  assert.equal(none.mark, "casa");
  assert.equal(none.sections[0].items[3].recommended, true);

  const tooFew = withPopular(sections, new Map([["a", 1]]));
  assert.equal(tooFew.mark, "casa");
});

test("sales are read only with the server key, skip cancelled orders and the label follows the source", () => {
  const load = readFileSync(new URL("../app/menu/load.ts", import.meta.url), "utf8");
  assert.match(load, /process\.env\.SUPABASE_SERVICE_ROLE_KEY \? await loadSales/);
  assert.match(load, /\.neq\("orders\.status", "cancelado"\)/);
  const carta = readFileSync(new URL("../app/menu/CartaClient.tsx", import.meta.url), "utf8");
  assert.match(carta, /mark === "popular" \? "De los más pedidos" : "Recomendado de la casa"/);
});
