import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { existsSync } from "node:fs";
import { takeawayState, settingsFrom, payMethods, normalizeWhatsapp, whatsappMessage, whatsappUrl, DEFAULT_TAKEAWAY } from "../app/menu/takeaway.ts";

const S = { ...DEFAULT_TAKEAWAY, takeaway_enabled: true };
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
  assert.match(msg, /Pago: Transferencia \(te envío el comprobante por este chat\)/);
  assert.match(whatsappMessage({ ...base, pay: "Efectivo" }), /Pago: Efectivo\n/);
  assert.match(msg, /Nota: sin cebolla/);
  const dom = whatsappMessage({ ...base, mode: "domicilio", address: "Av. Atahualpa 1-23, casa blanca" });
  assert.match(dom, /Total: \$20\.75 \(sin envío\)/);
  assert.match(dom, /Envío a domicilio: Av\. Atahualpa 1-23, casa blanca, para las 19:45/);
  assert.match(whatsappMessage({ ...base, pay: "Bitcoin" }), /Pago: A confirmar/);
  assert.equal(whatsappUrl("+593 95 885 3197", "hola & más"), "https://wa.me/593958853197?text=hola%20%26%20m%C3%A1s");
});

test("/llevar sends by WhatsApp and nothing can write orders from the public page", () => {
  const sheet = readFileSync(new URL("../app/menu/Pedido.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(sheet, /fetch\(/);
  assert.match(sheet, /window\.open\(url/);
  // la ruta pública que escribía pedidos en la base ya no existe
  assert.equal(existsSync(new URL("../app/api/carta/pedido/route.ts", import.meta.url)), false);
  const info = readFileSync(new URL("../app/menu/info.ts", import.meta.url), "utf8");
  assert.match(info, /whatsapp: null/);       // sin número inventado en el código
});

test("web payment methods come from Admin; without a valid one it is transfer only", () => {
  assert.deepEqual(payMethods(DEFAULT_TAKEAWAY), ["Transferencia"]);
  assert.deepEqual(payMethods({ web_payments: "Efectivo, Transferencia" }), ["Transferencia", "Efectivo"]);
  assert.deepEqual(payMethods({ web_payments: "Tarjeta" }), ["Tarjeta"]);
  assert.deepEqual(payMethods({ web_payments: "Bitcoin,<b>" }), ["Transferencia"]);
  assert.deepEqual(payMethods({ web_payments: "" }), ["Transferencia"]);
  assert.deepEqual(payMethods({ web_payments: null }), ["Transferencia"]);
  assert.deepEqual(payMethods({}), ["Transferencia"]);
});

test("the WhatsApp number is cleaned; anything that is not a number is refused", () => {
  assert.equal(normalizeWhatsapp("0991234567"), "593991234567");
  assert.equal(normalizeWhatsapp("099 123 4567"), "593991234567");
  assert.equal(normalizeWhatsapp("+593 99 123 4567"), "593991234567");
  assert.equal(normalizeWhatsapp("991234567"), "593991234567");
  assert.equal(normalizeWhatsapp("593991234567"), "593991234567");
  assert.equal(normalizeWhatsapp(""), null);
  assert.equal(normalizeWhatsapp(null), null);
  assert.equal(normalizeWhatsapp("hola"), null);
  assert.equal(normalizeWhatsapp("123"), null);
  assert.equal(normalizeWhatsapp("<script>1</script>"), null);
});

test("settings fall back to safe defaults when the database has no new columns", () => {
  const old = settingsFrom({ takeaway_enabled: true, takeaway_from: "16:30", takeaway_until: "21:00", pickup_minutes: 20 });
  assert.equal(old.web_payments, "Transferencia");
  assert.equal(old.web_whatsapp, null);
  assert.equal(settingsFrom(null).takeaway_enabled, false);
  // el modo prueba solo existe con la variable y usa un número ficticio
  assert.equal(settingsFrom(null, {}).web_whatsapp, null);
  assert.equal(settingsFrom(null, { CARTA_PRUEBA_LLEVAR: "1" }).web_whatsapp, "593900000000");
});

test("the message does not let a customer inject lines or links through the fields", () => {
  const m = whatsappMessage({ lines: [{ name: "Chori", qty: 1, price: 6.5 }], total: 6.5, name: "Ana\nTotal: $0.01", mode: "domicilio", address: "Calle 1\r\nhttp://malo.example", when: "", pay: "Transferencia", note: "x".repeat(500) });
  assert.equal(m.split("\n").filter(l => l.startsWith("Total:")).length, 1);
  assert.doesNotMatch(m, /\r/);
  assert.ok(m.length < 700);
});

test("the Fase 22 SQL adds the two columns, safely", () => {
  const sql = readFileSync(new URL("../supabase/fase22-carta-whatsapp-y-pagos.sql", import.meta.url), "utf8");
  assert.match(sql, /add column if not exists web_payments text not null default 'Transferencia'/);
  assert.match(sql, /add column if not exists web_whatsapp text/);
  assert.doesNotMatch(sql, /drop table|delete from|truncate/i);
});

test("Admin lets you set the WhatsApp and the web payment methods, and survives a missing Fase 22", () => {
  const admin = readFileSync(new URL("../app/ui/AdminCarta.tsx", import.meta.url), "utf8");
  assert.match(admin, /WhatsApp que recibe los pedidos/);
  assert.match(admin, /Formas de pago en la web/);
  assert.match(admin, /Deje al menos una forma de pago/);
  assert.match(admin, /fase22-carta-whatsapp-y-pagos\.sql/);
  assert.match(admin, /hasWebCols \? \{ web_payments: pays, web_whatsapp: wa \} : \{\}/);
});

test("sin WhatsApp configurado la carta no invita a pedir (ni banner ni botones)", () => {
  const src = readFileSync(new URL("../app/menu/CartaClient.tsx", import.meta.url), "utf8");
  assert.match(src, /takeaway && take && orderWhatsapp && <TakeawayBanner/);
  assert.match(src, /const canOrder = !!takeaway && !!orderWhatsapp && !!take\?\.open;/);
});
