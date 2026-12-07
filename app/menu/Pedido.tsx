"use client";
// Carrito de la carta para llevar (/llevar): botón por plato, barra de abajo
// con el total y la hoja donde el cliente pone su nombre, teléfono y la
// hora de retiro. Después muestra el número de pedido y cómo va.
import { useEffect, useMemo, useRef, useState } from "react";
import s from "./carta.module.css";
import { price, type MenuItem } from "./menu-data";
import { takeawayState, STATUS_TEXT, type TakeawaySettings } from "./takeaway";

export type Cart = Record<string, number>;
const CART_KEY = "cabane-carrito";
const LAST_KEY = "cabane-ultimo-pedido";
const CUSTOMER_KEY = "cabane-cliente";

const uuid = () => crypto.randomUUID?.() ?? "10000000-1000-4000-8000-100000000000".replace(/[018]/g, c => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16));

export function useCart(items: Map<string, MenuItem>) {
  const [cart, setCart] = useState<Cart>({});
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || "{}") as Cart;
      // Solo lo que sigue en la carta (un plato pudo ocultarse o cambiar).
      setCart(Object.fromEntries(Object.entries(saved).filter(([id, n]) => items.has(id) && n > 0 && n <= 20)));
    } catch { /* carrito dañado: empieza vacío */ }
    loaded.current = true;
  }, [items]);
  useEffect(() => { if (loaded.current) localStorage.setItem(CART_KEY, JSON.stringify(cart)); }, [cart]);
  const set = (id: string, n: number) => setCart(c => {
    const next = { ...c };
    if (n <= 0) delete next[id]; else next[id] = Math.min(20, n);
    return next;
  });
  const count = Object.values(cart).reduce((a, b) => a + b, 0);
  const total = Object.entries(cart).reduce((a, [id, n]) => a + (items.get(id)?.price ?? 0) * n, 0);
  return { cart, set, clear: () => setCart({}), count, total };
}

export function AddButton({ item, qty, onSet }: { item: MenuItem; qty: number; onSet: (n: number) => void }) {
  if (!qty) {
    return (
      <button type="button" className={s.addBtn} onClick={() => onSet(1)} aria-label={`Agregar ${item.name} al pedido`}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    );
  }
  return (
    <span className={s.stepper} role="group" aria-label={`${item.name}: ${qty} en el pedido`}>
      <button type="button" onClick={() => onSet(qty - 1)} aria-label={qty === 1 ? `Quitar ${item.name}` : `Uno menos de ${item.name}`}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 12h14" /></svg>
      </button>
      <span aria-live="polite">{qty}</span>
      <button type="button" onClick={() => onSet(qty + 1)} disabled={qty >= 20} aria-label={`Uno más de ${item.name}`}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </span>
  );
}

export type Placed = { ref: string; number: number; pickup: string; total: number; items: { name: string; qty: number; price: number }[]; simulated?: boolean; at: number };

export function TakeawayBanner({ state }: { state: ReturnType<typeof takeawayState> }) {
  return (
    <p className={`${s.takeBanner} ${state.open ? s.takeBannerOpen : ""}`} role="status">
      <span className={s.dot} aria-hidden="true" />
      {state.open ? `Pide aquí y pasa a retirar. Lo más pronto: ${state.slots[0]}. Pagas al retirar.` : state.text}
    </p>
  );
}

export function PedidoBar({ count, total, onOpen }: { count: number; total: number; onOpen: () => void }) {
  if (!count) return null;
  return (
    <div className={s.cartBar}>
      <button type="button" className={s.cartBarBtn} onClick={onOpen}>
        <span className={s.cartCount}>{count}</span>
        <span>Ver mi pedido</span>
        <strong>{price(total)}</strong>
      </button>
    </div>
  );
}

