// Pedidos para llevar desde la carta: reglas puras (horario, horas de retiro,
// formas de pago y el mensaje de WhatsApp). El pedido no entra al sistema:
// el cliente lo envía por WhatsApp y el mesero lo arma.
// Sin imports: así las pruebas de node lo cargan directo.

// Ecuador continental está todo el año en UTC-5 (igual que en menu-data).
const ecuadorMinutes = (d: Date) => { const t = new Date(d.getTime() - 5 * 3600_000); return t.getUTCHours() * 60 + t.getUTCMinutes(); };

export interface TakeawaySettings {
  takeaway_enabled: boolean;
  takeaway_from: string;   // "11:00", hora de Ecuador
  takeaway_until: string;  // "21:00"
  pickup_minutes: number;  // lo mínimo que se demora un pedido
  web_payments: string;    // formas de pago de la web, separadas por coma: "Transferencia,Efectivo"
  web_whatsapp: string | null; // WhatsApp que recibe los pedidos (solo números, con código de país)
}

export const DEFAULT_TAKEAWAY: TakeawaySettings = { takeaway_enabled: false, takeaway_from: "11:00", takeaway_until: "21:00", pickup_minutes: 20, web_payments: "Transferencia", web_whatsapp: null };

// Ajustes guardados en la base (menu_settings) o los de fábrica. Con
// CARTA_PRUEBA_LLEVAR=1 (solo en la computadora, para probar el carrito)
// quedan encendidos todo el día; ese modo nunca escribe en la base.
export function settingsFrom(raw: Partial<TakeawaySettings> | null | undefined, env: Record<string, string | undefined> = {}): TakeawaySettings {
  const s = { ...DEFAULT_TAKEAWAY, ...(raw || {}) };
  // Modo prueba: número ficticio, solo para ver el carrito en la computadora.
  return env.CARTA_PRUEBA_LLEVAR === "1" ? { ...s, takeaway_enabled: true, takeaway_from: "00:00", takeaway_until: "23:55", web_whatsapp: s.web_whatsapp || "593900000000" } : s;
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

// ── Pedido por WhatsApp ──────────────────────────────────────────────
// El cliente arma el pedido en /llevar y se abre WhatsApp con el mensaje
// ya escrito. No entra al sistema: lo arma el mesero y confirma el pago.
export const PAY_OPTIONS = ["Transferencia", "Efectivo", "Tarjeta"] as const;

// Formas de pago permitidas en la web (las que se marcan en Admin → Carta).
// Si no hay ninguna válida, solo transferencia: así el pago queda asegurado.
export function payMethods(s: Pick<TakeawaySettings, "web_payments">): (typeof PAY_OPTIONS)[number][] {
  const asked = String(s.web_payments || "").split(",").map(x => x.trim());
  const ok = PAY_OPTIONS.filter(o => asked.includes(o));
  return ok.length ? ok : ["Transferencia"];
}

// "0991234567", "099 123 4567" o "+593 99 123 4567" → "593991234567". Si no parece un número, null.
export function normalizeWhatsapp(v: unknown): string | null {
  const d = (typeof v === "string" ? v : "").replace(/\D/g, "");
  const n = d.startsWith("593") ? d : d.startsWith("0") ? "593" + d.slice(1) : /^9\d{8}$/.test(d) ? "593" + d : d;
  return /^\d{11,13}$/.test(n) ? n : null;
}

export type WaMode = "retiro" | "domicilio";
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
    `Pago: ${o.pay === "Transferencia" ? "Transferencia (te envío el comprobante por este chat)" : (PAY_OPTIONS as readonly string[]).includes(o.pay) ? o.pay : "A confirmar"}`,
  ];
  const note = tidy(o.note, 200);
  if (note) parts.push(`Nota: ${note}`);
  parts.push("", "Pedido hecho desde la carta web.");
  return parts.join("\n");
}

export const whatsappUrl = (number: string, text: string) => `https://wa.me/${number.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
