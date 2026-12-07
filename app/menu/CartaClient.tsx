"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import s from "./carta.module.css";
import { price, openStatus, ecuadorNow, joinEs, DAY_NAMES, type MenuSection, type MenuItem } from "./menu-data";
import type { INFO as InfoType } from "./info";

type Info = typeof InfoType;

// Todo lo que el cliente puede leer de un plato al abrirlo.
const detailText = (i: MenuItem) => `${i.description || ""} ${i.ingredients.join(" ")}`;
const hasDetail = (i: MenuItem) => !!i.description || i.ingredients.length > 0;

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Íconos de línea propios de la carta.
const Ico = {
  search: <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m20 20-4-4"/></svg>,
  close: <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>,
  pin: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></svg>,
  clock: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>,
  ig: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r=".9" fill="currentColor" stroke="none"/></svg>,
  wa: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7L4 20Z"/><path d="M9 9.5c0 3 2.5 5.5 5.5 5.5l1-1.6-1.8-.9-.8.8a4 4 0 0 1-2.2-2.2l.8-.8-.9-1.8L9 9.5Z"/></svg>,
  tt: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.5 2.6 2.4 4.3 5 4.5"/></svg>,
  star: <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 3.5l2.6 5.5 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6L3.4 9.7l6-.7Z"/></svg>,
};

