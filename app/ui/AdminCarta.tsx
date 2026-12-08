"use client";
// Admin → Carta: qué platos salen en la carta del cliente, la imagen de
// cada plato y categoría, y los pedidos para llevar (encender, horario y
// minutos mínimos). Los cambios llegan a /menu y /llevar en un minuto.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FONT, RED, DARK, GREEN, MUTED, BORDER, CARD, CREAM2, ALERT_RED } from "./tokens";
import { Switch } from "./Switch";
import { toast } from "./Toaster";
import { isSafeMode } from "./safe-mode";
import { CATEGORY_ART, LOGO_ART, displayName } from "../menu/menu-data";
import { DEFAULT_TAKEAWAY, isHHMM, PAY_OPTIONS, payMethods, normalizeWhatsapp, type TakeawaySettings } from "../menu/takeaway";
import { PROD_MENU_URL } from "./MenuQr";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = any;
type Product = { id: string; name: string; category: string; price: number; menu_visible?: boolean | null; menu_image?: string | null };
type Category = { id: string; name: string; sort: number; menu_image?: string | null };
type AdminFetch = (input: string, init: RequestInit) => Promise<Response>;

const card = { background: CARD, border: `1.5px solid ${CREAM2}`, borderRadius: 16, padding: 16, marginBottom: 18 } as const;
const h2 = { fontSize: 18, fontWeight: 900, color: DARK, margin: "0 0 4px" } as const;
const help = { fontSize: 14, color: MUTED, margin: "0 0 12px", lineHeight: 1.4 } as const;
const btn = (primary = false) => ({
  minHeight: 44, padding: "0 16px", borderRadius: 12, border: primary ? "none" : `1.5px solid ${BORDER}`,
  background: primary ? RED : "#fff", color: primary ? "#fff" : DARK, fontFamily: FONT, fontWeight: 800, fontSize: 14, cursor: "pointer",
}) as const;
const input = { minHeight: 44, borderRadius: 10, border: `1.5px solid ${BORDER}`, padding: "0 12px", fontFamily: FONT, fontSize: 16, background: "#fff", color: DARK } as const;

// Achica fotos grandes del teléfono antes de subirlas (máx. 1400 px, JPG).
// Los PNG livianos (dibujos con fondo transparente) se suben tal cual.
async function prepareImage(file: File): Promise<File> {
  if (file.type === "image/png" && file.size < 1.5 * 1024 * 1024) return file;
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob: Blob = await new Promise(r => c.toBlob(b => r(b!), "image/jpeg", 0.85));
  return new File([blob], "foto.jpg", { type: "image/jpeg" });
}

