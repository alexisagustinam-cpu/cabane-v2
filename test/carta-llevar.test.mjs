import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { takeawayState, parseOrder, orderNote, whatsappMessage, whatsappUrl } from "../app/menu/takeaway.ts";

const S = { takeaway_enabled: true, takeaway_from: "11:00", takeaway_until: "21:00", pickup_minutes: 20 };
// 2026-12-07 15:00 UTC = 10:00 en Ecuador
const at = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return new Date(Date.UTC(2026, 11, 7, h + 5, m)); };
const ID = "6f1c2b9e-1a2b-4c3d-8e9f-0123456789ab";
const REF = "0b7d1c2e-3f4a-4b5c-9d6e-7f8091a2b3c4";

test("takeaway orders follow the switch and the hours set in Admin", () => {
  assert.equal(takeawayState({ ...S, takeaway_enabled: false }, at("13:00")).open, false);
  assert.match(takeawayState(S, at("10:00")).text, /desde las 11:00/);
  assert.equal(takeawayState(S, at("21:00")).open, false);
  assert.equal(takeawayState(S, at("20:50")).open, false); // 20 min no alcanzan antes del cierre
  const st = takeawayState(S, at("13:02"));
  assert.equal(st.open, true);
  assert.equal(st.slots[0], "13:25");          // ahora + 20 min, redondeado a 5
  assert.equal(st.slots[1], "13:30");          // luego cada 15 min
  assert.equal(st.slots.at(-1), "21:00");
});

test("an order from the phone is checked before it reaches the kitchen", () => {
  const ok = { ref: REF, name: "  Ana  ", phone: "099 123 4567", pickup: "13:30", note: "sin <b>cebolla</b>", items: [{ id: ID, qty: 2 }] };
  const r = parseOrder(ok);
  assert.equal(r.ok, true);
  assert.equal(r.order.name, "Ana");
  assert.equal(r.order.phone, "0991234567");
  assert.doesNotMatch(r.order.note, /[<>]/);
  assert.equal(parseOrder({ ...ok, name: "A" }).ok, false);
  assert.equal(parseOrder({ ...ok, phone: "123" }).ok, false);
  assert.equal(parseOrder({ ...ok, items: [] }).ok, false);
  assert.equal(parseOrder({ ...ok, items: [{ id: ID, qty: 0 }] }).ok, false);
  assert.equal(parseOrder({ ...ok, items: [{ id: ID, qty: 21 }] }).ok, false);
  assert.equal(parseOrder({ ...ok, items: [{ id: "1 or 1=1", qty: 1 }] }).ok, false);
  assert.equal(parseOrder({ ...ok, ref: "x" }).ok, false);
  assert.equal(parseOrder({ ...ok, pickup: "25:00" }).ok, false);
  assert.equal(parseOrder(null).ok, false);
  assert.equal(orderNote(r.order), "Carta web · Retira 13:30 · Tel. 0991234567 · sin b cebolla /b");
});

test("the server takes prices and names from the database, not from the phone", () => {
  const route = readFileSync(new URL("../app/api/carta/pedido/route.ts", import.meta.url), "utf8");
  assert.match(route, /unit_price: Number\(p\.price\)/);
  assert.match(route, /table_label: "Para llevar"/);
  assert.match(route, /client_ref: o\.ref/);
  assert.match(route, /rateLimited/);
  assert.match(route, /if \(local\) return Response\.json\(\{ ok: true, number: 0, simulated: true/);
  assert.match(route, /menu_visible !== false/);
});

test("the table QR menu has no cart; /llevar has it", () => {
  const menu = readFileSync(new URL("../app/menu/page.tsx", import.meta.url), "utf8");
  const llevar = readFileSync(new URL("../app/llevar/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(menu, /takeaway=/);
  assert.match(llevar, /takeaway=\{takeaway\}/);
});

test("Admin has a Carta section with the takeaway switch, dish visibility and images", () => {
  const admin = readFileSync(new URL("../app/ui/AdminCarta.tsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../app/client-app.tsx", import.meta.url), "utf8");
  assert.match(app, /key:"carta",label:"Carta"/);
  assert.match(admin, /Recibir pedidos para llevar desde la carta/);
  assert.match(admin, /menu_visible: visible/);
  assert.match(admin, /\/api\/admin\/carta-foto/);
});

test("the order is written as a WhatsApp message for the staff", () => {
  const base = { lines: [{ name: "Campestre", qty: 2, price: 7.5 }, { name: "Cabane Wich", qty: 1, price: 5.75 }], total: 20.75, name: "  Ana ", mode: "retiro", address: "", when: "19:45", pay: "Transferencia", note: "sin\ncebolla" };
  const msg = whatsappMessage(base);
  assert.match(msg, /^Hola Cabane, quiero hacer este pedido:/);
  assert.match(msg, /2 × Campestre — \$15\.00/);
  assert.match(msg, /1 × Cabane Wich — \$5\.75/);
  assert.match(msg, /Total: \$20\.75\n/);
  assert.match(msg, /Nombre: Ana\n/);
  assert.match(msg, /Retiro en el local a las 19:45/);
  assert.match(msg, /Pago: Transferencia/);
  assert.match(msg, /Nota: sin cebolla/);
  const dom = whatsappMessage({ ...base, mode: "domicilio", address: "Av. Atahualpa 1-23, casa blanca" });
  assert.match(dom, /Total: \$20\.75 \(sin envío\)/);
  assert.match(dom, /Envío a domicilio: Av\. Atahualpa 1-23, casa blanca, para las 19:45/);
  assert.match(whatsappMessage({ ...base, pay: "Bitcoin" }), /Pago: A confirmar/);
  assert.equal(whatsappUrl("+593 95 885 3197", "hola & más"), "https://wa.me/593958853197?text=hola%20%26%20m%C3%A1s");
});

test("/llevar sends by WhatsApp and does not write orders to the database", () => {
  const sheet = readFileSync(new URL("../app/menu/Pedido.tsx", import.meta.url), "utf8");
  const route = readFileSync(new URL("../app/api/carta/pedido/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(sheet, /\/api\/carta\/pedido/);
  assert.match(sheet, /window\.open\(url/);
  assert.match(route, /CARTA_PEDIDOS_DIRECTOS !== "1"\) return fail\(.*410\)/);
  const info = readFileSync(new URL("../app/menu/info.ts", import.meta.url), "utf8");
  assert.match(info, /whatsapp: "\d{11,13}"/);
});