// Dibujos de línea por categoría: van en lugar de fotos hasta que se suban
// las fotos reales de los platos desde Admin.
const L = { fill: "none", stroke: "currentColor", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const CAT_ART: Record<string, React.ReactNode> = {
  "desayunos": <><path {...L} d="M12 30c-3-7 2-14 9-14 4-5 13-5 16 1 6 0 9 7 6 12 2 6-4 11-10 9-4 4-12 4-15-1-5 1-8-3-6-7Z"/><circle {...L} cx="27" cy="27" r="6"/></>,
  "sanduches": <><path {...L} d="M8 30 24 12l16 18Z"/><path {...L} d="M10 33c5 2 9-2 14 0s9 2 14 0"/><path {...L} d="M8 36h32"/></>,
  "clasicos": <><path {...L} d="M8 32c0-4 26-18 31-18s3 6 0 8S13 37 10 36s-2-2-2-4Z"/><path {...L} d="m18 27 3-5M24 24l3-5M30 21l3-4"/></>,
  "para-compartir": <><circle {...L} cx="17" cy="26" r="9"/><circle {...L} cx="32" cy="22" r="9"/><path {...L} d="M13 24h8M28 20h8"/></>,
  "tablitas": <><rect {...L} x="7" y="16" width="28" height="20" rx="4"/><path {...L} d="M35 26h6"/><circle {...L} cx="16" cy="25" r="3"/><path {...L} d="M22 22h8M22 28h6"/></>,
  "ensaladas": <><path {...L} d="M7 24h34c0 8-7 14-17 14S7 32 7 24Z"/><path {...L} d="M16 24c-2-6 2-10 7-10-1 5-3 8-7 10ZM26 24c1-5 6-8 10-6-2 4-5 6-10 6Z"/></>,
  "cafes": <><path {...L} d="M11 20h22v8a10 10 0 0 1-10 10h-2a10 10 0 0 1-10-10Z"/><path {...L} d="M33 22h3a4 4 0 0 1 0 8h-4"/><path {...L} d="M18 9c-2 2 2 4 0 6M24 8c-2 2 2 4 0 6"/></>,
  "bebidas": <><path {...L} d="M13 16h20l-3 24H16Z"/><path {...L} d="m25 16 5-9h5"/><path {...L} d="M14 24h18"/></>,
  "postres": <><path {...L} d="M8 32 34 18l6 6v12H8Z"/><path {...L} d="M8 32h32"/><path {...L} d="M34 18c0-3 2-5 4-5"/><circle {...L} cx="38" cy="12" r="2"/></>,
  "extras": <><path {...L} d="M14 22h20l-3 16H17Z"/><path {...L} d="M17 22l-1-12M21 22V8M25 22l1-13M29 22l2-11"/></>,
};
const catArt = (slug: string) => (
  <svg viewBox="0 0 48 48" aria-hidden="true">{CAT_ART[slug] ?? <circle {...L} cx="24" cy="24" r="12"/>}</svg>
);

export default function CartaClient({ sections, info }: { sections: MenuSection[]; info: Info }) {
  const [active, setActive] = useState(sections[0]?.slug ?? "");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) => setExpanded(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const [status, setStatus] = useState<{ open: boolean; text: string } | null>(null);
  const [today, setToday] = useState<number | null>(null);

  const barRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const walkerRef = useRef<HTMLImageElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // El fondo del navegador (rebote en iPhone) con el mismo papel de la carta.
  useEffect(() => {
    const prev = document.body.style.background;
    document.body.style.background = "#DBC9B1";
    return () => { document.body.style.background = prev; };
  }, []);

  // Horario: se calcula en el teléfono del cliente, con la hora de Ecuador.
  useEffect(() => {
    const tick = () => {
      setToday(ecuadorNow(new Date()).day);
      if (info.hours) setStatus(openStatus(info.hours, new Date()));
    };
    tick();
    const t = window.setInterval(tick, 60_000);
    return () => window.clearInterval(t);
  }, [info.hours]);

  const q = norm(query.trim());
  const visible = useMemo(() => {
    if (!q) return sections;
    return sections
      .map(sec => ({ ...sec, items: sec.items.filter(i => norm(i.name).includes(q) || norm(detailText(i)).includes(q) || norm(sec.name).includes(q)) }))
      .filter(sec => sec.items.length);
  }, [sections, q]);
  const resultCount = visible.reduce((n, sec) => n + sec.items.length, 0);

  // Al buscar, los resultados se muestran desde arriba de la carta.
  useEffect(() => {
    const menu = menuRef.current, bar = barRef.current;
    if (!searching || !menu || !bar) return;
    const top = menu.offsetTop - bar.offsetHeight;
    if (Math.abs(window.scrollY - top) > 4) window.scrollTo({ top });
  }, [q, searching]);

  // Categoría activa según lo que se está leyendo.
  useEffect(() => {
    const els = sections.map(sec => document.getElementById(`cat-${sec.slug}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(entries => {
      const hit = entries.filter(e => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
      if (hit) setActive(hit.target.id.replace(/^cat-/, ""));
    }, { rootMargin: "-30% 0px -60% 0px" });
    els.forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [sections, visible]);

  // El chip activo se mantiene a la vista dentro de la fila (sin mover la página).
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-slug="${active}"]`);
    if (!row || !chip) return;
    row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2, behavior: "smooth" });
  }, [active]);

  // La chica del logo camina por la barra según cuánto se ha recorrido la carta.
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastY = window.scrollY, idle = 0, raf = 0;
    const place = () => {
      raf = 0;
      const menu = menuRef.current, track = trackRef.current, w = walkerRef.current;
      if (!menu || !track || !w) return;
      const start = menu.offsetTop - window.innerHeight * 0.4;
      const end = menu.offsetTop + menu.offsetHeight - window.innerHeight;
      const p = Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, end - start)));
      const x = p * (track.clientWidth - w.clientWidth);
      const dir = window.scrollY < lastY ? -1 : 1;
      w.style.transform = `translateX(${x}px) scaleX(${dir})`;
      lastY = window.scrollY;
      if (!reduce) {
        w.parentElement?.classList.add(s.walking);
        window.clearTimeout(idle);
        idle = window.setTimeout(() => w.parentElement?.classList.remove(s.walking), 160);
      }
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(place); };
    place();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); window.clearTimeout(idle); };
  }, []);

  function goTo(slug: string) {
    const el = document.getElementById(`cat-${slug}`);
    if (!el) return;
    const offset = (barRef.current?.offsetHeight ?? 0) + 8;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset, behavior: reduce ? "auto" : "smooth" });
    setActive(slug);
  }

  function openSearch() {
    setSearching(true);
    requestAnimationFrame(() => searchRef.current?.focus());
  }
  function closeSearch() { setQuery(""); setSearching(false); }

  const tileSections = sections.filter(sec => sec.slug !== "extras");
  const total = sections.reduce((n, sec) => n + sec.items.length, 0);
  const mapsHref = info.mapsUrl || (info.address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`Cabane Sandwiches ${info.address} ${info.city}`)}` : null);
  const waHref = info.whatsapp ? `https://wa.me/${info.whatsapp}` : null;

  return (
    <div className={s.page}>
      {/* ── PORTADA ─────────────────────────────────────── */}
      <header className={s.hero}>
        <div className={s.heroFigure}>
          <Image src="/menu-figura.png" alt="" width={370} height={480} priority className={s.heroWalker} />
          <span className={s.heroGround} aria-hidden="true" />
        </div>
        <div className={s.heroCopy}>
          <h1 className={s.wordmark}>
            <Image src="/menu-marca.png" alt="Cabane Sanduches" width={530} height={200} priority />
          </h1>
          <p className={s.tagline}>Sánduches, desayunos, cafés y postres hechos al momento. {info.city}.</p>
          {status && (
            <p className={`${s.status} ${status.open ? s.statusOpen : ""}`}>
              <span className={s.dot} aria-hidden="true" />{status.text}
            </p>
          )}
          <div className={s.heroActions}>
            <a href="#carta" className={s.btnPrimary} onClick={e => { e.preventDefault(); if (sections[0]) goTo(sections[0].slug); }}>Ver la carta</a>
            {mapsHref
              ? <a href={mapsHref} target="_blank" rel="noopener noreferrer" className={s.btnGhost}>{Ico.pin} Cómo llegar</a>
              : info.instagram && <a href={info.instagram} target="_blank" rel="noopener noreferrer" className={s.btnGhost}>{Ico.ig} Instagram</a>}
          </div>
        </div>
      </header>

      {/* ── VITRINA: una tarjeta por categoría ──────────── */}
      {tileSections.length > 0 && (
        <section className={s.showcase} aria-label="Categorías">
          <h2 className={s.sectionTitle}>¿Qué se te antoja?</h2>
          <div className={s.showcaseRow}>
            {tileSections.map(sec => (
              <button key={sec.slug} className={`${s.tile} ${sec.image ? "" : s.tileArt}`} onClick={() => goTo(sec.slug)}>
                {sec.image
                  ? <Image src={sec.image} alt="" fill sizes="(max-width: 700px) 42vw, 220px" className={s.tileImg} />
                  : <span className={s.tileIcon}>{catArt(sec.slug)}</span>}
                <span className={s.tileText}>
                  <strong>{sec.name}</strong>
                  <small>{sec.items.length} {sec.items.length === 1 ? "opción" : "opciones"}</small>
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* ── BARRA FIJA: categorías + la caminante ───────── */}
      <div ref={barRef} className={s.bar}>
        <div className={s.barInner}>
          {searching ? (
            <div className={s.searchRow}>
              <span className={s.searchIcon}>{Ico.search}</span>
              <input ref={searchRef} className={s.searchInput} type="search" value={query} onChange={e => setQuery(e.target.value)}
                placeholder="Busca un plato o bebida" aria-label="Buscar en la carta" enterKeyHint="search" />
              <button className={s.iconBtn} onClick={closeSearch} aria-label="Cerrar búsqueda">{Ico.close}</button>
            </div>
          ) : (
            <div className={s.chipRow}>
              <button className={s.iconBtn} onClick={openSearch} aria-label="Buscar en la carta">{Ico.search}</button>
              <nav ref={chipsRef} className={s.chips} aria-label="Ir a una categoría">
                {sections.map(sec => (
                  <button key={sec.slug} data-slug={sec.slug} onClick={() => goTo(sec.slug)}
                    className={`${s.chip} ${active === sec.slug ? s.chipActive : ""}`} aria-current={active === sec.slug ? "true" : undefined}>
                    {sec.name}
                  </button>
                ))}
              </nav>
            </div>
          )}
          <div ref={trackRef} className={s.track} aria-hidden="true">
            <span className={s.walkerWrap}>
              <img ref={walkerRef} src="/menu-figura.png" alt="" className={s.walker} />
            </span>
          </div>
        </div>
      </div>

      {/* ── CARTA ───────────────────────────────────────── */}
      <main id="carta" ref={menuRef} className={s.menu}>
        {q && (
          <p className={s.searchNote} role="status">
            {resultCount ? `${resultCount} ${resultCount === 1 ? "resultado" : "resultados"} para "${query.trim()}"` : `No hay nada con "${query.trim()}". Prueba con otra palabra, por ejemplo "pollo" o "latte".`}
          </p>
        )}
        {!total && <p className={s.searchNote}>La carta se está actualizando. Pídela al mesero mientras tanto.</p>}

        {visible.map(sec => (
          <section key={sec.slug} id={`cat-${sec.slug}`} className={s.category}>
            {sec.image ? (
              <div className={s.catPhoto}>
                <Image src={sec.image} alt={`${sec.name} de Cabane`} fill sizes="(max-width: 760px) 100vw, 720px" className={s.catImg} />
                <div className={s.catLabel}>
                  <h2>{sec.name}</h2>
                  <span>{sec.items.length} {sec.items.length === 1 ? "opción" : "opciones"}</span>
                </div>
              </div>
            ) : sec.slug !== "extras" ? (
              <div className={s.catBand}>
                <span className={s.catBandIcon}>{catArt(sec.slug)}</span>
                <h2>{sec.name}</h2>
                <span>{sec.items.length} {sec.items.length === 1 ? "opción" : "opciones"}</span>
              </div>
            ) : (
              <div className={s.catPlain}>
                <h2>{sec.name}</h2>
                <span>Para acompañar tu pedido</span>
              </div>
            )}

            <ul className={`${s.items} ${sec.slug === "extras" ? s.itemsCompact : ""}`}>
              {sec.items.map(item => (
                <li key={item.id} className={s.item}>
                  {(() => {
                    const line = (
                      <span className={s.itemLine}>
                        <span className={s.itemName}>{item.name}</span>
                        <span className={s.leader} aria-hidden="true" />
                        <span className={s.price}>{price(item.price)}</span>
                      </span>
                    );
                    if (!hasDetail(item)) return <h3 className={s.itemHead}>{line}</h3>;
                    const open = expanded.has(item.id) || (!!q && norm(detailText(item)).includes(q));
                    const panelId = `lleva-${item.id}`;
                    return (
                      <>
                        <h3 className={s.itemHead}>
                          <button type="button" className={s.itemBtn} aria-expanded={open} aria-controls={panelId} onClick={() => toggle(item.id)}>
                            {line}
                            <span className={s.more}>
                              {open ? "Ocultar" : "Ver qué lleva"}
                              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={s.chev}><path d="m6 9 6 6 6-6"/></svg>
                            </span>
                          </button>
                        </h3>
                        <div id={panelId} className={`${s.panel} ${open ? s.panelOpen : ""}`} role="region" aria-label={`Qué lleva ${item.name}`}>
                          <div className={s.panelInner}>
                            <div className={s.detail}>
                              {item.description && <p>{item.description}</p>}
                              {item.ingredients.length > 0 && (
                                <p><strong>Ingredientes principales:</strong> {joinEs(item.ingredients)}.</p>
                              )}
                            </div>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {total > 0 && <p className={s.note}>Precios en dólares. Para pedir, llama al mesero.</p>}
      </main>

      {/* ── RESEÑAS ─────────────────────────────────────── */}
      <section className={s.reviews} aria-labelledby="resenas">
        <h2 id="resenas" className={s.sectionTitle}>Lo que dicen de Cabane</h2>
        {info.reviews.length > 0 && (
          <div className={s.reviewRow}>
            {info.reviews.map((r, i) => (
              <figure key={i} className={s.review}>
                <div className={s.stars} aria-label={`${r.stars} de 5 estrellas`}>
                  {Array.from({ length: 5 }, (_, k) => <span key={k} className={k < r.stars ? s.starOn : s.starOff}>{Ico.star}</span>)}
                </div>
                <blockquote>{r.text}</blockquote>
                <figcaption>{r.author} <span>en {r.source}</span></figcaption>
              </figure>
            ))}
          </div>
        )}
        <div className={s.reviewAsk}>
          <Image src="/menu-figura.png" alt="" width={74} height={96} className={s.reviewAskImg} />
          <div>
            <p className={s.reviewAskTitle}>¿Qué tal estuvo?</p>
            <p className={s.reviewAskText}>Tu opinión nos ayuda a mejorar y a que más gente nos encuentre.</p>
            {info.googleReviewUrl
              ? <a href={info.googleReviewUrl} target="_blank" rel="noopener noreferrer" className={s.btnPrimary}>{Ico.star} Dejar una reseña en Google</a>
              : info.instagram && <a href={info.instagram} target="_blank" rel="noopener noreferrer" className={s.btnPrimary}>{Ico.ig} Cuéntanos en Instagram</a>}
          </div>
        </div>
      </section>

      {/* ── VISÍTANOS ───────────────────────────────────── */}
      <footer className={s.visit} aria-labelledby="visitanos">
        <h2 id="visitanos" className={s.visitTitle}>Visítanos</h2>

        <div className={s.visitGrid}>
          <div className={s.visitBlock}>
            <p className={s.visitLabel}>{Ico.pin} Dónde estamos</p>
            <p className={s.visitValue}>{info.address ? `${info.address}, ${info.city}` : info.city}</p>
            {mapsHref && <a href={mapsHref} target="_blank" rel="noopener noreferrer" className={s.visitLink}>Abrir en Google Maps</a>}
          </div>

          <div className={s.visitBlock}>
            <p className={s.visitLabel}>{Ico.clock} Horario</p>
            {info.hours ? (
              <table className={s.hours}>
                <tbody>
                  {[1, 2, 3, 4, 5, 6, 0].map(d => {
                    const h = info.hours![d];
                    return (
                      <tr key={d} className={d === today ? s.hoursToday : undefined}>
                        <th scope="row">{DAY_NAMES[d]}</th>
                        <td>{h ? `${h[0]} a ${h[1]}` : "Cerrado"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className={s.visitValue}>Consúltalo en nuestro Instagram.</p>
            )}
          </div>
        </div>

        <div className={s.socials}>
          {waHref && <a href={waHref} target="_blank" rel="noopener noreferrer" className={s.social}>{Ico.wa} WhatsApp</a>}
          {info.instagram && <a href={info.instagram} target="_blank" rel="noopener noreferrer" className={s.social}>{Ico.ig} Instagram</a>}
          {info.tiktok && <a href={info.tiktok} target="_blank" rel="noopener noreferrer" className={s.social}>{Ico.tt} TikTok</a>}
        </div>

        <div className={s.footBrand}>
          <Image src="/menu-marca.png" alt="Cabane Sanduches" width={265} height={100} className={s.footWordmark} />
        </div>
      </footer>
    </div>
  );
}