export function AdminCarta({ db, adminFetch }: { db: DB; adminFetch: AdminFetch }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [settings, setSettings] = useState<TakeawaySettings>(DEFAULT_TAKEAWAY);
  const [missingPhase, setMissingPhase] = useState(false);
  const [hasWebCols, setHasWebCols] = useState(true); // Fase 22 corrida (web_payments / web_whatsapp)
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<{ kind: "product" | "category"; id: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [{ data: p }, { data: c }, s] = await Promise.all([
      db.from("products").select("*").eq("is_active", true).order("category").order("name"),
      db.from("categories").select("*").order("sort").order("name"),
      db.from("menu_settings").select("*").eq("id", 1).maybeSingle(),
    ]);
    setProducts((p || []) as Product[]);
    setCats((c || []) as Category[]);
    setMissingPhase(!!p?.length && !("menu_visible" in p[0]) || !!s.error);
    if (s.data) { setSettings({ ...DEFAULT_TAKEAWAY, ...s.data }); setHasWebCols("web_payments" in s.data); }
    setLoading(false);
  }, [db]);
  useEffect(() => { load(); }, [load]);

  const local = typeof window !== "undefined" && isSafeMode();
  const llevarUrl = typeof window === "undefined" ? "" : local ? PROD_MENU_URL.replace(/\/menu$/, "/llevar") : `${window.location.origin}/llevar`;

  // Guarda los ajustes. Si la base no cambia ninguna fila (por ejemplo, el
  // usuario no es administrador) lo dice, en vez de avisar "Guardado".
  async function saveSettings(next: TakeawaySettings = settings) {
    if (!isHHMM(next.takeaway_from) || !isHHMM(next.takeaway_until)) { toast("Escribe las horas como 11:00", "error"); return; }
    if (next.takeaway_from >= next.takeaway_until) { toast("La hora de inicio tiene que ser antes del cierre", "error"); return; }
    const wa = String(next.web_whatsapp || "").trim() ? normalizeWhatsapp(next.web_whatsapp) : null;
    if (String(next.web_whatsapp || "").trim() && !wa) { toast("El WhatsApp no parece un número. Ej.: 0991234567", "error"); return; }
    const pays = payMethods(next).join(",");
    // Sin la Fase 22 en la base, esas dos columnas no existen: no se envían.
    const { web_payments: _p, web_whatsapp: _w, ...base } = next; void _p; void _w;
    const payload = { ...base, ...(hasWebCols ? { web_payments: pays, web_whatsapp: wa } : {}), updated_at: new Date().toISOString() };
    setSaving(true);
    const { data, error } = await db.from("menu_settings").update(payload).eq("id", 1).select("id");
    setSaving(false);
    if (error) { toast(/menu_settings|web_/.test(error.message) ? "Falta correr el SQL en Supabase" : error.message, "error"); load(); }
    else if (!local && !(data && data.length)) { toast("No se guardó: entre con un usuario administrador", "error"); load(); }
    else { if (hasWebCols) setSettings(x => ({ ...x, web_payments: pays, web_whatsapp: wa })); toast(local ? "Modo prueba: no se guardó en la base real" : "Guardado. La carta se actualiza en 1 minuto.", "success"); }
  }

  async function setVisible(p: Product, visible: boolean) {
    setProducts(list => list.map(x => x.id === p.id ? { ...x, menu_visible: visible } : x));
    const { error } = await db.from("products").update({ menu_visible: visible }).eq("id", p.id);
    if (error) {
      setProducts(list => list.map(x => x.id === p.id ? { ...x, menu_visible: !visible } : x));
      toast(/menu_visible/.test(error.message) ? "Falta correr la Fase 21 en Supabase" : error.message, "error");
    }
  }

  function pickImage(kind: "product" | "category", id: string) {
    target.current = { kind, id };
    fileRef.current?.click();
  }

  async function upload(file: File) {
    const t = target.current; if (!t) return;
    setBusy(t.id);
    try {
      const form = new FormData();
      form.set("kind", t.kind); form.set("id", t.id); form.set("file", await prepareImage(file));
      const res = await adminFetch("/api/admin/carta-foto", { method: "POST", body: form });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) { toast(out.error || "No se pudo subir la imagen", "error"); return; }
      if (out.safeMode) { toast("Modo prueba: la imagen no se subió a la base real", "success"); return; }
      const apply = <T extends { id: string; menu_image?: string | null }>(list: T[]) => list.map(x => x.id === t.id ? { ...x, menu_image: out.url } : x);
      if (t.kind === "product") setProducts(apply); else setCats(apply);
      toast("Imagen guardada. Sale en la carta en 1 minuto.", "success");
    } finally { setBusy(null); }
  }

  async function removeImage(kind: "product" | "category", id: string) {
    setBusy(id);
    const res = await adminFetch("/api/admin/carta-foto", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind, id }) });
    setBusy(null);
    const out = await res.json().catch(() => ({}));
    if (!res.ok) { toast(out.error || "No se pudo quitar la imagen", "error"); return; }
    if (out.safeMode) { toast("Modo prueba: no se cambió la base real", "success"); return; }
    const clear = <T extends { id: string; menu_image?: string | null }>(list: T[]) => list.map(x => x.id === id ? { ...x, menu_image: null } : x);
    if (kind === "product") setProducts(clear); else setCats(clear);
  }

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = products.filter(p => p.name.trim().toLowerCase() !== "llevar" && (!q || p.name.toLowerCase().includes(q)));
    const order = cats.map(c => c.name);
    const names = [...new Set(list.map(p => p.category))].sort((a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99));
    return names.map(n => ({ name: n, items: list.filter(p => p.category === n) }));
  }, [products, cats, query]);
  const shown = products.filter(p => p.menu_visible !== false && p.name.trim().toLowerCase() !== "llevar").length;

  if (loading) return <p style={{ color: MUTED, fontFamily: FONT }}>Cargando la carta…</p>;

  return (
    <div style={{ fontFamily: FONT }}>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload(f); }} />

      {missingPhase && (
        <div role="alert" style={{ ...card, background: "#FFF4E5", borderColor: "#E8A33C", color: DARK, fontWeight: 700 }}>
          Falta correr <code>supabase/fase21-carta-y-pedidos-para-llevar.sql</code> en Supabase. Hasta entonces no se puede ocultar platos, subir imágenes ni recibir pedidos para llevar.
        </div>
      )}

      <div className="stats-2col">
        {/* Pedidos para llevar */}
        <section style={card} aria-labelledby="carta-llevar">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <h2 id="carta-llevar" style={h2}>Pedidos para llevar</h2>
            <Switch checked={settings.takeaway_enabled} label="Recibir pedidos para llevar desde la carta"
              onChange={v => { const next = { ...settings, takeaway_enabled: v }; setSettings(next); saveSettings(next); }} />
          </div>
          <p style={help}>
            {settings.takeaway_enabled
              ? "Encendido: el cliente arma su pedido en el enlace de abajo y lo envía por WhatsApp al local. No entra al sistema: lo arma el mesero y confirma el pago por el chat."
              : "Apagado: el enlace muestra la carta, pero sin poder pedir. Apáguelo cuando estén llenos."}
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <label style={{ display: "grid", gap: 4, fontSize: 14, fontWeight: 700, color: DARK }}>Desde
              <input type="time" style={input} value={settings.takeaway_from} onChange={e => setSettings(s => ({ ...s, takeaway_from: e.target.value }))} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 14, fontWeight: 700, color: DARK }}>Hasta
              <input type="time" style={input} value={settings.takeaway_until} onChange={e => setSettings(s => ({ ...s, takeaway_until: e.target.value }))} />
            </label>
          </div>
          <label style={{ display: "grid", gap: 4, fontSize: 14, fontWeight: 700, color: DARK, marginBottom: 14 }}>Minutos mínimos para retirar
            <input type="number" min={5} max={180} step={5} style={input} value={settings.pickup_minutes}
              onChange={e => setSettings(s => ({ ...s, pickup_minutes: Math.max(5, Math.min(180, Number(e.target.value) || 20)) }))} />
          </label>
          {hasWebCols ? (
            <>
              <label style={{ display: "grid", gap: 4, fontSize: 14, fontWeight: 700, color: DARK, marginBottom: 14 }}>WhatsApp que recibe los pedidos
                <input type="tel" inputMode="tel" autoComplete="off" style={input} value={settings.web_whatsapp || ""} placeholder="0991234567"
                  onChange={e => setSettings(x => ({ ...x, web_whatsapp: e.target.value }))} />
                {settings.takeaway_enabled && !normalizeWhatsapp(settings.web_whatsapp) &&
                  <span role="alert" style={{ fontSize: 13, fontWeight: 700, color: ALERT_RED }}>Sin este número el cliente ve la carta pero no puede pedir.</span>}
              </label>
              <fieldset style={{ border: 0, padding: 0, margin: "0 0 14px" }}>
                <legend style={{ fontSize: 14, fontWeight: 700, color: DARK, padding: 0, marginBottom: 4 }}>Formas de pago en la web</legend>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
                  {PAY_OPTIONS.map(o => {
                    const on = payMethods(settings).includes(o);
                    return (
                      <label key={o} style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 44, fontWeight: 700, fontSize: 15, color: DARK }}>
                        <input type="checkbox" checked={on} style={{ width: 22, height: 22 }} onChange={() => {
                          const cur = payMethods(settings) as string[];
                          const nextList = on ? cur.filter(x => x !== o) : PAY_OPTIONS.filter(x => x === o || cur.includes(x));
                          if (!nextList.length) { toast("Deje al menos una forma de pago", "error"); return; }
                          setSettings(x => ({ ...x, web_payments: nextList.join(",") }));
                        }} />{o}
                      </label>
                    );
                  })}
                </div>
                <p style={{ ...help, margin: "4px 0 0" }}>Solo transferencia asegura el pago antes de preparar. Si deja una sola, el cliente no elige.</p>
              </fieldset>
            </>
          ) : (
            <p role="alert" style={{ ...help, color: ALERT_RED, fontWeight: 700 }}>
              Falta correr <code>supabase/fase22-carta-whatsapp-y-pagos.sql</code> en Supabase para poner el WhatsApp y las formas de pago.
            </p>
          )}
          <button style={btn(true)} disabled={saving} onClick={() => saveSettings()}>{saving ? "Guardando…" : "Guardar cambios"}</button>

          <div style={{ marginTop: 16, paddingTop: 14, borderTop: `1px solid ${CREAM2}` }}>
            <p style={{ ...help, marginBottom: 8 }}>Enlace para Instagram, WhatsApp y Google:</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <code style={{ flex: "1 1 200px", padding: "10px 12px", background: "#fff", borderRadius: 10, border: `1.5px solid ${CREAM2}`, fontSize: 14, wordBreak: "break-all" }}>{llevarUrl}</code>
              <button style={btn()} onClick={() => navigator.clipboard?.writeText(llevarUrl).then(() => toast("Enlace copiado", "success"))}>Copiar</button>
            </div>
          </div>
        </section>

        {/* Imágenes de categorías */}
        <section style={card} aria-labelledby="carta-cats">
          <h2 id="carta-cats" style={h2}>Imagen de cada categoría</h2>
          <p style={help}>Sale en &quot;¿Qué se te antoja?&quot; y arriba de cada categoría. Sin imagen propia se usa el dibujo de la chica del logo.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: 10 }}>
            {cats.filter(c => c.name !== "Extras").map(c => (
              <div key={c.id} style={{ background: "#fff", borderRadius: 12, border: `1.5px solid ${CREAM2}`, padding: 8, display: "grid", gap: 6 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.menu_image || CATEGORY_ART[c.name] || LOGO_ART} alt="" style={{ width: "100%", aspectRatio: "1", objectFit: "contain", background: "#F5EDE1", borderRadius: 8 }} />
                <strong style={{ fontSize: 14, color: DARK }}>{c.name}</strong>
                <div style={{ display: "flex", gap: 6 }}>
                  <button style={{ ...btn(), flex: 1, padding: "0 8px", fontSize: 13 }} disabled={busy === c.id} onClick={() => pickImage("category", c.id)}>{busy === c.id ? "Subiendo…" : "Cambiar"}</button>
                  {c.menu_image && <button style={{ ...btn(), padding: "0 10px", fontSize: 13, color: ALERT_RED }} aria-label={`Quitar imagen de ${c.name}`} onClick={() => removeImage("category", c.id)}>Quitar</button>}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Platos */}
      <section style={card} aria-labelledby="carta-platos">
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <h2 id="carta-platos" style={h2}>Platos en la carta</h2>
          <span style={{ fontSize: 14, fontWeight: 700, color: MUTED }}>{shown} de {products.filter(p => p.name.trim().toLowerCase() !== "llevar").length} se muestran</span>
        </div>
        <p style={help}>Apague un plato para que no salga en la carta (se sigue vendiendo en el sistema). Precio, nombre y descripción se cambian en Productos.</p>
        <input type="search" placeholder="Buscar plato" aria-label="Buscar plato" value={query} onChange={e => setQuery(e.target.value)} style={{ ...input, width: "100%", marginBottom: 12 }} />
        {groups.map(g => (
          <div key={g.name} style={{ marginBottom: 14 }}>
            <h3 style={{ fontSize: 15, fontWeight: 900, color: RED, margin: "6px 0" }}>{g.name}</h3>
            <ul style={{ listStyle: "none", margin: 0, padding: 0, background: "#fff", borderRadius: 12, border: `1.5px solid ${CREAM2}` }}>
              {g.items.map((p, i) => (
                <li key={p.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderTop: i ? `1px solid ${CREAM2}` : "none", opacity: p.menu_visible === false ? 0.55 : 1 }}>
                  <button onClick={() => pickImage("product", p.id)} disabled={busy === p.id} aria-label={`${p.menu_image ? "Cambiar" : "Subir"} foto de ${p.name}`}
                    style={{ width: 48, height: 48, flex: "none", borderRadius: 10, border: `1.5px dashed ${BORDER}`, background: "#F5EDE1", padding: 0, overflow: "hidden", cursor: "pointer", fontSize: 11, color: MUTED, fontWeight: 800 }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {busy === p.id ? "…" : p.menu_image ? <img src={p.menu_image} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : "Foto"}
                  </button>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 800, color: DARK, fontSize: 15 }}>{displayName(p.name)}</div>
                    <div style={{ fontSize: 13, color: MUTED }}>
                      ${Number(p.price).toFixed(2)}{p.menu_visible === false ? " · No sale en la carta" : ""}
                      {p.menu_image && <> · <button onClick={() => removeImage("product", p.id)} style={{ background: "none", border: 0, padding: 0, color: ALERT_RED, fontWeight: 700, fontFamily: FONT, fontSize: 13, cursor: "pointer" }}>quitar foto</button></>}
                    </div>
                  </div>
                  <Switch checked={p.menu_visible !== false} label={`Mostrar ${p.name} en la carta`} onChange={v => setVisible(p, v)} disabled={missingPhase} />
                </li>
              ))}
            </ul>
          </div>
        ))}
        {!groups.length && <p style={help}>No hay platos con &quot;{query}&quot;.</p>}
        <p style={{ ...help, margin: 0, color: GREEN, fontWeight: 700 }}>Los cambios salen en la carta en 1 minuto.</p>
      </section>
    </div>
  );
}
