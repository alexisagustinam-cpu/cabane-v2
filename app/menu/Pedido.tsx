"use client";
// Carrito de la carta para llevar (/llevar): botón por plato, barra de abajo
// con el total y la hoja donde el cliente elige retiro o domicilio y cómo
// paga. Al enviar se abre WhatsApp con el pedido escrito: no entra al
// sistema, lo arma el mesero y confirma el pago por el chat.
import { useEffect, useMemo, useRef, useState } from "react";
import s from "./carta.module.css";
import { price, type MenuItem } from "./menu-data";
import { takeawayState, whatsappMessage, whatsappUrl, payMethods, type WaMode, type TakeawaySettings } from "./takeaway";

export type Cart = Record<string, number>;
const CART_KEY = "cabane-carrito";
const CUSTOMER_KEY = "cabane-cliente";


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

export function TakeawayBanner({ state }: { state: ReturnType<typeof takeawayState> }) {
  return (
    <p className={s.takeLine} role="status">
      {state.open ? "Para llevar o a domicilio: arma tu pedido aquí y envíalo por WhatsApp." : state.text}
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

export function PedidoSheet({ settings, whatsapp, items, cart, setQty, clear, total, onClose }: {
  settings: TakeawaySettings; whatsapp: string; items: Map<string, MenuItem>; cart: Cart; setQty: (id: string, n: number) => void; clear: () => void; total: number; onClose: () => void;
}) {
  const [state, setState] = useState(() => takeawayState(settings, new Date()));
  const [name, setName] = useState("");
  const [mode, setMode] = useState<WaMode>("retiro");
  const [address, setAddress] = useState("");
  const [when, setWhen] = useState("");
  const methods = useMemo(() => payMethods(settings), [settings]);
  const [pay, setPay] = useState<string>(() => payMethods(settings)[0]);
  const [note, setNote] = useState("");
  const [sentUrl, setSentUrl] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const c = JSON.parse(localStorage.getItem(CUSTOMER_KEY) || "{}");
      if (c.name) setName(c.name);
    } catch { /* sin datos guardados */ }
    const t = window.setInterval(() => setState(takeawayState(settings, new Date())), 30_000);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { window.clearInterval(t); document.body.style.overflow = prevOverflow; window.removeEventListener("keydown", onKey); };
  }, [settings, onClose]);

  useEffect(() => { if (state.open && !state.slots.includes(when)) setWhen(state.slots[0]); }, [state, when]);

  const lines = useMemo(() => Object.entries(cart).map(([id, qty]) => ({ item: items.get(id)!, qty })).filter(l => l.item), [cart, items]);

  function send(e: React.FormEvent) {
    e.preventDefault();
    const text = whatsappMessage({ lines: lines.map(l => ({ name: l.item.name, qty: l.qty, price: l.item.price })), total, name, mode, address, when, pay, note });
    const url = whatsappUrl(whatsapp, text);
    try { localStorage.setItem(CUSTOMER_KEY, JSON.stringify({ name })); } catch { /* sin almacenamiento */ }
    setSentUrl(url);
    window.open(url, "_blank", "noopener");
  }

  return (
    <div className={s.sheetBackdrop} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={dialogRef} tabIndex={-1} className={s.sheet} role="dialog" aria-modal="true" aria-labelledby="pedido-titulo">
        <div className={s.sheetHead}>
          <h2 id="pedido-titulo">{sentUrl ? "Falta un paso" : "Tu pedido"}</h2>
          <button type="button" className={s.iconBtn} onClick={onClose} aria-label="Cerrar">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>

        {sentUrl ? (
          <div className={s.sheetBody}>
            <div className={s.placed}>
              <p className={s.placedStatus} role="status">Abrimos WhatsApp con tu pedido.</p>
              <p>Toca <strong>Enviar</strong> en WhatsApp. Tu pedido todavía no está confirmado: te respondemos por ahí para confirmarlo y pasarte los datos de pago.</p>
            </div>
            <a className={s.sendBtn} href={sentUrl} target="_blank" rel="noopener noreferrer">Abrir WhatsApp otra vez</a>
            <button type="button" className={s.linkBtn} onClick={() => { clear(); onClose(); }}>Ya lo envié, vaciar mi pedido</button>
          </div>
        ) : (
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
                  <input required minLength={2} maxLength={40} autoComplete="given-name" value={name} onChange={e => setName(e.target.value)} placeholder="¿A nombre de quién?" />
                </label>
                <label className={s.field}>¿Cómo lo recibes?
                  <select value={mode} onChange={e => setMode(e.target.value as WaMode)}>
                    <option value="retiro">Retiro en el local</option>
                    <option value="domicilio">Envío a domicilio</option>
                  </select>
                </label>
                {mode === "domicilio" && (
                  <label className={s.field}>Dirección y referencia
                    <input required minLength={5} maxLength={120} autoComplete="street-address" value={address} onChange={e => setAddress(e.target.value)} placeholder="Calle, número y referencia" />
                  </label>
                )}
                <label className={s.field}>¿Para qué hora?
                  <select value={when} onChange={e => setWhen(e.target.value)}>
                    {state.slots.map((t, i) => <option key={t} value={t}>{i === 0 ? `Lo antes posible (${t})` : t}</option>)}
                  </select>
                </label>
                {methods.length > 1 ? (
                  <label className={s.field}>¿Cómo pagas?
                    <select value={pay} onChange={e => setPay(e.target.value)}>
                      {methods.map(o => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </label>
                ) : <p className={s.payNote}><strong>Pago por {methods[0].toLowerCase()}.</strong></p>}
                <label className={s.field}><span>Nota <span className={s.optional}>(opcional)</span></span>
                  <textarea maxLength={200} rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Ej.: sin cebolla" />
                </label>
                <p className={s.payNote}>
                  {pay === "Transferencia"
                    ? `Se abre WhatsApp con tu pedido escrito. Te enviamos los datos para la transferencia${mode === "domicilio" ? " y el costo del envío" : ""}, y lo preparamos cuando confirmes el pago.`
                    : `Se abre WhatsApp con tu pedido escrito. Te confirmamos por ahí${mode === "domicilio" ? " y te decimos el costo del envío" : ""}.`}
                </p>
                <button type="submit" className={s.sendBtn} disabled={!lines.length}>Enviar pedido por WhatsApp · {price(total)}</button>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
}
