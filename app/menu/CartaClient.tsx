"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type TouchEvent } from "react";
import Image from "next/image";
import s from "./carta.module.css";
import { price, openStatus, ecuadorNow, joinEs, DAY_NAMES, type MenuSection, type MenuItem } from "./menu-data";
import type { INFO as InfoType } from "./info";
import { takeawayState, normalizeWhatsapp, type TakeawaySettings } from "./takeaway";
import { useCart, AddButton, PedidoBar, PedidoSheet, TakeawayBanner } from "./Pedido";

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
  eye: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>,
  star: <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M12 3.5l2.6 5.5 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6L3.4 9.7l6-.7Z"/></svg>,
};

export default function CartaClient({ sections, info, takeaway, mark = "casa" }: { sections: MenuSection[]; info: Info; takeaway?: TakeawaySettings; mark?: "popular" | "casa" }) {
  // La chica del logo marca los más pedidos (ventas reales) o, sin ventas, los recomendados de la carta oficial.
  const markLabel = mark === "popular" ? "De los más pedidos" : "Recomendado de la casa";
  // Con takeaway (enlace /llevar) la carta tiene carrito; sin él (QR de la mesa), no.
  const allItems = useMemo(() => new Map(sections.flatMap(sec => sec.items.map(i => [i.id, i] as const))), [sections]);
  const { cart, set: setQty, clear, count, total: cartTotal } = useCart(allItems);
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeSheet = useCallback(() => setSheetOpen(false), []);
  const [take, setTake] = useState<ReturnType<typeof takeawayState> | null>(null);
  useEffect(() => {
    if (!takeaway) return;
    const tick = () => setTake(takeawayState(takeaway, new Date()));
    tick();
    const t = window.setInterval(tick, 60_000);
    return () => window.clearInterval(t);
  }, [takeaway]);
  // El WhatsApp se cambia en Admin → Carta; sin número no se puede pedir.
  const orderWhatsapp = normalizeWhatsapp(takeaway?.web_whatsapp) || normalizeWhatsapp(info.whatsapp);
  const canOrder = !!takeaway && !!orderWhatsapp && !!take?.open;
  const [active, setActive] = useState(sections[0]?.slug ?? "");
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggle = (id: string) => setExpanded(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  // Ficha del plato con foto: se abre con un toque y la foto se carga recién ahí.
  const [ficha, setFicha] = useState<MenuItem | null>(null);
  const closeFicha = useCallback(() => setFicha(null), []);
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

  // El chip activo se mantiene a la vista dentro de la fila (sin mover la
  // página) y la píldora vino se desliza hasta él.
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.querySelector<HTMLElement>(`[data-slug="${active}"]`);
    if (!row || !chip) return;
    const place = () => setPill({ x: chip.offsetLeft, w: chip.offsetWidth });
    place();
    row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2, behavior: "smooth" });
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [active, searching]);

  // Los platos de cada categoría entran suave la primera vez que se ven.
  const [anim, setAnim] = useState(false);
  const [shown, setShown] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    setAnim(true);
    const io = new IntersectionObserver(entries => {
      const ids = entries.filter(e => e.isIntersecting).map(e => e.target.id);
      if (ids.length) setShown(prev => { const next = new Set(prev); ids.forEach(id => next.add(id)); return next; });
    }, { rootMargin: "0px 0px -12% 0px" });
    document.querySelectorAll(`.${s.category}`).forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [visible]);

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
          {(status || (takeaway && take)) && (
            <div className={s.statusBox}>
              {status && (
                <p className={`${s.status} ${status.open ? s.statusOpen : ""}`}>
                  <span className={s.dot} aria-hidden="true" />{status.text}
                </p>
              )}
              {takeaway && take && orderWhatsapp && <TakeawayBanner state={take} />}
            </div>
          )}
          <div className={s.heroActions}>
            <a href="#carta" className={s.btnPrimary} onClick={e => { e.preventDefault(); if (sections[0]) goTo(sections[0].slug); }}>{canOrder ? "Armar mi pedido" : "Ver la carta"}</a>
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
              <button key={sec.slug} className={s.tile} onClick={() => goTo(sec.slug)}>
                <span className={s.tileArt}>
                  <Image src={sec.image} alt="" fill sizes="(max-width: 700px) 42vw, 220px" className={s.tileImg} />
                </span>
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
                {pill && <span className={s.chipPill} style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} aria-hidden="true" />}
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
          <section key={sec.slug} id={`cat-${sec.slug}`} className={`${s.category} ${anim && !shown.has(`cat-${sec.slug}`) ? s.waiting : ""}`}>
            {sec.slug !== "extras" ? (
              <div className={s.catBand}>
                <span className={s.catBandArt}>
                  <Image src={sec.image} alt="" fill sizes="96px" className={s.tileImg} />
                </span>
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
              {sec.items.map((item, idx) => (
                <li key={item.id} className={`${s.item} ${canOrder ? s.itemOrder : ""}`} style={{ "--i": Math.min(idx, 8) } as CSSProperties}>
                  <div className={s.itemMain}>
                  {(() => {
                    const line = (
                      <span className={s.itemLine}>
                        <span className={s.itemName}>
                          {item.name}
                          {item.recommended && <img src="/menu-figura.png" alt={markLabel} title={markLabel} className={s.recMark} />}
                        </span>
                        <span className={s.leader} aria-hidden="true" />
                        <span className={s.price}>{price(item.price)}</span>
                      </span>
                    );
                    if (item.image) return (
                      <h3 className={s.itemHead}>
                        <button type="button" className={`${s.itemBtn} ${item.cutout ? s.itemBtnCut : ""}`} aria-haspopup="dialog" onClick={() => setFicha(item)}>
                          {item.cutout && <img src={item.cutout} alt="" className={s.cutout} loading="lazy" decoding="async" />}
                          {line}
                          <span className={s.more}>{Ico.eye} Ver plato</span>
                        </button>
                      </h3>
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
                              {item.description
                                ? <p>{item.description}</p>
                                : <p><strong>Ingredientes principales:</strong> {joinEs(item.ingredients)}.</p>}
                            </div>
                          </div>
                        </div>
                      </>
                    );
                  })()}
                  </div>
                  {canOrder && <AddButton item={item} qty={cart[item.id] || 0} onSet={n => setQty(item.id, n)} />}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {total > 0 && <p className={s.note}>{takeaway ? "Precios en dólares. Envía tu pedido por WhatsApp y te lo confirmamos." : "Precios en dólares. Para pedir, llama al mesero."}</p>}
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
                        <td>{h && h.length ? h.map(([a, b]) => <span key={a} className={s.shift}>{a} a {b}</span>) : "Cerrado"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : null}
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

        <p className={s.credit}>
          Carta hecha por{" "}
          <a href="https://www.automailabs.com" target="_blank" rel="noopener noreferrer">AutomAI Labs</a>
          <a href="https://www.instagram.com/agustinmejias_/" target="_blank" rel="noopener noreferrer" className={s.creditIg} aria-label="Instagram de Agustín Mejías (@agustinmejias_)">
            {Ico.ig} <span className={s.creditName}>Agustín Mejías</span>
          </a>
        </p>
      </footer>

      {ficha && <DishSheet item={ficha} onClose={closeFicha} markLabel={markLabel}
        add={canOrder ? <AddButton item={ficha} qty={cart[ficha.id] || 0} onSet={n => setQty(ficha.id, n)} /> : null} />}
      {canOrder && <PedidoBar count={count} total={cartTotal} onOpen={() => setSheetOpen(true)} />}
      {takeaway && sheetOpen && (
        <PedidoSheet settings={takeaway} whatsapp={orderWhatsapp!} items={allItems} cart={cart} setQty={setQty} clear={clear} total={cartTotal} onClose={closeSheet} />
      )}
    </div>
  );
}

// Ficha del plato: sube desde abajo con la foto de borde a borde y, debajo,
// el plato escrito como en la carta. Se cierra bajándola con el dedo, con la
// X, tocando fuera o con Escape; mientras está abierta la carta no se mueve.
function DishSheet({ item, onClose, add, markLabel }: { item: MenuItem; onClose: () => void; add: ReactNode; markLabel: string }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = useCallback(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return onClose();
    setLeaving(true);
    window.setTimeout(onClose, 260);
  }, [onClose]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const back = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") leave(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prevOverflow; window.removeEventListener("keydown", onKey); back?.focus?.({ preventScroll: true }); };
  }, [leave]);

  // Bajar la ficha con el dedo: sigue al dedo y, pasado un tramo, se cierra.
  const drag = useRef<{ y: number; t: number; dy: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    if ((sheetRef.current?.scrollTop ?? 0) > 0) return;
    drag.current = { y: e.touches[0].clientY, t: Date.now(), dy: 0 };
  };
  const onTouchMove = (e: TouchEvent) => {
    const d = drag.current, el = sheetRef.current;
    if (!d || !el) return;
    d.dy = Math.max(0, e.touches[0].clientY - d.y);
    el.style.transition = "none";
    el.style.transform = `translateY(${d.dy}px)`;
  };
  const onTouchEnd = () => {
    const d = drag.current, el = sheetRef.current;
    drag.current = null;
    if (!d || !el) return;
    const fast = d.dy / Math.max(1, Date.now() - d.t) > 0.6;
    el.style.transition = "";
    if (d.dy > 110 || (fast && d.dy > 30)) { el.style.transform = ""; leave(); }
    else el.style.transform = "";
  };

  return (
    <div className={`${s.ficha} ${leaving ? s.fichaLeaving : ""}`} role="dialog" aria-modal="true" aria-label={item.name}
      onClick={e => { if (e.target === e.currentTarget) leave(); }}>
      <div ref={sheetRef} className={s.fichaSheet} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd}>
        <div className={s.fichaPhoto}>
          {item.image && <Image src={item.image} alt={item.name} fill sizes="(max-width: 600px) 100vw, 560px" className={s.fichaImg} priority />}
          <span className={s.fichaHandle} aria-hidden="true" />
          <button ref={closeRef} type="button" className={s.fichaClose} onClick={leave} aria-label="Cerrar">{Ico.close}</button>
        </div>
        <div className={s.fichaBody}>
          {item.recommended && (
            <p className={s.fichaRec}><img src="/menu-figura.png" alt="" /> {markLabel}</p>
          )}
          <p className={s.itemLine}>
            <span className={s.fichaName}>{item.name}</span>
            <span className={s.leader} aria-hidden="true" />
            <span className={s.price}>{price(item.price)}</span>
          </p>
          {item.description
            ? <p className={s.fichaText}>{item.description}</p>
            : item.ingredients.length > 0 && <p className={s.fichaText}><strong>Ingredientes principales:</strong> {joinEs(item.ingredients)}.</p>}
          {add && <div className={s.fichaAdd}>{add}</div>}
          {item.sampleImage && <p className={s.fichaNote}>Foto de referencia.</p>}
        </div>
      </div>
    </div>
  );
}
