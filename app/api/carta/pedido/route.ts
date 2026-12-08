// Pedidos para llevar desde la carta (/llevar). Es la única ruta pública que
// escribe en la base, por eso:
//  - usa la clave del servidor (el cliente nunca escribe en orders),
//  - toma precios, nombres y estación de la base, no del teléfono,
//  - revisa que los pedidos para llevar estén encendidos y en horario,
//  - limita a 5 pedidos cada 15 minutos por conexión,
//  - con la misma ref un reintento devuelve el mismo pedido (no duplica).
// En la computadora o la red local (modo prueba) simula el pedido sin
// tocar la base real, igual que el resto de la app.
import { createClient } from "@supabase/supabase-js";
import { parseOrder, orderNote, takeawayState, settingsFrom } from "../../../menu/takeaway";
import { displayName } from "../../../menu/menu-data";

const BAR_CATEGORIES = ["Bebidas", "Cafés", "Postres"];
const LIMIT = 5, WINDOW_MS = 15 * 60_000;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) { hits.set(ip, recent); return true; }
  recent.push(now); hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

function isLocal(req: Request): boolean {
  if (process.env.CARTA_ALLOW_LOCAL_WRITES === "1") return false;
  const host = (req.headers.get("host") || "").split(":")[0];
  return host === "localhost" || host === "127.0.0.1" || /^192\.168\./.test(host) || /^10\./.test(host) || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
}

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

const fail = (error: string, status = 400) => Response.json({ error }, { status });

export async function POST(req: Request) {
  // Cerrada: los pedidos de la carta se envían por WhatsApp. Solo se abre con CARTA_PEDIDOS_DIRECTOS=1.
  if (process.env.CARTA_PEDIDOS_DIRECTOS !== "1") return fail("Los pedidos se envían por WhatsApp.", 410);
  const body = await req.json().catch(() => null);
  if (body && typeof body === "object" && (body as Record<string, unknown>).website) return Response.json({ ok: true }); // campo trampa para robots
  const parsed = parseOrder(body);
  if (!parsed.ok) return fail(parsed.error);
  const o = parsed.order;

  const local = isLocal(req);
  const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "local";
  if (!local && rateLimited(ip)) return fail("Hiciste varios pedidos seguidos. Espera unos minutos o llámanos.", 429);

  // Lectura: con la clave del servidor; en local sin ella, con la pública.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const readKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !readKey) return fail("La carta no está conectada. Llámanos para pedir.", 503);
  const read = createClient(url, readKey, { auth: { autoRefreshToken: false, persistSession: false } });

  const { data: rawSettings } = await read.from("menu_settings").select("*").eq("id", 1).maybeSingle();
  // El modo de prueba del carrito solo vale en la computadora local.
  const settings = settingsFrom(rawSettings, local ? process.env : {});
  const state = takeawayState(settings, new Date());
  if (!state.open) return fail(state.text, 409);
  // "Lo antes posible" pudo vencer mientras el cliente llenaba el pedido:
  // pasa a la primera hora disponible. Una hora fuera del horario, no.
  if (o.pickup < state.slots[0]) o.pickup = state.slots[0];
  else if (o.pickup > state.slots[state.slots.length - 1]) return fail(`Esa hora está fuera del horario de pedidos. Elige una hasta las ${state.slots[state.slots.length - 1]}.`, 409);

  const ids = [...new Set(o.items.map(i => i.id))];
  const { data: products, error: pErr } = await read.from("products").select("*").in("id", ids).eq("is_active", true);
  if (pErr) return fail("No pudimos revisar la carta. Intenta de nuevo.", 502);
  const byId = new Map((products || []).filter(p => p.menu_visible !== false).map(p => [p.id as string, p]));
  const missing = ids.filter(id => !byId.has(id));
  if (missing.length) return fail("Uno de los productos ya no está disponible. Revisa tu pedido.", 409);

  const lines = o.items.map(i => {
    const p = byId.get(i.id)!;
    return { product_id: p.id, product_name: p.name as string, quantity: i.qty, unit_price: Number(p.price),
      station: BAR_CATEGORIES.includes(p.category) ? "bar" : "kitchen", notes: null, item_status: "enviado" };
  });
  const total = Math.round(lines.reduce((s, l) => s + l.unit_price * l.quantity, 0) * 100) / 100;
  const summary = { ref: o.ref, pickup: o.pickup, total, items: lines.map(l => ({ name: displayName(l.product_name), qty: l.quantity, price: l.unit_price })) };

  if (local) return Response.json({ ok: true, number: 0, simulated: true, ...summary });

  const write = db();
  if (!write) return fail("La carta no puede recibir pedidos ahora. Llámanos para pedir.", 503);

  // Reintento del mismo pedido (se perdió la respuesta): devuelve el que ya existe.
  const { data: existing } = await write.from("orders").select("id,order_number").eq("client_ref", o.ref).maybeSingle();
  if (existing) return Response.json({ ok: true, number: existing.order_number, ...summary });

  const { data: order, error: oErr } = await write.from("orders").insert({
    table_label: "Para llevar", status: "enviado", total, customer_name: o.name,
    table_note: orderNote(o), client_ref: o.ref, creator_name: "Carta web",
  }).select("id,order_number").single();
  if (oErr || !order) return fail("No pudimos registrar tu pedido. Intenta de nuevo o llámanos.", 502);

  const { error: iErr } = await write.from("order_items").insert(lines.map(l => ({ ...l, order_id: order.id })));
  if (iErr) {
    await write.from("orders").delete().eq("id", order.id);
    return fail("No pudimos registrar tu pedido. Intenta de nuevo o llámanos.", 502);
  }
  return Response.json({ ok: true, number: order.order_number, ...summary });
}

// Estado del pedido para la pantalla de confirmación. Solo con la ref, que
// es un identificador aleatorio que conoce únicamente quien hizo el pedido.
export async function GET(req: Request) {
  const ref = new URL(req.url).searchParams.get("ref") || "";
  if (!/^[0-9a-f-]{36}$/i.test(ref)) return fail("Falta el pedido");
  if (isLocal(req)) return Response.json({ status: "enviado", simulated: true });
  const write = db();
  if (!write) return fail("Sin conexión", 503);
  const { data } = await write.from("orders").select("status,order_items(item_status)").eq("client_ref", ref).maybeSingle();
  if (!data) return fail("No encontramos ese pedido", 404);
  const items = (data.order_items || []) as { item_status: string }[];
  let status = data.status as string;
  if (status !== "cancelado") {
    status = items.length && items.every(i => i.item_status === "listo") ? "listo"
      : items.some(i => i.item_status !== "enviado") ? "preparando" : "enviado";
  }
  return Response.json({ status }, { headers: { "Cache-Control": "no-store" } });
}
