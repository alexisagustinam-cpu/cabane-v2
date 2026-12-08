// Pedidos para llevar desde la carta: reglas puras (horario, horas de retiro
// y validación del pedido). Las usan la carta y la ruta /api/carta/pedido,
// así el servidor revisa exactamente lo mismo que muestra la pantalla.
// Sin imports: así las pruebas de node lo cargan directo.

// Ecuador continental está todo el año en UTC-5 (igual que en menu-data).
const ecuadorMinutes = (d: Date) => { const t = new Date(d.getTime() - 5 * 3600_000); return t.getUTCHours() * 60 + t.getUTCMinutes(); };

export interface TakeawaySettings {
  takeaway_enabled: boolean;
  takeaway_from: string;   // "11:00", hora de Ecuador
  takeaway_until: string;  // "21:00"
  pickup_minutes: number;  // lo mínimo que se demora un pedido
}

export const DEFAULT_TAKEAWAY: TakeawaySettings = { takeaway_enabled: false, takeaway_from: "11:00", takeaway_until: "21:00", pickup_minutes: 20 };

// Ajustes guardados en la base (menu_settings) o los de fábrica. Con
// CARTA_PRUEBA_LLEVAR=1 (solo en la computadora, para probar el carrito)
// quedan encendidos todo el día; ese modo nunca escribe en la base.
export function settingsFrom(raw: Partial<TakeawaySettings> | null | undefined, env: Record<string, string | undefined> = {}): TakeawaySettings {
  const s = { ...DEFAULT_TAKEAWAY, ...(raw || {}) };
  return env.CARTA_PRUEBA_LLEVAR === "1" ? { ...s, takeaway_enabled: true, takeaway_from: "00:00", takeaway_until: "23:55" } : s;
}

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + (m || 0); };
const toHHMM = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
export const isHHMM = (s: unknown): s is string => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export type TakeawayState =
  | { open: true; slots: string[]; text: string }
  | { open: false; slots: []; text: string };

// Si hoy se reciben pedidos y a qué horas se puede retirar: desde ahora +
// los minutos mínimos (redondeado a 5) hasta la hora de cierre, cada 15 min.
export function takeawayState(s: TakeawaySettings, now: Date): TakeawayState {
  if (!s.takeaway_enabled) return { open: false, slots: [], text: "Por ahora no estamos recibiendo pedidos para llevar por aquí." };
  const minutes = ecuadorMinutes(now);
  const from = toMin(s.takeaway_from), until = toMin(s.takeaway_until);
  if (minutes < from) return { open: false, slots: [], text: `Recibimos pedidos para llevar desde las ${s.takeaway_from}.` };
  const first = Math.ceil((minutes + s.pickup_minutes) / 5) * 5;
  if (minutes >= until || first > until) return { open: false, slots: [], text: `Por hoy ya no recibimos pedidos para llevar. Mañana desde las ${s.takeaway_from}.` };
  const slots = [toHHMM(first)];
  for (let t = Math.ceil((first + 1) / 15) * 15; t <= until; t += 15) slots.push(toHHMM(t));
  return { open: true, slots, text: `Pedidos para llevar hasta las ${s.takeaway_until}.` };
}

export interface OrderRequest {
  ref: string;
  name: string;
  phone: string;
  pickup: string;      // "HH:MM", una de las horas ofrecidas
  note: string;
  items: { id: string; qty: number }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

// Revisa lo que manda el teléfono del cliente. No confía en precios ni
// nombres: solo ids y cantidades; el servidor pone el resto desde la base.
export function parseOrder(body: unknown): { ok: true; order: OrderRequest } | { ok: false; error: string } {
  const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  const name = clean(b.name, 40);
  const phone = (typeof b.phone === "string" ? b.phone : "").replace(/[^\d+]/g, "");
  const note = clean(b.note, 200);
  const ref = typeof b.ref === "string" && UUID.test(b.ref) ? b.ref : "";
  if (!ref) return { ok: false, error: "Pedido sin identificador. Recarga la página." };
  if (name.length < 2) return { ok: false, error: "Escribe tu nombre para llamarte cuando esté listo." };
  if (!/^\+?\d{9,13}$/.test(phone)) return { ok: false, error: "Escribe un teléfono válido, por ejemplo 0991234567." };
  if (!isHHMM(b.pickup)) return { ok: false, error: "Elige a qué hora pasas a retirar." };
  if (!Array.isArray(b.items) || !b.items.length) return { ok: false, error: "Tu pedido está vacío." };
  if (b.items.length > 30) return { ok: false, error: "Son demasiados productos para un pedido. Llámanos para pedidos grandes." };
  const items: { id: string; qty: number }[] = [];
  for (const raw of b.items as unknown[]) {
    const it = (raw || {}) as Record<string, unknown>;
    const qty = Number(it.qty);
    if (typeof it.id !== "string" || !UUID.test(it.id) || !Number.isInteger(qty) || qty < 1 || qty > 20) {
      return { ok: false, error: "Hay un producto o una cantidad que no es válida en tu pedido." };
    }
    items.push({ id: it.id, qty });
  }
  return { ok: true, order: { ref, name, phone, pickup: b.pickup, note, items } };
}

// Lo que ve cocina, barra y caja en la nota del pedido.
export function orderNote(o: Pick<OrderRequest, "phone" | "pickup" | "note">): string {
  return [`Carta web · Retira ${o.pickup}`, `Tel. ${o.phone}`, o.note].filter(Boolean).join(" · ");
}

export const STATUS_TEXT: Record<string, string> = {
  enviado: "Recibido. En cola para preparar.",
  preparando: "Lo estamos preparando.",
  listo: "¡Listo! Ya puedes pasar a retirarlo.",
  cancelado: "Este pedido fue anulado. Llámanos si es un error.",
};

// ── Pedido por WhatsApp ──────────────────────────────────────────────
// El cliente arma el pedido en /llevar y se abre WhatsApp con el mensaje
// ya escrito. No entra al sistema: lo arma el mesero y confirma el pago.
export type WaMode = "retiro" | "domicilio";
export const PAY_OPTIONS = ["Efectivo", "Transferencia", "Tarjeta"] as const;
export interface WaOrder {
  lines: { name: string; qty: number; price: number }[];
  total: number; name: string; mode: WaMode; address: string; when: string; pay: string; note: string;
}
const money = (n: number) => `$${n.toFixed(2)}`;
const tidy = (v: unknown, max: number) => typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";

export function whatsappMessage(o: WaOrder): string {
  const rows = o.lines.map(l => `${l.qty} × ${tidy(l.name, 60)} — ${money(l.price * l.qty)}`);
  const entrega = o.mode === "domicilio"
    ? `Envío a domicilio: ${tidy(o.address, 120)}${o.when ? `, para las ${o.when}` : ""}`
    : `Retiro en el local${o.when ? ` a las ${o.when}` : ""}`;
  const parts = [
    "Hola Cabane, quiero hacer este pedido:", "",
    ...rows, "",
    `Total: ${money(o.total)}${o.mode === "domicilio" ? " (sin envío)" : ""}`,
    `Nombre: ${tidy(o.name, 40)}`,
    entrega,
    `Pago: ${(PAY_OPTIONS as readonly string[]).includes(o.pay) ? o.pay : "A confirmar"}`,
  ];
  const note = tidy(o.note, 200);
  if (note) parts.push(`Nota: ${note}`);
  parts.push("", "Pedido hecho desde la carta web.");
  return parts.join("\n");
}

export const whatsappUrl = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