export function PedidoSheet({ settings, items, cart, setQty, clear, total, onClose }: {
  settings: TakeawaySettings; items: Map<string, MenuItem>; cart: Cart; setQty: (id: string, n: number) => void; clear: () => void; total: number; onClose: () => void;
}) {
  const [state, setState] = useState(() => takeawayState(settings, new Date()));
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [pickup, setPickup] = useState("");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [placed, setPlaced] = useState<Placed | null>(null);
  const refKey = useRef<string>("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "{}");
      if (c.name) setName(c.name); if (c.phone) setPhone(c.phone);
    } catch { /* sin datos guardados */ }
    const t = window.setInterval(() => setState(takeawayState(settings, new Date())), 30_000);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearInterval(t); document.body.style.overflow = prevOverflow; window.removeEventListener("keydown", onKey); };
  }, [settings, onClose]);

  useEffect(() => { if (state.open && !state.slots.includes(pickup)) setPickup(state.slots[0]); }, [state, pickup]);

  const lines = useMemo(() => Object.entries(cart).map(([id, qty]) => ({ item: items.get(id)!, qty })).filter(l => l.item), [cart, items]);
  // Una clave por composición del pedido: reintentar no duplica; cambiar el pedido crea otra.
  const signature = JSON.stringify(cart);
  useEffect(() => { refKey.current = uuid(); }, [signature]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSending(true);
    try {
      const res = await fetch("/api/carta/pedido", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: refKey.current, name, phone, pickup, note, items: lines.map(l => ({ id: l.item.id, qty: l.qty })), website: (e.target as HTMLFormElement).website?.value || "" }),
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) { setError(out.error || "No pudimos enviar tu pedido. Intenta de nuevo."); return; }
      const p: Placed = { ...out, at: Date.now() };
      localStorage.setItem(LAST_KEY, JSON.stringify(p));
      localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ name, phone }));
      setPlaced(p);
      clear();
    } catch {
      setError("Sin conexión. Revisa tu internet e intenta de nuevo.");
    } finally { setSending(false); }
  }

  return (
    <div className={s.sheetBackdrop} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} tabIndex={-1} className={s.sheet} role="dialog" aria-modal="true" aria-labelledby="pedido-titulo">
        <div className={s.sheetHead}>
          <h2 id="pedido-titulo">{placed ? "Pedido enviado" : "Tu pedido para llevar"}</h2>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        {placed ? <PlacedView placed={placed} onClose={onClose} /> : (
          <form onSubmit={send} className={s.sheetBody}>
            <ul className={s.cartList}>
              {lines.map(({ item, qty }) => (
                <li key={item.id}>
                  <span className={s.cartName}>{item.name}<small>{price(item.price)} c/u</small></span>
                  <AddButton item={item} qty={qty} onSet={n => setQty(item.id, n)} />
                  <strong>{price(item.price * qty)}</strong>
                </li>
              ))}
            </ul>
            <p className={s.cartTotal}><span>Total</span><strong>{price(total)}</strong></p>

            {!state.open ? <p className={s.formError} role="alert">{state.text}</p> : (
              <>
                <label className={s.field}>Tu nombre
                  <input required minLength={2} maxLength={40} autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} placeholder="Para llamarte cuando esté listo" />
                </label>
                <label className={s.field}>Teléfono
                  <input required type="tel" inputMode="tel" autoComplete="tel" pattern="\+?[\d\s-]{9,16}" value={phone} onChange={e => setPhone(e.target.value)} placeholder="0991234567" />
                </label>
                <label className={s.field}>¿A qué hora pasas?
                  <select value={pickup} onChange={e => setPickup(e.target.value)}>
                    {state.slots.map((t, i) => <option key={t} value={t}>{i === 0 ? `Lo antes posible (${t})` : t}</option>)}
                  </select>
                </label>
                <label className={s.field}><span>Nota para la cocina <span className={s.optional}>(opcional)</span></span>
                  <textarea maxLength={200} rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: sin cebolla" />
                </label>
                <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className={s.trap} />
                {error && <p className={s.formError} role="alert">{error}</p>}
                <p className={s.payNote}>Pagas al retirar en el local: efectivo, tarjeta o transferencia.</p>
                <button type="submit" className={s.sendBtn} disabled={sending || !lines.length}>
                  {sending ? "Enviando…" : `Enviar pedido · ${price(total)}`}
                </button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}

function PlacedView({ placed, onClose }: { placed: Placed; onClose: () => void }) {
  const [status, setStatus] = useState("enviado");
  // Consulta cómo va cada 20 s mientras está abierto, hasta que esté listo (máx. 2 h).
  useEffect(() => {
    let stop = false;
    const check = async () => {
      if (stop || Date.now() - placed.at > 2 * 3600_000) return;
      const r = await fetch(`/api/carta/pedido?ref=${placed.ref}`, { cache: "no-store" }).then(x => x.json()).catch(() => null);
      if (r?.status) setStatus(r.status);
      if (r?.status === "listo" || r?.status === "cancelado") stop = true;
    };
    check();
    const t = window.setInterval(check, 20_000);
    return () => { stop = true; window.clearInterval(t); };
  }, [placed]);

  return (
    <div className={s.sheetBody}>
      <div className={s.placed}>
        {placed.number > 0 && <p className={s.placedNumber}>#{placed.number}</p>}
        <p className={s.placedStatus} role="status">{STATUS_TEXT[status] || STATUS_TEXT.enviado}</p>
        <p>Retiras a las <strong>{placed.pickup}</strong>. Total <strong>{price(placed.total)}</strong>, pagas al retirar.</p>
        {placed.simulated && <p className={s.formError}>Modo prueba: este pedido no llegó a la cocina.</p>}
      </div>
      <ul className={s.cartList}>
        {placed.items.map((l, i) => <li key={i}><span className={s.cartName}>{l.qty} × {l.name}</span><strong>{price(l.price * l.qty)}</strong></li>)}
      </ul>
      <button type="button" className={s.sendBtn} onClick={onClose}>Volver a la carta</button>
    </div>
  );
}

// Si el cliente cierra la página y vuelve, puede ver su último pedido.
export function useLastOrder(): [Placed | null, () => void] {
  const [last, setLast] = useState<Placed | null>(null);
  useEffect(() => {
    try {
      const p = JSON.parse(localStorage.getItem(LAST_KEY) || "null") as Placed | null;
      if (p && Date.now() - p.at < 4 * 3600_000) setLast(p);
    } catch { /* nada guardado */ }
  }, []);
  return [last, () => setLast(null)];
}

export function LastOrderView({ placed, onClose }: { placed: Placed; onClose: () => void }) {
  return (
    <div className={s.sheetBackdrop} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={s.sheet} role="dialog" aria-modal="true" aria-labelledby="ultimo-titulo">
        <div className={s.sheetHead}>
          <h2 id="ultimo-titulo">Tu último pedido</h2>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
        <PlacedView placed={placed} onClose={onClose} />
      </div>
    </div>
  );
}
