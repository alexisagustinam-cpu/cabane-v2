"use client";

import { useEffect, useState, useCallback, useRef, type ReactNode } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { FONT, RED, DARK, CREAM, GOLD, GREEN, MUTED, BORDER, CARD, CREAM2, ORANGE, ALERT_RED, SLATE } from "./ui/tokens";
import { Sheet } from "./ui/Sheet";
import { Toaster, toast } from "./ui/Toaster";
import { NavPills } from "./ui/NavPills";
import { gsap, bump, attention, exitCard, haptic, prefersReducedMotion, useFlip } from "./ui/motion";
import { isSafeMode, safeFetch, SAFE_MODE_EVENT } from "./ui/safe-mode";
import { uuid } from "./ui/uuid";
import { receiptPdf, receiptPng, shareOrDownload, type ReceiptData } from "./ui/receipt";
import { ColumnChart, ShareBar, StatTile, CATEGORICAL, SERIES } from "./ui/charts";
import { Switch } from "./ui/Switch";
import { summarize, seriesBy, fmtMin, GREEN_MAX, ORANGE_MAX, FORGOTTEN_MIN, type PrepRow } from "./ui/prep-times";
import { DEMO_READY_EVENT, demoDeleteOrders, isDemoEnabled, resetDemo, setDemoEnabled } from "./ui/demo-store";
import { TemaHero, TemaIcon, TemaParticles, temaBurst, useTema } from "./tema/tema";
import { IconTrash, IconSound, IconReceipt, IconRefresh, IconBell, IconBack, IconSearch, IconInfo, IconChart, IconList, IconWallet, IconTag, IconNote, IconBox, IconFlame, IconUsers, IconSettings, IconDownload, IconCheck, IconPlus, IconMinus, IconLogout, IconClock, IconSun, IconShare, IconCup, IconGrid, IconMove, IconSplit, IconClose, IconSwap, IconMoon, IconQr } from "./ui/icons";
import { MenuQr } from "./ui/MenuQr";
import { AdminCarta } from "./ui/AdminCarta";

let _db: ReturnType<typeof createClient> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function getDB(): any {
  // safeFetch simula las escrituras cuando la app corre en localhost/red local
  // (modo prueba) para no tocar la base de datos real del restaurante.
  if (!_db) _db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { global: { fetch: safeFetch } });
  return _db;
}

function expiredSessionResponse(): Response {
  return Response.json({ error: "Tu sesión venció. Vuelve a ingresar." }, { status: 401 });
}

// Las pestañas del restaurante pueden quedar abiertas durante horas. Antes de
// una acción administrativa, refresca un token próximo a vencer y reintenta
// una sola vez si el servidor lo rechaza con 401.
async function adminFetch(input: string, init: RequestInit): Promise<Response> {
  // Las rutas /api/admin usan la service_role key contra la base real: en
  // modo prueba no se llaman.
  if (isSafeMode()) {
    window.dispatchEvent(new CustomEvent(SAFE_MODE_EVENT, { detail: input }));
    let ids: string[] = [];
    try { ids = JSON.parse(String(init.body||"{}")).ids || []; } catch { /* cuerpo sin ids */ }
    if (isDemoEnabled()) await demoDeleteOrders(ids);
    return Response.json({ ok: true, deleted: ids.length, safeMode: true });
  }
  const db = getDB();
  let { data: { session } } = await db.auth.getSession();
  if (!session || (session.expires_at && session.expires_at * 1000 <= Date.now() + 60000)) {
    const refreshed = await db.auth.refreshSession();
    session = refreshed.data.session;
  }
  if (!session) return expiredSessionResponse();

  const requestWithToken = (token: string) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  };

  let response = await requestWithToken(session.access_token);
  if (response.status===401) {
    const refreshed = await db.auth.refreshSession();
    if (!refreshed.data.session) return expiredSessionResponse();
    response = await requestWithToken(refreshed.data.session.access_token);
  }
  return response;
}

type Role = "waiter" | "kitchen" | "bar" | "cashier" | "admin";
type FulfillmentStatus = "enviado" | "preparando" | "listo" | "cancelado";
type PaymentStatus = "pending" | "paid";
type Station = "kitchen" | "bar";
interface Profile { id: string; name: string; roles: Role[]; email?: string }
interface Product { id: string; name: string; category: string; price: number; description?: string }
interface OrderItem { id: string; product_id: string; product_name: string; quantity: number; unit_price: number; notes?: string; station: Station; item_status: "enviado" | "preparando" | "listo"; sent_at?: string|null; started_at?: string|null; ready_at?: string|null }
interface Ingredient { id: string; name: string; unit: string; stock_current: number; stock_min: number }
interface Recipe { id: string; product_id: string; ingredient_id: string; quantity: number }
interface Order { id: string; order_number: number; table_label: string; status: FulfillmentStatus; payment_status: PaymentStatus; total: number; created_at: string; table_released_at?: string|null; table_note?: string; customer_name?: string; order_items?: OrderItem[]; created_by?: string; creator_name?: string }
// Pedido guardado en el teléfono cuando no había internet (se envía solo al volver).
interface QueuedOrder { clientRef: string; mesa: string; tableNote: string; customerName: string; total: number; createdBy: string|null; creatorName: string|null; queuedAt: string; lastError?: string;
  items: { product_id: string; product_name: string; quantity: number; unit_price: number; station: Station; notes: string|null }[] }
const OUTBOX_KEY = "cabane_outbox";
// Paletas del tablero de Cocina/Barra (modo claro de siempre y modo oscuro).
const KDS_LIGHT = { bg:"transparent", card:"#F7F0E6", cream:"#EDE0CE", cream2:"#D4BFA0", ink:"#2A1A1F", muted:"#6B5647", border:"#C4A882", totalBg:"#2A1A1F" };
const KDS_DARK  = { bg:"#17110F", card:"#241B19", cream:"#30251F", cream2:"#3A2E27", ink:"#F3E6D3", muted:"#BBA897", border:"#4A3B33", totalBg:"#0F0B0A" };
// Billetes y monedas en circulación en Ecuador (dólar).
const CASH_DENOMS = [
  {key:"b100",value:100,label:"$100",kind:"billete"},{key:"b50",value:50,label:"$50",kind:"billete"},
  {key:"b20",value:20,label:"$20",kind:"billete"},{key:"b10",value:10,label:"$10",kind:"billete"},
  {key:"b5",value:5,label:"$5",kind:"billete"},{key:"b1",value:1,label:"$1",kind:"billete"},
  {key:"m1",value:1,label:"$1",kind:"moneda"},{key:"m50",value:0.5,label:"50¢",kind:"moneda"},
  {key:"m25",value:0.25,label:"25¢",kind:"moneda"},{key:"m10",value:0.1,label:"10¢",kind:"moneda"},
  {key:"m5",value:0.05,label:"5¢",kind:"moneda"},{key:"m1c",value:0.01,label:"1¢",kind:"moneda"},
] as const;
interface CartItem extends Product { qty: number; notes: string[]; customNote: string }
interface Waste { id: string; product_name: string; quantity: number; unit_price: number; reason: string; notes?: string; reporter_name?: string; created_at: string }
interface Expense { id: string; category: string; description: string; amount: number; expense_date: string; creator_name?: string; created_at: string }
interface FixedExpense { id: string; name: string; category: string; amount: number; active: boolean }
interface Payment { order_id: string; method: string; amount: number; created_at?: string; charged_by?: string; charger_name?: string }
interface AdminStats { todayRevenue:number; monthRevenue:number; todayCount:number; monthCount:number; topProducts:{name:string;qty:number;revenue:number}[]; payBreakdown:{efectivo:number;tarjeta:number;transferencia:number}; hourlyData:number[]; expensesTotal:number; fixedTotal:number; wasteTotal:number; staffTotal:number; prevRevenue:number; prevCount:number; categoryBreakdown:{name:string;qty:number;revenue:number;products:{name:string;qty:number;revenue:number}[]}[]; expenseBreakdown:{name:string;amount:number}[]; weekdayData:number[] }

// Sonido de pedido nuevo: un <audio> real con un archivo precargado, en vez
// de sintetizar el tono con Web Audio — en varios navegadores de celular
// (sobre todo si la pestaña lleva un rato sin interacción) un AudioContext
// nuevo/oscilador falla en silencio, pero un <audio> "calentado" con play()
// dentro del primer toque y reusado después es mucho más confiable.
let _notifyAudio: HTMLAudioElement | null = null;
let _audioCtx: AudioContext | null = null;
// El desbloqueo se hace UNA sola vez por sesión. Antes corría en cada toque:
// en algunos teléfonos se escuchaba un pedacito del aviso al tocar, y dos
// toques seguidos podían dejar el sonido silenciado para siempre.
let _audioUnlocked = false, _audioUnlocking = false;
function unlockAudio() {
  try {
    if (!_notifyAudio) {
      _notifyAudio = new Audio("/notify.mp3");
      _notifyAudio.volume = 1;
    }
    if (!_audioUnlocked && !_audioUnlocking) {
      // "Calentar" el elemento con un play+pause silencioso dentro del gesto
      // del usuario — así los play() posteriores (disparados por un evento
      // async de realtime, sin gesto) quedan permitidos por el navegador.
      const a = _notifyAudio;
      _audioUnlocking = true;
      a.muted = true; a.volume = 0;
      a.play()
        .then(() => { a.pause(); a.currentTime = 0; _audioUnlocked = true; })
        .catch(() => { /* se reintenta en el próximo toque */ })
        .finally(() => { a.muted = false; a.volume = 1; _audioUnlocking = false; });
    }
  } catch(_) { /* silently ignore */ }
  try {
    if (!_audioCtx) _audioCtx = new AudioContext();
    if (_audioCtx.state === "suspended") _audioCtx.resume();
  } catch(_) { /* silently ignore */ }
}
// Barra suena distinto a Cocina (más agudo y doble) para que en un local
// pequeño se sepa cuál pantalla avisó sin mirarla.
function playBeep(station: Station = "kitchen") {
  const bar = station === "bar";
  try {
    if (_notifyAudio) {
      const a = _notifyAudio as HTMLAudioElement & { preservesPitch?: boolean; webkitPreservesPitch?: boolean };
      a.preservesPitch = false; a.webkitPreservesPitch = false;
      a.muted = false; a.volume = 1;
      a.playbackRate = bar ? 1.45 : 1;
      a.currentTime = 0;
      a.play().catch(() => playSynthBeep(station));
      if (bar) setTimeout(() => { try { a.currentTime = 0; a.play().catch(() => {}); } catch { /* sin audio */ } }, 380);
      return;
    }
  } catch(_) { /* cae al sintetizado */ }
  playSynthBeep(station);
}
// Respaldo si el archivo de audio no cargó — cocina: un tono; barra: dos tonos agudos
function playSynthBeep(station: Station = "kitchen") {
  try {
    const ctx = _audioCtx;
    if (!ctx) return;
    const tones = station === "bar" ? [[1250, 0], [1250, 0.22]] : [[820, 0]];
    for (const [freq, at] of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain); gain.connect(ctx.destination);
      osc.frequency.value = freq;
      const t = ctx.currentTime + at;
      gain.gain.setValueAtTime(0.25, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (station === "bar" ? 0.18 : 0.6));
      osc.start(t); osc.stop(t + (station === "bar" ? 0.18 : 0.6));
    }
  } catch(_) { /* silently ignore */ }
}

function elapsed(created_at: string): string {
  const mins = Math.floor((Date.now() - new Date(created_at).getTime()) / 60000);
  if (mins < 1) return "ahora";
  if (mins === 1) return "1 min";
  return `${mins} min`;
}

const $ = (n: number) => `$${n.toFixed(2)}`;
// Exportar a CSV — con BOM UTF-8 para que Excel muestre bien tildes y ñ
function downloadCSV(filename: string, rows: (string|number)[][]) {
  const csv = rows.map(r => r.map(cell => {
    const s = String(cell ?? "");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s;
  }).join(",")).join("\n");
  const blob = new Blob(["﻿"+csv], {type:"text/csv;charset=utf-8;"});
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
// El QR de la carta queda oculto en el mapa de meseros hasta que el local lo apruebe.
// Para mostrarlo: true.
const SHOW_MENU_QR = false;
const MESAS = ["Mesa 0","Mesa 1","Mesa 2","Mesa 3","Mesa 4","Mesa 5","Mesa 6","Mesa 7","Mesa 8","Mesa 9","Para llevar","Delivery"];
const CAT_ORDER = ["Sánduches","Desayunos","Clásicos","Ensaladas","Tablitas","Para Compartir","Bebidas","Cafés","Postres"];
const BAR_CATEGORIES = ["Bebidas", "Cafés", "Postres"];
function stationForCategory(category: string): Station {
  return BAR_CATEGORIES.includes(category) ? "bar" : "kitchen";
}
// Fecha local YYYY-MM-DD (toISOString daría la fecha UTC, que cambia a las 19h en Ecuador)
function localDateStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
}
const STAFF_REASON = "Consumo de personal";
const WASTE_REASONS = ["Se quemó","Se cayó","Mal preparado","Devuelto por cliente","Caducado",STAFF_REASON,"Otro"];
const EXPENSE_CATS = ["Compras / Insumos","Alquiler","Servicios (luz, agua, internet)","Sueldos","Mantenimiento","Otros"];
const ROLE_SCREENS: Record<Role, string[]> = { waiter:["waiter"], kitchen:["kitchen"], bar:["bar"], cashier:["cashier"], admin:["waiter","kitchen","bar","cashier","admin"] };
const SL: Record<string,string> = { waiter:"Mesero", kitchen:"Cocina", bar:"Barra", cashier:"Caja", admin:"Admin" };
const ROLE_ORDER: Role[] = ["waiter","kitchen","bar","cashier","admin"];
// Un usuario ve la unión de las pantallas de todos sus roles (admin ya incluía las 4)
function screensForRoles(roles: Role[]): string[] {
  if (roles.includes("admin")) return ROLE_SCREENS.admin;
  return ROLE_ORDER.filter(r => roles.includes(r));
}


// Nomenclatura de tiempos de cocina: verde 0-10 min, naranja 10-15, rojo +15 (parpadea a los 20)
const kitchenTimeColor = (mins: number) => mins < 10 ? GREEN : mins < 15 ? ORANGE : ALERT_RED;

const GLOBAL_CSS = `
@import url('https://fonts.googleapis.com/css2?family=Nunito:wght@400;500;600;700;800;900&display=swap');
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0;-webkit-tap-highlight-color:transparent}
html,body{height:100%;font-family:'Nunito',sans-serif;background:${CREAM}}
button{cursor:pointer;border:none;font-family:'Nunito',sans-serif;transition:background-color .15s,border-color .15s,color .15s,box-shadow .15s}
input{font-family:'Nunito',sans-serif}
input,select,textarea{min-width:0;max-width:100%;box-sizing:border-box}
::-webkit-scrollbar{width:4px;height:4px}
::-webkit-scrollbar-thumb{background:${BORDER};border-radius:99px}
@keyframes fadeUp{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}

/* Mapa de mesas: tarjetas más grandes en tablet/desktop, hover solo con mouse */
.mesa-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px}
@media(min-width:700px){.mesa-grid{grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:14px}}
.mesa-card{transition:box-shadow .15s}

/* Mesero: grid estable. La información, el control y las notas nunca compiten por el mismo espacio. */
.product-row-grid{display:grid!important;grid-template-columns:1fr;gap:8px!important}
.product-row{display:grid!important;grid-template-columns:minmax(0,1fr) auto;align-items:start;gap:10px 12px;min-height:82px!important;padding:12px 14px!important}
.product-row-main{min-width:0}
.product-row-control{justify-self:end;align-self:center}
.product-row-notes{grid-column:1/-1;min-width:0;border-top:1px solid ${BORDER};padding-top:10px}
@media(min-width:900px){.product-row-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px!important}.product-row{min-height:88px!important}}
@media(min-width:1400px){.product-row-grid{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media(max-width:480px){.product-row{gap:8px 10px;padding:12px!important}.product-row-main p{white-space:normal!important}}
@media(hover:hover){.mesa-card:hover{box-shadow:0 8px 20px rgba(42,26,31,0.12)!important}}
@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}

/* Admin: dos columnas en desktop (formularios a la izquierda, contenido a la derecha) */
.admin-2col{display:block}
.stats-2col{display:flex;flex-direction:column}
.admin-2col-r{display:block}
.stats-left,.stats-left-core,.stats-right,.stats-charts{min-width:0}
.stats-left{display:contents}.stats-left-core{order:1}.stats-right{order:2}.stats-charts{order:3}
@media(min-width:1000px){
  .admin-2col{display:grid;grid-template-columns:400px minmax(0,1fr);gap:20px;align-items:start}
  .admin-2col-r{display:grid;grid-template-columns:minmax(0,1fr) 380px;gap:20px;align-items:start}
  .admin-side{position:sticky;top:76px}
  .stats-2col{display:grid;grid-template-columns:1fr 1fr;gap:16px;align-items:start}
  .stats-left{display:block}
}
`;

export default function App() {
  const tema = useTema();
  const [ok, setOk] = useState(false);
  const [session, setSession] = useState<Session|null>(null);
  const [profile, setProfile] = useState<Profile|null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [screen, setScreen] = useState("waiter");
  const goTo = (s: string) => { localStorage.setItem("cabane_screen", s); setScreen(s); };
  const [email, setEmail] = useState("");
  const [pass, setPass] = useState("");
  const [loginErr, setLoginErr] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [products, setProducts] = useState<Product[]>([]);
  const [cart, setCart] = useState<Record<string,CartItem>>({});
  const [mesa, setMesa] = useState(MESAS[0]);
  const [showMesaPreview, setShowMesaPreview] = useState(false);
  const [showMenuQr, setShowMenuQr] = useState(false);
  const [cat, setCat] = useState("");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(false);
  const [sending, setSending] = useState(false);
  const [kOrders, setKOrders] = useState<Order[]>([]);
  const [kLoading, setKLoading] = useState(false);
  const [updating, setUpdating] = useState<string|null>(null);
  const [cOrders, setCOrders] = useState<Order[]>([]);
  const [cPayBreakdown, setCPayBreakdown] = useState({efectivo:0,tarjeta:0,transferencia:0});
  const [cLoading, setCLoading] = useState(false);
  const [paying, setPaying] = useState<string|null>(null);
  const [payError, setPayError] = useState("");
  const [expandedOrder, setExpandedOrder] = useState<string|null>(null);
  const [splitModal, setSplitModal] = useState<Order|null>(null);
  const [splitAmounts, setSplitAmounts] = useState({efectivo:"",tarjeta:"",transferencia:""});
  const [itemPayModal, setItemPayModal] = useState<Order|null>(null);
  const [itemPayAlloc, setItemPayAlloc] = useState<Record<string,string>>({});
  const [itemPayPerson, setItemPayPerson] = useState("");
  const [itemPayMethod, setItemPayMethod] = useState<"efectivo"|"tarjeta"|"transferencia">("efectivo");
  const [itemPayPending, setItemPayPending] = useState<Record<string,{product_name:string;quantity:number;paid:number;pending:number}>>({});
  const [itemPaySaving, setItemPaySaving] = useState(false);
  const [itemPayError, setItemPayError] = useState("");
  const [partiallyPaidOrders, setPartiallyPaidOrders] = useState<Set<string>>(new Set());
  const [adminStats, setAdminStats] = useState<AdminStats|null>(null);
  const [selectedReportCategory, setSelectedReportCategory] = useState<string|null>(null);
  const [adminProducts, setAdminProducts] = useState<Product[]>([]);
  const [adminSection, setAdminSection] = useState<"stats"|"times"|"products"|"carta"|"notes"|"inventory"|"users"|"waste"|"expenses"|"history"|"config">("stats");
  // Admin → Tiempos (Fase 20): horas de cocina/barra del período y del período anterior.
  const [prepData, setPrepData] = useState<{rows:PrepRow[]; prevRows:PrepRow[]; missing:boolean; since:string|null}|null>(null);
  const [prepLoading, setPrepLoading] = useState(false);
  const [prepStation, setPrepStation] = useState<Station>("kitchen");
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [invTab, setInvTab] = useState<"stock"|"recetas">("stock");
  const [ingredientSearch, setIngredientSearch] = useState("");
  const [newIngr, setNewIngr] = useState({name:"",unit:"unidades",stock_current:"",stock_min:""});
  const [restockId, setRestockId] = useState<string|null>(null);
  const [restockAmt, setRestockAmt] = useState("");
  const [editIngr, setEditIngr] = useState<{id:string;name:string;unit:string;stock_min:string}|null>(null);
  const [recipeProductId, setRecipeProductId] = useState("");
  const [newRecipeLine, setNewRecipeLine] = useState({ingredient_id:"",quantity:""});
  const [notesBycat, setNotesByCat] = useState<Record<string,{id:string;note:string}[]>>({});
  const [newNote, setNewNote] = useState({category:CAT_ORDER[0],note:""});
  const [adminMode, setAdminMode] = useState<"day"|"week"|"month"|"custom">("day");
  const [adminDate, setAdminDate] = useState(()=>localDateStr());
  const [adminMonth, setAdminMonth] = useState(()=>localDateStr().slice(0,7));
  const [customStart, setCustomStart] = useState(()=>localDateStr());
  const [customEnd, setCustomEnd] = useState(()=>localDateStr());
  const [adminLoading, setAdminLoading] = useState(false);
  const [newProd, setNewProd] = useState({name:"",category:CAT_ORDER[0],price:"",description:""});
  const [editProd, setEditProd] = useState<{id:string,name:string,category:string,price:string,description:string}|null>(null);
  const [tableNote, setTableNote] = useState("");
  // Admin › Productos: búsqueda y filtro por categoría. Admin › Usuarios: ventana de gestión.
  const [prodSearch, setProdSearch] = useState("");
  const [prodCat, setProdCat] = useState("__todas");
  const [manageUser, setManageUser] = useState<Profile|null>(null);
  // En el teléfono, los formularios de "agregar" quedan plegados para ver la lista primero.
  const [addProdOpen, setAddProdOpen] = useState(false);
  const [addUserOpen, setAddUserOpen] = useState(false);
  const [expandedDesc, setExpandedDesc] = useState<string|null>(null);
  const [tick, setTick] = useState(0);
  const [kSummary, setKSummary] = useState<{name:string;qty:number}[]>([]);
  const [adminUsers, setAdminUsers] = useState<Profile[]>([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [newUser, setNewUser] = useState({name:"",email:"",password:"",roles:["waiter"] as Role[]});
  const [userMsg, setUserMsg] = useState("");
  const [editRoles, setEditRoles] = useState<{id:string;roles:Role[]}|null>(null);
  const [editProfile, setEditProfile] = useState<{id:string;name:string;email:string}|null>(null);
  const [resetPwFor, setResetPwFor] = useState<{id:string;password:string}|null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{msg:string;onOk:()=>void}|null>(null);
  const askConfirm = (msg:string, onOk:()=>void) => setConfirmDialog({msg,onOk});
  // Fase 2: mapa de mesas, nombre de cliente, cobro por mesa y mover pedidos
  const [waiterView, setWaiterView] = useState<"map"|"order">("map");
  const [wOrders, setWOrders] = useState<Order[]>([]);
  const [customerName, setCustomerName] = useState("");
  // Clave de idempotencia: si se corta la conexión justo cuando el pedido
  // ya se creó en el servidor pero la respuesta no llegó, un reintento con
  // la misma clave no debe crear un pedido duplicado.
  const pendingOrderRef = useRef<string|null>(null);
  const [cashierMesa, setCashierMesa] = useState<string|null>(null);
  const [payModalMesa, setPayModalMesa] = useState<string|null>(null);
  const [moveOrder, setMoveOrder] = useState<Order|null>(null);
  // Nunca se usa el estado antiguo como fallback de cobro: sin Fase 12 la
  // caja puede previsualizar pedidos, pero toda mutación de pago queda bloqueada.
  const [paymentSchemaReady, setPaymentSchemaReady] = useState(false);
  // Fase 13 permite separar "pagada" de "mesa liberada" sin bloquear instalaciones antiguas.
  const [tableReleaseSchemaReady, setTableReleaseSchemaReady] = useState(false);
  // Fase 3: mermas (productos dados de baja)
  const [wasteList, setWasteList] = useState<Waste[]>([]);
  const [wasteModal, setWasteModal] = useState(false);
  const [newWaste, setNewWaste] = useState({product_id:"",quantity:"1",reason:WASTE_REASONS[0],notes:""});
  // Si se abrió "Dar de baja" desde un pedido puntual (cocina), se limita el
  // selector a los productos de ESE pedido y se ata la merma a él.
  const [wasteOrderCtx, setWasteOrderCtx] = useState<Order|null>(null);
  const [wasteMsg, setWasteMsg] = useState("");
  // Fase 17: cambiar un producto por otro en un pedido ya enviado (ej: no
  // había ingredientes para hacerlo) — solo mientras el pedido entero sigue
  // "enviado" (nada arrancó a prepararse) y sin cobros registrados.
  const [swapTarget, setSwapTarget] = useState<{order:Order; item:OrderItem}|null>(null);
  const [swapProductId, setSwapProductId] = useState("");
  const [swapSaving, setSwapSaving] = useState(false);
  const [swapError, setSwapError] = useState("");
  const [notifPermission, setNotifPermission] = useState<NotificationPermission|"unsupported">("default");
  const [wasteSaving, setWasteSaving] = useState(false);
  // Fase 4: gastos, gastos fijos e historial de pedidos
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [fixedExpenses, setFixedExpenses] = useState<FixedExpense[]>([]);
  const [newExpense, setNewExpense] = useState({category:EXPENSE_CATS[0],description:"",amount:"",expense_date:localDateStr()});
  const [newFixed, setNewFixed] = useState({name:"",category:"Alquiler",amount:""});
  const [expenseMsg, setExpenseMsg] = useState("");
  const [histOrders, setHistOrders] = useState<Order[]>([]);
  const [histPayments, setHistPayments] = useState<Record<string,Payment[]>>({});
  const [histStatus, setHistStatus] = useState<"pagado"|"cancelado"|"abiertos">("pagado");
  const [histExpanded, setHistExpanded] = useState<string|null>(null);
  const [histSelected, setHistSelected] = useState<Set<string>>(new Set());
  const [histMsg, setHistMsg] = useState("");
  // Fase 5: mesas/categorías dinámicas, cierre de caja, indicador de conexión
  const [mesasList, setMesasList] = useState<string[]>(MESAS);
  const [catList, setCatList] = useState<string[]>(CAT_ORDER);
  const [cfgTables, setCfgTables] = useState<{id:string;label:string;sort:number;active:boolean}[]>([]);
  const [cfgCats, setCfgCats] = useState<{id:string;name:string;sort:number}[]>([]);
  const [newMesaLabel, setNewMesaLabel] = useState("");
  const [newCatName, setNewCatName] = useState("");
  const [cfgMsg, setCfgMsg] = useState("");
  const [online, setOnline] = useState(true);
  const [closureModal, setClosureModal] = useState(false);
  const [closureCash, setClosureCash] = useState("");
  const [closureNotes, setClosureNotes] = useState("");
  const [closureSaved, setClosureSaved] = useState<{counted_cash:number;difference:number;closer_name?:string}|null>(null);
  const [closureMsg, setClosureMsg] = useState("");
  const [dayClosure, setDayClosure] = useState<{expected_cash:number;counted_cash:number;difference:number;closer_name?:string;notes?:string}|null>(null);
  const styleRef = useRef(false);
  const [safeMode, setSafeMode] = useState(false);
  // Pedido de cobro pendiente de confirmar (cobro en dos pasos: método → confirmar).
  const [chargeIntent, setChargeIntent] = useState<{target:string; method:"efectivo"|"tarjeta"|"transferencia"}|null>(null);
  const [wakeLockOn, setWakeLockOn] = useState(false);
  // Vista del tablero de cocina en pantallas grandes; cada dispositivo la recuerda.
  const [kdsView, setKdsView] = useState<"columnas"|"lista">("columnas");
  useEffect(() => { try { if (localStorage.getItem("cabane_kds_view")==="lista") setKdsView("lista"); } catch { /* sin storage */ } }, []);
  const changeKdsView = (v: "columnas"|"lista") => { setKdsView(v); try { localStorage.setItem("cabane_kds_view", v); } catch { /* sin storage */ } };
  // Modo oscuro solo para Cocina y Barra (menos reflejo); cada dispositivo lo recuerda.
  const [kdsDark, setKdsDark] = useState(false);
  useEffect(() => { try { if (localStorage.getItem("cabane_kds_dark")==="1") setKdsDark(true); } catch { /* sin storage */ } }, []);
  const toggleKdsDark = () => setKdsDark(v => { try { localStorage.setItem("cabane_kds_dark", v?"0":"1"); } catch { /* sin storage */ } return !v; });
  // Comprobante de un pedido (WhatsApp / impresión) y conteo de billetes del cierre.
  const [receipt, setReceipt] = useState<{order:Order; pays:Payment[]}|null>(null);
  const [cashCount, setCashCount] = useState<Record<string,number>>({});
  const [countMode, setCountMode] = useState(false);
  // Calculadora de vuelto: cuánto entregó el cliente en efectivo.
  const [cashReceived, setCashReceived] = useState("");
  useEffect(() => { setCashReceived(""); }, [chargeIntent]);
  const screenRef = useRef<HTMLDivElement>(null);
  const cartTotalRef = useRef<HTMLParagraphElement>(null);
  const kitchenListRef = useRef<HTMLDivElement>(null);
  const flipKitchen = useFlip(kitchenListRef);
  const mesaStatesRef = useRef<Record<string,string>>({});

  useEffect(() => {
    if (!styleRef.current) {
      const s = document.createElement("style");
      s.textContent = GLOBAL_CSS;
      document.head.insertBefore(s, document.head.firstChild);
      styleRef.current = true;
    }
    setOk(true);
    setSafeMode(isSafeMode());
    const onSafeWrite = () => toast("Modo prueba: se simuló, no se guardó en la base real", "safe");
    window.addEventListener(SAFE_MODE_EVENT, onSafeWrite);
    // Desbloquear audio con el primer toque (el beep de cocina lo necesita)
    const unlock = () => unlockAudio();
    document.addEventListener("pointerdown", unlock);
    // Notificaciones del sistema para pedidos nuevos en cocina (además del
    // sonido) — así avisa aunque la pestaña esté en segundo plano
    setNotifPermission(typeof Notification==="undefined" ? "unsupported" : Notification.permission);
    // Restaurar carrito y mesa si la página se recargó a mitad de un pedido
    try {
      const savedCart = localStorage.getItem("cabane_cart");
      if (savedCart) setCart(JSON.parse(savedCart));
      const savedMesa = localStorage.getItem("cabane_mesa");
      if (savedMesa && MESAS.includes(savedMesa)) setMesa(savedMesa);
    } catch(_) { /* carrito corrupto — se ignora */ }
    const db = getDB();
    db.auth.getSession().then(({ data: { session: s } }: { data: { session: Session|null } }) => {
      setSession(s);
      if (s) loadProfile(s.user.id);
      else setAuthLoading(false);
    });
    const { data: { subscription } } = db.auth.onAuthStateChange((_: string, s: Session|null) => {
      setSession(s);
      if (s) loadProfile(s.user.id);
      else { setProfile(null); setAuthLoading(false); }
    });
    return () => { subscription.unsubscribe(); document.removeEventListener("pointerdown", unlock); window.removeEventListener(SAFE_MODE_EVENT, onSafeWrite); };
  }, []);

  // Indicador de conexión — en un restaurante el Wi-Fi se cae y nadie se entera
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);

  // Mesas y categorías desde Supabase (si fase 5 no se corrió, quedan las fijas)
  useEffect(() => {
    if (!profile) return;
    (async () => {
      const [{ data: t }, { data: c }] = await Promise.all([
        getDB().from("tables").select("label").eq("active",true).order("sort").order("label"),
        getDB().from("categories").select("name").order("sort").order("name"),
      ]);
      if (t?.length) setMesasList(t.map((x:{label:string})=>x.label));
      if (c?.length) setCatList(c.map((x:{name:string})=>x.name));
    })();
  }, [profile]);

  // Persistir carrito y mesa — un refresh no debe perder el pedido en curso
  useEffect(() => {
    try {
      if (Object.keys(cart).length) localStorage.setItem("cabane_cart", JSON.stringify(cart));
      else localStorage.removeItem("cabane_cart");
    } catch(_) { /* storage lleno — se ignora */ }
  }, [cart]);
  useEffect(() => { try { localStorage.setItem("cabane_mesa", mesa); } catch(_) {} }, [mesa]);

  async function loadProfile(uid: string) {
    const { data, error } = await getDB().from("profiles").select("*").eq("id", uid).single();
    if (error || !data) {
      // Solo cerrar sesión si el perfil de verdad no existe (acceso revocado).
      // Un fallo de red no debe expulsar al usuario — reintenta al reconectar.
      if (error?.code === "PGRST116") await getDB().auth.signOut();
      setAuthLoading(false);
      return;
    }
    const p = data as Profile;
    setProfile(p);
    const saved = localStorage.getItem("cabane_screen");
    const allowed = screensForRoles(p.roles);
    setScreen(saved && allowed.includes(saved) ? saved : allowed[0]);
    setAuthLoading(false);
  }

  async function login() {
    if (!email || !pass) return;
    setLoginLoading(true); setLoginErr("");
    const { error } = await getDB().auth.signInWithPassword({ email, password: pass });
    if (error) { setLoginErr("Email o contraseña incorrectos"); setLoginLoading(false); }
  }

  async function logout() {
    await getDB().auth.signOut();
    setProfile(null); setSession(null); setCart({});
  }

  async function loadNotes() {
    const { data } = await getDB().from("category_notes").select("id,category,note").order("category").order("note");
    const map: Record<string,{id:string;note:string}[]> = {};
    (data||[]).forEach((r:{id:string;category:string;note:string}) => {
      if (!map[r.category]) map[r.category] = [];
      map[r.category].push({id:r.id, note:r.note});
    });
    setNotesByCat(map);
  }

  async function addNote() {
    if (!newNote.note.trim()) return;
    await getDB().from("category_notes").insert({category:newNote.category, note:newNote.note.trim()});
    setNewNote(n=>({...n,note:""}));
    loadNotes();
  }

  async function deleteNote(id:string) {
    await getDB().from("category_notes").delete().eq("id",id);
    loadNotes();
  }

  async function loadUsers() {
    setUsersLoading(true);
    const { data } = await getDB().from("profiles").select("*").order("name");
    setAdminUsers(data||[]);
    setUsersLoading(false);
  }

  // Los usuarios se crean/editan en el servidor con la service_role key —
  // auth.signUp desde el navegador deslogueaba al admin y lo dejaba
  // logueado como el usuario recién creado.
  async function createUser() {
    if (!newUser.name||!newUser.email||!newUser.password||!newUser.roles.length) return;
    setUserMsg("Creando usuario…");
    try {
      const res = await adminFetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newUser),
      });
      const json = await res.json().catch(()=>({error:"Respuesta inválida del servidor"}));
      if (!res.ok) { setUserMsg(`Error: ${json.error||res.statusText}`); return; }
      setNewUser({name:"",email:"",password:"",roles:["waiter"]});
      setUserMsg("Usuario creado. Ya puede ingresar con esas credenciales.");
      loadUsers();
    } catch(_) {
      setUserMsg("Error: sin conexión con el servidor.");
    }
  }

  async function updateUserRoles(id: string, roles: Role[]) {
    if (!roles.length) return;
    await getDB().from("profiles").update({ roles, role: roles[0] }).eq("id", id);
    setAdminUsers(prev=>prev.map(u=>u.id===id?{...u,roles}:u));
    setEditRoles(null);
  }

  // Cambios de email/contraseña necesitan la service_role key (tocan Auth,
  // no solo la tabla profiles) — van por el mismo endpoint que crear/borrar.
  async function patchUser(body: {id:string;name?:string;email?:string;password?:string}) {
    setUserMsg("Guardando…");
    try {
      const res = await adminFetch("/api/admin/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(()=>({error:"Respuesta inválida del servidor"}));
      if (!res.ok) { setUserMsg(`Error: ${json.error||res.statusText}`); return; }
      setUserMsg("Cambios guardados.");
      loadUsers();
    } catch(_) {
      setUserMsg("Error: sin conexión con el servidor.");
    }
  }

  async function saveEditProfile() {
    if (!editProfile) return;
    await patchUser({ id: editProfile.id, name: editProfile.name, email: editProfile.email });
    setEditProfile(null);
  }

  async function saveResetPw() {
    if (!resetPwFor || resetPwFor.password.length < 6) return;
    await patchUser({ id: resetPwFor.id, password: resetPwFor.password });
    setResetPwFor(null);
  }

  function removeUserProfile(id: string) {
    askConfirm("¿Quitar acceso a este usuario?", async () => {
      try {
        const res = await adminFetch("/api/admin/users", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
        });
        const json = await res.json().catch(()=>({}));
        if (!res.ok) { setUserMsg(`Error: ${json.error||res.statusText}`); return; }
        setAdminUsers(prev=>prev.filter(u=>u.id!==id));
        setUserMsg(json.warning || "Usuario eliminado. Su email queda libre para reutilizar.");
      } catch(_) {
        setUserMsg("Error: sin conexión con el servidor.");
      }
    });
  }

  // Pedidos visibles para Mesero: pago no libera una mesa física; Fase 13 agrega la liberación explícita.
  const loadWaiterOrders = useCallback(async () => {
    let query = getDB().from("orders").select("*, order_items(*)")
      .in("status",["enviado","preparando","listo"]);
    query = tableReleaseSchemaReady
      ? query.is("table_released_at",null)
      : query.eq("payment_status","pending");
    const { data, error } = await query.order("created_at",{ascending:true});
    if (!error) setWOrders((data||[]) as Order[]);
  }, [tableReleaseSchemaReady]);

  // Detectar Fase 13 sin romper instalaciones donde todavía no se aplicó.
  useEffect(() => {
    if (!profile) return;
    getDB().from("orders").select("id,table_released_at").limit(1)
      .then(({ error }: { error: { code?: string }|null }) => setTableReleaseSchemaReady(!error));
  }, [profile]);

  useEffect(() => {
    if (screen==="waiter" && profile) {
      // Recargar siempre al entrar: si admin cambió precios o desactivó
      // productos, el mesero debe ver el menú actualizado sin refrescar la app
      getDB().from("products").select("*").eq("is_active",true).order("category")
        .then(({ data }: { data: Product[]|null }) => {
          const p = data||[];
          setProducts(p);
          setCat(prev => prev && p.some(x=>x.category===prev) ? prev : (p[0]?.category||""));
        });
      loadNotes();
      loadWaiterOrders();
    }
  }, [screen, profile, loadWaiterOrders]);

  // Al cambiar de mesa se cierra la previsualización de lo ya pedido —
  // si no, queda abierta mostrando los items de la mesa anterior.
  // (salvo cuando se llega desde el aviso "Pedido listo → Ver", que la abre a propósito).
  const openPreviewOnMesaRef = useRef(false);
  useEffect(() => { setShowMesaPreview(openPreviewOnMesaRef.current); openPreviewOnMesaRef.current = false; }, [mesa]);

  // Si la mesa ya tiene un pedido abierto, precarga el nombre de esa
  // persona (no hace falta volver a escribirlo para pedir "una ronda más")
  // — el mesero lo puede cambiar si es alguien distinto en la misma mesa.
  // Depende también de wOrders (no solo de mesa) porque al entrar los
  // pedidos de esa mesa pueden no haber llegado todavía del servidor —
  // si solo reintentara al cambiar de mesa, en la mesa por defecto (la
  // que ya está seleccionada al entrar) se quedaba con el resultado vacío
  // de ese primer instante y nunca lo volvía a intentar. customerNameEdited
  // corta los reintentos apenas el mesero escribe algo, para no borrarle
  // lo que está tipeando.
  const [customerNameEdited, setCustomerNameEdited] = useState(false);
  useEffect(() => { setCustomerNameEdited(false); }, [mesa]);
  useEffect(() => {
    if (customerNameEdited) return;
    const existing = mesaOrdersOf(wOrders, mesa);
    const lastNamed = [...existing].reverse().find(o=>o.customer_name);
    setCustomerName(lastNamed?.customer_name || "");
  }, [mesa, wOrders, customerNameEdited]);

  // Copias en ref para leer el estado actual dentro de los eventos en vivo
  // (los canales se crean una vez y sus callbacks verían valores viejos).
  const wOrdersRef = useRef<Order[]>([]);
  const tableReleaseReadyRef = useRef(false);
  const profileRef = useRef<Profile|null>(null);
  useEffect(() => { wOrdersRef.current = wOrders; }, [wOrders]);
  useEffect(() => { tableReleaseReadyRef.current = tableReleaseSchemaReady; }, [tableReleaseSchemaReady]);
  useEffect(() => { profileRef.current = profile; }, [profile]);

  // Un pedido sigue en el mapa del mesero mientras la mesa no se libere
  // (Fase 13). Sin Fase 13, mientras no esté pagado. Mismo criterio que loadWaiterOrders.
  const stillOnWaiterMap = (o: Order) => ["enviado","preparando","listo"].includes(o.status)
    && (tableReleaseReadyRef.current ? !o.table_released_at : o.payment_status !== "paid");

  // Aviso al mesero: su pedido pasó a "listo" en cocina/barra.
  function notifyOrderReady(o: Order) {
    const mine = !o.created_by || o.created_by === profileRef.current?.id;
    const who = `${o.table_label}${o.customer_name?` · ${o.customer_name}`:""}`;
    haptic([90,60,90]);
    toast(`${mine?"Tu pedido está listo":"Pedido listo"}: ${who}`, "success", {
      label: "Ver",
      onClick: () => {
        // Desde otra pantalla (modo prueba) se salta al Mesero.
        if (profileRef.current && screensForRoles(profileRef.current.roles).includes("waiter")) goTo("waiter");
        // Solo si cambia de mesa se marca la apertura (si es la misma, el efecto no corre).
        setMesa(prev => { if (prev!==o.table_label) openPreviewOnMesaRef.current = true; return o.table_label; });
        setShowMesaPreview(true); setWaiterView("order");
      },
    });
    if (document.visibilityState!=="visible" && typeof Notification!=="undefined" && Notification.permission==="granted") {
      try { new Notification("Listo para entregar", { body: who, icon: "/icon-192.png", tag: `listo-${o.id}` }); } catch { /* bloqueada */ }
    }
  }

  // Modo prueba: no hay conexión en vivo con cocina, así que los datos de
  // demostración avisan aquí cuando un pedido pasa a "listo".
  useEffect(() => {
    if (!isSafeMode()) return;
    const onReady = (e: Event) => { notifyOrderReady((e as CustomEvent<Order>).detail); loadWaiterOrders(); };
    window.addEventListener(DEMO_READY_EVENT, onReady);
    return () => window.removeEventListener(DEMO_READY_EVENT, onReady);
  }, [loadWaiterOrders]);

  // Realtime mesero — el mapa de mesas se actualiza solo
  useEffect(() => {
    if (screen!=="waiter") return;
    const ch = getDB().channel("waiter-rt")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"orders"},
        async (p: {new: Order}) => {
          const { data } = await getDB().from("orders").select("*, order_items(*)").eq("id",p.new.id).single();
          const full: Order = data || {...p.new, order_items:[]};
          setWOrders((prev:Order[]) => {
            if (!stillOnWaiterMap(full)) return prev.filter((o:Order)=>o.id!==full.id);
            return prev.some((o:Order)=>o.id===full.id)
              ? prev.map((o:Order)=>o.id===full.id?full:o)
              : [...prev, full];
          });
        })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"orders"},
        (p: {new: Order}) => {
          const before = wOrdersRef.current.find(o=>o.id===p.new.id);
          if (before && before.status!=="listo" && p.new.status==="listo") notifyOrderReady({...before,...p.new});
          // Antes se quitaba al cobrar y la mesa aparecía "Libre" con los clientes sentados.
          setWOrders((prev:Order[])=>prev
            .map((o:Order)=>o.id===p.new.id?{...o,...p.new}:o)
            .filter(stillOnWaiterMap));
        })
      .subscribe();
    return () => { getDB().removeChannel(ch); };
  }, [screen]);

  function requestNotifPermission() {
    if (typeof Notification==="undefined") { setNotifPermission("unsupported"); return; }
    Notification.requestPermission().then(p=>setNotifPermission(p));
  }

  const loadKitchen = useCallback(async (station: Station = "kitchen") => {
    setKLoading(true);
    const todayStart = new Date(); todayStart.setHours(0,0,0,0);
    const [{ data: orders }, { data: summaryItems }] = await Promise.all([
      getDB().from("orders").select("*, order_items!inner(*)").eq("order_items.station",station).in("order_items.item_status",["enviado","preparando"]).in("status",["enviado","preparando"]).order("created_at",{ascending:true}),
      getDB().from("order_items").select("product_name,quantity,orders!inner(created_at,status)")
        .eq("station",station).neq("orders.status","cancelado").gte("orders.created_at",todayStart.toISOString()),
    ]);
    flipKitchen(); // las tarjetas se reacomodan con animación y las nuevas entran con destello
    setKOrders(orders||[]);
    const sMap: Record<string,number> = {};
    (summaryItems||[]).forEach((i:{product_name:string;quantity:number}) => {
      sMap[i.product_name] = (sMap[i.product_name]||0) + i.quantity;
    });
    setKSummary(Object.entries(sMap).map(([name,qty])=>({name,qty})).sort((a,b)=>b.qty-a.qty).slice(0,6));
    setKLoading(false);
  }, [flipKitchen]);

  async function ensurePaymentSchema(): Promise<boolean> {
    const { error } = await getDB().from("orders").select("payment_status").limit(1);
    const ready = !error;
    setPaymentSchemaReady(ready);
    if (!ready) setPayError("Se requiere la migración Fase 12 (Pago independiente). Vista previa segura: no se puede cobrar hasta aplicar Fase 12.");
    return ready;
  }

  const loadCashier = useCallback(async () => {
    setCLoading(true);
    const today = new Date(); today.setHours(0,0,0,0);
    const schemaReady = await ensurePaymentSchema();
    const query = getDB().from("orders").select("*, order_items(*)").neq("status","cancelado").order("created_at",{ascending:false});
    const { data } = await query;
    // Sin Fase 12 se permite inspeccionar la lista, pero nunca se infiere ni se
    // escribe un pago: todos los pedidos se presentan como pendientes y bloqueados.
    const allOrders = ((data||[]) as Order[]).map(o => schemaReady ? o : {...o, payment_status:"pending" as PaymentStatus});
    const orders = allOrders.filter(o => o.payment_status==="pending" || new Date(o.created_at)>=today);
    const paidIds = orders.filter(o=>o.payment_status==="paid").map(o=>o.id);
    const pb = {efectivo:0,tarjeta:0,transferencia:0};
    if (paidIds.length) {
      const { data: payments } = await getDB().from("payments").select("order_id,method,amount").in("order_id",paidIds);
      // Sumar todos los rows — los pagos divididos generan múltiples rows por pedido
      (payments||[]).forEach((p:{order_id:string;method:string;amount:number}) => {
        if (p.method in pb) pb[p.method as keyof typeof pb] += p.amount;
      });
    }
    setCOrders(orders);
    setCPayBreakdown(pb);
    setCLoading(false);
  }, []);

  useEffect(() => {
    if (screen==="kitchen" || screen==="bar") {
      loadKitchen(screen==="bar" ? "bar" : "kitchen");
      // Cocina necesita el catálogo para el selector de "dar de baja"
      if (products.length===0) {
        getDB().from("products").select("*").eq("is_active",true).order("category")
          .then(({ data }: { data: Product[]|null }) => setProducts(data||[]));
      }
    }
    if (screen==="cashier") loadCashier();
    if (screen==="admin") { loadAdminStats(); loadAdminProducts(); loadNotes(); loadInventory(); loadWaste(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, loadKitchen, loadCashier]);

  // Realtime caja
  useEffect(() => {
    if (screen!=="cashier") return;
    const ch = getDB().channel("cashier-rt")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"orders"},
        async (p: {new: Order}) => {
          // El evento realtime llega sin items — hay que traer el pedido completo
          const { data } = await getDB().from("orders").select("*, order_items(*)").eq("id",p.new.id).single();
          const full: Order = data || {...p.new, order_items:[]};
          setCOrders((prev:Order[])=>prev.some((o:Order)=>o.id===full.id)?prev.map((o:Order)=>o.id===full.id?full:o):[full, ...prev]);
        })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"orders"},
        (p: {new: Order}) => { setCOrders((prev:Order[])=>prev.map((o:Order)=>o.id===p.new.id?{...o,...p.new}:o)); })
      .subscribe();
    return () => { getDB().removeChannel(ch); };
  }, [screen]);

  // Realtime por estación. Recargamos el join filtrado para no mostrar ni mutar
  // líneas de la otra estación cuando el trigger recalcula la cabecera.
  useEffect(() => {
    if (screen!=="kitchen" && screen!=="bar") return;
    const station: Station = screen==="bar" ? "bar" : "kitchen";
    const ch = getDB().channel(`${station}-rt`)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"orders"},
        (p: {new: Order}) => {
          playBeep(station);
          if (typeof Notification!=="undefined" && Notification.permission==="granted") {
            try {
              const n = new Notification(`Nuevo pedido — ${p.new.table_label}`, {
                body: `#${p.new.order_number}${p.new.customer_name?" · "+p.new.customer_name:""}`,
                icon: "/icon-192.png", tag: p.new.id,
              });
              n.onclick = () => { window.focus(); n.close(); };
            } catch(_) { /* algunos navegadores la bloquean silenciosamente */ }
          }
          loadKitchen(station);
        })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"orders"},()=>{ loadKitchen(station); })
      .on("postgres_changes",{event:"UPDATE",schema:"public",table:"order_items"},()=>{ loadKitchen(station); })
      .subscribe();
    return () => { getDB().removeChannel(ch); };
  }, [screen, loadKitchen]);

  // Al volver a la app (teléfono desbloqueado, cambio de pestaña, Wi-Fi que
  // regresa) la conexión en vivo pudo haberse caído: se recargan los datos
  // de la pantalla actual para no mostrar mesas o pedidos viejos.
  useEffect(() => {
    if (!profile) return;
    let last = Date.now();
    const refresh = () => {
      if (document.visibilityState!=="visible" || Date.now()-last < 3000) return;
      last = Date.now();
      if (screen==="waiter") loadWaiterOrders();
      else if (screen==="kitchen" || screen==="bar") loadKitchen(screen==="bar"?"bar":"kitchen");
      else if (screen==="cashier") loadCashier();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [profile, screen, loadWaiterOrders, loadKitchen, loadCashier]);

  // Cocina y barra: la tablet no se apaga sola mientras la pantalla está
  // abierta — si se apaga, no suena ni se ven los pedidos nuevos.
  useEffect(() => {
    if (screen!=="kitchen" && screen!=="bar") return;
    type WakeLock = { release: () => Promise<void>; addEventListener: (t:string, f:()=>void)=>void };
    const nav = navigator as Navigator & { wakeLock?: { request: (t:"screen")=>Promise<WakeLock> } };
    if (!nav.wakeLock) return;
    let lock: WakeLock | null = null;
    let cancelled = false;
    const request = async () => {
      if (document.visibilityState!=="visible") return;
      try {
        lock = await nav.wakeLock!.request("screen");
        if (cancelled) { lock.release(); return; }
        setWakeLockOn(true);
        lock.addEventListener("release", () => setWakeLockOn(false));
      } catch { setWakeLockOn(false); }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", request);
      lock?.release().catch(()=>{});
      setWakeLockOn(false);
    };
  }, [screen]);

  // Transición corta al cambiar de pantalla o sección.
  useEffect(() => {
    const el = screenRef.current;
    if (!el || prefersReducedMotion()) return;
    gsap.fromTo(el, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.28, ease: "power2.out", clearProps: "transform,opacity" });
  }, [screen, waiterView, adminSection]);

  // Pulso en la mesa que cambió de estado (pedido listo, cobrado, liberado…)
  // por una acción de otra persona — así se nota en el mapa sin buscarla.
  useEffect(() => {
    const prev = mesaStatesRef.current;
    const next: Record<string,string> = {};
    document.querySelectorAll<HTMLElement>("[data-mesa-key]").forEach(el => {
      const key = el.dataset.mesaKey!, state = el.dataset.mesaState!;
      next[key] = state;
      if (prev[key] && prev[key]!==state) attention(el, state==="libre" ? "122,101,85" : state.startsWith("listo") ? "47,125,50" : "181,137,74");
    });
    mesaStatesRef.current = next;
  });

  // El total del carrito "salta" cada vez que cambia la cantidad.
  const prevCartCount = useRef(0);
  useEffect(() => {
    const count = Object.values(cart).reduce((s,i)=>s+i.qty,0);
    if (count!==prevCartCount.current) bump(cartTotalRef.current);
    prevCartCount.current = count;
  }, [cart]);

  // Timer para tiempo transcurrido en cocina
  useEffect(() => {
    const id = setInterval(()=>setTick((t:number)=>t+1), 60000);
    return () => clearInterval(id);
  }, []);

  // Rango de fechas según el selector día/semana/mes/personalizado del admin
  function adminRange(): { start: string; end: string } {
    if (adminMode==="day") {
      const d = new Date(adminDate+"T00:00:00");
      const de = new Date(adminDate+"T00:00:00"); de.setDate(de.getDate()+1);
      return { start: d.toISOString(), end: de.toISOString() };
    }
    if (adminMode==="week") {
      // Semana lunes-domingo que contiene la fecha elegida
      const d = new Date(adminDate+"T00:00:00");
      d.setDate(d.getDate() - ((d.getDay()+6)%7));
      const e = new Date(d); e.setDate(e.getDate()+7);
      return { start: d.toISOString(), end: e.toISOString() };
    }
    if (adminMode==="custom") {
      const s = new Date(customStart+"T00:00:00");
      const e = new Date(customEnd+"T00:00:00"); e.setDate(e.getDate()+1);
      if (e <= s) { const e2 = new Date(s); e2.setDate(e2.getDate()+1); return { start: s.toISOString(), end: e2.toISOString() }; }
      return { start: s.toISOString(), end: e.toISOString() };
    }
    const [y,m] = adminMonth.split("-").map(Number);
    return { start: new Date(y,m-1,1).toISOString(), end: new Date(y,m,1).toISOString() };
  }

  // Etiqueta legible del período seleccionado
  function periodLabel(): string {
    if (adminMode==="day") return adminDate;
    if (adminMode==="month") return adminMonth;
    const { start, end } = adminRange();
    const f = (d: Date) => d.toLocaleDateString("es-EC",{day:"2-digit",month:"2-digit"});
    return `${f(new Date(start))} → ${f(new Date(new Date(end).getTime()-86400000))}`;
  }

  async function loadAdminStats() {
    setAdminLoading(true);
    const { start, end } = adminRange();

    // Período anterior de la misma duración, para comparar crecimiento
    const spanMs = new Date(end).getTime() - new Date(start).getTime();
    const prevStart = new Date(new Date(start).getTime()-spanMs).toISOString();

    const [{ data: periodOrders }, { data: items }, { data: exRows }, { data: fxRows }, { data: wRows }, { data: prevOrders }, { data: prodCats }] = await Promise.all([
      getDB().from("orders").select("id,total,created_at").eq("payment_status","paid").neq("status","cancelado").gte("created_at",start).lt("created_at",end),
      getDB().from("order_items").select("product_id,product_name,quantity,unit_price,orders!inner(payment_status,created_at)")
        .eq("orders.payment_status","paid").neq("orders.status","cancelado").gte("orders.created_at",start).lt("orders.created_at",end),
      // Si las tablas de fase 3/4 no existen aún, estas queries devuelven null y se ignoran
      getDB().from("expenses").select("amount,category").gte("expense_date",start.slice(0,10)).lt("expense_date",end.slice(0,10)),
      getDB().from("fixed_expenses").select("amount").eq("active",true),
      getDB().from("waste").select("quantity,unit_price,reason").gte("created_at",start).lt("created_at",end),
      getDB().from("orders").select("total").eq("payment_status","paid").neq("status","cancelado").gte("created_at",prevStart).lt("created_at",start),
      getDB().from("products").select("id,name,category,is_active"),
    ]);

    const expensesTotal = (exRows||[]).reduce((s:number,e:{amount:number})=>s+e.amount,0);
    // Los gastos fijos son mensuales — solo entran al reporte por mes
    const fixedTotal = adminMode==="month" ? (fxRows||[]).reduce((s:number,e:{amount:number})=>s+e.amount,0) : 0;
    // Consumo de personal se registra en la misma tabla de mermas pero no es
    // una pérdida por error/daño — se separa para no mezclarlo con mermas reales
    const wasteTotal = (wRows||[]).filter((w:{reason:string})=>w.reason!==STAFF_REASON)
      .reduce((s:number,w:{quantity:number;unit_price:number})=>s+w.quantity*w.unit_price,0);
    const staffTotal = (wRows||[]).filter((w:{reason:string})=>w.reason===STAFF_REASON)
      .reduce((s:number,w:{quantity:number;unit_price:number})=>s+w.quantity*w.unit_price,0);

    // ¿A dónde se va la plata? — gastos agrupados por categoría
    const exCatMap: Record<string,number> = {};
    (exRows||[]).forEach((e:{amount:number;category:string}) => { exCatMap[e.category||"Otros"]=(exCatMap[e.category||"Otros"]||0)+e.amount; });
    const expenseBreakdown = Object.entries(exCatMap).map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount);

    // ¿De dónde vienen las ventas? — ingresos por categoría del menú
    const catOf: Record<string,string> = {};
    const activeProductsByCategory: Record<string,{name:string;qty:number;revenue:number}[]> = {};
    (prodCats||[]).forEach((p:{id:string;name:string;category:string;is_active:boolean}) => {
      catOf[p.id]=p.category;
      if (p.is_active) (activeProductsByCategory[p.category]||=[]).push({name:p.name,qty:0,revenue:0});
    });
    const catMap: Record<string,{qty:number;revenue:number}> = {};
    const productMap: Record<string,Record<string,{qty:number;revenue:number}>> = {};
    (items||[]).forEach((i:{product_id:string;product_name:string;quantity:number;unit_price:number}) => {
      const c = catOf[i.product_id]||"Otros";
      if (!catMap[c]) catMap[c]={qty:0,revenue:0};
      catMap[c].qty+=i.quantity;
      catMap[c].revenue+=i.quantity*i.unit_price;
      if (!productMap[c]) productMap[c]={};
      if (!productMap[c][i.product_name]) productMap[c][i.product_name]={qty:0,revenue:0};
      productMap[c][i.product_name].qty+=i.quantity;
      productMap[c][i.product_name].revenue+=i.quantity*i.unit_price;
    });
    const categoryBreakdown = Object.entries(catMap).map(([name,{qty,revenue}])=>({
      name, qty, revenue,
      products:[
        ...(activeProductsByCategory[name]||[]).map(product=>({...product,...(productMap[name]?.[product.name]||{})})),
        ...Object.entries(productMap[name]||{}).filter(([productName])=>!(activeProductsByCategory[name]||[]).some(product=>product.name===productName)).map(([productName,product])=>({name:productName,...product})),
      ]
        .sort((a,b)=>b.revenue-a.revenue||b.qty-a.qty||a.name.localeCompare(b.name)),
    })).sort((a,b)=>b.revenue-a.revenue);

    // Ventas por día de la semana (lunes primero)
    const weekdayData = Array(7).fill(0);
    (periodOrders||[]).forEach((o:{total:number;created_at:string}) => {
      weekdayData[(new Date(o.created_at).getDay()+6)%7] += o.total;
    });

    const prevRevenue = (prevOrders||[]).reduce((s:number,o:{total:number})=>s+o.total,0);
    const prevCount = (prevOrders||[]).length;

    // payments no tiene created_at — filtrar por order_id de los pedidos del período
    const periodIds = (periodOrders||[]).map((o:{id:string})=>o.id);
    const pMap: Record<string,number> = {efectivo:0,tarjeta:0,transferencia:0};
    if (periodIds.length) {
      const { data: payments } = await getDB().from("payments").select("order_id,method,amount").in("order_id",periodIds);
      // Sumar todos los rows — los pagos divididos generan varios rows por pedido
      (payments||[]).forEach((p:{order_id:string;method:string;amount:number}) => {
        if (p.method in pMap) pMap[p.method] += p.amount;
      });
    }

    // Cierre de caja del día seleccionado (solo vista por día)
    if (adminMode==="day") {
      const { data: cls } = await getDB().from("cash_closures").select("*").eq("closure_date", adminDate).maybeSingle();
      setDayClosure(cls||null);
    } else setDayClosure(null);

    const hourlyData = Array(24).fill(0);
    (periodOrders||[]).forEach((o:{total:number;created_at:string}) => {
      const h = new Date(o.created_at).getHours();
      hourlyData[h] += o.total;
    });

    const prodMap: Record<string,{qty:number;revenue:number}> = {};
    (items||[]).forEach((i: {product_name:string;quantity:number;unit_price:number}) => {
      if (!prodMap[i.product_name]) prodMap[i.product_name]={qty:0,revenue:0};
      prodMap[i.product_name].qty+=i.quantity;
      prodMap[i.product_name].revenue+=i.quantity*i.unit_price;
    });
    const topProducts = Object.entries(prodMap)
      .map(([name,v])=>({name,...v}))
      .sort((a,b)=>b.revenue-a.revenue).slice(0,10);

    const total = (periodOrders||[]).reduce((s:number,o:{total:number})=>s+o.total,0);
    setAdminStats({
      todayRevenue: total,
      monthRevenue: total,
      todayCount:(periodOrders||[]).length,
      monthCount:(periodOrders||[]).length,
      topProducts,
      payBreakdown:pMap as AdminStats["payBreakdown"],
      hourlyData,
      expensesTotal,
      fixedTotal,
      wasteTotal,
      staffTotal,
      prevRevenue,
      prevCount,
      categoryBreakdown,
      expenseBreakdown,
      weekdayData,
    });
    setAdminLoading(false);
  }

  // Tiempos de cocina y barra: líneas que llegaron en el período (y en el anterior, para comparar).
  async function loadPrepTimes() {
    setPrepLoading(true);
    const { start, end } = adminRange();
    const spanMs = new Date(end).getTime() - new Date(start).getTime();
    const prevStart = new Date(new Date(start).getTime()-spanMs).toISOString();
    const [{ data, error }, { data: first }] = await Promise.all([
      getDB().from("order_items").select("product_name,station,quantity,sent_at,started_at,ready_at,orders!inner(status)")
        .neq("orders.status","cancelado").gte("sent_at",prevStart).lt("sent_at",end),
      getDB().from("order_items").select("sent_at").gte("sent_at","2000-01-01").order("sent_at").limit(1),
    ]);
    if (error) {
      // Sin las columnas de la Fase 20 todavía: se avisa en vez de mostrar ceros.
      setPrepData({ rows:[], prevRows:[], missing:/sent_at|started_at|ready_at|column/i.test(error.message||""), since:null });
      setPrepLoading(false);
      return;
    }
    const rows = ((data||[]) as (PrepRow & {orders?:unknown})[]).map(({orders: _o, ...r})=>r as PrepRow);
    setPrepData({
      rows: rows.filter(r=>r.sent_at && new Date(r.sent_at).getTime()>=new Date(start).getTime()),
      prevRows: rows.filter(r=>r.sent_at && new Date(r.sent_at).getTime()<new Date(start).getTime()),
      missing:false,
      since: (first as {sent_at:string}[]|null)?.[0]?.sent_at || null,
    });
    setPrepLoading(false);
  }

  async function loadWaste() {
    const { start, end } = adminRange();
    const { data } = await getDB().from("waste").select("*").gte("created_at",start).lt("created_at",end).order("created_at",{ascending:false});
    setWasteList(data||[]);
  }

  // Registra la baja vía RPC register_waste (transacción: guarda la merma
  // y descuenta inventario según la receta del producto)
  async function registerWaste() {
    const qty = parseFloat(newWaste.quantity);
    if (!newWaste.product_id || !qty || qty<=0) return;
    setWasteSaving(true);
    let err = "";
    const { data, error } = await getDB().rpc("register_waste", {
      p_product_id: newWaste.product_id,
      p_quantity: qty,
      p_reason: newWaste.reason,
      p_notes: newWaste.notes.trim()||null,
      p_order_id: wasteOrderCtx?.id||null,
    });
    if (error) {
      err = (error.code==="PGRST202"||/register_waste/.test(error.message||""))
        ? "Falta correr fase3-mermas.sql (o fase9-merma-por-pedido.sql) en Supabase"
        : error.message;
    } else if (data && data.ok === false) {
      err = data.error || "No se pudo registrar la baja";
    }
    if (err) setWasteMsg(`Error: ${err}`);
    else {
      setWasteMsg("Baja registrada — el inventario ya se descontó. El pedido sigue igual, se cobra normal.");
      setNewWaste({product_id:"",quantity:"1",reason:WASTE_REASONS[0],notes:""});
      setWasteOrderCtx(null);
      setWasteModal(false);
      if (adminSection==="waste") loadWaste();
    }
    setWasteSaving(false);
    setTimeout(()=>setWasteMsg(""), 6000);
  }

  function deleteWaste(id: string) {
    askConfirm("¿Eliminar este registro de baja? (No devuelve el stock descontado)", async () => {
      await getDB().from("waste").delete().eq("id",id);
      loadWaste();
    });
  }

  // ── Fase 4: gastos ──────────────────────────────────────────────
  async function loadExpenses() {
    const { start, end } = adminRange();
    const [{ data: ex }, { data: fx }] = await Promise.all([
      getDB().from("expenses").select("*").gte("expense_date",start.slice(0,10)).lt("expense_date",end.slice(0,10)).order("expense_date",{ascending:false}).order("created_at",{ascending:false}),
      getDB().from("fixed_expenses").select("*").order("name"),
    ]);
    setExpenses(ex||[]);
    setFixedExpenses(fx||[]);
  }

  async function addExpense() {
    const amount = parseFloat(newExpense.amount);
    if (!newExpense.description.trim() || !amount || amount<=0) return;
    const { error } = await getDB().from("expenses").insert({
      category: newExpense.category,
      description: newExpense.description.trim(),
      amount,
      expense_date: newExpense.expense_date,
      created_by: profile?.id,
      creator_name: profile?.name,
    });
    if (error) {
      setExpenseMsg(/expenses/.test(error.message||"")&&/exist|relation/.test(error.message||"") ? "Error: falta correr fase4-gastos.sql en Supabase" : `Error: ${error.message}`);
    } else {
      setExpenseMsg("Gasto registrado");
      setNewExpense(e=>({...e,description:"",amount:""}));
      loadExpenses();
    }
    setTimeout(()=>setExpenseMsg(""), 5000);
  }

  function deleteExpense(id: string) {
    askConfirm("¿Eliminar este gasto?", async () => {
      await getDB().from("expenses").delete().eq("id",id);
      loadExpenses();
    });
  }

  async function addFixed() {
    const amount = parseFloat(newFixed.amount);
    if (!newFixed.name.trim() || !amount || amount<=0) return;
    const { error } = await getDB().from("fixed_expenses").insert({ name:newFixed.name.trim(), category:newFixed.category, amount, active:true });
    if (error) setExpenseMsg(`Error: ${error.message}`);
    else { setNewFixed({name:"",category:"Alquiler",amount:""}); loadExpenses(); }
    setTimeout(()=>setExpenseMsg(""), 5000);
  }

  async function toggleFixed(id: string, active: boolean) {
    setFixedExpenses(prev=>prev.map(f=>f.id===id?{...f,active:!active}:f));
    await getDB().from("fixed_expenses").update({active:!active}).eq("id",id);
  }

  function deleteFixed(id: string) {
    askConfirm("¿Eliminar este gasto fijo?", async () => {
      await getDB().from("fixed_expenses").delete().eq("id",id);
      loadExpenses();
    });
  }

  // ── Fase 5: mesas y categorías gestionables ─────────────────────
  async function loadConfig() {
    const [{ data: t, error: tErr }, { data: c }] = await Promise.all([
      getDB().from("tables").select("*").order("sort").order("label"),
      getDB().from("categories").select("*").order("sort").order("name"),
    ]);
    if (tErr && /relation|exist/.test(tErr.message||"")) {
      setCfgMsg("Error: falta correr fase5-config.sql en Supabase");
      setTimeout(()=>setCfgMsg(""), 6000);
      return;
    }
    setCfgTables(t||[]);
    setCfgCats(c||[]);
    if (t?.length) setMesasList(t.filter((x:{active:boolean})=>x.active).map((x:{label:string})=>x.label));
    if (c?.length) setCatList(c.map((x:{name:string})=>x.name));
  }

  async function addMesaCfg() {
    const label = newMesaLabel.trim();
    if (!label) return;
    const maxSort = cfgTables.reduce((m,t)=>Math.max(m,t.sort), -1);
    const { error } = await getDB().from("tables").insert({label, sort:maxSort+1, active:true});
    if (error) { setCfgMsg(`Error: ${error.message}`); setTimeout(()=>setCfgMsg(""),6000); return; }
    setNewMesaLabel("");
    loadConfig();
  }

  async function toggleMesaCfg(id: string, active: boolean) {
    await getDB().from("tables").update({active:!active}).eq("id",id);
    loadConfig();
  }

  function deleteMesaCfg(id: string, label: string) {
    askConfirm(`¿Eliminar "${label}"? Los pedidos viejos conservan el nombre.`, async () => {
      await getDB().from("tables").delete().eq("id",id);
      loadConfig();
    });
  }

  async function addCatCfg() {
    const name = newCatName.trim();
    if (!name) return;
    const maxSort = cfgCats.reduce((m,c)=>Math.max(m,c.sort), -1);
    const { error } = await getDB().from("categories").insert({name, sort:maxSort+1});
    if (error) { setCfgMsg(`Error: ${error.message}`); setTimeout(()=>setCfgMsg(""),6000); return; }
    setNewCatName("");
    loadConfig();
  }

  function deleteCatCfg(id: string, name: string) {
    const inUse = adminProducts.filter(p=>p.category===name).length;
    askConfirm(inUse
      ? `"${name}" tiene ${inUse} producto${inUse>1?"s":""}. Se ocultarán del menú hasta reasignarlos. ¿Eliminar igual?`
      : `¿Eliminar la categoría "${name}"?`, async () => {
      await getDB().from("categories").delete().eq("id",id);
      loadConfig();
    });
  }

  // Sube/baja un elemento intercambiando su orden con el vecino
  async function swapSort(tbl: "tables"|"categories", list: {id:string;sort:number}[], idx: number, dir: -1|1) {
    const a = list[idx], b = list[idx+dir];
    if (!a || !b) return;
    let sortA = b.sort, sortB = a.sort;
    if (sortA === sortB) sortA = sortB + dir; // desempate si comparten sort
    await Promise.all([
      getDB().from(tbl).update({sort:sortA}).eq("id",a.id),
      getDB().from(tbl).update({sort:sortB}).eq("id",b.id),
    ]);
    loadConfig();
  }

  // ── Fase 5: cierre de caja (arqueo) ─────────────────────────────
  async function openClosure() {
    setClosureModal(true);
    setCashCount({}); setCountMode(false);
    const { data } = await getDB().from("cash_closures").select("*").eq("closure_date", localDateStr()).maybeSingle();
    if (data) {
      setClosureSaved(data);
      setClosureCash(String(data.counted_cash));
      setClosureNotes(data.notes||"");
    } else {
      setClosureSaved(null); setClosureCash(""); setClosureNotes("");
    }
  }

  async function saveClosure() {
    const counted = parseFloat(closureCash);
    if (isNaN(counted) || counted<0) return;
    const expected = cPayBreakdown.efectivo;
    const { error } = await getDB().from("cash_closures").upsert({
      closure_date: localDateStr(),
      expected_cash: expected,
      counted_cash: counted,
      difference: Math.round((counted-expected)*100)/100,
      expected_card: cPayBreakdown.tarjeta,
      expected_transfer: cPayBreakdown.transferencia,
      total_orders: cOrders.filter(o=>o.payment_status==="paid").length,
      notes: closureNotes.trim()||null,
      closed_by: profile?.id,
      closer_name: profile?.name,
    }, { onConflict: "closure_date" });
    if (error) {
      setClosureMsg(/relation|exist/.test(error.message||"") ? "Error: falta correr fase5-config.sql en Supabase" : `Error: ${error.message}`);
    } else {
      setClosureModal(false);
      setClosureMsg(`Cierre guardado — diferencia ${$(Math.round((counted-expected)*100)/100)}`);
    }
    setTimeout(()=>setClosureMsg(""), 6000);
  }

  // Anular un pedido ya cobrado (ej. pruebas cobradas por error) — deja
  // de contar en caja y reportes: esos excluyen los pedidos cancelados.
  function annulOrder(id: string) {
    askConfirm("¿Anular este pedido? Dejará de contar en la caja y los reportes.", async () => {
      // Si ya tiene cobros parciales por persona sin cubrir el pedido entero,
      // anularlo dejaría ese dinero ya cobrado fuera de todo reporte (los
      // reportes solo suman pedidos con payment_status "paid"). Hay que
      // terminar de cobrarlo (o eliminarlo definitivamente) antes de anular.
      const { data: order } = await getDB().from("orders").select("payment_status").eq("id",id).single();
      if (order && order.payment_status !== "paid") {
        const { count } = await getDB().from("payments").select("id",{count:"exact",head:true}).eq("order_id",id);
        if ((count||0) > 0) {
          setHistMsg("Error: este pedido tiene cobros parciales por persona sin terminar de cubrir. Completa el cobro o elimínalo definitivamente antes de anularlo — anularlo ahora dejaría ese dinero fuera de los reportes.");
          return;
        }
      }
      const { error } = await getDB().from("orders").update({status:"cancelado"}).eq("id",id);
      if (error) { setHistMsg(`Error: ${error.message}`); return; }
      toast("Pedido anulado — ya no cuenta en caja ni reportes");
      loadHistory();
    });
  }

  // ── Fase 4: historial de pedidos con hora de cobro ──────────────
  // Trae TODOS los estados (no solo pagado/cancelado) para poder ver y
  // limpiar también pedidos de prueba que quedaron abiertos.
  async function loadHistory() {
    const { start, end } = adminRange();
    const { data: orders } = await getDB().from("orders").select("*, order_items(*)").gte("created_at",start).lt("created_at",end).order("created_at",{ascending:false});
    setHistOrders(orders||[]);
    setHistSelected(new Set());
    const ids = (orders||[]).filter((o:Order)=>o.payment_status==="paid").map((o:Order)=>o.id);
    const map: Record<string,Payment[]> = {};
    if (ids.length) {
      const { data: pays } = await getDB().from("payments").select("order_id,method,amount,created_at,charger_name").in("order_id",ids);
      (pays||[]).forEach((p:Payment) => { (map[p.order_id] = map[p.order_id]||[]).push(p); });
    }
    setHistPayments(map);
  }

  // Borrado permanente (ej. pruebas del sistema) — a diferencia de "Anular",
  // no queda ni rastro en el historial. Pasa por el servidor porque no hay
  // política RLS de delete en orders/order_items/payments.
  function deleteOrdersForever(ids: string[]) {
    if (!ids.length) return;
    askConfirm(`¿Eliminar PERMANENTEMENTE ${ids.length} pedido${ids.length>1?"s":""}? No se puede deshacer y no queda ningún registro.`, async () => {
      setHistMsg("Eliminando…");
      try {
        const res = await adminFetch("/api/admin/orders", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids }),
        });
        const json = await res.json().catch(()=>({error:"Respuesta inválida del servidor"}));
        if (!res.ok) { setHistMsg(`Error: ${json.error||res.statusText}`); return; }
        setHistOrders(prev=>prev.filter(o=>!ids.includes(o.id)));
        setHistSelected(prev=>{ const n=new Set(prev); ids.forEach(id=>n.delete(id)); return n; });
        setHistMsg(`${json.deleted} pedido${json.deleted>1?"s":""} eliminado${json.deleted>1?"s":""}.${json.restoredInventory?" Inventario restaurado.":""}`);
      } catch(_) {
        setHistMsg("Error: sin conexión con el servidor.");
      }
    });
  }

  function toggleHistSelected(id: string) {
    setHistSelected(prev => { const n=new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }

  async function loadAdminProducts() {
    const { data } = await getDB().from("products").select("*").order("category").order("name");
    setAdminProducts(data||[]);
  }

  async function addProduct() {
    if (!newProd.name||!newProd.price) return;
    await getDB().from("products").insert({name:newProd.name,category:newProd.category,price:parseFloat(newProd.price),is_active:true,description:newProd.description||null});
    setNewProd({name:"",category:catList[0]||CAT_ORDER[0],price:"",description:""});
    loadAdminProducts();
  }

  async function saveEditProd() {
    if (!editProd||!editProd.name||!editProd.price) return;
    await getDB().from("products").update({name:editProd.name,category:editProd.category,price:parseFloat(editProd.price),description:editProd.description||null}).eq("id",editProd.id);
    setEditProd(null);
    loadAdminProducts();
  }

  async function toggleProduct(id: string, is_active: boolean) {
    setAdminProducts((prev:Product[])=>prev.map((p:Product)=>p.id===id?{...p,is_active:!is_active}:p));
    await getDB().from("products").update({is_active:!is_active}).eq("id",id);
  }

  function deleteProduct(id: string) {
    askConfirm("¿Eliminar este producto?", async () => {
      setAdminProducts((prev:Product[])=>prev.filter((p:Product)=>p.id!==id));
      await getDB().from("products").delete().eq("id",id);
    });
  }

  function changeQty(id: string, delta: number) {
    pendingOrderRef.current = null; // el pedido cambió, un reintento viejo no debe reusarse
    setCart(prev => {
      const p = products.find(x=>x.id===id)!;
      const cur = prev[id]||{...p,qty:0,notes:[],customNote:""};
      const qty = Math.max(0, cur.qty+delta);
      if (!qty) { const n={...prev}; delete n[id]; return n; }
      return {...prev,[id]:{...cur,qty}};
    });
  }

  // El cliente se retractó de un ítem completo — quitarlo sin pasar por el "-"
  // Se puede deshacer desde el aviso (por si se tocó la papelera sin querer).
  function removeCartItem(id: string) {
    pendingOrderRef.current = null;
    const removed = cart[id];
    setCart(prev => { const n={...prev}; delete n[id]; return n; });
    if (removed) toast(`Quitaste ${removed.qty>1?`${removed.qty}× `:""}${removed.name}`, "info", {
      label: "Deshacer",
      onClick: () => { pendingOrderRef.current = null; setCart(prev => ({...prev, [id]: removed})); },
    });
  }

  // "Otra ronda igual": copia al carrito lo que ya pidió esa persona en la mesa.
  function repeatOrder(o: Order) {
    const before = cart;
    const items = (o.order_items||[]).filter(i=>products.some(p=>p.id===i.product_id));
    if (!items.length) { toast("Esos productos ya no están en el menú", "error"); return; }
    pendingOrderRef.current = null;
    setCart(prev => {
      const next = {...prev};
      for (const i of items) {
        const p = products.find(x=>x.id===i.product_id)!;
        const cur = next[p.id] || {...p, qty:0, notes:[], customNote:""};
        next[p.id] = {...cur, qty: cur.qty + i.quantity, customNote: cur.customNote || i.notes || ""};
      }
      return next;
    });
    if (o.customer_name) { setCustomerName(o.customer_name); setCustomerNameEdited(true); }
    setShowMesaPreview(false);
    haptic(15);
    const count = items.reduce((s,i)=>s+i.quantity,0);
    toast(`Ronda de ${o.customer_name||`#${o.order_number}`} agregada (${count} producto${count===1?"":"s"})`, "success", {
      label: "Deshacer",
      onClick: () => { pendingOrderRef.current = null; setCart(before); },
    });
  }

  function toggleNote(id: string, note: string) {
    setCart(prev => {
      const cur = prev[id]; if (!cur) return prev;
      const notes = cur.notes.includes(note) ? cur.notes.filter(n=>n!==note) : [...cur.notes, note];
      return {...prev,[id]:{...cur,notes}};
    });
  }

  function setCustomNote(id: string, customNote: string) {
    setCart(prev => { const cur=prev[id]; if(!cur) return prev; return {...prev,[id]:{...cur,customNote}}; });
  }

  async function ensurePreparationSchema(): Promise<boolean> {
    const { error } = await getDB().from("order_items").select("station,item_status").limit(1);
    if (!error) return true;
    toast("Se requiere la migración Fase 11 (Barra y Cocina) antes de enviar pedidos.", "error");
    return false;
  }

  // Envía un pedido (cabecera + líneas). Se usa tanto al tocar "Enviar" como
  // al vaciar la cola de pedidos guardados sin internet. Con la misma
  // client_ref (Fase 8) un reintento nunca duplica el pedido.
  type SubmitResult = { ok: true; order: Order } | { ok: false; network: boolean; msg: string };
  async function submitOrder(q: QueuedOrder): Promise<SubmitResult> {
    const isNetwork = (m?: string) => /failed to fetch|networkerror|load failed|network|fetch|timeout/i.test(m||"");
    try {
      const base = {table_label:q.mesa,status:"enviado",total:q.total,table_note:q.tableNote||null};
      let { data: order, error }: { data: Order|null; error: {message?:string;code?:string}|null } = await getDB().from("orders")
        .insert({...base,customer_name:q.customerName||null,created_by:q.createdBy,creator_name:q.creatorName,client_ref:q.clientRef})
        .select("*, order_items(*)").single();
      // El intento anterior sí llegó a crear el pedido (se perdió la respuesta,
      // no la escritura) — usa ese pedido en vez de crear uno nuevo.
      if (error?.code === "23505") {
        const { data: existing } = await getDB().from("orders").select("*, order_items(*)").eq("client_ref", q.clientRef).maybeSingle();
        if (existing) { order = existing; error = null; }
      }
      // Si client_ref aún no existe (fase8 sin correr), reintenta sin ella
      if (error && /client_ref/.test(error.message||"")) {
        ({ data: order, error } = await getDB().from("orders")
          .insert({...base,customer_name:q.customerName||null,created_by:q.createdBy,creator_name:q.creatorName})
          .select("*, order_items(*)").single());
      }
      // Si created_by/creator_name aún no existen (fase7 sin correr), reintenta sin ellas
      if (error && /created_by|creator_name/.test(error.message||"")) {
        ({ data: order, error } = await getDB().from("orders")
          .insert({...base,customer_name:q.customerName||null})
          .select("*, order_items(*)").single());
      }
      // Si la columna customer_name tampoco existe (fase2-mesas.sql sin correr), reintenta sin ella
      if (error && /customer_name/.test(error.message||"")) {
        ({ data: order, error } = await getDB().from("orders").insert(base).select("*, order_items(*)").single());
      }
      if (error||!order) return { ok:false, network:!navigator.onLine||isNetwork(error?.message), msg:error?.message||"Error al enviar" };
      // Si el pedido ya traía items (recuperado de un intento anterior), no los dupliques
      if (!order.order_items?.length) {
        const { error: itemsError } = await getDB().from("order_items").insert(q.items.map(i=>({...i, order_id:order!.id, item_status:"enviado"})));
        if (itemsError) return { ok:false, network:!navigator.onLine||isNetwork(itemsError.message), msg:"Pedido creado pero hubo un error con los items. Avisa al admin." };
      }
      return { ok:true, order };
    } catch(e) {
      // Puede haber llegado al servidor igual — la client_ref evita el duplicado al reintentar.
      return { ok:false, network:true, msg:(e as Error)?.message||"Sin conexión" };
    }
  }

  async function sendToKitchen() {
    const items = Object.values(cart) as CartItem[];
    if (!items.length || !customerName.trim()) return;
    // Se mantiene la misma clave mientras haya un intento pendiente para
    // esta composición del pedido — si se edita el carrito, se descarta.
    if (!pendingOrderRef.current) pendingOrderRef.current = uuid();
    const q: QueuedOrder = {
      clientRef: pendingOrderRef.current, mesa, tableNote, customerName: customerName.trim(),
      total: items.reduce((s,i)=>s+i.price*i.qty,0),
      createdBy: profile?.id||null, creatorName: profile?.name||null, queuedAt: new Date().toISOString(),
      items: items.map(i=>({ product_id:i.id, product_name:i.name, quantity:i.qty, unit_price:i.price,
        station:stationForCategory(i.category), notes:[...i.notes, i.customNote].filter(Boolean).join(", ")||null })),
    };
    const done = () => {
      // El nombre NO se limpia — sigue siendo la misma mesa/cliente, así que
      // si el mesero manda otra ronda enseguida ya lo tiene puesto. Se
      // actualiza solo cuando realmente cambia de mesa (ver useEffect de mesa).
      pendingOrderRef.current = null;
      setCart({}); setModal(false); setTableNote("");
      setWaiterView("map");
    };
    // Sin internet: el pedido queda guardado en el teléfono y se envía solo.
    if (!navigator.onLine) {
      enqueueOrder(q); done();
      haptic([30,40,30]);
      toast(`Sin internet: el pedido de ${q.mesa} quedó guardado y se enviará solo al volver la conexión`, "info");
      return;
    }
    setSending(true);
    if (!await ensurePreparationSchema()) { setSending(false); return; }
    const r = await submitOrder(q);
    setSending(false);
    if (r.ok) {
      done();
      haptic(20);
      toast(`Pedido ${r.order.order_number?`#${r.order.order_number} `:""}enviado — ${q.mesa}${q.customerName?` · ${q.customerName}`:""}`);
      if (tema) temaBurst(tema);
      loadWaiterOrders();
    } else if (r.network) {
      enqueueOrder(q); done();
      toast(`Se cortó la conexión: el pedido de ${q.mesa} quedó guardado y se enviará solo`, "info");
    } else {
      pendingOrderRef.current = null;
      toast(r.msg, "error");
    }
  }

  // ── Cola de pedidos sin internet ───────────────────────────────
  const [outbox, setOutbox] = useState<QueuedOrder[]>([]);
  const flushingRef = useRef(false);
  function saveOutbox(list: QueuedOrder[]) {
    try { localStorage.setItem(OUTBOX_KEY, JSON.stringify(list)); } catch { /* sin storage */ }
    setOutbox(list);
  }
  function readOutbox(): QueuedOrder[] {
    try { return JSON.parse(localStorage.getItem(OUTBOX_KEY)||"[]"); } catch { return []; }
  }
  function enqueueOrder(q: QueuedOrder) {
    saveOutbox([...readOutbox().filter(x=>x.clientRef!==q.clientRef), q]);
  }
  function discardQueued(ref: string) {
    askConfirm("¿Descartar este pedido guardado? No se enviará a cocina.", () => saveOutbox(readOutbox().filter(x=>x.clientRef!==ref)));
  }
  const flushOutbox = useCallback(async () => {
    if (flushingRef.current || !navigator.onLine) return;
    let list = readOutbox();
    if (!list.length) return;
    flushingRef.current = true;
    let sent = 0;
    for (const q of [...list]) {
      const r = await submitOrder(q);
      if (r.ok) { sent++; list = list.filter(x=>x.clientRef!==q.clientRef); saveOutbox(list); continue; }
      if (r.network) break; // sigue sin conexión: se reintenta más tarde
      list = list.map(x=>x.clientRef===q.clientRef?{...x,lastError:r.msg}:x); saveOutbox(list);
      toast(`No se pudo enviar el pedido de ${q.mesa}: ${r.msg}`, "error");
    }
    flushingRef.current = false;
    if (sent) {
      haptic(20);
      toast(sent===1?"Se envió el pedido que estaba guardado":`Se enviaron ${sent} pedidos que estaban guardados`);
      loadWaiterOrders();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadWaiterOrders]);
  // Al entrar, al volver la conexión y cada 20 s mientras haya pendientes.
  useEffect(() => {
    if (!profile) return;
    setOutbox(readOutbox());
    flushOutbox();
    const onOnline = () => flushOutbox();
    window.addEventListener("online", onOnline);
    const id = setInterval(() => { if (readOutbox().length) flushOutbox(); }, 20000);
    return () => { window.removeEventListener("online", onOnline); clearInterval(id); };
  }, [profile, flushOutbox]);

  function cancelOrder(id: string) {
    askConfirm("¿Cancelar este pedido?", async () => {
      setKOrders((prev:Order[])=>prev.filter((o:Order)=>o.id!==id));
      await getDB().from("orders").update({status:"cancelado"}).eq("id",id);
    });
  }

  // Marcar un producto suelto como listo (o desmarcarlo). Cuando todas las
  // líneas de la estación están listas, el pedido sale del tablero.
  const [itemBusy, setItemBusy] = useState<string|null>(null);
  async function toggleItemReady(order: Order, item: OrderItem) {
    const station = item.station;
    const next: OrderItem["item_status"] = item.item_status==="listo" ? "preparando" : "listo";
    setItemBusy(item.id);
    haptic(10);
    const { error } = await getDB().from("order_items").update({item_status:next}).eq("id",item.id);
    setItemBusy(null);
    if (error) { toast(`No se pudo marcar ${item.product_name}: ${error.message}`, "error"); return; }
    const updated = (order.order_items||[]).map(i=>i.id===item.id?{...i,item_status:next}:i);
    const allDone = updated.filter(i=>i.station===station).every(i=>i.item_status==="listo");
    if (allDone) {
      const card = kitchenListRef.current?.querySelector(`[data-flip-id="${order.id}"]`) ?? null;
      if (tema) temaBurst(tema, card);
      await exitCard(card);
      toast(`${order.table_label}${order.customer_name?` · ${order.customer_name}`:""}: ${station==="bar"?"barra":"cocina"} lista`);
    }
    flipKitchen();
    setKOrders(prev=>prev.map(o=>o.id!==order.id ? o : {...o,order_items:updated})
      .filter(o=>(o.order_items||[]).some(i=>i.station===station && i.item_status!=="listo")));
  }

  async function stationOrderUpdate(orderId: string, station: Station, status: OrderItem["item_status"]) {
    setUpdating(orderId);
    haptic(12);
    // Una estación trabaja por pedido: el estado se aplica a todas sus líneas.
    // El trigger de Fase 11 sigue calculando el estado agregado de la cabecera.
    const { error } = await getDB().from("order_items").update({item_status:status}).eq("order_id",orderId).eq("station",station);
    if (error) {
      toast(`Error al actualizar pedido: ${error.message}. Se requiere la migración Fase 11.`, "error");
      setUpdating(null);
      return;
    }
    // Un pedido terminado sale de la lista con animación y el resto se reacomoda.
    if (status==="listo") {
      const card = kitchenListRef.current?.querySelector(`[data-flip-id="${orderId}"]`) ?? null;
      if (tema) temaBurst(tema, card);
      await exitCard(card);
      toast("Pedido listo para entregar");
    }
    flipKitchen();
    setKOrders(prev=>prev.map(o=>o.id!==orderId ? o : ({...o,order_items:(o.order_items||[])
      .map(i=>i.station===station?{...i,item_status:status}:i)}))
      .filter(o=>(o.order_items||[]).some(i=>i.station===station && i.item_status!=="listo")));
    setUpdating(null);
  }

  // Fase 17/19: cambiar un producto por otro (ej. no había ingredientes o el
  // cliente cambió de idea) mientras el pedido esté "enviado" o "preparando"
  // y ese producto no esté listo. Si ya se estaba preparando, se recuerda
  // registrar la pérdida en "Dar de baja" (el inventario no se toca solo).
  const canSwap = (o: Order, i: OrderItem) =>
    (o.status==="enviado" || o.status==="preparando") && o.payment_status!=="paid" && i.item_status!=="listo";
  async function submitSwap() {
    if (!swapTarget || !swapProductId) return;
    setSwapSaving(true); setSwapError("");
    const { data, error } = await getDB().rpc("swap_order_item", {
      p_order_id: swapTarget.order.id,
      p_order_item_id: swapTarget.item.id,
      p_new_product_id: swapProductId,
    });
    setSwapSaving(false);
    if (error) { setSwapError(error.message); return; }
    if (data && data.ok === false) { setSwapError(data.error || "No se pudo cambiar el producto"); return; }
    const { order: swappedOrder, item: swappedItem } = swapTarget;
    const newName = products.find(p=>p.id===swapProductId)?.name || "el nuevo producto";
    const wasPreparing = data?.in_preparation ?? swappedItem.item_status==="preparando";
    const canRegisterWaste = !!profile && (profile.roles.includes("kitchen") || profile.roles.includes("admin"));
    if (wasPreparing) {
      toast(`${swappedItem.product_name} cambiado por ${newName}. Si el original se desperdició, regístralo en "Dar de baja".`, "info",
        canRegisterWaste && swappedItem.product_id ? { label:"Dar de baja", onClick:()=>{
          setWasteOrderCtx(swappedOrder);
          setNewWaste({product_id:swappedItem.product_id,quantity:String(swappedItem.quantity),reason:WASTE_REASONS[0],notes:"Cambiado por otro producto"});
          setWasteModal(true);
        } } : undefined);
    } else {
      toast(`${swappedItem.product_name} cambiado por ${newName}`);
    }
    setSwapTarget(null); setSwapProductId("");
    loadWaiterOrders();
    loadKitchen("kitchen");
    loadKitchen("bar");
  }

  async function loadInventory() {
    const [{ data: ingr }, { data: rec }] = await Promise.all([
      getDB().from("ingredients").select("*").order("name"),
      getDB().from("recipes").select("*"),
    ]);
    setIngredients(ingr||[]);
    setRecipes(rec||[]);
  }

  async function addIngredient() {
    if (!newIngr.name||!newIngr.stock_current) return;
    await getDB().from("ingredients").insert({name:newIngr.name,unit:newIngr.unit,stock_current:parseFloat(newIngr.stock_current),stock_min:parseFloat(newIngr.stock_min)||5});
    setNewIngr({name:"",unit:"unidades",stock_current:"",stock_min:""});
    loadInventory();
  }

  async function saveEditIngr() {
    if (!editIngr||!editIngr.name||!editIngr.stock_min) return;
    await getDB().from("ingredients").update({name:editIngr.name,unit:editIngr.unit,stock_min:parseFloat(editIngr.stock_min)}).eq("id",editIngr.id);
    setEditIngr(null);
    loadInventory();
  }

  async function doRestock() {
    if (!restockId||!restockAmt) return;
    const ingr = ingredients.find(i=>i.id===restockId);
    if (!ingr) return;
    await getDB().from("ingredients").update({stock_current:ingr.stock_current+parseFloat(restockAmt)}).eq("id",restockId);
    setRestockId(null); setRestockAmt("");
    loadInventory();
  }

  function deleteIngredient(id: string) {
    askConfirm("¿Eliminar este ingrediente?", async () => {
      await getDB().from("ingredients").delete().eq("id",id);
      loadInventory();
    });
  }

  async function addRecipeLine() {
    if (!recipeProductId||!newRecipeLine.ingredient_id||!newRecipeLine.quantity) return;
    await getDB().from("recipes").upsert({product_id:recipeProductId,ingredient_id:newRecipeLine.ingredient_id,quantity:parseFloat(newRecipeLine.quantity)},{onConflict:"product_id,ingredient_id"});
    setNewRecipeLine({ingredient_id:"",quantity:""});
    loadInventory();
  }

  async function deleteRecipeLine(id: string) {
    await getDB().from("recipes").delete().eq("id",id);
    loadInventory();
  }

  async function deductInventory(order: Order) {
    const items = order.order_items||[];
    if (!items.length) return;
    const productIds = [...new Set(items.map(i=>i.product_id).filter(Boolean))];
    if (!productIds.length) return;
    const { data: recipeLines } = await getDB().from("recipes").select("*").in("product_id",productIds);
    if (!recipeLines?.length) return;
    const usage: Record<string,number> = {};
    for (const item of items) {
      const lines = (recipeLines as Recipe[]).filter(r=>r.product_id===item.product_id);
      for (const line of lines) {
        usage[line.ingredient_id] = (usage[line.ingredient_id]||0) + line.quantity * item.quantity;
      }
    }
    const { data: currentIngr } = await getDB().from("ingredients").select("id,stock_current").in("id",Object.keys(usage));
    for (const ingr of (currentIngr||[])) {
      const newStock = Math.max(0, ingr.stock_current - (usage[ingr.id]||0));
      await getDB().from("ingredients").update({stock_current:newStock}).eq("id",ingr.id);
    }
  }

  // Cobro atómico vía RPC Fase 12: bloquea la fila, valida payment_status,
  // registra pagos y descuenta inventario sin alterar el estado de preparación.
  async function payOrder(orderId: string, parts: {method:string; amount:number}[]) {
    if (!paymentSchemaReady) {
      setPayError("Se requiere la migración Fase 12 (Pago independiente). Vista previa segura: no se puede cobrar hasta aplicar Fase 12.");
      return;
    }
    setPaying(orderId);
    let err = "";
    const { data, error } = await getDB().rpc("pay_order", { p_order_id: orderId, p_parts: parts });
    if (error) {
      err = error.code === "PGRST202" || /pay_order/.test(error.message||"")
        ? "Se requiere la migración Fase 12 (Pago independiente). No se realizó ningún cobro."
        : error.message;
    } else if (data && data.ok === false) {
      err = data.error || "No se pudo registrar el cobro";
    }
    if (err) {
      setPayError(err);
      toast(err, "error");
      setTimeout(()=>setPayError(""), 6000);
      loadCashier();
    } else {
      haptic(20);
      const methodName: Record<string,string> = { efectivo:"efectivo", tarjeta:"tarjeta", transferencia:"transferencia" };
      toast(`Cobrado ${$(parts.reduce((s,p)=>s+p.amount,0))} · ${parts.map(p=>methodName[p.method]||p.method).join(" + ")}`);
      if (tema) temaBurst(tema);
      setCOrders((prev:Order[])=>prev.map(o=>o.id===orderId?{...o,payment_status:"paid"}:o));
      setCPayBreakdown((prev:{efectivo:number;tarjeta:number;transferencia:number})=>{
        const next = {...prev};
        parts.forEach(p=>{ next[p.method as keyof typeof next] = (next[p.method as keyof typeof next]||0) + p.amount; });
        return next;
      });
    }
    setPaying(null);
  }

  const cobrar = (id: string, method: string, amount: number) => payOrder(id, [{method, amount}]);

  function cobrarSplit(order: Order, parts: {method:string; amount:number}[]) {
    setSplitModal(null);
    payOrder(order.id, parts);
  }

  async function openReceipt(order: Order) {
    setReceipt({ order, pays: [] });
    const { data } = await getDB().from("payments").select("order_id,method,amount,created_at,charger_name").eq("order_id", order.id);
    setReceipt(r => r && r.order.id===order.id ? { order, pays: (data||[]) as Payment[] } : r);
  }

  function receiptData(order: Order, pays: Payment[]): ReceiptData {
    return {
      orderNumber: order.order_number, table: order.table_label, customer: order.customer_name,
      date: new Date(order.created_at), total: order.total, paid: order.payment_status==="paid",
      lines: (order.order_items||[]).map(i=>({ qty:i.quantity, name:i.product_name, amount:i.quantity*i.unit_price })),
      payments: pays.map(p=>({ method:p.method, amount:p.amount })),
      tema: tema ? { greeting: tema.banner, icon: tema.decor.icon, accent: tema.colors.accent } : null,
    };
  }

  // Comprobante como imagen o PDF: abre el menú de compartir (WhatsApp) o lo descarga.
  const [receiptBusy, setReceiptBusy] = useState<""|"png"|"pdf">("");
  async function sendReceipt(kind: "png"|"pdf") {
    if (!receipt) return;
    setReceiptBusy(kind);
    try {
      const data = receiptData(receipt.order, receipt.pays);
      const file = kind==="png" ? await receiptPng(data) : await receiptPdf(data);
      const r = await shareOrDownload(file, `Comprobante pedido #${receipt.order.order_number}`);
      if (r==="downloaded") toast(`Se descargó ${file.name} — adjúntalo en WhatsApp`, "info");
    } catch (e) {
      toast(`No se pudo generar el comprobante: ${(e as Error).message}`, "error");
    }
    setReceiptBusy("");
  }

  // Cobra todos los pedidos abiertos de una mesa, uno por uno
  async function payWholeMesa(orders: Order[], method: string) {
    setPayModalMesa(null);
    for (const o of orders) {
      await payOrder(o.id, [{method, amount:o.total}]);
    }
    setCashierMesa(null);
  }

  // Pago por consumo/persona: cada línea de la orden se puede cobrar en
  // partes independientes (una persona paga sus productos, otra los suyos).
  // Server-side: unit_price, cantidades pendientes y el cierre de la orden
  // se calculan/validan en la RPC record_item_payment — no hay fallback
  // cliente porque tiene que ser atómico (evita cobrar de más entre cajas).
  async function openItemPayModal(order: Order) {
    setItemPayModal(order);
    setItemPayAlloc({});
    setItemPayPerson("");
    setItemPayMethod("efectivo");
    setItemPayError("");
    const items = order.order_items||[];
    const { data: allocs } = await getDB().from("payment_item_allocations").select("order_item_id,quantity").eq("order_id", order.id);
    const paidMap: Record<string,number> = {};
    (allocs||[]).forEach((a:{order_item_id:string;quantity:number})=>{ paidMap[a.order_item_id]=(paidMap[a.order_item_id]||0)+a.quantity; });
    const pending: Record<string,{product_name:string;quantity:number;paid:number;pending:number}> = {};
    items.forEach(i=>{
      const paid = paidMap[i.id]||0;
      pending[i.id] = { product_name: i.product_name, quantity: i.quantity, paid, pending: Math.max(0, i.quantity-paid) };
    });
    setItemPayPending(pending);
  }

  async function submitItemPayment() {
    if (!itemPayModal) return;
    const allocations = Object.entries(itemPayAlloc)
      .map(([order_item_id, qty])=>({order_item_id, quantity: parseFloat(qty)||0}))
      .filter(a=>a.quantity>0);
    if (!allocations.length) { setItemPayError("Selecciona al menos un producto"); return; }
    for (const a of allocations) {
      const p = itemPayPending[a.order_item_id];
      if (!p || a.quantity > p.pending + 0.0001) {
        setItemPayError(`${p?.product_name||"Producto"}: cantidad mayor a lo pendiente`);
        return;
      }
    }
    setItemPaySaving(true);
    setItemPayError("");
    const { data, error } = await getDB().rpc("record_item_payment", {
      p_order_id: itemPayModal.id,
      p_method: itemPayMethod,
      p_allocations: allocations,
      p_person_name: itemPayPerson.trim() || null,
    });
    setItemPaySaving(false);
    if (error) { setItemPayError(error.message); return; }
    if (data && data.ok === false) { setItemPayError(data.error || "No se pudo registrar el pago"); return; }

    const nextPending: typeof itemPayPending = {};
    (data.pending_items||[]).forEach((p:{order_item_id:string;product_name:string;quantity:number;paid:number;pending:number})=>{
      nextPending[p.order_item_id] = { product_name: p.product_name, quantity: p.quantity, paid: p.paid, pending: p.pending };
    });
    setItemPayPending(nextPending);
    setItemPayAlloc({});
    setItemPayPerson("");

    setCPayBreakdown((prev:{efectivo:number;tarjeta:number;transferencia:number})=>{
      const next = {...prev};
      next[itemPayMethod] = (next[itemPayMethod]||0) + (data.amount||0);
      return next;
    });

    setPartiallyPaidOrders(prev => new Set(prev).add(itemPayModal.id));

    if (data.order_paid) {
      const orderId = itemPayModal.id;
      setCOrders((prev:Order[])=>prev.map(o=>o.id===orderId?{...o,payment_status:"paid"}:o));
      setItemPayModal(null);
    }
  }

  // Tocar una mesa en el mapa abre el popup de cobro (igual que "Confirmar
  // pedido" del mesero) en vez de expandir la lista abajo en la página.
  // También detecta qué pedidos ya tienen cobros parciales por persona,
  // para no ofrecer ahí los botones de cobro total (evitaría duplicar el
  // cobro — ver fase 12 en pay_order, que ahora lo rechazaría igual, pero
  // mejor no mostrar la opción).
  async function openMesaModal(m: string) {
    const orders = mesaOrdersOf(cOrders, m);
    if (!orders.length) return;
    setCashierMesa(m);
    setPayModalMesa(m);
    const { data: allocs } = await getDB().from("payment_item_allocations").select("order_id").in("order_id", orders.map(o=>o.id));
    setPartiallyPaidOrders(new Set((allocs||[]).map((a:{order_id:string})=>a.order_id)));
  }

  // Si se cobran/mueven todos los pedidos de la mesa abierta, el popup se
  // cierra solo — no tiene sentido dejarlo abierto mostrando "sin pedidos".
  useEffect(() => {
    if (payModalMesa && !mesaOrdersOf(cOrders, payModalMesa).length) {
      setPayModalMesa(null);
      setCashierMesa(null);
    }
  }, [cOrders, payModalMesa]);

  // Mueve un pedido a otra mesa (RPC move_order; fallback directo si el SQL de fase 2 no se corrió)
  async function doMoveOrder(order: Order, target: string) {
    setMoveOrder(null);
    let err = "";
    const { data, error } = await getDB().rpc("move_order", { p_order_id: order.id, p_table: target });
    if (error) {
      if (error.code === "PGRST202" || /move_order/.test(error.message||"")) {
        const { error: e2 } = await getDB().from("orders").update({table_label:target}).eq("id",order.id);
        if (e2) err = e2.message;
      } else err = error.message;
    } else if (data && data.ok === false) {
      err = data.error || "No se pudo mover el pedido";
    }
    if (err) {
      setPayError(`No se pudo mover el pedido: ${err}`);
      toast(`No se pudo mover el pedido: ${err}`, "error");
      setTimeout(()=>setPayError(""), 6000);
    } else {
      toast(`Pedido #${order.order_number} movido a ${target}`);
      const upd = (list:Order[]) => list.map(o=>o.id===order.id?{...o,table_label:target}:o);
      setCOrders(upd); setWOrders(upd); setKOrders(upd);
    }
  }

  async function releaseTable(tableLabel: string) {
    if (!tableReleaseSchemaReady) {
      toast("Para liberar mesas falta aplicar Fase 13 en Supabase.", "error");
      return;
    }
    const releasedAt = new Date().toISOString();
    // Fase 18: RPC release_table deja liberar a mesero, caja y admin. Sin
    // ella, el update directo solo lo permite RLS a caja/admin — y un update
    // bloqueado por RLS no da error, solo no cambia filas. Por eso se pide
    // la fila de vuelta y se avisa si no se liberó nada.
    const { data: rpcData, error: rpcError } = await getDB().rpc("release_table", { p_table: tableLabel });
    let released = 0;
    if (!rpcError) {
      if (rpcData && rpcData.ok === false) { toast(rpcData.error || `No se pudo liberar ${tableLabel}`, "error"); return; }
      released = rpcData?.released ?? 1;
    } else if (rpcError.code === "PGRST202" || /release_table/.test(rpcError.message||"")) {
      const { data, error } = await getDB().from("orders").update({table_released_at:releasedAt})
        .eq("table_label",tableLabel).is("table_released_at",null).eq("payment_status","paid").eq("status","listo").select("id");
      if (error) { toast(`No se pudo liberar ${tableLabel}: ${error.message}`, "error"); return; }
      released = (data||[]).length;
    } else {
      toast(`No se pudo liberar ${tableLabel}: ${rpcError.message}`, "error");
      return;
    }
    if (!released) {
      toast(`${tableLabel} no se liberó: tu usuario no tiene permiso. Pídeselo a caja.`, "error");
      return;
    }
    const markReleased = (list:Order[]) => list.map(o=>o.table_label===tableLabel && o.payment_status==="paid" && o.status==="listo"
      ? {...o,table_released_at:releasedAt} : o);
    setCOrders(markReleased);
    setWOrders(markReleased);
    setKOrders(markReleased);
    setPayModalMesa(null);
    setCashierMesa(null);
    toast(`${tableLabel} quedó libre para un nuevo cliente`);
  }

  // Mapa de mesas (compartido entre mesero y caja) — declarada antes del
  // guard de hidratación de abajo porque algunos useEffect (registrados
  // Mesas físicas quedan ocupadas hasta liberación explícita. Para llevar/Delivery
  // no consumen una mesa y desaparecen al estar pagados y listos.
  const mesaOrdersOf = (orders: Order[], m: string) => {
    const isNonTableService = /llevar|delivery|domicilio/i.test(m);
    return orders.filter(o=>o.table_label===m && o.status!=="cancelado" && !o.table_released_at
      && !(isNonTableService && o.payment_status==="paid" && o.status==="listo"));
  };

  if (!ok) return null;

  const cartItems = Object.values(cart);
  const cartTotal = cartItems.reduce((s,i)=>s+i.price*i.qty,0);
  const cartCount = cartItems.reduce((s,i)=>s+i.qty,0);
  const cats = [...new Set(products.map(p=>p.category))].sort((a,b)=>{
    const ai = catList.indexOf(a); const bi = catList.indexOf(b);
    return (ai===-1?99:ai) - (bi===-1?99:bi);
  });
  const visProd = products.filter(p=>{
    if (search.trim()) return p.name.toLowerCase().includes(search.toLowerCase());
    return p.category===cat;
  });
  const screens = profile ? screensForRoles(profile.roles) : [];

  function openAdminSection(k: typeof adminSection) {
    setAdminSection(k);
    if (k==="stats") loadAdminStats();
    else if (k==="times") loadPrepTimes();
    else if (k==="history") loadHistory();
    else if (k==="expenses") loadExpenses();
    else if (k==="products") loadAdminProducts();
    else if (k==="notes") loadNotes();
    else if (k==="inventory") loadInventory();
    else if (k==="waste") loadWaste();
    else if (k==="users") loadUsers();
    else if (k==="config") { loadConfig(); loadAdminProducts(); }
  }

  // ── Shared component styles ─────────────────────────────────────
  const card = { background:CARD, borderRadius:16, boxShadow:`0 1px 0 ${BORDER}, 0 4px 20px rgba(23,18,15,0.06)`, border:`1px solid ${BORDER}` };
  
  const btn = (bg:string, fg:string, dis=false) => ({
    display:"flex" as const, alignItems:"center" as const, justifyContent:"center" as const,
    padding:"0 20px", borderRadius:12, fontWeight:700, fontSize:15, fontFamily:FONT,
    background: dis ? "#E8D8C4" : bg, color: dis ? "#B09080" : fg,
    minHeight:52, border:"none", opacity:1, cursor: dis?"not-allowed":"pointer" as const,
    boxShadow: dis ? "none" : bg===RED ? `0 4px 12px rgba(225,59,45,0.3)` : "none",
  });

  const badge = (s: FulfillmentStatus) => {
    const m: Record<FulfillmentStatus,[string,string]> = {
      enviado: [RED,"#fff"], preparando:[GOLD,DARK], listo:[GREEN,"#fff"], cancelado:["#D0C0B0",MUTED]
    };
    const colors = m[s] || m.listo;
    return { background:colors[0], color:colors[1], padding:"4px 12px", borderRadius:99, fontSize:12, fontWeight:800, letterSpacing:"0.03em", display:"inline-block" as const };
  };

  // Categorías dinámicas + las huérfanas que aún tengan productos
  const catsFor = (prods: Product[]) =>
    [...catList, ...[...new Set(prods.map(p=>p.category))].filter(c=>!catList.includes(c))];

  // Selector de período compartido por Reportes/Pedidos/Gastos/Mermas
  const periodInputSt = { height:44, padding:"0 12px", borderRadius:10, border:`1.5px solid ${BORDER}`, fontSize:13, fontWeight:600, fontFamily:FONT, color:DARK, background:CARD, outline:"none" };
  const renderPeriodPicker = (onApply: ()=>void, extra?: ReactNode) => (
    <div style={{display:"flex",flexWrap:"wrap" as const,gap:8,marginBottom:16,alignItems:"center"}}>
      <div style={{flex:"1 1 100%",maxWidth:420}}>
        <NavPills size="sm" stretch ariaLabel="Período" active={adminMode} onChange={m=>{haptic();setAdminMode(m);}}
          items={[{key:"day",label:"Día"},{key:"week",label:"Semana"},{key:"month",label:"Mes"},{key:"custom",label:"Rango"}]}/>
      </div>
      {(adminMode==="day"||adminMode==="week") && (
        <input type="date" value={adminDate} onChange={e=>setAdminDate(e.target.value)} style={periodInputSt}/>
      )}
      {adminMode==="month" && (
        <input type="month" value={adminMonth} onChange={e=>setAdminMonth(e.target.value)} style={periodInputSt}/>
      )}
      {adminMode==="custom" && (
        <>
          <input type="date" value={customStart} onChange={e=>setCustomStart(e.target.value)} style={periodInputSt}/>
          <span style={{fontSize:13,fontWeight:800,color:MUTED}}>→</span>
          <input type="date" value={customEnd} onChange={e=>setCustomEnd(e.target.value)} style={periodInputSt}/>
        </>
      )}
      <button onClick={()=>{haptic();onApply();}} style={{...btn(DARK,"#fff"),height:44,padding:"0 18px",fontSize:14}}>Aplicar</button>
      {(adminMode==="week"||adminMode==="custom") && (
        <span style={{fontSize:12,fontWeight:800,color:MUTED,background:CREAM2,borderRadius:99,padding:"6px 12px"}}>{periodLabel()}</span>
      )}
      {extra}
    </div>
  );

  const mapLegend = (
    <div style={{display:"flex",gap:"6px 14px",flexWrap:"wrap" as const,marginBottom:12}}>
      {[{c:"#C9B99F",l:"Libre"},{c:GOLD,l:"En preparación"},{c:GREEN,l:"Listo para entregar"},{c:SLATE,l:"Pagada · ocupada"}].map(({c,l})=>(
        <span key={l} style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:700,color:MUTED}}>
          <span style={{width:10,height:10,borderRadius:"50%",background:c}}/>{l}
        </span>
      ))}
    </div>
  );

  const renderMesaMap = (orders: Order[], onPick:(m:string)=>void, selected?: string|null, ctx="w") => (
    <div className="mesa-grid">
      {/* Solo en teléfono: separador antes de las mesas libres (que pasan al final, en fichas bajas) */}
      {(()=>{ const free = mesasList.filter(m=>!mesaOrdersOf(orders,m).length).length;
        return free>0 && free<mesasList.length ? <p className="mesa-sep">Libres · {free}</p> : null; })()}
      {mesasList.map(m=>{
        const mo = mesaOrdersOf(orders, m);
        const libre = mo.length===0;
        const isLlevar = /llevar/i.test(m), isDelivery = /delivery|domicilio/i.test(m);
        const isPhysicalTable = !isLlevar && !isDelivery;
        const allPaid = !libre && mo.every(o=>o.payment_status==="paid");
        const allListo = !libre && mo.every(o=>o.status==="listo");
        const total = mo.reduce((s,o)=>s+o.total,0);
        const isSel = selected===m;
        // Pagada y ya servida = azul pizarra (clientes sentados, nada pendiente);
        // verde queda solo para "listo para entregar", que pide acción.
        const paidSeated = isPhysicalTable && allPaid && allListo;
        const stateColor = libre ? "#C9B99F" : paidSeated ? SLATE : allListo ? GREEN : GOLD;
        const stateText  = libre ? "#6B5647" : paidSeated ? SLATE : allListo ? GREEN : "#7A560E";
        // Etiquetas cortas para que quepan en tarjetas de teléfono; la leyenda
        // del mapa explica cada color ("Pagada · ocupada", "Listo para entregar"…).
        const stateLabel = libre ? "Libre"
          : paidSeated ? "Pagada"
          : allPaid ? "Pagada · prep."
          : allListo ? "Listo"
          : "Preparando";
        const oldest = mo.length ? mo.reduce((a,b)=>new Date(a.created_at)<new Date(b.created_at)?a:b) : null;
        void tick; // el tiempo de espera se refresca cada minuto
        return (
          <button key={m} onClick={()=>{ haptic(); onPick(m); }} className={`mesa-card${libre?" is-free":""}`}
            data-mesa-key={`${ctx}:${m}`} data-mesa-state={libre?"libre":paidSeated?"pagada":allListo?"listo":allPaid?"pagada-prep":"prep"} style={{
            position:"relative" as const, textAlign:"left" as const, fontFamily:FONT, cursor:"pointer",
            background: libre ? "#FBF6ED" : "#fff",
            border:`2px solid ${isSel ? RED : libre ? "#E4D7C3" : stateColor}`,
            borderRadius:18, padding:"16px 14px 13px", minHeight:120, overflow:"hidden",
            boxShadow: isSel ? "0 6px 18px rgba(122,30,58,0.28)" : libre ? "none" : `0 4px 14px ${stateColor}30`,
          }}>
            {/* Franja de estado */}
            <div style={{position:"absolute" as const,top:0,left:0,right:0,height:5,background:libre?"transparent":stateColor}}/>

            <div className="mesa-free-head" style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,marginBottom:8}}>
              {/* Ícono: mesa con sillas, o take-away/delivery */}
              {isLlevar || isDelivery ? (
                <span className="mesa-free-icon" style={{fontSize:26,lineHeight:1}}>{isLlevar?"🥡":"🛵"}</span>
              ) : (
                <svg className="mesa-free-icon" width="30" height="30" viewBox="0 0 40 40" aria-hidden="true" style={{flexShrink:0}}>
                  <circle cx="20" cy="6"  r="4.5" fill={stateColor} opacity="0.4"/>
                  <circle cx="20" cy="34" r="4.5" fill={stateColor} opacity="0.4"/>
                  <circle cx="6"  cy="20" r="4.5" fill={stateColor} opacity="0.4"/>
                  <circle cx="34" cy="20" r="4.5" fill={stateColor} opacity="0.4"/>
                  <circle cx="20" cy="20" r="10.5" fill={stateColor}/>
                </svg>
              )}
              <span style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:800,textTransform:"uppercase" as const,letterSpacing:"0.04em",
                color:stateText,background:libre?"rgba(160,141,117,0.12)":`${stateColor}1C`,borderRadius:99,padding:"4px 9px",whiteSpace:"nowrap" as const,minWidth:0,overflow:"hidden",textOverflow:"ellipsis"}}>
                <span style={{width:7,height:7,borderRadius:"50%",background:stateColor,flexShrink:0,
                  animation:allListo&&!paidSeated?"pulse 1.2s ease infinite":undefined}}/>
                {stateLabel}
              </span>
            </div>

            <p style={{fontSize:17,fontWeight:900,color:libre?"#5E4A40":DARK,letterSpacing:"-0.01em",marginBottom:3}}>{m}</p>

            {libre ? (
              <p className="mesa-free-sub" style={{fontSize:12,fontWeight:700,color:"#6B5647"}}>Disponible</p>
            ) : (
              <>
                <div style={{display:"flex",alignItems:"baseline",gap:8,marginBottom:8,flexWrap:"wrap" as const}}>
                  <span style={{fontSize:20,fontWeight:900,color:DARK,lineHeight:1}}>{$(total)}</span>
                  {!allPaid && oldest && <span style={{fontSize:11,fontWeight:700,color:kitchenTimeColor(Math.floor((Date.now()-new Date(oldest.created_at).getTime())/60000))}}>⏱ {elapsed(oldest.created_at)}</span>}
                </div>
                <div style={{display:"flex",gap:4,flexWrap:"wrap" as const}}>
                  {mo.slice(0,3).map(o=>(
                    <span key={o.id} style={{fontSize:11,fontWeight:700,color:DARK,background:CREAM,border:`1px solid ${BORDER}`,borderRadius:99,padding:"3px 9px",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const}}>
                      {o.customer_name||`#${o.order_number}`}
                    </span>
                  ))}
                  {mo.length>3 && <span style={{fontSize:11,fontWeight:800,color:MUTED,padding:"3px 2px"}}>+{mo.length-3}</span>}
                </div>
              </>
            )}
          </button>
        );
      })}
    </div>
  );

  // ── LOADING ─────────────────────────────────────────────────────
  if (authLoading) return (
    <div style={{minHeight:"100vh",background:DARK,display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:16,fontFamily:FONT}}>
      <div style={{width:40,height:40,border:`3px solid ${GOLD}`,borderTopColor:"transparent",borderRadius:"50%",animation:"spin 0.8s linear infinite"}}/>
      <p style={{color:"rgba(255,255,255,0.4)",fontSize:14,fontWeight:600}}>Verificando sesión…</p>
    </div>
  );

  const offlineBanner = !online ? (
    <div style={{position:"fixed" as const,top:0,left:0,right:0,zIndex:500,background:ALERT_RED,color:"#fff",textAlign:"center" as const,padding:"8px 16px",fontSize:13,fontWeight:800}}>
      Sin conexión — los pedidos nuevos quedan guardados y se envían solos al volver internet
    </div>
  ) : null;

  // ── LOGIN ───────────────────────────────────────────────────────
  if (!session||!profile) return (
    <div style={{minHeight:"100vh",background:`linear-gradient(160deg, #1A0D12 0%, #2A1A1F 50%, #1A0D12 100%)`,display:"flex",alignItems:"center",justifyContent:"center",padding:"24px 16px",fontFamily:FONT,position:"relative",overflow:"hidden"}}>
      {offlineBanner}
      {/* Decorative glows */}
      <div style={{position:"absolute",top:"10%",left:"50%",transform:"translateX(-50%)",width:"70%",height:"50%",background:`radial-gradient(ellipse, rgba(122,30,58,0.25) 0%, transparent 70%)`,pointerEvents:"none"}}/>
      <div style={{position:"absolute",bottom:"-10%",right:"-10%",width:"50%",height:"50%",background:`radial-gradient(ellipse, rgba(181,137,74,0.1) 0%, transparent 70%)`,pointerEvents:"none"}}/>
      <div style={{position:"absolute",top:"50%",left:"-15%",width:"40%",height:"40%",background:`radial-gradient(ellipse, rgba(122,30,58,0.12) 0%, transparent 70%)`,pointerEvents:"none"}}/>
      {tema && <>
        <div style={{position:"absolute",top:"5%",left:"50%",transform:"translateX(-50%)",width:"80%",height:"55%",background:`radial-gradient(ellipse, ${tema.colors.accent}38 0%, transparent 70%)`,pointerEvents:"none"}}/>
        <TemaParticles tema={tema} />
      </>}

      <div style={{width:"100%",maxWidth:380,position:"relative",zIndex:1,animation:"fadeUp .5s ease both"}}>

        {/* Logo centrado */}
        <div style={{textAlign:"center" as const,marginBottom:36}}>
          <div style={{
            display:"inline-block",
            padding:6,
            borderRadius:28,
            background:`linear-gradient(145deg, rgba(122,30,58,0.5), rgba(181,137,74,0.2))`,
            border:"1px solid rgba(181,137,74,0.25)",
            boxShadow:tema?`0 20px 60px rgba(0,0,0,0.5), 0 0 48px ${tema.colors.accent}66`:"0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(122,30,58,0.3)",
            marginBottom:24,
          }}>
            <img
              src="/logo.jpg"
              alt="Cabane Sandwiches"
              onError={(e)=>{ (e.currentTarget as HTMLImageElement).style.display="none"; }}
              style={{width:180,height:180,objectFit:"contain" as const,borderRadius:22,display:"block"}}
            />
          </div>
          <div style={{height:1,background:"linear-gradient(90deg, transparent, rgba(181,137,74,0.4), transparent)",marginBottom:20}}/>
          <p style={{color:"rgba(232,213,183,0.4)",fontSize:11,fontWeight:700,letterSpacing:"0.3em",textTransform:"uppercase" as const}}>Sistema de pedidos</p>
          {tema && (
            <div className="tema-asoma" style={{marginTop:16,display:"inline-flex",alignItems:"center",gap:10,padding:"8px 16px 8px 8px",borderRadius:99,background:`linear-gradient(120deg, ${tema.colors.accent}55, rgba(255,255,255,0.04))`,border:`1px solid ${tema.colors.accent}88`,color:"#F3E6D3",textAlign:"left" as const}}>
              <TemaIcon tema={tema} size={30}/>
              <span style={{display:"grid"}}><strong style={{fontSize:14,fontWeight:900}}>{tema.staffGreeting}</strong>{tema.countdown && <span style={{fontSize:12,fontWeight:700,opacity:.8}}>{tema.countdown}</span>}</span>
            </div>
          )}
        </div>

        {/* Form */}
        <div style={{
          background:"rgba(255,255,255,0.04)",
          border:"1px solid rgba(181,137,74,0.15)",
          borderRadius:24,
          padding:"28px 24px",
          backdropFilter:"blur(12px)",
          boxShadow:"0 24px 64px rgba(0,0,0,0.4)",
        }}>
          <div style={{marginBottom:16}}>
            <label style={{fontSize:11,fontWeight:700,color:"rgba(232,213,183,0.45)",textTransform:"uppercase" as const,letterSpacing:"0.12em",display:"block",marginBottom:8}}>Email</label>
            <input type="email" value={email} onChange={e=>setEmail(e.target.value)} onKeyDown={e=>e.key==="Enter"&&login()} placeholder="tu@email.com"
              style={{width:"100%",padding:"14px 16px",borderRadius:12,border:"1.5px solid rgba(181,137,74,0.2)",background:"rgba(255,255,255,0.05)",color:"#E8D5B7",fontSize:15,fontWeight:600,outline:"none",fontFamily:FONT}}/>
          </div>
          <div style={{marginBottom:24}}>
            <label style={{fontSize:11,fontWeight:700,color:"rgba(232,213,183,0.45)",textTransform:"uppercase" as const,letterSpacing:"0.12em",display:"block",marginBottom:8}}>Contraseña</label>
            <input type="password" value={pass} onChange={e=>setPass(e.target.value)} onKeyDown={e=>e.key==="Enter"&&login()} placeholder="••••••••"
              style={{width:"100%",padding:"14px 16px",borderRadius:12,border:"1.5px solid rgba(181,137,74,0.2)",background:"rgba(255,255,255,0.05)",color:"#E8D5B7",fontSize:15,fontWeight:600,outline:"none",fontFamily:FONT}}/>
          </div>
          {loginErr && (
            <div style={{background:"rgba(122,30,58,0.25)",border:"1px solid rgba(122,30,58,0.5)",borderRadius:10,padding:"10px 14px",color:"#F0A0B0",fontSize:13,fontWeight:600,marginBottom:16}}>
              {loginErr}
            </div>
          )}
          <button className="tema-btn" disabled={loginLoading||!email||!pass} onClick={login} style={{
            width:"100%",height:52,borderRadius:14,fontSize:15,fontWeight:800,fontFamily:FONT,border:"none",cursor:loginLoading||!email||!pass?"not-allowed":"pointer",
            background:loginLoading||!email||!pass?"rgba(122,30,58,0.3)":`linear-gradient(135deg, ${RED}, #5C142C)`,
            color:loginLoading||!email||!pass?"rgba(255,255,255,0.3)":"#E8D5B7",
            boxShadow:loginLoading||!email||!pass?"none":"0 8px 24px rgba(122,30,58,0.5)",
            letterSpacing:"0.04em",
            transition:"all .2s",
          }}>
            {loginLoading ? "Ingresando…" : "Ingresar"}
          </button>
        </div>
      </div>
    </div>
  );

  // ── APP SHELL ───────────────────────────────────────────────────
  const SCREEN_ICONS: Record<string, ReactNode> = { waiter:<IconGrid size={17}/>, kitchen:<IconFlame size={17}/>, bar:<IconCup size={17}/>, cashier:<IconWallet size={17}/>, admin:<IconChart size={17}/> };
  return (
    <div className="tema-fondo" style={{minHeight:"100dvh",background:CREAM,display:"flex",flexDirection:"column",fontFamily:FONT}}>
      {offlineBanner}
      <Toaster/>
      {safeMode && (
        <div className="cb-safe-strip">
          MODO PRUEBA · {isDemoEnabled()?"pedidos de demostración":"datos reales (solo lectura)"} — nada se guarda en la base real
          <span style={{display:"inline-flex",gap:6,marginLeft:8,flexWrap:"wrap" as const,justifyContent:"center"}}>
            {isDemoEnabled() && <button onClick={()=>{resetDemo();window.location.reload();}} className="cb-safe-btn">Reiniciar demo</button>}
            <button onClick={()=>{setDemoEnabled(!isDemoEnabled());window.location.reload();}} className="cb-safe-btn">{isDemoEnabled()?"Ver datos reales":"Usar demo"}</button>
          </span>
        </div>
      )}

      {/* Top bar */}
      <header className="tema-header" style={{background:DARK,padding:"0 12px 0 16px",height:56,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,position:"sticky",top:0,zIndex:100,boxShadow:`0 2px 12px rgba(23,18,15,0.3)`}}>
        <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
          <img src="/logo.jpg" alt="Cabane" onError={(e)=>{(e.currentTarget as HTMLImageElement).style.display="none"}}
            style={{width:34,height:34,borderRadius:9,objectFit:"contain" as const,background:DARK,flexShrink:0}}/>
          <span style={{fontWeight:900,fontSize:16,color:"#fff",letterSpacing:"-0.01em",whiteSpace:"nowrap" as const}}><span style={{color:"#E8D5B7"}}>CABANE</span> <span className="hide-xs" style={{color:"rgba(255,255,255,0.5)",fontWeight:600,fontSize:13}}>Sandwiches</span></span>
          {tema && <span title={tema.staffGreeting} style={{display:"inline-flex",flexShrink:0,animation:"tema-flotar 3.6s ease-in-out infinite"}}><TemaIcon tema={tema} size={26}/></span>}
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
          <div style={{textAlign:"right" as const,minWidth:0}}>
            <div style={{fontSize:13,fontWeight:800,color:"#fff",whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis",maxWidth:160}}>{profile.name}</div>
            <div className="hide-sm" style={{fontSize:11,fontWeight:600,color:"rgba(255,255,255,0.4)",textTransform:"uppercase" as const,letterSpacing:"0.06em"}}>{profile.roles.map(r=>SL[r]||r).join(" · ")}</div>
          </div>
          <span aria-hidden="true" className="tema-avatar" style={{width:34,height:34,borderRadius:"50%",background:`linear-gradient(135deg, ${RED}, #4A1022)`,color:"#F3E6D3",display:"inline-flex",alignItems:"center",justifyContent:"center",fontWeight:900,fontSize:14,flexShrink:0}}>
            {(profile.name||"?").trim().charAt(0).toUpperCase()}
          </span>
          <button onClick={()=>askConfirm("¿Cerrar sesión en este dispositivo?", logout)} aria-label="Salir" title="Salir"
            style={{background:"rgba(255,255,255,0.08)",color:"rgba(255,255,255,0.75)",borderRadius:10,width:40,height:40,display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid rgba(255,255,255,0.12)",cursor:"pointer",flexShrink:0}}>
            <IconLogout size={18}/>
          </button>
        </div>
      </header>

      {/* Pantallas por rol — una sola línea, se desliza si no entra */}
      {screens.length>1 && (
        <nav className="tema-nav" style={{background:DARK,padding:"2px 10px 10px"}}>
          <NavPills tone="dark" stretch ariaLabel="Pantallas" active={screen}
            onChange={s=>{ haptic(); goTo(s); }}
            items={screens.map(s=>({key:s,label:SL[s],icon:SCREEN_ICONS[s]}))}/>
        </nav>
      )}

      <div ref={screenRef} style={{flex:1,display:"flex",flexDirection:"column"}}>

      {/* ── MESERO · MAPA DE MESAS ─────────────────────────────── */}
      {screen==="waiter" && waiterView==="map" && (
        <div style={{flex:1,padding:16,maxWidth:1200,margin:"0 auto",width:"100%"}}>
          {tema && <TemaHero tema={tema}/>}
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:16,flexWrap:"wrap" as const,gap:10}}>
            <div>
              <h1 style={{fontSize:"clamp(26px,4vw,36px)",fontWeight:900,letterSpacing:"-0.02em",color:DARK,lineHeight:1.1}}>Mesas</h1>
              <p style={{fontSize:13,fontWeight:700,color:MUTED,marginTop:2}}>
                {(()=>{ const busy = mesasList.filter(m=>mesaOrdersOf(wOrders,m).length).length; return `${busy} ocupada${busy===1?"":"s"} · ${mesasList.length-busy} libre${mesasList.length-busy===1?"":"s"}`; })()}
              </p>
            </div>
            <div style={{display:"flex",gap:8}}>
{SHOW_MENU_QR && <button onClick={()=>{haptic();setShowMenuQr(true);}} aria-label="Mostrar QR del menú" style={{...btn(DARK,"#F3E6D3"),height:44,padding:"0 14px",fontSize:14,gap:6}}><IconQr size={18}/><span className="hide-xs">QR menú</span></button>}
              <button onClick={()=>{haptic();loadWaiterOrders();toast("Mesas actualizadas","info");}} aria-label="Actualizar mesas" style={{...btn(CREAM2,DARK),height:44,padding:"0 14px",fontSize:14,gap:6}}><IconRefresh size={17}/><span className="hide-xs">Actualizar</span></button>
            </div>
          </div>


          {/* Pedidos guardados sin internet: se envían solos al volver la conexión */}
          {outbox.length>0 && (
            <div role="status" style={{background:"#FFF6DD",border:`1.5px solid ${GOLD}`,borderRadius:14,padding:"12px 14px",marginBottom:14}}>
              <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" as const}}>
                <span style={{display:"flex",color:"#7A560E"}}><IconClock size={20}/></span>
                <div style={{flex:1,minWidth:180}}>
                  <p style={{fontSize:14,fontWeight:900,color:"#6B4A0B"}}>{outbox.length} pedido{outbox.length>1?"s":""} sin enviar</p>
                  <p style={{fontSize:12,fontWeight:700,color:"#7A560E"}}>{online?"Enviando…":"Sin internet — se enviarán solos al volver la conexión"}</p>
                </div>
                <button onClick={()=>{haptic();flushOutbox();}} disabled={!online}
                  style={{...btn(DARK,"#fff",!online),height:40,padding:"0 14px",fontSize:13,gap:6}}><IconRefresh size={15}/> Reintentar</button>
              </div>
              <div style={{display:"flex",flexDirection:"column" as const,gap:6,marginTop:10}}>
                {outbox.map(q=>(
                  <div key={q.clientRef} style={{display:"flex",alignItems:"center",gap:8,background:"#fff",borderRadius:10,padding:"8px 10px"}}>
                    <div style={{flex:1,minWidth:0}}>
                      <p style={{fontSize:13,fontWeight:800,color:DARK}}>{q.mesa}{q.customerName?` · ${q.customerName}`:""} · {$(q.total)}</p>
                      <p style={{fontSize:12,fontWeight:600,color:MUTED,whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis"}}>{q.items.map(i=>`${i.quantity}× ${i.product_name}`).join(", ")}</p>
                      {q.lastError && <p style={{fontSize:12,fontWeight:800,color:ALERT_RED}}>{q.lastError}</p>}
                    </div>
                    <button onClick={()=>discardQueued(q.clientRef)} aria-label={`Descartar pedido de ${q.mesa}`}
                      style={{width:38,height:38,borderRadius:10,border:"none",background:"rgba(198,40,40,0.1)",color:ALERT_RED,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                      <IconTrash size={16}/>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <p style={{fontSize:13,fontWeight:600,color:MUTED,marginBottom:10}}>Toca una mesa para tomar el pedido. Una mesa puede tener varios pedidos, cada uno con su nombre.</p>
          {mapLegend}

          {renderMesaMap(wOrders, (m)=>{ setMesa(m); setWaiterView("order"); })}

          {cartCount>0 && (
            <div style={{position:"sticky" as const,bottom:"calc(16px + env(safe-area-inset-bottom))",marginTop:16}}>
              <button onClick={()=>setWaiterView("order")} style={{...btn(RED,"#fff"),width:"100%",height:56,fontSize:15,boxShadow:"0 8px 24px rgba(122,30,58,0.4)"}}>
                Continuar pedido de {mesa} · {cartCount} · {$(cartTotal)}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── MESERO · TOMAR PEDIDO ──────────────────────────────── */}
      {screen==="waiter" && waiterView==="order" && (
        <div style={{flex:1,display:"flex",flexDirection:"column"}}>
          <style>{`
            .waiter-sidebar{display:none}
            @media(min-width:768px){
              .waiter-wrap{display:grid!important;grid-template-columns:300px 1fr;min-height:calc(100vh - 56px)}
              .mobile-cart-bar{display:none!important}
              .waiter-sidebar{display:flex!important;height:calc(100vh - 56px);overflow-y:auto;position:sticky;top:56px}
              .mesa-chips-row{display:none!important}
            }
          `}</style>
          <div className="waiter-wrap" style={{display:"block",flex:1}}>
            
            {/* Sidebar */}
            <aside className="waiter-sidebar" style={{background:DARK,padding:20,flexDirection:"column",gap:16}}>
              <div>
                <p style={{fontSize:11,fontWeight:700,color:"rgba(255,255,255,0.35)",textTransform:"uppercase" as const,letterSpacing:"0.12em",marginBottom:10}}>Seleccionar mesa</p>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>
                  {mesasList.map(m=>(
                    <button key={m} onClick={()=>setMesa(m)} style={{padding:"11px 8px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,cursor:"pointer",
                      border:mesa===m?`2px solid ${RED}`:"2px solid rgba(255,255,255,0.1)",
                      background:mesa===m?"rgba(225,59,45,0.2)":"rgba(255,255,255,0.05)",
                      color:mesa===m?"#fff":"rgba(255,255,255,0.55)"}}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{background:"rgba(255,255,255,0.05)",borderRadius:14,padding:14,border:"1px solid rgba(255,255,255,0.08)",flex:1}}>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                  <p style={{fontSize:11,fontWeight:700,color:"rgba(255,255,255,0.35)",textTransform:"uppercase" as const,letterSpacing:"0.12em"}}>Pedido</p>
                  <span style={{fontSize:12,fontWeight:700,color:"rgba(255,255,255,0.35)"}}>{mesa}</span>
                </div>
                {cartItems.length===0 ? (
                  <p style={{fontSize:13,color:"rgba(255,255,255,0.2)",fontWeight:500,fontStyle:"italic" as const}}>Sin productos aún</p>
                ) : (
                  <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    {cartItems.map(i=>(
                      <div key={i.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          <span style={{background:RED,color:"#fff",width:20,height:20,borderRadius:"50%",fontSize:11,fontWeight:800,display:"flex",alignItems:"center",justifyContent:"center"}}>{i.qty}</span>
                          <span style={{fontSize:13,color:"rgba(255,255,255,0.75)",fontWeight:600}}>{i.name}</span>
                        </div>
                        <span style={{fontSize:13,fontWeight:800,color:GOLD}}>{$(i.qty*i.price)}</span>
                      </div>
                    ))}
                    <div style={{borderTop:"1px solid rgba(255,255,255,0.1)",paddingTop:10,marginTop:4,display:"flex",justifyContent:"space-between"}}>
                      <span style={{fontSize:14,fontWeight:700,color:"rgba(255,255,255,0.5)"}}>Total</span>
                      <span style={{fontSize:20,fontWeight:900,color:GOLD}}>{$(cartTotal)}</span>
                    </div>
                  </div>
                )}
              </div>


              <button disabled={cartCount===0} onClick={()=>setModal(true)}
                style={{...btn(RED,"#fff",cartCount===0),height:54,fontSize:16,fontWeight:800,width:"100%"}}>
                {cartCount>0 ? `Ver pedido · ${$(cartTotal)}` : "Agrega productos"}
              </button>
            </aside>

            {/* Products area — mobile-first vertical list */}
            <main style={{paddingBottom:100}}>
              {/* Cabecera fija: volver + mesa + buscador + categorías (sin fila de
                  mesas en el teléfono: la mesa ya se eligió en el mapa) */}
              <div style={{position:"sticky" as const,top:56,zIndex:10,background:"rgba(237,224,206,0.94)",WebkitBackdropFilter:"blur(10px)",backdropFilter:"blur(10px)",borderBottom:`1px solid ${BORDER}`,padding:"10px 16px 8px"}}>
                <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10,minWidth:0}}>
                  <button onClick={()=>setWaiterView("map")} aria-label="Volver a mesas"
                    style={{height:42,padding:"0 12px 0 8px",borderRadius:12,fontSize:14,fontWeight:800,fontFamily:FONT,background:DARK,color:"#fff",border:"none",cursor:"pointer",display:"inline-flex",alignItems:"center",gap:4,flexShrink:0}}>
                    <IconBack size={18} strokeWidth={2.6}/> Mesas
                  </button>
                  <div style={{minWidth:0,flex:1}}>
                    <p style={{fontSize:18,fontWeight:900,color:DARK,lineHeight:1.1,whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis"}}>{mesa}</p>
                    {(()=>{
                      const existing = mesaOrdersOf(wOrders, mesa);
                      return existing.length>0 ? (
                        <button onClick={()=>setShowMesaPreview(v=>!v)} aria-expanded={showMesaPreview}
                          style={{fontSize:12,fontWeight:800,color:"#7A560E",background:"none",border:"none",padding:0,cursor:"pointer",fontFamily:FONT,maxWidth:"100%",whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis",display:"block",textAlign:"left" as const}}>
                          Ya tiene {existing.length} pedido{existing.length>1?"s":""}: {existing.map(o=>o.customer_name||`#${o.order_number}`).join(", ")} {showMesaPreview?"▲":"▼"}
                        </button>
                      ) : <p style={{fontSize:12,fontWeight:700,color:MUTED}}>Mesa libre</p>;
                    })()}
                  </div>
                </div>

                {/* Previsualización de lo ya pedido en esta mesa — para no duplicar */}
                {showMesaPreview && (()=>{
                  const existing = mesaOrdersOf(wOrders, mesa);
                  const statusLabel: Record<string,string> = { enviado:"Nuevo", preparando:"En preparación", listo:"Listo para entregar" };
                  const physicalTable = !/llevar|delivery|domicilio/i.test(mesa);
                  const canRelease = physicalTable && existing.length>0 && existing.every(o=>o.payment_status==="paid" && o.status==="listo");
                  return existing.length>0 ? (
                    <div style={{background:"#fff",border:`1px solid ${BORDER}`,borderRadius:12,padding:"10px 12px",marginBottom:10,display:"flex",flexDirection:"column" as const,gap:10,maxHeight:"40vh",overflowY:"auto" as const}}>
                      {existing.map(o=>(
                        <div key={o.id}>
                          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:4,flexWrap:"wrap" as const}}>
                            <span style={{fontSize:13,fontWeight:800,color:DARK}}>#{o.order_number}{o.customer_name?` · ${o.customer_name}`:""}</span>
                            {(o.order_items||[]).length>0 && (
                              <button onClick={()=>repeatOrder(o)} aria-label={`Repetir ronda de ${o.customer_name||`pedido ${o.order_number}`}`}
                                style={{marginLeft:"auto",order:9,height:34,padding:"0 12px",borderRadius:10,border:`1.5px solid ${RED}`,background:"#fff",color:RED,fontSize:12,fontWeight:900,fontFamily:FONT,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:5}}>
                                <IconRefresh size={14}/> Repetir ronda
                              </button>
                            )}
                            <span style={{fontSize:11,fontWeight:800,color:"#7A560E",background:"rgba(181,137,74,0.18)",borderRadius:99,padding:"2px 8px"}}>{statusLabel[o.status]||o.status}</span>
                            {o.payment_status==="paid" && <span style={{fontSize:11,fontWeight:800,color:SLATE,background:"rgba(79,109,138,0.14)",borderRadius:99,padding:"2px 8px"}}>Pagado</span>}
                          </div>
                          {(o.order_items||[]).map(i=>(
                            <div key={i.id} style={{display:"flex",alignItems:"center",gap:6,paddingLeft:4,margin:"2px 0"}}>
                              <p style={{fontSize:13,fontWeight:600,color:MUTED,margin:0,flex:1}}>
                                {i.quantity}× {i.product_name}{i.notes?` — ${i.notes}`:""}
                              </p>
                              {canSwap(o,i) && (
                                <button title="No hay ingredientes para este producto — cambiarlo por otro" aria-label={`Cambiar ${i.product_name} por otro producto`}
                                  onClick={()=>{setSwapTarget({order:o,item:i});setSwapProductId("");setSwapError("");}}
                                  style={{width:38,height:38,borderRadius:10,border:"none",cursor:"pointer",background:"rgba(181,137,74,0.16)",color:"#7A560E",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                                  <IconSwap size={17}/>
                                </button>
                              )}
                            </div>
                          ))}
                          {!(o.order_items||[]).length && <p style={{fontSize:12,color:MUTED,fontWeight:600,paddingLeft:4}}>Sin detalle de items</p>}
                        </div>
                      ))}
                      {canRelease && (
                        <button onClick={()=>askConfirm(`¿Liberar ${mesa}? La mesa quedará disponible para un nuevo cliente.`,()=>releaseTable(mesa))}
                          style={{...btn(GREEN,"#fff"),width:"100%",height:46,fontSize:14}}>
                          Liberar mesa
                        </button>
                      )}
                    </div>
                  ) : null;
                })()}

                {/* Búsqueda */}
                <div style={{position:"relative" as const,marginBottom:8}}>
                  <span style={{position:"absolute" as const,left:13,top:"50%",transform:"translateY(-50%)",color:search?RED:MUTED,display:"flex",pointerEvents:"none"}}><IconSearch size={18}/></span>
                  <input
                    type="search"
                    placeholder="Buscar producto…"
                    aria-label="Buscar producto"
                    enterKeyHint="search"
                    value={search}
                    onChange={e=>{setSearch(e.target.value);}}
                    style={{width:"100%",height:46,padding:"0 40px 0 40px",borderRadius:12,border:`1.5px solid ${search?RED:BORDER}`,
                      background:"#fff",color:DARK,fontSize:15,fontWeight:600,fontFamily:FONT,outline:"none"}}
                  />
                  {search && (
                    <button onClick={()=>setSearch("")} aria-label="Borrar búsqueda"
                      style={{position:"absolute" as const,right:4,top:"50%",transform:"translateY(-50%)",width:38,height:38,borderRadius:10,background:"transparent",border:"none",color:MUTED,display:"flex",alignItems:"center",justifyContent:"center"}}>
                      <IconClose size={18}/>
                    </button>
                  )}
                </div>
                {/* Categorías — carrusel en una línea; ocultas cuando hay búsqueda activa */}
                {!search && cats.length>0 && (
                  <NavPills size="sm" ariaLabel="Categorías" active={cat||cats[0]} onChange={c=>{haptic();setCat(c);}}
                    items={cats.map(c=>({key:c,label:c,badge:cartItems.filter(i=>i.category===c).reduce((s,i)=>s+i.qty,0)||undefined}))}/>
                )}
                {search && <p style={{fontSize:13,fontWeight:700,color:MUTED,padding:"2px 2px 4px"}}>{visProd.length} resultado{visProd.length===1?"":"s"} para “{search}”</p>}
              </div>

              {/* Productos: filas compactas y escaneables, no mosaicos cuadrados. */}
              <div className="product-grid product-row-grid" style={{padding:"12px 16px 0",display:"grid",gridTemplateColumns:"1fr",gap:8}}>
                {visProd.map(p=>{
                  const qty=cart[p.id]?.qty||0;
                  return (
                    <div key={p.id} className="product-list-item product-row" style={{
                      background:qty>0?"#FFFDFC":"#fff",
                      borderRadius:14,
                      border:qty>0?`1.5px solid ${RED}`:`1px solid ${BORDER}`,
                      display:"flex",flexDirection:"column" as const,gap:8,
                      boxShadow:qty>0?`0 3px 12px rgba(122,30,58,0.10)`:`0 1px 3px rgba(0,0,0,0.04)`}}>

                      <div className="product-row-main" style={{minWidth:0}}>
                        <div style={{flex:1,minWidth:0}}>
                          <div style={{display:"flex",alignItems:"baseline",gap:8,minWidth:0}}>
                            <p style={{fontSize:16,fontWeight:900,color:DARK,lineHeight:1.15,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const}}>{p.name}</p>
                            <span style={{fontSize:14,fontWeight:900,color:RED,whiteSpace:"nowrap" as const}}>{$(p.price)}</span>
                            {p.description && (
                              <button aria-label={`Ver detalle de ${p.name}`} aria-expanded={expandedDesc===p.id} onClick={()=>setExpandedDesc(expandedDesc===p.id?null:p.id)}
                                style={{flexShrink:0,width:34,height:34,margin:"-8px -6px -8px -4px",borderRadius:"50%",background:"transparent",border:"none",
                                  cursor:"pointer",color:expandedDesc===p.id?RED:MUTED,
                                  display:"flex",alignItems:"center",justifyContent:"center"}}>
                                <IconInfo size={18}/>
                              </button>
                            )}
                          </div>
                          {p.description && expandedDesc!==p.id && (
                            <p style={{fontSize:12,fontWeight:600,color:MUTED,marginTop:4,lineHeight:1.3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap" as const}}>{p.description}</p>
                          )}
                          {expandedDesc===p.id && p.description && (
                            <p style={{fontSize:12,fontWeight:600,color:MUTED,marginTop:5,lineHeight:1.4}}>{p.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="product-row-control">
                        {qty===0 ? (
                          <button aria-label={`Añadir ${p.name}`} onClick={()=>{haptic();changeQty(p.id,1);}} style={{
                            height:44,minWidth:96,padding:"0 16px",borderRadius:12,fontSize:14,fontWeight:900,
                            background:DARK,color:"#fff",border:"none",cursor:"pointer",fontFamily:FONT,
                            display:"flex",alignItems:"center",justifyContent:"center",gap:6,flexShrink:0}}>
                            <IconPlus size={17} strokeWidth={2.8}/> Añadir
                          </button>
                        ) : (
                          <div aria-label={`${qty} ${p.name} en el pedido`} style={{display:"flex",alignItems:"center",height:44,borderRadius:12,overflow:"hidden",border:`1.5px solid ${RED}`,flexShrink:0,background:"#fff"}}>
                            <button aria-label={`Quitar ${p.name}`} onClick={()=>{haptic();if(qty===1)removeCartItem(p.id);else changeQty(p.id,-1);}} style={{width:46,height:"100%",background:"transparent",color:RED,border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}>{qty===1?<IconTrash size={18}/>:<IconMinus size={19} strokeWidth={2.8}/>}</button>
                            <span style={{fontSize:16,fontWeight:900,color:DARK,minWidth:30,textAlign:"center" as const}}>{qty}</span>
                            <button aria-label={`Añadir otro ${p.name}`} onClick={()=>{haptic();changeQty(p.id,1);}} style={{width:46,height:"100%",background:RED,color:"#fff",border:"none",cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center"}}><IconPlus size={19} strokeWidth={2.8}/></button>
                          </div>
                        )}
                      </div>

                      {/* Notes — always own grid row; cannot overlap information or controls. */}
                      {qty>0 && (
                        <div className="product-row-notes">
                          {/* Quick note chips */}
                          <div style={{display:"flex",gap:6,flexWrap:"wrap" as const,marginBottom:8}}>
                            {(notesBycat[p.category]||[]).map(({note:n})=>{
                              const active = cart[p.id]?.notes.includes(n);
                              return (
                                <button key={n} onClick={()=>{haptic();toggleNote(p.id,n);}} aria-pressed={active} style={{
                                  minHeight:36,padding:"6px 13px",borderRadius:99,fontSize:13,fontWeight:700,fontFamily:FONT,
                                  border:`1.5px solid ${active?RED:BORDER}`,cursor:"pointer",
                                  background:active?`rgba(225,59,45,0.08)`:"transparent",
                                  color:active?RED:MUTED}}>
                                  {active?"✓ ":""}{n}
                                </button>
                              );
                            })}
                          </div>
                          {/* Free text note */}
                          <input
                            type="text"
                            placeholder="Nota adicional (ej: sin sal, extra picante…)"
                            value={cart[p.id]?.customNote||""}
                            onChange={e=>setCustomNote(p.id,e.target.value)}
                            style={{width:"100%",padding:"10px 12px",borderRadius:10,border:`1.5px solid ${BORDER}`,
                              fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fafafa",outline:"none"}}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </main>
          </div>

          {/* Mobile cart bar */}
          <div className="mobile-cart-bar" style={{position:"fixed" as const,bottom:0,left:0,right:0,background:DARK,padding:"12px 16px calc(16px + env(safe-area-inset-bottom))",display:"flex",alignItems:"center",gap:12,zIndex:50,boxShadow:"0 -8px 32px rgba(23,18,15,0.35)"}}>
            <div style={{flex:1}}>
              <p style={{fontSize:12,color:"rgba(255,255,255,0.4)",fontWeight:600,marginBottom:2}}>{cartCount===0?"Sin productos":cartCount===1?"1 producto":`${cartCount} productos`} · {mesa}</p>
              <p ref={cartTotalRef} style={{fontSize:26,fontWeight:900,color: cartCount>0?"#fff":"rgba(255,255,255,0.3)",lineHeight:1,transformOrigin:"left center",display:"inline-block"}}>{$(cartTotal)}</p>
            </div>
            <button disabled={cartCount===0} onClick={()=>setModal(true)} style={{
              height:58,padding:"0 24px",borderRadius:16,fontSize:16,fontWeight:800,fontFamily:FONT,
              background:cartCount>0?RED:"rgba(255,255,255,0.1)",color:cartCount>0?"#fff":"rgba(255,255,255,0.3)",
              border:"none",cursor:cartCount>0?"pointer":"not-allowed",
              boxShadow:cartCount>0?`0 4px 20px rgba(225,59,45,0.5)`:"none",
              minWidth:150}}>
              {cartCount>0?"Revisar pedido →":"Agrega productos"}
            </button>
          </div>
        </div>
      )}

      {/* ── COCINA / BARRA ─────────────────────────────────────── */}
      {(screen==="kitchen" || screen==="bar") && (() => {
        const station: Station = screen==="bar" ? "bar" : "kitchen";
        const stationLabel = station==="bar" ? "Barra" : "Cocina";
        // Barra es un flujo rápido: entra pendiente y se marca lista en un toque.
        const stationCompletesDirectly = station==="bar";
        // Paleta del tablero: clara (la de siempre) u oscura.
        const K = kdsDark ? KDS_DARK : KDS_LIGHT;
        const kcard = kdsDark ? {...card, background:K.card, border:`1px solid ${K.border}`, boxShadow:"0 4px 18px rgba(0,0,0,0.35)"} : card;
        return (
        // Tablero de cocina/barra: usa todo el ancho de la pantalla (sin márgenes laterales)
        // para que entren más pedidos a la vista sin tener que bajar.
        <div className={`kds-page${kdsDark?" kds-dark":""}`} style={{padding:16,width:"100%",flex:1,background:K.bg,transition:"background-color .25s"}}>
          {tema && <TemaHero tema={tema} compact/>}
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:14,flexWrap:"wrap" as const,gap:10}}>
            <div>
              <h1 style={{fontSize:"clamp(26px,4vw,36px)",fontWeight:900,letterSpacing:"-0.02em",color:K.ink,lineHeight:1.1}}>{stationLabel}</h1>
              {wakeLockOn && (
                <p style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:12,fontWeight:800,color:GREEN,marginTop:4}}>
                  <IconSun size={14}/> Pantalla siempre encendida
                </p>
              )}
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
              <button onClick={()=>{setWasteOrderCtx(null);setNewWaste({product_id:"",quantity:"1",reason:WASTE_REASONS[0],notes:""});setWasteModal(true);}}
                style={{...btn("rgba(198,40,40,0.1)",ALERT_RED),height:44,padding:"0 14px",fontSize:14,gap:6,border:`1.5px solid ${ALERT_RED}44`}}>
                <IconTrash size={17}/> Dar de baja
              </button>
              {!stationCompletesDirectly && (
                <div className="only-wide" style={{minWidth:210}}>
                  <NavPills size="sm" stretch tone={kdsDark?"dark":"light"} ariaLabel="Vista del tablero" active={kdsView} onChange={v=>{haptic();changeKdsView(v);}}
                    items={[{key:"columnas",label:"Columnas"},{key:"lista",label:"Lista"}]}/>
                </div>
              )}
              <button onClick={()=>{haptic();toggleKdsDark();}} aria-pressed={kdsDark} aria-label={kdsDark?"Modo claro":"Modo oscuro"} title={kdsDark?"Modo claro":"Modo oscuro"}
                style={{...btn(K.cream2,K.ink),height:44,width:44,padding:0}}>
                {kdsDark?<IconSun size={18}/>:<IconMoon size={18}/>}
              </button>
              <button onClick={()=>playBeep(station)} aria-label="Probar sonido" title="Probar sonido" style={{...btn(K.cream2,K.ink),height:44,padding:"0 14px",fontSize:14,gap:6}}>
                <IconSound size={17}/><span className="hide-sm">Probar sonido</span>
              </button>
              <button onClick={()=>loadKitchen(station)} aria-label="Actualizar" style={{...btn(K.cream2,K.ink),height:44,padding:"0 14px",fontSize:14,gap:6}}>
                <IconRefresh size={17} style={kLoading?{animation:"spin .8s linear infinite"}:undefined}/><span className="hide-sm">Actualizar</span>
              </button>
            </div>
          </div>

          {notifPermission==="default" && (
            <div style={{marginBottom:14,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap" as const,
              background:"rgba(181,137,74,0.12)",border:`1.5px solid ${GOLD}`,borderRadius:12,padding:"12px 16px"}}>
              <span style={{fontSize:13,fontWeight:700,color:K.ink,flex:1,minWidth:200}}>
                <IconBell size={16} style={{verticalAlign:"-3px",marginRight:6}}/>Activa las notificaciones para que avise aunque esta pestaña esté en segundo plano.
              </span>
              <button onClick={requestNotifPermission} style={{...btn(GOLD,K.ink),height:38,padding:"0 16px",fontSize:13}}>Activar</button>
            </div>
          )}
          {notifPermission==="denied" && (
            <div style={{marginBottom:14,background:"#FFF6DD",border:"1.5px solid #D4A000",borderRadius:12,padding:"10px 16px"}}>
              <span style={{fontSize:12,fontWeight:700,color:"#7A560E"}}>
                Notificaciones bloqueadas: actívalas desde el candado junto a la dirección.
              </span>
            </div>
          )}

          {wasteMsg && (
            <div style={{marginBottom:14,borderRadius:12,padding:"12px 16px",fontSize:14,fontWeight:700,
              background:wasteMsg.startsWith("Error")?"#FFEBEE":"rgba(47,125,50,0.1)",
              border:`1.5px solid ${wasteMsg.startsWith("Error")?ALERT_RED:GREEN}`,
              color:wasteMsg.startsWith("Error")?ALERT_RED:GREEN}}>
              {wasteMsg}
            </div>
          )}

          {/* Status counters — en vista de columnas (pantalla grande) se ocultan: cada columna ya muestra su número */}
          <div className={!stationCompletesDirectly && kdsView==="columnas" ? "kds-counters only-narrow" : "kds-counters"} style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:10,marginBottom:16}}>
            {[
              {label:"Nuevos",status:"enviado",count:kOrders.filter(o=>(o.order_items||[]).some(i=>i.item_status==="enviado")).length,bg:RED,fg:"#fff"},
              {label:"Preparando",status:"preparando",count:kOrders.filter(o=>(o.order_items||[]).some(i=>i.item_status==="preparando")).length,bg:GOLD,fg:"#2A1A1F"},
            ].map(({label,count,bg,fg})=>(
              <div key={label} style={{background:bg,borderRadius:14,padding:"14px 10px",textAlign:"center" as const,boxShadow:`0 4px 16px ${bg}44`}}>
                <p style={{fontSize:36,fontWeight:900,color:fg,lineHeight:1}}>{count}</p>
                <p style={{fontSize:11,fontWeight:700,color:fg,opacity:.8,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginTop:4}}>{label}</p>
              </div>
            ))}
          </div>

          <div className="kds-meta">
          {/* Leyenda de tiempos */}
          <div className="kds-legend" style={{display:"flex",alignItems:"center",gap:12,overflowX:"auto" as const,scrollbarWidth:"none" as const,whiteSpace:"nowrap" as const,marginBottom:12,padding:"8px 12px",background:K.card,border:`1px solid ${K.border}`,borderRadius:12}}>
            <span style={{display:"inline-flex",color:K.muted}}><IconClock size={16}/></span>
            {[
              {c:GREEN,l:"0–10 min"},
              {c:ORANGE,l:"10–15 min"},
              {c:ALERT_RED,l:"+15 min"},
            ].map(({c,l})=>(
              <span key={l} style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:12,fontWeight:700,color:K.ink}}>
                <span style={{width:12,height:12,borderRadius:"50%",background:c,display:"inline-block"}}/>{l}
              </span>
            ))}
            <span style={{fontSize:12,fontWeight:600,color:K.muted}}>· parpadea a los 20</span>
          </div>

          {/* Resumen del día */}
          {kSummary.length>0 && (
            <div className="kds-top" style={{marginBottom:16,minWidth:0}}>
              <p style={{fontSize:11,fontWeight:800,color:K.muted,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:6}}>Más pedido hoy</p>
              <div style={{display:"flex",gap:8,overflowX:"auto" as const,scrollbarWidth:"none" as const,paddingBottom:2}}>
                {kSummary.map((s,i)=>(
                  <div key={s.name} style={{
                    padding:"6px 14px",borderRadius:99,fontSize:13,fontWeight:800,whiteSpace:"nowrap" as const,flexShrink:0,
                    background:i===0?RED:i===1?GOLD:K.cream2,
                    color:i===0?"#fff":i===1?"#2A1A1F":K.ink,
                  }}>
                    {s.name} <span style={{opacity:0.7}}>×{s.qty}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          </div>

          {kOrders.length===0&&kLoading ? (
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(290px,1fr))",gap:12}} aria-busy="true" aria-label="Cargando pedidos">
              {[0,1,2].map(i=><div key={i} className="cb-skel" style={{height:250}}/>)}
            </div>
          ) : kOrders.length===0&&!kLoading ? (
            <div style={{textAlign:"center" as const,padding:"60px 20px"}}>
              {tema && <div className="tema-asoma" style={{marginBottom:12,display:"inline-block",animation:"tema-flotar 3.6s ease-in-out infinite"}}><TemaIcon tema={tema} size={64}/></div>}
              <p style={{fontWeight:800,fontSize:20,color:K.muted}}>Sin pedidos activos</p>
              <p style={{fontSize:14,color:K.muted,marginTop:4}}>{tema ? tema.emptyLine : "Los nuevos pedidos aparecerán aquí"}</p>
            </div>
          ) : (()=>{
            const renderCard = (o: Order) => {
                const time=new Date(o.created_at).toLocaleTimeString("es-EC",{hour:"2-digit",minute:"2-digit"});
                const mins=Math.floor((Date.now()-new Date(o.created_at).getTime())/60000);
                void tick;
                const stationItems = (o.order_items||[]).filter(i=>i.station===station);
                const stationStatus: OrderItem["item_status"] = stationItems.some(i=>i.item_status==="preparando") ? "preparando" : "enviado";
                const stationBusy = updating===o.id;
                return (
                  <div key={o.id} data-flip-id={o.id} className="tema-card" style={{...kcard,padding:16,
                    // Bordes por lado: mezclar `border` con `borderLeft` hace que React pierda el color al cambiar de estado.
                    border:"none",
                    borderTop:stationStatus==="enviado"?`2px solid ${RED}`:`1px solid ${K.border}`,
                    borderRight:stationStatus==="enviado"?`2px solid ${RED}`:`1px solid ${K.border}`,
                    borderBottom:stationStatus==="enviado"?`2px solid ${RED}`:`1px solid ${K.border}`,
                    borderLeft:`6px solid ${kitchenTimeColor(mins)}`}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:12}}>
                      <div>
                        <p style={{fontSize:12,fontWeight:600,color:K.muted,marginBottom:2}}>#{o.order_number} · {time} · <span style={{background:kitchenTimeColor(mins),color:"#fff",borderRadius:99,padding:"2px 10px",fontWeight:800,fontSize:11,display:"inline-block",animation:mins>=20?"pulse 1s ease infinite":undefined}}>{elapsed(o.created_at)}</span></p>
                        <p style={{fontSize:22,fontWeight:900,color:K.ink}}>{o.table_label}{o.customer_name?<span style={{fontSize:15,fontWeight:800,color:K.muted}}> · {o.customer_name}</span>:null}</p>
                        {o.table_note && <p style={{fontSize:12,fontWeight:700,color:K.ink,background:GOLD,borderRadius:6,padding:"3px 8px",marginTop:4,display:"inline-block"}}>Nota mesa: {o.table_note}</p>}
                      </div>
                      <span style={badge(stationStatus)}>{stationStatus==="enviado"?"Nuevo":"Preparando"}</span>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:6,marginBottom:12}}>
                      {stationItems.map(i=>{
                        const done = i.item_status==="listo";
                        return (
                        <div key={i.id} style={{background:done?"rgba(47,125,50,0.10)":K.cream,borderRadius:10,padding:"6px 8px 6px 6px",transition:"background-color .2s"}}>
                          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:8,fontSize:15,fontWeight:700,color:K.ink}}>
                            <button onClick={()=>toggleItemReady(o,i)} disabled={itemBusy===i.id} aria-pressed={done}
                              aria-label={done?`${i.product_name}: listo. Tocar para desmarcar`:`Marcar ${i.product_name} como listo`}
                              style={{flex:1,minWidth:0,minHeight:40,display:"flex",alignItems:"center",gap:10,background:"transparent",border:"none",cursor:"pointer",textAlign:"left" as const,fontFamily:FONT,padding:0,color:K.ink}}>
                              <span className="kds-check" style={{background:done?GREEN:K.card,borderColor:done?GREEN:K.border,color:"#fff"}}>
                                {done && <IconCheck size={16} strokeWidth={3}/>}
                              </span>
                              <span style={{fontSize:15,fontWeight:800,textDecoration:done?"line-through":"none",opacity:done?0.55:1}}>{i.quantity}× {i.product_name}</span>
                            </button>
                            <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                              <span style={{fontWeight:800}}>{$(i.quantity*i.unit_price)}</span>
                              {canSwap(o,i) && (
                                <button title="No hay ingredientes para este producto — cambiarlo por otro" aria-label={`Cambiar ${i.product_name} por otro producto`}
                                  onClick={()=>{setSwapTarget({order:o,item:i});setSwapProductId("");setSwapError("");}}
                                  style={{width:36,height:36,borderRadius:10,border:"none",cursor:"pointer",background:"rgba(181,137,74,0.16)",color:"#7A560E",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                                  <IconSwap size={17}/>
                                </button>
                              )}
                              {i.product_id && (
                                <button title="Se quemó / cayó / etc. — dar de baja este producto" aria-label={`Dar de baja ${i.product_name}`}
                                  onClick={()=>{setWasteOrderCtx(o);setNewWaste({product_id:i.product_id,quantity:String(i.quantity),reason:WASTE_REASONS[0],notes:""});setWasteModal(true);}}
                                  style={{width:36,height:36,borderRadius:10,border:"none",cursor:"pointer",background:"rgba(198,40,40,0.1)",color:ALERT_RED,display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                                  <IconTrash size={17}/>
                                </button>
                              )}
                            </div>
                          </div>
                          {i.notes && (
                            <p style={{fontSize:13,fontWeight:800,color:RED,margin:"2px 0 2px 40px",opacity:done?0.55:1}}>
                              Nota: {i.notes}
                            </p>
                          )}
                        </div>
                        );
                      })}
                    </div>
                    <div style={{background:K.totalBg,borderRadius:10,padding:"10px 14px",display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
                      <span style={{fontSize:13,color:"rgba(255,255,255,0.45)",fontWeight:600}}>Total pedido</span>
                      <span style={{fontSize:20,fontWeight:900,color:GOLD}}>{$(o.total)}</span>
                    </div>
                    <button disabled={stationBusy} onClick={()=>stationOrderUpdate(o.id,station,stationCompletesDirectly?"listo":stationStatus==="enviado"?"preparando":"listo")}
                      style={{...btn(stationCompletesDirectly||stationStatus==="preparando"?GREEN:GOLD,"#fff",stationBusy),width:"100%",height:54,fontSize:16,gap:8}}>
                      {!stationBusy && (stationCompletesDirectly||stationStatus==="preparando") && <IconCheck size={19} strokeWidth={2.6}/>}
                      {stationBusy?"Actualizando…":stationCompletesDirectly?"Marcar barra lista":stationStatus==="enviado"?"Marcar cocina preparando":"Marcar cocina lista"}
                    </button>
                  </div>
                );
            };
            // Cocina: dos columnas (Nuevos | Preparando) en tablet/computadora; en el
            // teléfono, dos secciones. Barra es de un toque, así que queda en una lista.
            const nuevos = kOrders.filter(o=>!(o.order_items||[]).some(i=>i.station===station && i.item_status==="preparando"));
            const preparando = kOrders.filter(o=>(o.order_items||[]).some(i=>i.station===station && i.item_status==="preparando"));
            if (stationCompletesDirectly) return (
              <div ref={kitchenListRef} className="kds-grid">{kOrders.map(renderCard)}</div>
            );
            return (
              <div ref={kitchenListRef} className={`kds-cols${kdsView==="columnas"?" is-columns":""}`}>
                {([["Nuevos",nuevos,RED],["Preparando",preparando,GOLD]] as const).map(([label,list,color])=>(
                  <section key={label} className="kds-col" aria-label={label}>
                    <h2 className="kds-col-head" style={{color:K.ink}}>
                      <span style={{width:10,height:10,borderRadius:"50%",background:color}}/>{label}
                      <span className="kds-count" style={{background:color}}>{list.length}</span>
                    </h2>
                    {list.length ? <div className="kds-col-list">{list.map(renderCard)}</div>
                      : <p className="kds-empty">{label==="Nuevos"?"Sin pedidos nuevos":"Nada en preparación"}</p>}
                  </section>
                ))}
              </div>
            );
          })()}
        </div>
        );
      })()}

      {/* ── CAJA ───────────────────────────────────────────────── */}
      {screen==="cashier" && (
        <div style={{padding:16,maxWidth:1200,margin:"0 auto",width:"100%"}}>
          <style>{`.cashier-grid{display:block}.cashier-sidebar{display:none}@media(min-width:900px){.cashier-grid{display:grid!important;grid-template-columns:1fr 340px;gap:20px;align-items:start}.cashier-sidebar{display:flex!important}}`}</style>

          {tema && <TemaHero tema={tema}/>}
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:20,flexWrap:"wrap" as const,gap:10}}>
            <div>
              <h1 style={{fontSize:"clamp(26px,4vw,36px)",fontWeight:900,letterSpacing:"-0.02em",color:DARK,lineHeight:1.1}}>Caja</h1>
            </div>
            <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
              <button onClick={openClosure} style={{...btn(DARK,"#fff"),height:44,padding:"0 14px",fontSize:14,gap:6}}>
                <IconReceipt size={17}/> Cierre de caja
              </button>
              <button onClick={loadCashier} aria-label="Actualizar" style={{...btn(CREAM2,DARK),height:44,padding:"0 14px",fontSize:14,gap:6}}>
                <IconRefresh size={17} style={cLoading?{animation:"spin .8s linear infinite"}:undefined}/><span className="hide-sm">Actualizar</span>
              </button>
            </div>
          </div>

          {closureMsg && (
            <div style={{marginBottom:14,borderRadius:12,padding:"12px 16px",fontSize:14,fontWeight:700,
              background:closureMsg.startsWith("Error")?"#FFEBEE":"rgba(47,125,50,0.1)",
              border:`1.5px solid ${closureMsg.startsWith("Error")?ALERT_RED:GREEN}`,
              color:closureMsg.startsWith("Error")?ALERT_RED:GREEN}}>
              {closureMsg}
            </div>
          )}

          {payError && (
            <div style={{background:"#FFEBEE",border:`2px solid ${ALERT_RED}`,borderRadius:12,padding:"12px 16px",marginBottom:14,fontSize:14,fontWeight:800,color:ALERT_RED}}>
              {payError}
            </div>
          )}

          {/* Métricas — visibles en móvil arriba, en desktop se mueven al sidebar */}
          <div className="cashier-sidebar" style={{display:"none"}}/>

          <div className="cashier-grid">
            {/* Columna izquierda: pedidos */}
            <div>
              {/* Métricas en móvil */}
              {(()=>{
                const open=cOrders.filter(o=>o.payment_status==="pending"&&o.status!=="cancelado");
                const paid=cOrders.filter(o=>o.payment_status==="paid");
                return (
                  <div style={{display:"grid",gridTemplateColumns:"repeat(2,1fr)",gap:10,marginBottom:16}}>
                    {[
                      {v:String(open.length),l:"Abiertos",bg:DARK,fg:"#fff",acc:GOLD},
                      {v:String(open.filter(o=>o.status==="listo").length),l:"Listos p/ entregar",bg:RED,fg:"#fff",acc:"#fff"},
                      {v:$(open.reduce((s,o)=>s+o.total,0)),l:"Por cobrar",bg:GOLD,fg:DARK,acc:DARK},
                      {v:$(paid.reduce((s,o)=>s+o.total,0)),l:"Cobrado hoy",bg:GREEN,fg:"#fff",acc:"#fff"},
                    ].map(({v,l,bg,fg,acc})=>(
                      <div key={l} style={{background:bg,borderRadius:14,padding:"14px",boxShadow:`0 4px 16px ${bg}33`}}>
                        <p style={{fontSize:"clamp(18px,3vw,26px)",fontWeight:900,color:acc,lineHeight:1,marginBottom:4}}>{v}</p>
                        <p style={{fontSize:11,fontWeight:700,color:fg,opacity:0.6,textTransform:"uppercase" as const,letterSpacing:"0.08em"}}>{l}</p>
                      </div>
                    ))}
                  </div>
                );
              })()}

              {/* Mapa de mesas — toca una para abrir el pedido y cobrar */}
              <div style={{marginBottom:16}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>Mesas</p>
                {mapLegend}
                {renderMesaMap(cOrders, openMesaModal, cashierMesa, "c")}
              </div>

              {(()=>{
                // Solo pedidos que siguen sin cobrar: uno pagado y listo no está "sin cobrar".
                const overdue=cOrders.filter(o=>o.status==="listo"&&o.payment_status==="pending"&&(Date.now()-new Date(o.created_at).getTime())>20*60*1000);
                return overdue.length>0?(
                  <div style={{background:"#FEF3C7",border:"2px solid #D97706",borderRadius:12,padding:"12px 16px",marginBottom:14,display:"flex",alignItems:"center",gap:10}}>
                    <span style={{color:"#B45309",display:"flex"}}><IconClock size={22}/></span>
                    <div>
                      <p style={{fontSize:14,fontWeight:900,color:"#92400E",margin:0}}>
                        {overdue.length} {overdue.length===1?"pedido listo lleva":"pedidos listos llevan"} más de 20 min sin cobrar
                      </p>
                      <p style={{fontSize:12,fontWeight:600,color:"#B45309",margin:0}}>
                        {overdue.map(o=>o.table_label).join(" · ")}
                      </p>
                    </div>
                  </div>
                ):null;
              })()}

              {cOrders.length===0&&cLoading ? (
                <div style={{display:"flex",flexDirection:"column",gap:12}} aria-busy="true" aria-label="Cargando pedidos">
                  {[0,1,2].map(i=><div key={i} className="cb-skel" style={{height:104}}/>)}
                </div>
              ) : cOrders.filter(o=>o.payment_status==="pending"&&o.status!=="cancelado").length===0&&!cLoading ? (
                <div style={{textAlign:"center" as const,padding:"60px 20px"}}>
                  {tema && <div className="tema-asoma" style={{marginBottom:12,display:"inline-block",animation:"tema-flotar 3.6s ease-in-out infinite"}}><TemaIcon tema={tema} size={64}/></div>}
                  <p style={{fontWeight:800,fontSize:20,color:MUTED}}>Sin pedidos pendientes</p>
                  {tema && <p style={{fontSize:14,color:MUTED,marginTop:4}}>{tema.emptyLine}</p>}
                </div>
              ) : (
                <div style={{display:"flex",flexDirection:"column",gap:12}}>
                  {cOrders.filter(o=>o.payment_status==="pending"&&o.status!=="cancelado").map(o=>{
                    const time=new Date(o.created_at).toLocaleTimeString("es-EC",{hour:"2-digit",minute:"2-digit"});
                    return (
                      <button key={o.id} onClick={()=>openMesaModal(o.table_label)} style={{...card,padding:16,border:o.status==="listo"?`2px solid ${GREEN}`:`1px solid ${BORDER}`,
                        display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap" as const,width:"100%",textAlign:"left" as const,cursor:"pointer",fontFamily:FONT}}>
                        <div>
                          <p style={{fontSize:12,fontWeight:600,color:MUTED,marginBottom:4}}>#{o.order_number} · {time}</p>
                          <p style={{fontSize:22,fontWeight:900,color:DARK,marginBottom:2}}>{o.table_label}</p>
                          {o.customer_name && <p style={{fontSize:13,fontWeight:800,color:GOLD,marginBottom:4}}>{o.customer_name}</p>}
                          <span style={badge(o.status)}>{o.payment_status==="paid" ? (o.status==="listo" ? "Pagado · listo para entregar" : "Pagado · en preparación") : (o.status==="listo" ? "Pendiente · listo para entregar" : "Pendiente · en preparación")}</span>
                        </div>
                        <p style={{fontSize:"clamp(22px,3vw,28px)",fontWeight:900,color:RED}}>{$(o.total)}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Columna derecha sticky — resumen del día (solo desktop) */}
            <aside className="cashier-sidebar" style={{flexDirection:"column",gap:12,position:"sticky" as const,top:72}}>
              {(()=>{
                const paid=cOrders.filter(o=>o.payment_status==="paid");
                return (
                  <>
                    <div style={{...card,padding:16}}>
                      <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>Resumen del día</p>
                      <p style={{fontSize:32,fontWeight:900,color:DARK,lineHeight:1}}>{$(paid.reduce((s,o)=>s+o.total,0))}</p>
                      <p style={{fontSize:13,fontWeight:600,color:MUTED,marginTop:4,marginBottom:16}}>{paid.length} pedidos cobrados</p>
                      {[
                        {l:"Efectivo",k:"efectivo",bg:DARK,fg:"#fff"},
                        {l:"Tarjeta",k:"tarjeta",bg:CREAM2,fg:DARK},
                        {l:"Transferencia",k:"transferencia",bg:CREAM2,fg:DARK},
                      ].map(({l,k,bg,fg})=>(
                        <div key={l} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 12px",borderRadius:10,background:bg,marginBottom:6}}>
                          <span style={{fontSize:13,fontWeight:700,color:fg,opacity:0.8}}>{l}</span>
                          <span style={{fontSize:15,fontWeight:900,color:fg}}>{$(cPayBreakdown[k as keyof typeof cPayBreakdown])}</span>
                        </div>
                      ))}
                    </div>
                    <div style={{...card,padding:16}}>
                      <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>Últimos cobros</p>
                      {paid.slice(0,5).map(o=>(
                        <div key={o.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"8px 0",borderBottom:`1px solid ${BORDER}`}}>
                          <div>
                            <p style={{fontSize:13,fontWeight:700,color:DARK}}>#{o.order_number} · {o.table_label}</p>
                            <p style={{fontSize:11,fontWeight:600,color:MUTED}}>{new Date(o.created_at).toLocaleTimeString("es-EC",{hour:"2-digit",minute:"2-digit"})}</p>
                          </div>
                          <span style={{fontSize:14,fontWeight:900,color:GREEN}}>{$(o.total)}</span>
                        </div>
                      ))}
                      {paid.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin cobros aún</p>}
                    </div>
                  </>
                );
              })()}
            </aside>
          </div>
        </div>
      )}

      {/* ── ADMIN ──────────────────────────────────────────────── */}
      {screen==="admin" && (
        <div style={{padding:16,maxWidth:1200,margin:"0 auto",width:"100%"}}>
          {tema && <TemaHero tema={tema} compact/>}
          <h1 style={{fontSize:"clamp(26px,4vw,36px)",fontWeight:900,letterSpacing:"-0.02em",color:DARK,lineHeight:1.1,marginBottom:12}}>Administración</h1>
          {/* Secciones: una sola línea tipo carrusel, fija arriba al hacer scroll */}
          <div style={{position:"sticky" as const,top:56,zIndex:20,margin:"0 -16px 18px",padding:"8px 16px",background:"rgba(237,224,206,0.94)",WebkitBackdropFilter:"blur(10px)",backdropFilter:"blur(10px)",borderBottom:`1px solid rgba(196,168,130,0.45)`}}>
            <NavPills ariaLabel="Secciones de administración" active={adminSection}
              onChange={k=>{ haptic(); openAdminSection(k); }}
              items={[
                {key:"stats",label:"Reportes",icon:<IconChart size={17}/>},
                {key:"times",label:"Tiempos",icon:<IconClock size={17}/>},
                {key:"history",label:"Pedidos",icon:<IconList size={17}/>},
                {key:"expenses",label:"Gastos",icon:<IconWallet size={17}/>},
                {key:"products",label:"Productos",icon:<IconTag size={17}/>},
                {key:"carta",label:"Carta",icon:<IconQr size={17}/>},
                {key:"notes",label:"Notas",icon:<IconNote size={17}/>},
                {key:"inventory",label:"Inventario",icon:<IconBox size={17}/>},
                {key:"waste",label:"Mermas",icon:<IconFlame size={17}/>},
                {key:"users",label:"Usuarios",icon:<IconUsers size={17}/>},
                {key:"config",label:"Config",icon:<IconSettings size={17}/>},
              ]}/>
          </div>

          {adminSection==="stats" && (
            <div>
              {/* Selector período */}
              {renderPeriodPicker(loadAdminStats, (
                <button disabled={!adminStats} onClick={()=>{
                    const s = adminStats!;
                    const ingresos = s.todayRevenue, gastos = s.expensesTotal, fijos = s.fixedTotal, mermas = s.wasteTotal, consumoPersonal = s.staffTotal;
                    const utilidad = ingresos - gastos - fijos - mermas - consumoPersonal;
                    const rows: (string|number)[][] = [];
                    rows.push(["Reporte", periodLabel()]);
                    rows.push([]);
                    rows.push(["Resumen"]);
                    rows.push(["Facturado", ingresos.toFixed(2)]);
                    rows.push(["Pedidos", s.todayCount]);
                    rows.push(["Ticket promedio", (s.todayCount?ingresos/s.todayCount:0).toFixed(2)]);
                    rows.push(["Efectivo", s.payBreakdown.efectivo.toFixed(2)]);
                    rows.push(["Tarjeta", s.payBreakdown.tarjeta.toFixed(2)]);
                    rows.push(["Transferencia", s.payBreakdown.transferencia.toFixed(2)]);
                    rows.push([]);
                    rows.push(["Utilidad"]);
                    rows.push(["Ingresos (cobrado)", ingresos.toFixed(2)]);
                    rows.push(["Gastos del período", gastos.toFixed(2)]);
                    if (adminMode==="month") rows.push(["Gastos fijos mensuales", fijos.toFixed(2)]);
                    rows.push(["Mermas (valor de venta)", mermas.toFixed(2)]);
                    rows.push(["Consumo de personal (valor de venta)", consumoPersonal.toFixed(2)]);
                    rows.push(["Utilidad", utilidad.toFixed(2)]);
                    rows.push([]);
                    rows.push(["¿A dónde se va la plata?"]);
                    rows.push(["Categoría","Monto"]);
                    [...s.expenseBreakdown,
                      ...(adminMode==="month"&&s.fixedTotal>0?[{name:"Gastos fijos (mensual)",amount:s.fixedTotal}]:[]),
                      ...(s.wasteTotal>0?[{name:"Mermas",amount:s.wasteTotal}]:[]),
                      ...(s.staffTotal>0?[{name:"Consumo de personal",amount:s.staffTotal}]:[]),
                    ].sort((a,b)=>b.amount-a.amount).forEach(r=>rows.push([r.name, r.amount.toFixed(2)]));
                    rows.push([]);
                    rows.push(["¿De dónde vienen las ventas?"]);
                    rows.push(["Categoría","Unidades vendidas","Facturado"]);
                    s.categoryBreakdown.forEach(r=>rows.push([r.name, r.qty, r.revenue.toFixed(2)]));
                    s.categoryBreakdown.forEach(r=>{
                      rows.push([]);
                      rows.push([`Productos — ${r.name}`]);
                      rows.push(["Producto","Unidades vendidas","Facturado","% del total de categoría"]);
                      r.products.forEach(p=>rows.push([p.name, p.qty, p.revenue.toFixed(2), `${r.revenue?Math.round(p.revenue/r.revenue*100):0}%`]));
                    });
                    rows.push([]);
                    rows.push(["Top productos"]);
                    rows.push(["Producto","Unidades","Facturado"]);
                    s.topProducts.forEach(p=>rows.push([p.name, p.qty, p.revenue.toFixed(2)]));
                    rows.push([]);
                    rows.push(["Ventas por hora"]);
                    rows.push(["Hora","Facturado"]);
                    s.hourlyData.forEach((v,h)=>rows.push([`${h}:00`, v.toFixed(2)]));
                    if (adminMode!=="day") {
                      rows.push([]);
                      rows.push(["Ventas por día de la semana"]);
                      rows.push(["Día","Facturado"]);
                      ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"].forEach((l,i)=>rows.push([l, s.weekdayData[i].toFixed(2)]));
                    }
                    downloadCSV(`cabane-reportes-${periodLabel()}.csv`, rows);
                  }}
                  style={{...btn(CREAM2,DARK,!adminStats),height:44,padding:"0 14px",fontSize:13,border:`1px solid ${BORDER}`}}>
                  <IconDownload size={16}/> Exportar CSV
                </button>
              ))}

              {/* Métricas principales */}
              {!adminStats && adminLoading ? (
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:10,marginBottom:20}} aria-busy="true" aria-label="Cargando reportes">
                  {[0,1,2,3,4,5].map(i=><div key={i} className="cb-skel" style={{height:86,borderRadius:14}}/>)}
                </div>
              ) : (()=>{
                const rev = adminStats?.todayRevenue||0;
                const count = adminStats?.todayCount||0;
                const prev = adminStats?.prevRevenue||0;
                const prevCount = adminStats?.prevCount||0;
                const pct = (now:number, before:number) => before>0 ? ((now-before)/before)*100 : null;
                const vs = adminMode==="day"?"vs día anterior":adminMode==="week"?"vs semana anterior":adminMode==="month"?"vs mes anterior":"vs período anterior";
                return (
                  <div className="stats-kpis" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:10,marginBottom:20}}>
                    {/* Colores de la marca, como antes: vino · oscuro · vino-marrón */}
                    <StatTile hero tone={RED} label={`Facturado · ${periodLabel()}`} value={$(rev)} delta={pct(rev,prev)} deltaLabel={vs}/>
                    <StatTile tone={DARK} label="Pedidos cobrados" value={String(count)} delta={pct(count,prevCount)} deltaLabel={vs}/>
                    <StatTile tone="#4A3540" label="Ticket promedio" value={$(count?rev/count:0)} delta={pct(count?rev/count:0, prevCount?prev/prevCount:0)} deltaLabel={vs}/>
                  </div>
                );
              })()}

              <div className="stats-2col">
              <div className="stats-left">
              <div className="stats-left-core">
              {/* Cómo pagaron: parte de un total → barra apilada + leyenda con valores */}
              <div style={{...card,padding:16,marginBottom:20}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>Cómo pagaron</p>
                <ShareBar format={$} parts={[
                  {name:"Efectivo",value:adminStats?.payBreakdown.efectivo||0,color:CATEGORICAL[0]},
                  {name:"Tarjeta",value:adminStats?.payBreakdown.tarjeta||0,color:CATEGORICAL[1]},
                  {name:"Transferencia",value:adminStats?.payBreakdown.transferencia||0,color:CATEGORICAL[2]},
                ]}/>
              </div>

              {/* Utilidad del período */}
              {(()=>{
                const ingresos = adminStats?.todayRevenue||0;
                const gastos = adminStats?.expensesTotal||0;
                const fijos = adminStats?.fixedTotal||0;
                const mermas = adminStats?.wasteTotal||0;
                const consumoPersonal = adminStats?.staffTotal||0;
                const utilidad = ingresos - gastos - fijos - mermas - consumoPersonal;
                return (
                  <div style={{...card,padding:16,marginBottom:20}}>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>
                      Utilidad — {adminMode==="day"?"día":adminMode==="week"?"semana":adminMode==="month"?"mes":"período"} {periodLabel()}
                    </p>
                    {[
                      {l:"Ingresos (cobrado)",v:ingresos,c:GREEN,sign:"+"},
                      {l:"Gastos del período",v:gastos,c:ALERT_RED,sign:"−"},
                      ...(adminMode==="month"?[{l:"Gastos fijos mensuales",v:fijos,c:ALERT_RED,sign:"−"}]:[]),
                      {l:"Mermas (valor de venta)",v:mermas,c:ALERT_RED,sign:"−"},
                      {l:"Consumo de personal (valor de venta)",v:consumoPersonal,c:ALERT_RED,sign:"−"},
                    ].map(({l,v,c,sign})=>(
                      <div key={l} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"7px 0",borderBottom:`1px solid ${BORDER}44`}}>
                        <span style={{fontSize:13,fontWeight:600,color:MUTED}}>{l}</span>
                        <span style={{fontSize:14,fontWeight:800,color:c}}>{sign}{$(v)}</span>
                      </div>
                    ))}
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"12px 14px",marginTop:10,borderRadius:10,
                      background:utilidad>=0?"rgba(47,125,50,0.1)":"#FFEBEE",border:`1.5px solid ${utilidad>=0?GREEN:ALERT_RED}`}}>
                      <span style={{fontSize:14,fontWeight:800,color:DARK}}>Utilidad</span>
                      <span style={{fontSize:22,fontWeight:900,color:utilidad>=0?GREEN:ALERT_RED}}>{$(utilidad)}</span>
                    </div>
                    {adminMode!=="month" && <p style={{fontSize:11,fontWeight:600,color:MUTED,marginTop:8}}>Los gastos fijos (alquiler, servicios…) solo se restan en el reporte mensual.</p>}
                  </div>
                );
              })()}

              {/* ¿A dónde se va la plata? */}
              {(()=>{
                const rows = [...(adminStats?.expenseBreakdown||[])];
                if (adminMode==="month" && (adminStats?.fixedTotal||0)>0) rows.push({name:"Gastos fijos (mensual)",amount:adminStats!.fixedTotal});
                if ((adminStats?.wasteTotal||0)>0) rows.push({name:"Mermas",amount:adminStats!.wasteTotal});
                if ((adminStats?.staffTotal||0)>0) rows.push({name:"Consumo de personal",amount:adminStats!.staffTotal});
                rows.sort((a,b)=>b.amount-a.amount);
                const total = rows.reduce((s,r)=>s+r.amount,0);
                return (
                  <div style={{...card,padding:16,marginBottom:20}}>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>¿A dónde se va la plata?</p>
                    {rows.length===0 ? (
                      <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin gastos registrados en este período</p>
                    ) : (
                      <div style={{display:"flex",flexDirection:"column" as const,gap:10}}>
                        {rows.map(r=>(
                          <div key={r.name}>
                            <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                              <span style={{fontSize:13,fontWeight:700,color:DARK}}>{r.name}</span>
                              <span style={{fontSize:13,fontWeight:900,color:DARK}}>{$(r.amount)} <span style={{color:MUTED,fontWeight:700}}>({total?Math.round(r.amount/total*100):0}%)</span></span>
                            </div>
                            <div style={{height:8,background:CREAM,borderRadius:4,overflow:"hidden"}}>
                              <div style={{height:"100%",width:`${total?(r.amount/total)*100:0}%`,background:"#5E4A40",borderRadius:4}}/>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Cierre de caja del día */}
              {adminMode==="day" && (
                <div style={{...card,padding:16,marginBottom:20}}>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>Cierre de caja — {adminDate}</p>
                  {!dayClosure ? (
                    <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin cierre registrado ese día (se hace desde la pantalla de Caja)</p>
                  ) : (
                    <>
                      {[
                        {l:"Efectivo esperado (sistema)",v:$(dayClosure.expected_cash)},
                        {l:"Efectivo contado",v:$(dayClosure.counted_cash)},
                      ].map(({l,v})=>(
                        <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"7px 0",borderBottom:`1px solid ${BORDER}44`}}>
                          <span style={{fontSize:13,fontWeight:600,color:MUTED}}>{l}</span>
                          <span style={{fontSize:14,fontWeight:800,color:DARK}}>{v}</span>
                        </div>
                      ))}
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",marginTop:10,borderRadius:10,
                        background:Math.abs(dayClosure.difference)<0.01?"rgba(47,125,50,0.1)":"#FFEBEE",
                        border:`1.5px solid ${Math.abs(dayClosure.difference)<0.01?GREEN:ALERT_RED}`}}>
                        <span style={{fontSize:13,fontWeight:800,color:DARK}}>Diferencia</span>
                        <span style={{fontSize:18,fontWeight:900,color:Math.abs(dayClosure.difference)<0.01?GREEN:ALERT_RED}}>
                          {dayClosure.difference>0?"+":""}{$(dayClosure.difference)}
                        </span>
                      </div>
                      <p style={{fontSize:11,fontWeight:600,color:MUTED,marginTop:8}}>
                        {dayClosure.closer_name?`Cerrado por ${dayClosure.closer_name}`:""}{dayClosure.notes?` · "${dayClosure.notes}"`:""}
                      </p>
                    </>
                  )}
                </div>
              )}
              </div>

              <div className="stats-charts">
              {/* Gráfica ventas por hora: solo el horario con ventas (± 1 h) */}
              <div style={{...card,padding:16,marginTop:16}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Ventas por hora — {periodLabel()}</p>
                {(()=>{
                  const data = adminStats?.hourlyData||Array(24).fill(0);
                  const withSales = data.map((v:number,h:number)=>v>0?h:-1).filter((h:number)=>h>=0);
                  let from = withSales.length ? Math.max(0, withSales[0]-1) : 8;
                  let to = withSales.length ? Math.min(23, withSales[withSales.length-1]+1) : 22;
                  if (to-from < 7) { from = Math.max(0, Math.min(from, to-7)); to = Math.min(23, from+7); }
                  const slots = Array.from({length:to-from+1},(_,i)=>from+i);
                  return (
                    <ColumnChart ariaLabel="Ventas por hora" format={$} everyNthLabel={slots.length>12?2:1}
                      data={slots.map(h=>({label:`${h}h`,long:`${h}:00 a ${h+1}:00`,value:data[h]}))}/>
                  );
                })()}
              </div>

              {/* Ventas por día de la semana — qué días conviene reforzar */}
              {adminMode!=="day" && (()=>{
                const data = adminStats?.weekdayData||Array(7).fill(0);
                const labels = ["Lun","Mar","Mié","Jue","Vie","Sáb","Dom"];
                const long = ["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado","Domingo"];
                return (
                  <div style={{...card,padding:16,marginTop:16}}>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Ventas por día de la semana</p>
                    <ColumnChart ariaLabel="Ventas por día de la semana" format={$} height={160}
                      data={data.map((v:number,i:number)=>({label:labels[i],long:long[i],value:v}))}/>
                  </div>
                );
              })()}
              </div>
              </div>

              <div className="stats-right">
              {/* Ventas por categoría — de dónde vienen las ganancias */}
              {(()=>{
                const rows = adminStats?.categoryBreakdown||[];
                const total = rows.reduce((s,r)=>s+r.revenue,0);
                const selectedCategory = rows.find(r=>r.name===selectedReportCategory);
                if (!rows.length) return null;
                return (
                  <div style={{...card,padding:16,marginBottom:16}}>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>¿De dónde vienen las ventas?</p>
                    <div style={{display:"flex",flexDirection:"column" as const,gap:10}}>
                      {rows.map((r,i)=>(
                        <button key={r.name} onClick={()=>setSelectedReportCategory(selectedReportCategory===r.name?null:r.name)} style={{background:"transparent",textAlign:"left",padding:0}}>
                          <div style={{display:"flex",justifyContent:"space-between",marginBottom:4}}>
                            <span style={{fontSize:13,fontWeight:700,color:DARK}}>{r.name}</span>
                            <span style={{fontSize:13,fontWeight:900,color:DARK}}>{r.qty} {r.qty===1?"ud":"uds"} · {$(r.revenue)} <span style={{color:MUTED,fontWeight:700}}>({total?Math.round(r.revenue/total*100):0}%)</span></span>
                          </div>
                          <div style={{height:8,background:CREAM,borderRadius:4,overflow:"hidden"}}>
                            <div style={{height:"100%",width:`${total?(r.revenue/total)*100:0}%`,background:SERIES,opacity:i===0?1:0.7,borderRadius:4}}/>
                          </div>
                        </button>
                      ))}
                      {selectedCategory && <div style={{marginTop:4,paddingTop:12,borderTop:`1px solid ${BORDER}`}}>
                        <p style={{fontSize:12,fontWeight:800,color:DARK,marginBottom:8}}>Productos de {selectedCategory.name}</p>
                        {selectedCategory.products.map(p=>(
                          <div key={p.name} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 0",borderBottom:`1px solid ${CREAM}`}}>
                            <span style={{flex:1,fontSize:13,fontWeight:700,color:DARK}}>{p.name}</span>
                            <span style={{fontSize:12,fontWeight:700,color:MUTED}}>{p.qty} {p.qty===1?"ud":"uds"}</span>
                            <span style={{fontSize:13,fontWeight:900,color:RED}}>{$(p.revenue)}</span>
                            <span style={{fontSize:12,fontWeight:700,color:MUTED}}>{selectedCategory.revenue?Math.round(p.revenue/selectedCategory.revenue*100):0}%</span>
                          </div>
                        ))}
                      </div>}
                    </div>
                  </div>
                );
              })()}

              {/* Top productos */}
              <div style={{...card,padding:16}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Top productos</p>
                {(adminStats?.topProducts||[]).length===0 ? (
                  <p style={{fontSize:14,color:MUTED,fontWeight:600}}>Sin datos aún</p>
                ) : (
                  <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
                    {(adminStats?.topProducts||[]).map((p,i)=>(
                      <div key={p.name} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 12px",background:i===0?`rgba(122,30,58,0.06)`:CREAM,borderRadius:10}}>
                        <span style={{fontSize:13,fontWeight:900,color:MUTED,minWidth:20}}>{i+1}</span>
                        <span style={{flex:1,fontSize:14,fontWeight:700,color:DARK}}>{p.name}</span>
                        <span style={{fontSize:13,fontWeight:700,color:MUTED}}>{p.qty} {p.qty===1?"ud":"uds"}</span>
                        <span style={{fontSize:15,fontWeight:900,color:RED}}>{$(p.revenue)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              </div>
              </div>
            </div>
          )}

          {adminSection==="carta" && <AdminCarta db={getDB()} adminFetch={adminFetch}/>}

          {adminSection==="products" && (
            <div className="admin-2col">
              {/* Agregar producto (plegado en el teléfono) */}
              <div className="admin-side">
              <button className="add-toggle" aria-expanded={addProdOpen} onClick={()=>{haptic();setAddProdOpen(v=>!v);}}
                style={{...btn(addProdOpen?CREAM2:DARK,addProdOpen?DARK:"#fff"),width:"100%",height:50,gap:6,marginBottom:12}}>
                {addProdOpen?<><IconClose size={17}/> Cerrar formulario</>:<><IconPlus size={17}/> Agregar producto</>}
              </button>
              <div className={`add-collapsible${addProdOpen?"":" is-collapsed"}`} style={{...card,padding:16,marginBottom:20}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Agregar producto</p>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
                  <input placeholder="Nombre" value={newProd.name} onChange={e=>setNewProd(p=>({...p,name:e.target.value}))}
                    style={{padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                  <input placeholder="Precio" type="number" value={newProd.price} onChange={e=>setNewProd(p=>({...p,price:e.target.value}))}
                    style={{padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                </div>
                <select value={newProd.category} onChange={e=>setNewProd(p=>({...p,category:e.target.value}))}
                  style={{width:"100%",padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none",marginBottom:10}}>
                  {catList.map(c=><option key={c} value={c}>{c}</option>)}
                </select>
                <textarea placeholder="Qué lleva (sale en la carta del cliente) — ej: Pan artesanal, pollo a la plancha, queso gouda, lechuga y tomate"
                  value={newProd.description} onChange={e=>setNewProd(p=>({...p,description:e.target.value}))}
                  rows={2} style={{width:"100%",padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,
                    fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none",marginBottom:10,resize:"vertical" as const}}/>
                <button onClick={addProduct} disabled={!newProd.name||!newProd.price}
                  style={{...btn(RED,"#fff",!newProd.name||!newProd.price),width:"100%",height:48}}>
                  Agregar producto
                </button>
              </div>
              </div>

              {/* Lista productos: buscador, filtro por categoría, interruptor y edición en ventana */}
              {(()=>{
                const q = prodSearch.trim().toLocaleLowerCase("es");
                const cats = catsFor(adminProducts).filter(c=>adminProducts.some(p=>p.category===c));
                const isActive = (p: Product) => (p as Product & {is_active?:boolean}).is_active!==false;
                const filtered = adminProducts.filter(p=>(prodCat==="__todas"||p.category===prodCat) && (!q || p.name.toLocaleLowerCase("es").includes(q) || (p.description||"").toLocaleLowerCase("es").includes(q)));
                const inactive = adminProducts.filter(p=>!isActive(p)).length;
                return (
                  <div style={{...card,padding:16,minWidth:0}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:10,marginBottom:12,flexWrap:"wrap" as const}}>
                      <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em"}}>Productos ({adminProducts.length})</p>
                      {inactive>0 && <span style={{fontSize:12,fontWeight:800,color:MUTED}}>{inactive} desactivado{inactive>1?"s":""}</span>}
                    </div>
                    <div style={{position:"relative" as const,marginBottom:10}}>
                      <span style={{position:"absolute" as const,left:13,top:"50%",transform:"translateY(-50%)",color:MUTED,display:"flex",pointerEvents:"none"}}><IconSearch size={17}/></span>
                      <input type="search" placeholder="Buscar producto…" aria-label="Buscar producto" value={prodSearch} onChange={e=>setProdSearch(e.target.value)}
                        style={{width:"100%",height:46,padding:"0 14px 0 40px",borderRadius:12,border:`1.5px solid ${prodSearch?RED:BORDER}`,fontSize:15,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                    </div>
                    <div style={{marginBottom:12}}>
                      <NavPills size="sm" ariaLabel="Filtrar por categoría" active={prodCat} onChange={k=>{haptic();setProdCat(k);}}
                        items={[{key:"__todas",label:"Todas",badge:adminProducts.length},...cats.map(c=>({key:c,label:c,badge:adminProducts.filter(p=>p.category===c).length}))]}/>
                    </div>
                    {filtered.length===0 && <p style={{fontSize:14,fontWeight:700,color:MUTED,padding:"14px 0"}}>No hay productos que coincidan.</p>}
                    <div style={{display:"flex",flexDirection:"column" as const,gap:6}}>
                      {catsFor(filtered).filter(c=>filtered.some(p=>p.category===c)).map(cat=>(
                        <div key={cat}>
                          {prodCat==="__todas" && <p style={{fontSize:11,fontWeight:800,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",padding:"10px 0 6px"}}>{cat}</p>}
                          {filtered.filter(p=>p.category===cat).map(p=>(
                            <div key={p.id} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 6px 8px 12px",background:isActive(p)?"#fff":CREAM,border:`1px solid ${isActive(p)?"rgba(196,168,130,0.5)":"transparent"}`,borderRadius:12,marginBottom:6}}>
                              <div style={{flex:1,minWidth:0,opacity:isActive(p)?1:0.55}}>
                                <p style={{fontSize:15,fontWeight:800,color:DARK,lineHeight:1.25}}>{p.name}</p>
                                {p.description && <p style={{fontSize:12,fontWeight:600,color:MUTED,whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis"}}>{p.description}</p>}
                              </div>
                              <span style={{fontSize:15,fontWeight:900,color:RED,flexShrink:0,opacity:isActive(p)?1:0.55}}>{$(p.price)}</span>
                              <Switch checked={isActive(p)} label={`${isActive(p)?"Desactivar":"Activar"} ${p.name}`}
                                onChange={()=>{haptic();toggleProduct(p.id,isActive(p));toast(`${p.name}: ${isActive(p)?"oculto del menú":"visible en el menú"}`,"info");}}/>
                              <button onClick={()=>setEditProd({id:p.id,name:p.name,category:p.category,price:String(p.price),description:p.description||""})}
                                aria-label={`Editar ${p.name}`} className="cb-icon-btn" style={{background:CREAM2}}>
                                <IconSettings size={17}/>
                              </button>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {adminSection==="inventory" && (() => {
            const stockColor = (i:Ingredient) => i.stock_current < i.stock_min ? "#C62828" : i.stock_current < i.stock_min*2 ? "#D4A000" : "#2E7D32";
            const stockLabel = (i:Ingredient) => i.stock_current < i.stock_min ? "Reponer ya" : i.stock_current < i.stock_min*2 ? "Stock bajo" : "OK";
            const prodRecipes = recipes.filter(r=>r.product_id===recipeProductId);
            return (
              <div>
                {/* Tabs */}
                <div style={{display:"flex",gap:8,marginBottom:16,alignItems:"center"}}>
                  <div style={{flex:"0 1 280px",minWidth:0}}>
                    <NavPills size="sm" stretch ariaLabel="Inventario" active={invTab} onChange={k=>{haptic();setInvTab(k);}}
                      items={[{key:"stock",label:"Stock"},{key:"recetas",label:"Recetas"}]}/>
                  </div>
                  <button onClick={loadInventory} aria-label="Actualizar inventario" style={{...btn(CREAM2,DARK),height:44,width:44,padding:0}}><IconRefresh size={17}/></button>
                </div>

                {invTab==="stock" && (() => {
                  const critical = ingredients.filter(i=>i.stock_current < i.stock_min);
                  const low = ingredients.filter(i=>i.stock_current >= i.stock_min && i.stock_current < i.stock_min*2);
                  const ok = ingredients.filter(i=>i.stock_current >= i.stock_min*2);
                  const sorted = [...critical, ...low, ...ok];
                  const normalizedIngredientSearch = ingredientSearch.trim().toLocaleLowerCase("es");
                  const filteredSorted = normalizedIngredientSearch
                    ? sorted.filter(i=>i.name.toLocaleLowerCase("es").includes(normalizedIngredientSearch))
                    : sorted;

                  const sendWhatsApp = (mode:"critical"|"critical+low"|"all") => {
                    const date = new Date().toLocaleDateString("es-EC",{day:"2-digit",month:"2-digit",year:"numeric"});
                    let text = `🛒 *Lista de compras — Cabane Sandwiches*\n📅 ${date}\n\n`;
                    const toSend = mode==="critical" ? critical : mode==="critical+low" ? [...critical,...low] : sorted.filter(i=>i.stock_current < i.stock_min*2);
                    if (critical.length && (mode==="critical"||mode==="critical+low"||mode==="all")) {
                      const list = (mode==="critical"?critical:critical).filter(i=>toSend.includes(i));
                      if (list.length) { text += `🔴 *URGENTE — Reponer ya:*\n`; list.forEach(i=>{text+=`• ${i.name}: ${i.stock_current} ${i.unit} (mín ${i.stock_min})\n`;}); text+="\n"; }
                    }
                    if (low.length && mode!=="critical") {
                      const list = low.filter(i=>toSend.includes(i));
                      if (list.length) { text += `🟡 *Stock bajo:*\n`; list.forEach(i=>{text+=`• ${i.name}: ${i.stock_current} ${i.unit} (mín ${i.stock_min})\n`;}); text+="\n"; }
                    }
                    if (mode==="all" && ok.length) { text += `✅ *OK:*\n`; ok.forEach(i=>{text+=`• ${i.name}: ${i.stock_current} ${i.unit}\n`;}); text+="\n"; }
                    text += `_Enviado desde el sistema de Cabane_`;
                    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`,"_blank");
                  };

                  return (
                    <div>
                      {/* Tarjetas resumen */}
                      <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:10,marginBottom:16}}>
                        {[
                          {label:"Reponer ya",count:critical.length,bg:"#C62828",fg:"#fff"},
                          {label:"Stock bajo",count:low.length,bg:"#D4A000",fg:"#fff"},
                          {label:"OK",count:ok.length,bg:"#2E7D32",fg:"#fff"},
                        ].map(({label,count,bg,fg})=>(
                          <div key={label} style={{background:bg,borderRadius:14,padding:"14px 16px",textAlign:"center" as const}}>
                            <p style={{fontSize:28,fontWeight:900,color:fg,lineHeight:1}}>{count}</p>
                            <p style={{fontSize:11,fontWeight:700,color:fg,opacity:0.8,textTransform:"uppercase" as const,letterSpacing:"0.08em",marginTop:4}}>{label}</p>
                          </div>
                        ))}
                      </div>

                      <div className="admin-2col-r">
                      <div>
                      {/* Banner alerta crítica */}
                      {critical.length>0 && (
                        <div style={{background:"#FFEBEE",border:"1.5px solid #C62828",borderRadius:12,padding:"12px 16px",marginBottom:16,display:"flex",alignItems:"center",gap:10}}>
                          <span style={{color:"#C62828",display:"flex"}}><IconInfo size={20}/></span>
                          <span style={{fontSize:13,fontWeight:700,color:"#C62828",flex:1}}>
                            {critical.length} ingrediente{critical.length>1?"s":""} agotado{critical.length>1?"s":""}: {critical.map(i=>i.name).join(", ")}
                          </span>
                        </div>
                      )}

                      {/* Enviar por WhatsApp */}
                      {(critical.length>0||low.length>0) && (
                        <div style={{...card,padding:14,marginBottom:16}}>
                          <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:10}}>Enviar lista por WhatsApp</p>
                          <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
                            {critical.length>0 && (
                              <button onClick={()=>sendWhatsApp("critical")}
                                style={{display:"flex",alignItems:"center",gap:6,padding:"8px 14px",borderRadius:10,border:"none",cursor:"pointer",background:"#C62828",color:"#fff",fontSize:13,fontWeight:700,fontFamily:FONT}}>
                                <IconShare size={15}/> Solo urgentes ({critical.length})
                              </button>
                            )}
                            {(critical.length>0||low.length>0) && (
                              <button onClick={()=>sendWhatsApp("critical+low")}
                                style={{display:"flex",alignItems:"center",gap:6,padding:"8px 14px",borderRadius:10,border:"none",cursor:"pointer",background:"#D4A000",color:"#fff",fontSize:13,fontWeight:700,fontFamily:FONT}}>
                                <IconShare size={15}/> Urgentes + bajos ({critical.length+low.length})
                              </button>
                            )}
                            <button onClick={()=>sendWhatsApp("all")}
                              style={{display:"flex",alignItems:"center",gap:6,padding:"8px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,cursor:"pointer",background:CARD,color:DARK,fontSize:13,fontWeight:700,fontFamily:FONT}}>
                              <IconShare size={15}/> Lista completa
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Lista ingredientes */}
                      <div style={{...card,padding:16,marginBottom:20}}>
                        <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>
                          Ingredientes ({ingredients.length}) — ordenados por urgencia
                        </p>
                        <div style={{display:"flex",gap:8,alignItems:"center",marginBottom:14}}>
                          <input aria-label="Buscar ingrediente" placeholder="Buscar ingrediente…" value={ingredientSearch} onChange={e=>setIngredientSearch(e.target.value)}
                            style={{flex:1,padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                          {ingredientSearch && <button onClick={()=>setIngredientSearch("")} style={{...btn(CREAM2,DARK),height:38,padding:"0 12px",fontSize:12}}>Limpiar</button>}
                        </div>
                        {ingredients.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin ingredientes — agrega el primero abajo</p>}
                        {ingredients.length>0 && filteredSorted.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>No hay ingredientes que coincidan con “{ingredientSearch}”.</p>}
                        <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
                          {filteredSorted.map(ingr=>{
                            const pct = Math.min(100, (ingr.stock_current / (ingr.stock_min*2))*100);
                            const isRestock = restockId===ingr.id;
                            const isEdit = editIngr?.id===ingr.id;
                            const open = isRestock||isEdit;
                            return (
                              <div key={ingr.id} style={{border:`2px solid ${stockColor(ingr)}22`,borderRadius:open?"12px 12px 0 0":"12px",overflow:"hidden"}}>
                                {/* Fila principal */}
                                <div style={{display:"flex",alignItems:"center",gap:10,padding:"12px 14px",background:"#fff",borderLeft:`4px solid ${stockColor(ingr)}`,flexWrap:"wrap" as const}}>
                                  <div style={{flex:"1 1 200px",minWidth:0}}>
                                    <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap" as const}}>
                                      <span style={{fontSize:14,fontWeight:800,color:DARK,lineHeight:1.3}}>{ingr.name}</span>
                                      <span style={{fontSize:11,fontWeight:700,color:stockColor(ingr),background:`${stockColor(ingr)}18`,borderRadius:20,padding:"2px 8px",whiteSpace:"nowrap" as const,flexShrink:0}}>{stockLabel(ingr)}</span>
                                    </div>
                                    {/* Barra de progreso */}
                                    <div style={{height:6,background:CREAM,borderRadius:4,overflow:"hidden",marginBottom:4}}>
                                      <div style={{height:"100%",width:`${pct}%`,background:stockColor(ingr),borderRadius:4,transition:"width 0.3s"}}/>
                                    </div>
                                    <span style={{fontSize:12,fontWeight:600,color:MUTED}}>{ingr.stock_current} {ingr.unit} · mín {ingr.stock_min}</span>
                                  </div>
                                  <div style={{display:"flex",gap:6,flexShrink:0,marginLeft:"auto"}}>
                                    <button onClick={()=>{setRestockId(isRestock?null:ingr.id);setRestockAmt("");setEditIngr(null);}}
                                      style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:`1px solid ${BORDER}`,cursor:"pointer",background:isRestock?GREEN:CREAM2,color:isRestock?"#fff":DARK}}>
                                      {isRestock?"✕":"+ Stock"}
                                    </button>
                                    <button onClick={()=>{setEditIngr(isEdit?null:{id:ingr.id,name:ingr.name,unit:ingr.unit,stock_min:String(ingr.stock_min)});setRestockId(null);setRestockAmt("");}}
                                      style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:`1px solid ${BORDER}`,cursor:"pointer",background:isEdit?GOLD:CREAM2,color:isEdit?"#fff":DARK}}>
                                      {isEdit?"✕":"Editar"}
                                    </button>
                                    <button onClick={()=>deleteIngredient(ingr.id)}
                                      style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>
                                      ✕
                                    </button>
                                  </div>
                                </div>
                                {/* Panel restock */}
                                {isRestock && (
                                  <div style={{background:CARD,borderTop:`1.5px solid ${BORDER}`,padding:"10px 14px",display:"flex",gap:8,alignItems:"center"}}>
                                    <span style={{fontSize:13,fontWeight:700,color:GREEN}}>+ Agregar stock:</span>
                                    <input type="number" placeholder="Cantidad" value={restockAmt} onChange={e=>setRestockAmt(e.target.value)}
                                      style={{flex:1,padding:"8px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                                    <span style={{fontSize:13,fontWeight:600,color:MUTED}}>{ingr.unit}</span>
                                    <button onClick={doRestock} disabled={!restockAmt}
                                      style={{...btn(GREEN,"#fff",!restockAmt),padding:"0 16px",height:38,fontSize:13}}>Guardar</button>
                                  </div>
                                )}
                                {/* Panel editar */}
                                {isEdit && editIngr && (
                                  <div style={{background:CARD,borderTop:`1.5px solid ${BORDER}`,padding:"12px 14px"}}>
                                    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8,marginBottom:10}}>
                                      <input placeholder="Nombre" value={editIngr.name} onChange={e=>setEditIngr(ei=>ei?{...ei,name:e.target.value}:ei)}
                                        style={{padding:"8px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                                      <input placeholder="Unidad" value={editIngr.unit} onChange={e=>setEditIngr(ei=>ei?{...ei,unit:e.target.value}:ei)}
                                        style={{padding:"8px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                                      <input type="number" placeholder="Mínimo" value={editIngr.stock_min} onChange={e=>setEditIngr(ei=>ei?{...ei,stock_min:e.target.value}:ei)}
                                        style={{padding:"8px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                                    </div>
                                    <button onClick={saveEditIngr} style={{...btn(GOLD,"#fff"),width:"100%",height:40,fontSize:13}}>Guardar cambios</button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      </div>

                      {/* Agregar ingrediente */}
                      <div className="admin-side">
                      <div style={{...card,padding:16}}>
                        <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Agregar ingrediente</p>
                        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:8}}>
                          <input placeholder="Nombre" value={newIngr.name} onChange={e=>setNewIngr(n=>({...n,name:e.target.value}))}
                            style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                          <input placeholder="Unidad (porciones, litros, kg…)" value={newIngr.unit} onChange={e=>setNewIngr(n=>({...n,unit:e.target.value}))}
                            style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                          <input type="number" placeholder="Stock inicial" value={newIngr.stock_current} onChange={e=>setNewIngr(n=>({...n,stock_current:e.target.value}))}
                            style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                          <input type="number" placeholder="Mínimo para alertar" value={newIngr.stock_min} onChange={e=>setNewIngr(n=>({...n,stock_min:e.target.value}))}
                            style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                        </div>
                        <button onClick={addIngredient} disabled={!newIngr.name||!newIngr.stock_current}
                          style={{...btn(RED,"#fff",!newIngr.name||!newIngr.stock_current),width:"100%",height:44,fontSize:13}}>
                          Agregar ingrediente
                        </button>
                      </div>
                      </div>
                      </div>
                    </div>
                  );
                })()}

                {invTab==="recetas" && (
                  <div>
                    {/* Selector de producto */}
                    <div style={{...card,padding:16,marginBottom:16}}>
                      <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:10}}>Seleccionar producto</p>
                      <select value={recipeProductId} onChange={e=>setRecipeProductId(e.target.value)}
                        style={{width:"100%",padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}>
                        <option value="">— Elegir producto —</option>
                        {catsFor(adminProducts).map(cat=>{
                          const prods = adminProducts.filter(p=>p.category===cat);
                          if (!prods.length) return null;
                          return <optgroup key={cat} label={cat}>{prods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>;
                        })}
                      </select>
                    </div>

                    {recipeProductId && (
                      <div>
                        {/* Receta actual */}
                        <div style={{...card,padding:16,marginBottom:16}}>
                          <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>
                            Ingredientes de: <span style={{color:RED}}>{adminProducts.find(p=>p.id===recipeProductId)?.name}</span>
                          </p>
                          {prodRecipes.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin ingredientes definidos — agrega abajo</p>}
                          <div style={{display:"flex",flexDirection:"column" as const,gap:6}}>
                            {prodRecipes.map(r=>{
                              const ingr = ingredients.find(i=>i.id===r.ingredient_id);
                              return (
                                <div key={r.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 14px",background:CREAM,borderRadius:10}}>
                                  <span style={{flex:1,fontSize:14,fontWeight:700,color:DARK}}>{ingr?.name||"?"}</span>
                                  <span style={{fontSize:14,fontWeight:900,color:RED}}>{r.quantity} {ingr?.unit}</span>
                                  <button onClick={()=>deleteRecipeLine(r.id)}
                                    style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>
                                    Quitar
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Agregar línea de receta */}
                        <div style={{...card,padding:16}}>
                          <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:10}}>Agregar ingrediente a la receta</p>
                          <div style={{display:"flex",gap:8,marginBottom:10,flexWrap:"wrap" as const}}>
                            <select value={newRecipeLine.ingredient_id} onChange={e=>setNewRecipeLine(r=>({...r,ingredient_id:e.target.value}))}
                              style={{flex:"2 1 180px",padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}>
                              <option value="">— Ingrediente —</option>
                              {ingredients.map(i=><option key={i.id} value={i.id}>{i.name} ({i.unit})</option>)}
                            </select>
                            <input type="number" placeholder="Cantidad" value={newRecipeLine.quantity} onChange={e=>setNewRecipeLine(r=>({...r,quantity:e.target.value}))}
                              style={{flex:1,padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                          </div>
                          <button onClick={addRecipeLine} disabled={!newRecipeLine.ingredient_id||!newRecipeLine.quantity}
                            style={{...btn(RED,"#fff",!newRecipeLine.ingredient_id||!newRecipeLine.quantity),width:"100%",height:44,fontSize:13}}>
                            Agregar a la receta
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {adminSection==="times" && (() => {
            const now = new Date();
            const d = prepData;
            const cur = d ? summarize(d.rows, now) : null, prev = d ? summarize(d.prevRows, now) : null;
            const pct = (a:number|null|undefined, b:number|null|undefined) => a!=null && b ? ((a-b)/b)*100 : null;
            const vs = adminMode==="day"?"vs día anterior":adminMode==="week"?"vs semana anterior":adminMode==="month"?"vs mes anterior":"vs período anterior";
            const stName = (st:Station) => st==="kitchen"?"Cocina":"Barra";
            const S = cur ? cur[prepStation] : null;
            const onTimePct = (t:{onTime:number;lines:number}|undefined) => t && t.lines ? (t.onTime/t.lines)*100 : null;
            const allOn = cur ? { onTime: cur.kitchen.onTime+cur.bar.onTime, lines: cur.kitchen.lines+cur.bar.lines } : undefined;
            const allPrev = prev ? { onTime: prev.kitchen.onTime+prev.bar.onTime, lines: prev.kitchen.lines+prev.bar.lines } : undefined;
            // Gráfico: por hora en "Día"; por día en el resto.
            const { start, end } = adminRange();
            const startMs = new Date(start).getTime();
            const days = Math.max(1, Math.round((new Date(end).getTime()-startMs)/86400000));
            const byHour = adminMode==="day";
            const series = d ? seriesBy(d.rows, prepStation, byHour ? (x=>x.getHours()) : (x=>Math.floor((x.getTime()-startMs)/86400000)), byHour?24:days, now) : null;
            const chartData = series ? (byHour
              ? Array.from({length:24},(_,h)=>h).filter(h=>h>=7&&h<=22).map(h=>({label:`${h}h`,long:`${h}:00 a ${h+1}:00 · ${series.count[h]} medidos`,value:series.avg[h]}))
              : series.avg.map((v,i)=>{ const dt=new Date(startMs+i*86400000); return {label:days<=7?["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"][dt.getDay()]:String(dt.getDate()),long:`${dt.toLocaleDateString("es-EC",{weekday:"long",day:"numeric",month:"short"})} · ${series.count[i]} medidos`,value:v}; })) : [];
            const products = cur ? cur.products.filter(p=>p.station===prepStation) : [];
            const dot = (m:number) => m<=GREEN_MAX?GREEN:m<=ORANGE_MAX?ORANGE:ALERT_RED;
            const label = (txt:string) => <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:12}}>{txt}</p>;
            return (
              <div>
                {renderPeriodPicker(loadPrepTimes, (
                  <button disabled={!cur} onClick={()=>{
                    const rows: (string|number)[][] = [["Tiempos de cocina y barra", periodLabel()], []];
                    rows.push(["Estación","Promedio (min)","Mediana (min)","Medidos","Hasta 10 min","10–15 min","Más de 15 min","Sin marcar a tiempo"]);
                    (["kitchen","bar"] as Station[]).forEach(st=>{ const t=cur![st]; rows.push([stName(st), t.avg?.toFixed(1)??"", t.median?.toFixed(1)??"", t.lines, t.onTime, t.mid, t.late, t.forgotten]); });
                    rows.push([], ["Producto","Estación","Unidades","Veces medido","Promedio (min)","Más rápido (min)","Más lento (min)"]);
                    cur!.products.forEach(p=>rows.push([p.name, stName(p.station), p.units, p.lines, p.avg.toFixed(1), p.min.toFixed(1), p.max.toFixed(1)]));
                    downloadCSV(`cabane-tiempos-${periodLabel()}.csv`, rows);
                  }} style={{...btn(CREAM2,DARK,!cur),height:44,padding:"0 14px",fontSize:13,border:`1px solid ${BORDER}`}}>
                    <IconDownload size={16}/> Exportar CSV
                  </button>
                ))}

                {!d && prepLoading && (
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:10,marginBottom:20}} aria-busy="true" aria-label="Cargando tiempos">
                    {[0,1,2].map(i=><div key={i} className="cb-skel" style={{height:96,borderRadius:14}}/>)}
                  </div>
                )}

                {d?.missing && (
                  <div style={{...card,padding:16,marginBottom:20,background:"#FFF6DD",border:`1.5px solid ${GOLD}`}}>
                    <p style={{fontSize:15,fontWeight:900,color:"#6B4A0B",marginBottom:4}}>Falta activar el registro de tiempos</p>
                    <p style={{fontSize:13,fontWeight:700,color:"#7A560E"}}>Hay que correr la Fase 20 en Supabase (archivo fase20-tiempos-preparacion.sql). Desde ese momento cada producto guarda cuándo llegó, cuándo empezaron y cuándo quedó listo.</p>
                  </div>
                )}

                {cur && !d!.missing && (
                  <>
                    <div className="stats-kpis" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:10,marginBottom:10}}>
                      <StatTile hero tone={RED} goodWhenDown label="Cocina · promedio hasta listo" value={fmtMin(cur.kitchen.avg)} delta={pct(cur.kitchen.avg, prev?.kitchen.avg)} deltaLabel={vs}/>
                      <StatTile tone={DARK} goodWhenDown label="Barra · promedio hasta listo" value={fmtMin(cur.bar.avg)} delta={pct(cur.bar.avg, prev?.bar.avg)} deltaLabel={vs}/>
                      <StatTile tone="#4A3540" label={`A tiempo (hasta ${GREEN_MAX} min)`} value={onTimePct(allOn)==null?"—":`${Math.round(onTimePct(allOn)!)}%`} deltaUnit=" pts"
                        delta={onTimePct(allOn)!=null && onTimePct(allPrev)!=null ? onTimePct(allOn)!-onTimePct(allPrev)! : null} deltaLabel={vs}/>
                    </div>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,marginBottom:18}}>
                      Tiempo desde que el pedido llega a la tablet hasta que lo marcan listo.
                      {d!.since ? ` Se mide desde el ${new Date(d!.since).toLocaleDateString("es-EC",{day:"numeric",month:"long"})}.` : " Todavía no hay productos medidos."}
                    </p>

                    <div style={{maxWidth:320,marginBottom:14}}>
                      <NavPills size="sm" stretch ariaLabel="Estación" active={prepStation} onChange={k=>{haptic();setPrepStation(k);}}
                        items={[{key:"kitchen",label:"Cocina"},{key:"bar",label:"Barra"}]}/>
                    </div>

                    <div className="stats-2col">
                      <div className="stats-left"><div className="stats-left-core">
                        {/* Cómo salieron: mismos colores que ve el personal en la tablet */}
                        <div style={{...card,padding:16,marginBottom:20}}>
                          {label(`${stName(prepStation)} · cómo salieron`)}
                          <ShareBar format={n=>`${n}`} parts={[
                            {name:`Hasta ${GREEN_MAX} min`,value:S!.onTime,color:GREEN},
                            {name:`${GREEN_MAX}–${ORANGE_MAX} min`,value:S!.mid,color:ORANGE},
                            {name:`Más de ${ORANGE_MAX} min`,value:S!.late,color:ALERT_RED},
                          ]}/>
                          {S!.waitAvg!=null && S!.workAvg!=null && (
                            <p style={{fontSize:13,fontWeight:700,color:DARK,marginTop:14,lineHeight:1.45}}>
                              Tardan <b>{fmtMin(S!.waitAvg)}</b> en empezarlo y <b>{fmtMin(S!.workAvg)}</b> en prepararlo.
                            </p>
                          )}
                          {S!.forgotten>0 && (
                            <p style={{fontSize:12,fontWeight:700,color:"#7A560E",background:"#FFF6DD",borderRadius:8,padding:"6px 10px",marginTop:12}}>
                              {S!.forgotten} {S!.forgotten===1?"producto quedó":"productos quedaron"} sin marcar listo a tiempo (más de {FORGOTTEN_MIN} min). No cuentan en el promedio.
                            </p>
                          )}
                        </div>

                        <div style={{...card,padding:16,marginBottom:20}}>
                          {label(`${stName(prepStation)} · promedio ${byHour?"por hora":"por día"}`)}
                          <ColumnChart ariaLabel={`Promedio de ${stName(prepStation)} ${byHour?"por hora":"por día"}`} format={fmtMin} axisFormat={n=>`${Math.round(n)}m`} valueLabel="Promedio"
                            everyNthLabel={chartData.length>16?2:1} emptyText="Sin productos medidos en este período" data={chartData}/>
                        </div>
                      </div></div>

                      {/* Por producto: del más lento al más rápido */}
                      <div style={{...card,padding:16,marginBottom:20}}>
                        {label(`${stName(prepStation)} · por producto (del más lento)`)}
                        {products.length===0 ? (
                          <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin productos medidos en este período</p>
                        ) : (
                          <div style={{display:"flex",flexDirection:"column" as const}}>
                            {products.map(p=>(
                              <div key={p.name} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 0",borderBottom:`1px solid ${BORDER}44`}}>
                                <span aria-hidden="true" style={{width:10,height:10,borderRadius:"50%",background:dot(p.avg),flexShrink:0}}/>
                                <div style={{flex:1,minWidth:0}}>
                                  <p style={{fontSize:14,fontWeight:800,color:DARK}}>{p.name}</p>
                                  <p style={{fontSize:12,fontWeight:700,color:MUTED}}>
                                    {p.units} {p.units===1?"ud":"uds"} · más rápido {fmtMin(p.min)} · más lento {fmtMin(p.max)}{p.lines<3?" · pocas mediciones":""}
                                  </p>
                                </div>
                                <span style={{fontSize:18,fontWeight:900,color:DARK,fontVariantNumeric:"tabular-nums",whiteSpace:"nowrap" as const}}>{fmtMin(p.avg)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })()}

          {adminSection==="history" && (() => {
            const OPEN_STATUSES = ["enviado","preparando","listo"];
            const shown = histStatus==="abiertos"
              ? histOrders.filter(o=>OPEN_STATUSES.includes(o.status) && o.payment_status==="pending")
              : histStatus==="pagado" ? histOrders.filter(o=>o.payment_status==="paid" && o.status!=="cancelado") : histOrders.filter(o=>o.status==="cancelado");
            // Contadores por filtro: "pagado" ya no es un status (Fase 12), se cuenta por payment_status.
            const histCount = {
              pagado: histOrders.filter(o=>o.payment_status==="paid" && o.status!=="cancelado").length,
              cancelado: histOrders.filter(o=>o.status==="cancelado").length,
              abiertos: histOrders.filter(o=>OPEN_STATUSES.includes(o.status) && o.payment_status==="pending").length,
            };
            const totalPeriod = histOrders.filter(o=>o.payment_status==="paid" && o.status!=="cancelado").reduce((s,o)=>s+o.total,0);
            const methodLabel: Record<string,string> = { efectivo:"Efectivo", tarjeta:"Tarjeta", transferencia:"Transferencia" };
            const statusLabel: Record<string,string> = { pagado:"Pagado", cancelado:"Cancelado", enviado:"Nuevo", preparando:"En prep.", listo:"Listo" };
            const allShownSelected = shown.length>0 && shown.every(o=>histSelected.has(o.id));
            return (
              <div>
                {/* Selector período */}
                {renderPeriodPicker(loadHistory)}

                {histMsg && (
                  <div style={{marginBottom:14,borderRadius:12,padding:"12px 16px",fontSize:14,fontWeight:700,
                    background:histMsg.startsWith("Error")?"#FFEBEE":"rgba(47,125,50,0.1)",
                    border:`1.5px solid ${histMsg.startsWith("Error")?ALERT_RED:GREEN}`,
                    color:histMsg.startsWith("Error")?ALERT_RED:GREEN}}>
                    {histMsg}
                  </div>
                )}

                {/* Resumen + filtro estado */}
                <div style={{display:"flex",gap:10,flexWrap:"wrap" as const,alignItems:"center",marginBottom:16}}>
                  <div style={{background:DARK,borderRadius:12,padding:"12px 18px"}}>
                    <p style={{fontSize:20,fontWeight:900,color:GOLD,lineHeight:1}}>{$(totalPeriod)}</p>
                    <p style={{fontSize:10,fontWeight:700,color:"rgba(255,255,255,0.5)",textTransform:"uppercase" as const,letterSpacing:"0.08em",marginTop:3}}>{histCount.pagado} cobrados</p>
                  </div>
                  <div style={{display:"flex",gap:8,marginLeft:"auto",flexWrap:"wrap" as const,alignItems:"center",minWidth:0,flex:"1 1 320px",justifyContent:"flex-end"}}>
                    <div style={{flex:"1 1 280px",maxWidth:420,minWidth:0}}>
                      <NavPills size="sm" stretch ariaLabel="Estado de pedidos" active={histStatus} onChange={k=>{haptic();setHistStatus(k);}}
                        items={[
                          {key:"pagado",label:"Pagados",badge:histCount.pagado},
                          {key:"cancelado",label:"Cancelados",badge:histCount.cancelado},
                          {key:"abiertos",label:"Abiertos",badge:histCount.abiertos},
                        ]}/>
                    </div>
                    <button disabled={!shown.length} onClick={()=>{
                        const rows: (string|number)[][] = [["Pedido","Mesa","Cliente","Estado","Fecha pedido","Fecha cobro","Método(s)","Total","Tomado por","Cobrado por"]];
                        shown.forEach(o=>{
                          const pays = histPayments[o.id]||[];
                          rows.push([
                            o.order_number, o.table_label, o.customer_name||"", statusLabel[o.status]||o.status,
                            new Date(o.created_at).toLocaleString("es-EC"),
                            pays[0]?.created_at ? new Date(pays[0].created_at).toLocaleString("es-EC") : "",
                            pays.map(p=>`${methodLabel[p.method]||p.method} ${p.amount.toFixed(2)}`).join(" + "),
                            o.total.toFixed(2), o.creator_name||"", pays[0]?.charger_name||"",
                          ]);
                        });
                        downloadCSV(`cabane-pedidos-${histStatus}-${periodLabel()}.csv`, rows);
                      }}
                      style={{...btn(CREAM2,DARK,!shown.length),height:44,padding:"0 14px",fontSize:13,minHeight:44,border:`1px solid ${BORDER}`}}>
                      <IconDownload size={16}/> Exportar CSV
                    </button>
                  </div>
                </div>

                {/* Selección múltiple para borrado permanente */}
                {shown.length>0 && (
                  <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:10,flexWrap:"wrap" as const}}>
                    <label style={{display:"flex",alignItems:"center",gap:6,fontSize:13,fontWeight:700,color:MUTED,cursor:"pointer"}}>
                      <input type="checkbox" checked={allShownSelected}
                        onChange={()=>setHistSelected(prev=>{
                          if (allShownSelected) { const n=new Set(prev); shown.forEach(o=>n.delete(o.id)); return n; }
                          const n=new Set(prev); shown.forEach(o=>n.add(o.id)); return n;
                        })}/>
                      Seleccionar todo ({shown.length})
                    </label>
                    {histSelected.size>0 && (
                      <button onClick={()=>deleteOrdersForever([...histSelected])}
                        style={{...btn(RED,"#fff"),height:36,padding:"0 14px",fontSize:12,minHeight:36}}>
                        Eliminar seleccionados ({histSelected.size})
                      </button>
                    )}
                  </div>
                )}

                {/* Lista */}
                {shown.length===0 && <div style={{textAlign:"center" as const,padding:"40px 20px"}}><p style={{fontWeight:800,fontSize:17,color:MUTED}}>Sin pedidos {histStatus==="pagado"?"cobrados":histStatus==="cancelado"?"cancelados":"abiertos"} en este período</p></div>}
                <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
                  {shown.map(o=>{
                    const pays = histPayments[o.id]||[];
                    const open = histExpanded===o.id;
                    return (
                      <div key={o.id} style={{...card,padding:0,overflow:"hidden",display:"flex",alignItems:"stretch"}}>
                        <label style={{display:"flex",alignItems:"center",padding:"0 0 0 14px",cursor:"pointer"}} onClick={e=>e.stopPropagation()}>
                          <input type="checkbox" checked={histSelected.has(o.id)} onChange={()=>toggleHistSelected(o.id)}/>
                        </label>
                        <div style={{flex:1,minWidth:0}}>
                        <button onClick={()=>setHistExpanded(open?null:o.id)} style={{width:"100%",background:"transparent",border:"none",cursor:"pointer",fontFamily:FONT,textAlign:"left" as const,
                          display:"flex",alignItems:"center",gap:12,padding:"12px 16px",flexWrap:"wrap" as const}}>
                          <div style={{flex:1,minWidth:160}}>
                            <p style={{fontSize:14,fontWeight:900,color:DARK}}>
                              #{o.order_number} · {o.table_label}{o.customer_name?` · ${o.customer_name}`:""}
                            </p>
                            <p style={{fontSize:11,fontWeight:600,color:MUTED,marginTop:2}}>
                              Pedido: {new Date(o.created_at).toLocaleString("es-EC",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
                              {o.creator_name?` · Tomado por ${o.creator_name}`:""}
                              {o.payment_status==="paid" && pays[0]?.created_at ? ` → Cobrado: ${new Date(pays[0].created_at).toLocaleString("es-EC",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}${pays[0]?.charger_name?` por ${pays[0].charger_name}`:""}` : ""}
                            </p>
                            {o.payment_status==="paid" && pays.length>0 && (
                              <p style={{fontSize:11,fontWeight:700,color:GOLD,marginTop:2}}>
                                {pays.map(p=>`${methodLabel[p.method]||p.method} ${$(p.amount)}`).join(" + ")}
                              </p>
                            )}
                          </div>
                          <span style={badge(o.status)}>{statusLabel[o.status]||o.status}</span>
                          <span style={{fontSize:16,fontWeight:900,color:o.payment_status==="paid"?GREEN:MUTED}}>{$(o.total)}</span>
                          <span style={{fontSize:12,color:MUTED,fontWeight:700}}>{open?"▲":"▼"}</span>
                        </button>
                        {open && (
                          <div style={{background:CREAM,padding:"10px 16px",display:"flex",flexDirection:"column" as const,gap:6}}>
                            {(o.order_items||[]).map(i=>(
                              <div key={i.id}>
                                <div style={{display:"flex",justifyContent:"space-between",fontSize:13,fontWeight:700,color:DARK}}>
                                  <span>{i.quantity}× {i.product_name}</span>
                                  <span>{$(i.quantity*i.unit_price)}</span>
                                </div>
                                {i.notes && <p style={{fontSize:11,fontWeight:600,color:MUTED}}>Nota: {i.notes}</p>}
                              </div>
                            ))}
                            {(o.order_items||[]).length===0 && <p style={{fontSize:12,color:MUTED,fontWeight:600}}>Sin detalle de items</p>}
                            {o.table_note && <p style={{fontSize:12,fontWeight:700,color:DARK,marginTop:4}}>Nota de mesa: {o.table_note}</p>}
                            <div style={{display:"flex",gap:8,marginTop:8,flexWrap:"wrap" as const}}>
                              <button onClick={()=>openReceipt(o)}
                                style={{...btn("#fff",DARK),height:40,padding:"0 14px",fontSize:13,gap:6,border:`1px solid ${BORDER}`}}>
                                <IconReceipt size={15}/> Comprobante
                              </button>
                              {o.payment_status==="paid" && (
                                <button onClick={()=>annulOrder(o.id)}
                                  style={{...btn("rgba(122,30,58,0.1)",RED),height:38,padding:"0 14px",fontSize:13}}>
                                  Anular pedido
                                </button>
                              )}
                              <button onClick={()=>deleteOrdersForever([o.id])}
                                style={{...btn(RED,"#fff"),height:38,padding:"0 14px",fontSize:13}}>
                                Eliminar definitivamente
                              </button>
                            </div>
                          </div>
                        )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {adminSection==="expenses" && (() => {
            const totalVar = expenses.reduce((s,e)=>s+e.amount,0);
            const activeFixed = fixedExpenses.filter(f=>f.active);
            const totalFixed = activeFixed.reduce((s,f)=>s+f.amount,0);
            return (
              <div>
                {/* Selector período */}
                {renderPeriodPicker(loadExpenses)}

                {expenseMsg && (
                  <div style={{marginBottom:14,borderRadius:12,padding:"12px 16px",fontSize:14,fontWeight:700,
                    background:expenseMsg.startsWith("Error")?"#FFEBEE":"rgba(47,125,50,0.1)",
                    border:`1.5px solid ${expenseMsg.startsWith("Error")?ALERT_RED:GREEN}`,
                    color:expenseMsg.startsWith("Error")?ALERT_RED:GREEN}}>
                    {expenseMsg}
                  </div>
                )}

                {/* Resumen */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:10,marginBottom:14}}>
                  {[
                    {v:$(totalVar),l:`Gastos — ${periodLabel()}`,bg:ALERT_RED,fg:"#fff"},
                    {v:$(totalFixed),l:"Gastos fijos / mes",bg:DARK,fg:"#fff"},
                    ...(adminMode==="month"?[{v:$(totalVar+totalFixed),l:"Total del mes",bg:GOLD,fg:DARK}]:[]),
                  ].map(({v,l,bg,fg})=>(
                    <div key={l} style={{background:bg,borderRadius:14,padding:"16px"}}>
                      <p style={{fontSize:"clamp(18px,3vw,26px)",fontWeight:900,color:fg,lineHeight:1,marginBottom:4}}>{v}</p>
                      <p style={{fontSize:11,fontWeight:700,color:fg,opacity:0.65,textTransform:"uppercase" as const,letterSpacing:"0.08em"}}>{l}</p>
                    </div>
                  ))}
                </div>

                <div style={{display:"flex",justifyContent:"flex-end",marginBottom:20}}>
                  <button disabled={!expenses.length} onClick={()=>{
                      const rows: (string|number)[][] = [["Fecha","Categoría","Descripción","Monto","Registrado por"]];
                      expenses.forEach(e=>rows.push([e.expense_date, e.category, e.description, e.amount.toFixed(2), e.creator_name||""]));
                      downloadCSV(`cabane-gastos-${periodLabel()}.csv`, rows);
                    }}
                    style={{...btn(CREAM2,DARK,!expenses.length),height:36,padding:"0 14px",fontSize:12,minHeight:36,border:`1px solid ${BORDER}`}}>
                    <IconDownload size={16}/> Exportar CSV
                  </button>
                </div>

                <div className="admin-2col">
                <div className="admin-side">
                {/* Agregar gasto */}
                <div style={{...card,padding:16,marginBottom:20}}>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Registrar gasto</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))",gap:10,marginBottom:10}}>
                    <input type="date" value={newExpense.expense_date} onChange={e=>setNewExpense(x=>({...x,expense_date:e.target.value}))}
                      style={{padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                    <select value={newExpense.category} onChange={e=>setNewExpense(x=>({...x,category:e.target.value}))}
                      style={{padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}>
                      {EXPENSE_CATS.map(c=><option key={c} value={c}>{c}</option>)}
                    </select>
                    <input placeholder="¿Qué se compró / pagó?" value={newExpense.description} onChange={e=>setNewExpense(x=>({...x,description:e.target.value}))}
                      style={{padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                    <input placeholder="Monto" type="number" min="0" step="0.01" value={newExpense.amount} onChange={e=>setNewExpense(x=>({...x,amount:e.target.value}))}
                      style={{padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                  </div>
                  <button onClick={addExpense} disabled={!newExpense.description.trim()||!parseFloat(newExpense.amount)}
                    style={{...btn(RED,"#fff",!newExpense.description.trim()||!parseFloat(newExpense.amount)),width:"100%",height:46}}>
                    Registrar gasto
                  </button>
                </div>
                </div>

                <div>
                {/* Lista de gastos del período */}
                <div style={{...card,padding:16,marginBottom:20}}>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Gastos del período ({expenses.length})</p>
                  {expenses.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin gastos registrados en este período</p>}
                  <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
                    {expenses.map(e=>(
                      <div key={e.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:CREAM,borderRadius:10,flexWrap:"wrap" as const}}>
                        <div style={{flex:1,minWidth:180}}>
                          <p style={{fontSize:14,fontWeight:800,color:DARK}}>
                            {e.description}
                            <span style={{fontSize:11,fontWeight:700,color:MUTED,background:CREAM2,borderRadius:99,padding:"2px 8px",marginLeft:8}}>{e.category}</span>
                          </p>
                          <p style={{fontSize:11,fontWeight:600,color:MUTED,marginTop:2}}>
                            {new Date(e.expense_date+"T00:00:00").toLocaleDateString("es-EC",{day:"2-digit",month:"2-digit",year:"numeric"})}
                            {e.creator_name?` · ${e.creator_name}`:""}
                          </p>
                        </div>
                        <span style={{fontSize:15,fontWeight:900,color:ALERT_RED}}>−{$(e.amount)}</span>
                        <button onClick={()=>deleteExpense(e.id)}
                          style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Gastos fijos */}
                <div style={{...card,padding:16}}>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:4}}>Gastos fijos mensuales</p>
                  <p style={{fontSize:12,fontWeight:600,color:MUTED,marginBottom:14}}>Alquiler, servicios, sueldos… Se restan automáticamente en el reporte mensual mientras estén activos.</p>
                  <div style={{display:"flex",flexDirection:"column" as const,gap:8,marginBottom:14}}>
                    {fixedExpenses.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin gastos fijos — agrega el primero abajo</p>}
                    {fixedExpenses.map(f=>(
                      <div key={f.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:CREAM,borderRadius:10,flexWrap:"wrap" as const,opacity:f.active?1:0.5}}>
                        <div style={{flex:1,minWidth:150}}>
                          <p style={{fontSize:14,fontWeight:800,color:DARK}}>{f.name}</p>
                          <p style={{fontSize:11,fontWeight:600,color:MUTED}}>{f.category}</p>
                        </div>
                        <span style={{fontSize:15,fontWeight:900,color:DARK}}>{$(f.amount)}<span style={{fontSize:11,fontWeight:600,color:MUTED}}>/mes</span></span>
                        <button onClick={()=>toggleFixed(f.id,f.active)}
                          style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:`1px solid ${BORDER}`,cursor:"pointer",
                            background:f.active?GREEN:CREAM2,color:f.active?"#fff":DARK}}>
                          {f.active?"Activo":"Pausado"}
                        </button>
                        <button onClick={()=>deleteFixed(f.id)}
                          style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:8,marginBottom:10}}>
                    <input placeholder="Nombre — ej: Alquiler local" value={newFixed.name} onChange={e=>setNewFixed(x=>({...x,name:e.target.value}))}
                      style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                    <select value={newFixed.category} onChange={e=>setNewFixed(x=>({...x,category:e.target.value}))}
                      style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}>
                      {EXPENSE_CATS.filter(c=>c!=="Compras / Insumos").map(c=><option key={c} value={c}>{c}</option>)}
                    </select>
                    <input placeholder="Monto mensual" type="number" min="0" step="0.01" value={newFixed.amount} onChange={e=>setNewFixed(x=>({...x,amount:e.target.value}))}
                      style={{padding:"10px 12px",borderRadius:8,border:`1.5px solid ${BORDER}`,fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                  </div>
                  <button onClick={addFixed} disabled={!newFixed.name.trim()||!parseFloat(newFixed.amount)}
                    style={{...btn(DARK,"#fff",!newFixed.name.trim()||!parseFloat(newFixed.amount)),width:"100%",height:44,fontSize:13}}>
                    Agregar gasto fijo
                  </button>
                </div>
                </div>
                </div>
              </div>
            );
          })()}

          {adminSection==="waste" && (() => {
            const totalQty = wasteList.reduce((s,w)=>s+w.quantity,0);
            const mermaValue = wasteList.filter(w=>w.reason!==STAFF_REASON).reduce((s,w)=>s+w.quantity*w.unit_price,0);
            const staffValue = wasteList.filter(w=>w.reason===STAFF_REASON).reduce((s,w)=>s+w.quantity*w.unit_price,0);
            const totalValue = mermaValue + staffValue;
            const byReason: Record<string,number> = {};
            wasteList.forEach(w=>{ byReason[w.reason]=(byReason[w.reason]||0)+w.quantity; });
            const topReason = Object.entries(byReason).sort((a,b)=>b[1]-a[1])[0];
            return (
              <div>
                {/* Selector período + registrar */}
                {renderPeriodPicker(loadWaste, (
                  <button onClick={()=>{setWasteOrderCtx(null);setNewWaste({product_id:"",quantity:"1",reason:WASTE_REASONS[0],notes:""});setWasteModal(true);}}
                    style={{...btn(RED,"#fff"),height:38,padding:"0 16px",fontSize:13,marginLeft:"auto"}}>
                    + Registrar baja
                  </button>
                ))}

                {wasteMsg && (
                  <div style={{marginBottom:14,borderRadius:12,padding:"12px 16px",fontSize:14,fontWeight:700,
                    background:wasteMsg.startsWith("Error")?"#FFEBEE":"rgba(47,125,50,0.1)",
                    border:`1.5px solid ${wasteMsg.startsWith("Error")?ALERT_RED:GREEN}`,
                    color:wasteMsg.startsWith("Error")?ALERT_RED:GREEN}}>
                    {wasteMsg}
                  </div>
                )}

                <div className="admin-2col">
                <div className="admin-side">
                {/* Resumen */}
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(140px,1fr))",gap:10,marginBottom:16}}>
                  {[
                    {v:String(totalQty),l:"Unidades de baja",bg:DARK,fg:"#fff"},
                    {v:$(mermaValue),l:"Mermas (precio venta)",bg:ALERT_RED,fg:"#fff"},
                    {v:$(staffValue),l:"Consumo de personal",bg:GOLD,fg:DARK},
                    {v:$(totalValue),l:"Total (precio venta)",bg:DARK,fg:"#fff"},
                    {v:topReason?`${topReason[0]}`:"—",l:"Motivo más común",bg:CREAM2,fg:DARK},
                  ].map(({v,l,bg,fg})=>(
                    <div key={l} style={{background:bg,borderRadius:14,padding:"16px"}}>
                      <p style={{fontSize:"clamp(16px,3vw,24px)",fontWeight:900,color:fg,lineHeight:1.1,marginBottom:4}}>{v}</p>
                      <p style={{fontSize:11,fontWeight:700,color:fg,opacity:0.65,textTransform:"uppercase" as const,letterSpacing:"0.08em"}}>{l}</p>
                    </div>
                  ))}
                </div>

                {/* Desglose por motivo */}
                {Object.keys(byReason).length>0 && (
                  <div style={{...card,padding:14,marginBottom:16}}>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:10}}>Por motivo</p>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap" as const}}>
                      {Object.entries(byReason).sort((a,b)=>b[1]-a[1]).map(([r,q])=>(
                        <span key={r} style={{padding:"6px 14px",borderRadius:99,fontSize:13,fontWeight:800,background:CREAM,border:`1px solid ${BORDER}`,color:DARK}}>
                          {r} <span style={{color:ALERT_RED}}>×{q}</span>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
                </div>

                {/* Lista */}
                <div style={{...card,padding:16}}>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>
                    Registros ({wasteList.length})
                  </p>
                  {wasteList.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600}}>Sin bajas en este período 🎉</p>}
                  <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
                    {wasteList.map(w=>(
                      <div key={w.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:CREAM,borderRadius:10,flexWrap:"wrap" as const}}>
                        <div style={{flex:1,minWidth:180}}>
                          <p style={{fontSize:14,fontWeight:800,color:DARK}}>
                            {w.quantity}× {w.product_name}
                            <span style={{fontSize:11,fontWeight:700,color:ALERT_RED,background:"rgba(198,40,40,0.1)",borderRadius:99,padding:"2px 8px",marginLeft:8}}>{w.reason}</span>
                          </p>
                          <p style={{fontSize:11,fontWeight:600,color:MUTED,marginTop:2}}>
                            {new Date(w.created_at).toLocaleString("es-EC",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}
                            {w.reporter_name?` · ${w.reporter_name}`:""}
                            {w.notes?` · "${w.notes}"`:""}
                          </p>
                        </div>
                        <span style={{fontSize:14,fontWeight:900,color:ALERT_RED}}>−{$(w.quantity*w.unit_price)}</span>
                        <button onClick={()=>deleteWaste(w.id)}
                          style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
                </div>
              </div>
            );
          })()}

          {adminSection==="users" && (() => {
            const roleLabels: Record<Role,string> = { waiter:"Mesero", kitchen:"Cocina", bar:"Barra", cashier:"Caja", admin:"Admin" };
            const roleBg: Record<Role,string> = { waiter:DARK, kitchen:GOLD, bar:"#237A8A", cashier:GREEN, admin:RED };
            const roleFg: Record<Role,string> = { waiter:"#fff", kitchen:DARK, bar:"#fff", cashier:"#fff", admin:"#fff" };
            const chipInput = { padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none" };
            const toggleRole = (roles: Role[], r: Role): Role[] =>
              roles.includes(r) ? roles.filter(x=>x!==r) : [...roles, r];
            const renderRoleChips = (roles: Role[], onToggle: (r:Role)=>void) => (
              <div style={{display:"flex",gap:6,flexWrap:"wrap" as const}}>
                {ROLE_ORDER.map(r=>{
                  const on = roles.includes(r);
                  return (
                    <button key={r} type="button" onClick={()=>onToggle(r)}
                      style={{minHeight:40,padding:"6px 14px",borderRadius:999,fontSize:13,fontWeight:700,fontFamily:FONT,border:`1.5px solid ${on?roleBg[r]:BORDER}`,cursor:"pointer",
                        background:on?roleBg[r]:"#fff",color:on?roleFg[r]:MUTED}}>
                      {roleLabels[r]}
                    </button>
                  );
                })}
              </div>
            );
            return (
              <div className="admin-2col">
                {/* Crear usuario (plegado en el teléfono) */}
                <div className="admin-side">
                <button className="add-toggle" aria-expanded={addUserOpen} onClick={()=>{haptic();setAddUserOpen(v=>!v);}}
                  style={{...btn(addUserOpen?CREAM2:DARK,addUserOpen?DARK:"#fff"),width:"100%",height:50,gap:6,marginBottom:12}}>
                  {addUserOpen?<><IconClose size={17}/> Cerrar formulario</>:<><IconPlus size={17}/> Agregar usuario</>}
                </button>
                <div className={`add-collapsible${addUserOpen?"":" is-collapsed"}`} style={{...card,padding:20,marginBottom:20}}>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Agregar nuevo usuario</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(200px,1fr))",gap:10,marginBottom:10}}>
                    <input placeholder="Nombre completo" value={newUser.name} onChange={e=>setNewUser(u=>({...u,name:e.target.value}))} style={chipInput}/>
                    <input placeholder="Email" type="email" value={newUser.email} onChange={e=>setNewUser(u=>({...u,email:e.target.value}))} style={chipInput}/>
                    <input placeholder="Contraseña inicial (mín. 6)" type="password" minLength={6} value={newUser.password} onChange={e=>setNewUser(u=>({...u,password:e.target.value}))} style={chipInput}/>
                  </div>
                  <p style={{fontSize:12,fontWeight:700,color:MUTED,marginBottom:8}}>Roles</p>
                  <div style={{marginBottom:14}}>
                    {renderRoleChips(newUser.roles, r=>setNewUser(u=>({...u,roles:toggleRole(u.roles,r)})))}
                  </div>
                  <button onClick={createUser} disabled={!newUser.name||!newUser.email||newUser.password.length<6||!newUser.roles.length}
                    style={{...btn(RED,"#fff",!newUser.name||!newUser.email||newUser.password.length<6||!newUser.roles.length),width:"100%",height:48}}>
                    Crear usuario
                  </button>
                  {userMsg && (
                    <div style={{marginTop:10,padding:"10px 14px",borderRadius:10,background:userMsg.startsWith("Error")?`rgba(122,30,58,0.12)`:`rgba(46,125,50,0.12)`,
                      border:`1px solid ${userMsg.startsWith("Error")?"rgba(122,30,58,0.3)":"rgba(46,125,50,0.3)"}`,
                      fontSize:13,fontWeight:600,color:userMsg.startsWith("Error")?RED:GREEN}}>
                      {userMsg}
                    </div>
                  )}
                </div>
                </div>

                {/* Lista de usuarios */}
                <div style={{...card,padding:20}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
                    <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em"}}>Equipo activo ({adminUsers.length})</p>
                    <button onClick={loadUsers} aria-label="Actualizar usuarios" style={{...btn(CREAM2,DARK),height:44,width:44,padding:0}}><IconRefresh size={17} style={usersLoading?{animation:"spin .8s linear infinite"}:undefined}/></button>
                  </div>
                  {adminUsers.length===0 && !usersLoading && (
                    <p style={{fontSize:13,color:MUTED,fontWeight:600,padding:"8px 0"}}>No hay usuarios aún</p>
                  )}
                  <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
                  {adminUsers.map(u=>(
                    <div key={u.id} style={{display:"flex",alignItems:"center",gap:12,padding:"10px 10px 10px 12px",background:"#fff",border:"1px solid rgba(196,168,130,0.5)",borderRadius:14}}>
                      <div aria-hidden="true" style={{width:42,height:42,borderRadius:"50%",background:roleBg[u.roles[0]||"waiter"],display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>
                        <span style={{fontSize:16,fontWeight:900,color:roleFg[u.roles[0]||"waiter"]}}>{u.name.charAt(0).toUpperCase()}</span>
                      </div>
                      <div style={{flex:1,minWidth:0}}>
                        <p style={{fontSize:15,fontWeight:800,color:DARK,lineHeight:1.2}}>{u.name}{u.id===profile?.id && <span style={{fontSize:11,fontWeight:800,color:MUTED,marginLeft:6}}>(tú)</span>}</p>
                        <p style={{fontSize:12,color:MUTED,fontWeight:600,whiteSpace:"nowrap" as const,overflow:"hidden",textOverflow:"ellipsis"}}>{u.email||"—"}</p>
                        <div style={{display:"flex",gap:4,flexWrap:"wrap" as const,marginTop:5}}>
                          {u.roles.map(r=>(
                            <span key={r} style={{background:roleBg[r],color:roleFg[r],padding:"2px 9px",borderRadius:999,fontSize:11,fontWeight:800}}>{roleLabels[r]}</span>
                          ))}
                        </div>
                      </div>
                      {u.id!==profile?.id && (
                        <button onClick={()=>{setManageUser(u);setEditProfile({id:u.id,name:u.name,email:u.email||""});setEditRoles({id:u.id,roles:u.roles});setResetPwFor({id:u.id,password:""});setUserMsg("");}}
                          aria-label={`Gestionar ${u.name}`}
                          style={{...btn(CREAM2,DARK),height:44,padding:"0 14px",fontSize:13,gap:6,flexShrink:0}}>
                          <IconSettings size={16}/><span className="hide-xs">Gestionar</span>
                        </button>
                      )}
                    </div>
                  ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {adminSection==="config" && (
            <div>
              {cfgMsg && (
                <div style={{marginBottom:14,borderRadius:12,padding:"12px 16px",fontSize:14,fontWeight:700,background:"#FFEBEE",border:`1.5px solid ${ALERT_RED}`,color:ALERT_RED}}>
                  {cfgMsg}
                </div>
              )}

              <div className="stats-2col">
              {/* Mesas */}
              <div style={{...card,padding:16,marginBottom:20}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:4}}>Mesas ({cfgTables.length})</p>
                <p style={{fontSize:12,fontWeight:600,color:MUTED,marginBottom:14}}>El orden de aquí es el orden en el mapa de mesas. Pausar una mesa la oculta sin borrar su historial.</p>
                {cfgTables.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600,marginBottom:10}}>Sin datos — corre fase5-config.sql en Supabase para activar esta sección</p>}
                <div style={{display:"flex",flexDirection:"column" as const,gap:6,marginBottom:14}}>
                  {cfgTables.map((t,i)=>(
                    <div key={t.id} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",background:CREAM,borderRadius:10,flexWrap:"wrap" as const,opacity:t.active?1:0.5}}>
                      <span style={{flex:1,fontSize:14,fontWeight:800,color:DARK,minWidth:100}}>{t.label}</span>
                      <button disabled={i===0} onClick={()=>swapSort("tables",cfgTables,i,-1)}
                        style={{width:32,height:32,borderRadius:8,border:`1px solid ${BORDER}`,background:CREAM2,color:DARK,fontWeight:900,cursor:i===0?"not-allowed":"pointer",fontFamily:FONT,opacity:i===0?0.4:1}}>↑</button>
                      <button disabled={i===cfgTables.length-1} onClick={()=>swapSort("tables",cfgTables,i,1)}
                        style={{width:32,height:32,borderRadius:8,border:`1px solid ${BORDER}`,background:CREAM2,color:DARK,fontWeight:900,cursor:i===cfgTables.length-1?"not-allowed":"pointer",fontFamily:FONT,opacity:i===cfgTables.length-1?0.4:1}}>↓</button>
                      <button onClick={()=>toggleMesaCfg(t.id,t.active)}
                        style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:`1px solid ${BORDER}`,cursor:"pointer",
                          background:t.active?GREEN:CREAM2,color:t.active?"#fff":DARK}}>
                        {t.active?"Activa":"Pausada"}
                      </button>
                      <button onClick={()=>deleteMesaCfg(t.id,t.label)}
                        style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>✕</button>
                    </div>
                  ))}
                </div>
                <div style={{display:"flex",gap:8}}>
                  <input placeholder="Nueva mesa — ej: Mesa 10, Terraza 1" value={newMesaLabel}
                    onChange={e=>setNewMesaLabel(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addMesaCfg()}
                    style={{flex:1,padding:"11px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                  <button onClick={addMesaCfg} disabled={!newMesaLabel.trim()}
                    style={{...btn(RED,"#fff",!newMesaLabel.trim()),padding:"0 18px",height:46,whiteSpace:"nowrap" as const}}>Agregar</button>
                </div>
              </div>

              {/* Categorías */}
              <div style={{...card,padding:16}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:4}}>Categorías del menú ({cfgCats.length})</p>
                <p style={{fontSize:12,fontWeight:600,color:MUTED,marginBottom:14}}>El orden de aquí es el orden de las pestañas del mesero.</p>
                {cfgCats.length===0 && <p style={{fontSize:13,color:MUTED,fontWeight:600,marginBottom:10}}>Sin datos — corre fase5-config.sql en Supabase para activar esta sección</p>}
                <div style={{display:"flex",flexDirection:"column" as const,gap:6,marginBottom:14}}>
                  {cfgCats.map((c,i)=>{
                    const count = adminProducts.filter(p=>p.category===c.name).length;
                    return (
                      <div key={c.id} style={{display:"flex",alignItems:"center",gap:8,padding:"8px 12px",background:CREAM,borderRadius:10,flexWrap:"wrap" as const}}>
                        <span style={{flex:1,fontSize:14,fontWeight:800,color:DARK,minWidth:100}}>
                          {c.name} <span style={{fontSize:11,fontWeight:600,color:MUTED}}>({count} prod.)</span>
                        </span>
                        <button disabled={i===0} onClick={()=>swapSort("categories",cfgCats,i,-1)}
                          style={{width:32,height:32,borderRadius:8,border:`1px solid ${BORDER}`,background:CREAM2,color:DARK,fontWeight:900,cursor:i===0?"not-allowed":"pointer",fontFamily:FONT,opacity:i===0?0.4:1}}>↑</button>
                        <button disabled={i===cfgCats.length-1} onClick={()=>swapSort("categories",cfgCats,i,1)}
                          style={{width:32,height:32,borderRadius:8,border:`1px solid ${BORDER}`,background:CREAM2,color:DARK,fontWeight:900,cursor:i===cfgCats.length-1?"not-allowed":"pointer",fontFamily:FONT,opacity:i===cfgCats.length-1?0.4:1}}>↓</button>
                        <button onClick={()=>deleteCatCfg(c.id,c.name)}
                          style={{minHeight:40,padding:"6px 12px",borderRadius:10,fontSize:13,fontWeight:700,fontFamily:FONT,border:"none",cursor:"pointer",background:"rgba(122,30,58,0.1)",color:RED}}>✕</button>
                      </div>
                    );
                  })}
                </div>
                <div style={{display:"flex",gap:8}}>
                  <input placeholder="Nueva categoría — ej: Jugos" value={newCatName}
                    onChange={e=>setNewCatName(e.target.value)} onKeyDown={e=>e.key==="Enter"&&addCatCfg()}
                    style={{flex:1,padding:"11px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
                  <button onClick={addCatCfg} disabled={!newCatName.trim()}
                    style={{...btn(RED,"#fff",!newCatName.trim()),padding:"0 18px",height:46,whiteSpace:"nowrap" as const}}>Agregar</button>
                </div>
              </div>
              </div>
            </div>
          )}

          {adminSection==="notes" && (
            <div className="admin-2col">
              {/* Agregar nota */}
              <div className="admin-side">
              <div style={{...card,padding:16,marginBottom:20}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Agregar nota / extra</p>
                <select value={newNote.category} onChange={e=>setNewNote(n=>({...n,category:e.target.value}))}
                  style={{width:"100%",padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none",marginBottom:10}}>
                  {catList.map(c=><option key={c} value={c}>{c}</option>)}
                </select>
                <div style={{display:"flex",gap:8}}>
                  <input placeholder="Ej: Sin picante, Extra queso..." value={newNote.note}
                    onChange={e=>setNewNote(n=>({...n,note:e.target.value}))}
                    onKeyDown={e=>e.key==="Enter"&&addNote()}
                    style={{flex:1,padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:CARD,outline:"none"}}/>
                  <button onClick={addNote} disabled={!newNote.note.trim()}
                    style={{...btn(RED,"#fff",!newNote.note.trim()),padding:"0 20px",height:48,whiteSpace:"nowrap" as const}}>
                    Agregar
                  </button>
                </div>
              </div>
              </div>

              {/* Lista por categoría */}
              <div style={{...card,padding:16}}>
                <p style={{fontSize:12,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:14}}>Notas por categoría</p>
                {[...catList, ...Object.keys(notesBycat).filter(c=>!catList.includes(c))].map(cat=>{
                  const notes = notesBycat[cat]||[];
                  return (
                    <div key={cat} style={{marginBottom:16}}>
                      <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>
                        {cat} <span style={{fontWeight:600,opacity:0.6}}>({notes.length})</span>
                      </p>
                      {notes.length===0 ? (
                        <p style={{fontSize:13,color:MUTED,fontWeight:600,padding:"8px 0"}}>Sin notas — agrega la primera arriba</p>
                      ) : (
                        <div style={{display:"flex",flexWrap:"wrap" as const,gap:8}}>
                          {notes.map(({id,note})=>(
                            <div key={id} style={{display:"flex",alignItems:"center",gap:6,background:CREAM,borderRadius:20,padding:"6px 10px 6px 14px",border:`1px solid ${BORDER}`}}>
                              <span style={{fontSize:13,fontWeight:700,color:DARK}}>{note}</span>
                              <button onClick={()=>deleteNote(id)}
                                style={{width:22,height:22,borderRadius:"50%",background:"rgba(122,30,58,0.12)",border:"none",cursor:"pointer",
                                  fontWeight:900,fontSize:13,color:RED,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:FONT,flexShrink:0}}>
                                ×
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      </div>

      {/* ── QR DEL MENÚ (lo muestra el mesero al cliente) ──────── */}
      {showMenuQr && <MenuQr onClose={()=>setShowMenuQr(false)}/>}

      {/* ── MODAL CONFIRMACIÓN ─────────────────────────────────── */}
      {confirmDialog && (
        <Sheet variant="dialog" maxWidth={360} label="Confirmar" onClose={()=>setConfirmDialog(null)}
          footer={
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
              <button onClick={()=>setConfirmDialog(null)} style={{...btn(CREAM2,DARK),height:50}}>Cancelar</button>
              <button onClick={()=>{const fn=confirmDialog.onOk;setConfirmDialog(null);fn();}} style={{...btn(RED,"#fff"),height:50}}>Confirmar</button>
            </div>
          }>
          <p style={{fontSize:17,fontWeight:800,color:DARK,lineHeight:1.4}}>{confirmDialog.msg}</p>
        </Sheet>
      )}

      {/* ── MODAL CIERRE DE CAJA ────────────────────────────────── */}
      {closureModal && (()=>{
        const counted = parseFloat(closureCash);
        const expected = cPayBreakdown.efectivo;
        const diff = isNaN(counted) ? null : Math.round((counted-expected)*100)/100;
        return (
          <Sheet onClose={()=>setClosureModal(false)} maxWidth={460} eyebrow="Cierre de caja"
            title={new Date().toLocaleDateString("es-EC",{day:"2-digit",month:"long"})}
            footer={
              <button disabled={isNaN(counted)||counted<0} onClick={saveClosure}
                style={{...btn(DARK,"#fff",isNaN(counted)||counted<0),width:"100%",height:54,fontSize:16}}>
                Guardar cierre del día
              </button>
            }>

              {closureSaved && (
                <div style={{background:"rgba(181,137,74,0.15)",border:`1px solid ${GOLD}`,borderRadius:10,padding:"10px 14px",marginBottom:14,fontSize:13,fontWeight:700,color:"#7A560E"}}>
                  Hoy ya se hizo un cierre{closureSaved.closer_name?` (${closureSaved.closer_name})`:""}. Guardar de nuevo lo reemplaza.
                </div>
              )}

              <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>Según el sistema (cobrado hoy)</p>
              {[
                {l:"Efectivo",v:cPayBreakdown.efectivo},
                {l:"Tarjeta",v:cPayBreakdown.tarjeta},
                {l:"Transferencia",v:cPayBreakdown.transferencia},
              ].map(({l,v})=>(
                <div key={l} style={{display:"flex",justifyContent:"space-between",padding:"6px 0",borderBottom:`1px solid ${BORDER}44`}}>
                  <span style={{fontSize:13,fontWeight:600,color:MUTED}}>{l}</span>
                  <span style={{fontSize:14,fontWeight:800,color:DARK}}>{$(v)}</span>
                </div>
              ))}

              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,margin:"16px 0 8px"}}>
                <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em"}}>Efectivo contado en caja</p>
                <button onClick={()=>{haptic();setCountMode(v=>!v);}} aria-pressed={countMode}
                  style={{height:34,padding:"0 12px",borderRadius:99,border:`1.5px solid ${countMode?DARK:BORDER}`,background:countMode?DARK:"transparent",color:countMode?"#fff":DARK,fontSize:12,fontWeight:800,fontFamily:FONT,cursor:"pointer"}}>
                  {countMode?"Contando billetes":"Contar billetes"}
                </button>
              </div>
              {/* Conteo por billete y moneda: el total se calcula solo */}
              {countMode && (
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
                  {CASH_DENOMS.map(d=>{
                    const n = cashCount[d.key]||0;
                    const setN = (v:number) => {
                      haptic();
                      const next = {...cashCount,[d.key]:Math.max(0,v)};
                      setCashCount(next);
                      setClosureCash(CASH_DENOMS.reduce((t,x)=>t+(next[x.key]||0)*x.value,0).toFixed(2));
                    };
                    return (
                      <div key={d.key} style={{display:"flex",alignItems:"center",gap:6,background:n?"#fff":CREAM,border:`1px solid ${n?GOLD:"transparent"}`,borderRadius:12,padding:"6px 6px 6px 10px"}}>
                        <div style={{flex:1,minWidth:0}}>
                          <p style={{fontSize:14,fontWeight:900,color:DARK,lineHeight:1.1}}>{d.label}</p>
                          <p style={{fontSize:11,fontWeight:700,color:MUTED}}>{d.kind}{n?` · ${$(n*d.value)}`:""}</p>
                        </div>
                        <button onClick={()=>setN(n-1)} disabled={!n} aria-label={`Quitar ${d.kind} de ${d.label}`}
                          style={{width:34,height:34,borderRadius:9,border:"none",background:n?CREAM2:"transparent",color:DARK,display:"flex",alignItems:"center",justifyContent:"center"}}><IconMinus size={16} strokeWidth={2.6}/></button>
                        <span style={{minWidth:22,textAlign:"center" as const,fontSize:15,fontWeight:900}}>{n}</span>
                        <button onClick={()=>setN(n+1)} aria-label={`Agregar ${d.kind} de ${d.label}`}
                          style={{width:34,height:34,borderRadius:9,border:"none",background:DARK,color:"#fff",display:"flex",alignItems:"center",justifyContent:"center"}}><IconPlus size={16} strokeWidth={2.6}/></button>
                      </div>
                    );
                  })}
                </div>
              )}
              <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" value={closureCash} readOnly={countMode}
                aria-label="Efectivo contado"
                onChange={e=>setClosureCash(e.target.value)}
                style={{width:"100%",height:52,borderRadius:10,border:`1.5px solid ${BORDER}`,padding:"0 14px",fontSize:20,fontWeight:900,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:10}}/>

              {diff!==null && (
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",borderRadius:10,marginBottom:12,
                  background:Math.abs(diff)<0.01?"rgba(47,125,50,0.1)":"#FFEBEE",
                  border:`1.5px solid ${Math.abs(diff)<0.01?GREEN:ALERT_RED}`}}>
                  <span style={{fontSize:13,fontWeight:800,color:DARK}}>
                    {Math.abs(diff)<0.01?"Caja cuadrada ✓":diff>0?"Sobra efectivo":"Falta efectivo"}
                  </span>
                  <span style={{fontSize:18,fontWeight:900,color:Math.abs(diff)<0.01?GREEN:ALERT_RED}}>{diff>0?"+":""}{$(diff)}</span>
                </div>
              )}

              <input type="text" placeholder="Nota (opcional) — ej: $5 de caja chica para cambio"
                value={closureNotes} onChange={e=>setClosureNotes(e.target.value)}
                style={{width:"100%",padding:"11px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,
                  fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
          </Sheet>
        );
      })()}

      {/* ── MODAL DAR DE BAJA (mermas) ──────────────────────────── */}
      {wasteModal && (()=>{
        const wasteProducts = products.length ? products : adminProducts;
        const qty = parseFloat(newWaste.quantity)||0;
        const ctxItem = wasteOrderCtx?.order_items?.find(i=>i.product_id===newWaste.product_id);
        const unitPrice = wasteOrderCtx ? (ctxItem?.unit_price ?? 0) : (wasteProducts.find(p=>p.id===newWaste.product_id)?.price ?? 0);
        const reasons = wasteOrderCtx ? WASTE_REASONS.filter(r=>r!==STAFF_REASON) : WASTE_REASONS;
        const closeWaste = () => { setWasteModal(false); setWasteOrderCtx(null); };
        return (
          <Sheet onClose={closeWaste} maxWidth={460} eyebrow="Dar de baja"
            title={wasteOrderCtx ? `Pedido #${wasteOrderCtx.order_number} · ${wasteOrderCtx.table_label}` : "Producto no cobrado"}
            footer={
              <button disabled={!newWaste.product_id||!qty||qty<=0||wasteSaving} onClick={registerWaste}
                style={{...btn(ALERT_RED,"#fff",!newWaste.product_id||!qty||qty<=0||wasteSaving),width:"100%",height:54,fontSize:16}}>
                {wasteSaving?"Guardando…":newWaste.product_id&&qty>0?`Registrar baja · −${$(qty*unitPrice)}`:"Registrar baja"}
              </button>
            }>

              <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>Producto</p>
              {wasteOrderCtx ? (
                <select value={newWaste.product_id} onChange={e=>setNewWaste(w=>({...w,product_id:e.target.value}))}
                  style={{width:"100%",padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:12}}>
                  <option value="">— Elegir producto del pedido —</option>
                  {(wasteOrderCtx.order_items||[]).map(i=><option key={i.id} value={i.product_id}>{i.product_name}</option>)}
                </select>
              ) : (
                <select value={newWaste.product_id} onChange={e=>setNewWaste(w=>({...w,product_id:e.target.value}))}
                  style={{width:"100%",padding:"12px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:12}}>
                  <option value="">— Elegir producto —</option>
                  {catsFor(wasteProducts).map(cat=>{
                    const prods = wasteProducts.filter(p=>p.category===cat);
                    if (!prods.length) return null;
                    return <optgroup key={cat} label={cat}>{prods.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>;
                  })}
                </select>
              )}

              <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>Cantidad</p>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:12}}>
                <button onClick={()=>setNewWaste(w=>({...w,quantity:String(Math.max(1,(parseFloat(w.quantity)||1)-1))}))}
                  style={{width:48,height:48,borderRadius:12,fontSize:22,fontWeight:900,background:CREAM2,color:DARK,border:"none",cursor:"pointer",fontFamily:FONT}}>−</button>
                <input type="number" inputMode="numeric" min="1" value={newWaste.quantity} onChange={e=>setNewWaste(w=>({...w,quantity:e.target.value}))}
                  style={{flex:1,height:48,borderRadius:10,border:`1.5px solid ${BORDER}`,padding:"0 12px",fontSize:18,fontWeight:800,fontFamily:FONT,color:DARK,background:"#fff",textAlign:"center" as const,outline:"none"}}/>
                <button onClick={()=>setNewWaste(w=>({...w,quantity:String((parseFloat(w.quantity)||0)+1)}))}
                  style={{width:48,height:48,borderRadius:12,fontSize:22,fontWeight:900,background:DARK,color:"#fff",border:"none",cursor:"pointer",fontFamily:FONT}}>+</button>
              </div>

              <p style={{fontSize:11,fontWeight:700,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>Motivo</p>
              <div style={{display:"flex",gap:6,flexWrap:"wrap" as const,marginBottom:12}}>
                {reasons.map(r=>(
                  <button key={r} onClick={()=>setNewWaste(w=>({...w,reason:r}))} style={{
                    padding:"8px 14px",borderRadius:99,fontSize:13,fontWeight:700,fontFamily:FONT,cursor:"pointer",
                    border:`1.5px solid ${newWaste.reason===r?ALERT_RED:BORDER}`,
                    background:newWaste.reason===r?"rgba(198,40,40,0.08)":"transparent",
                    color:newWaste.reason===r?ALERT_RED:MUTED}}>
                    {newWaste.reason===r?"✓ ":""}{r}
                  </button>
                ))}
              </div>

              <input type="text" placeholder="Detalle (opcional) — ej: se cayó al emplatar"
                value={newWaste.notes} onChange={e=>setNewWaste(w=>({...w,notes:e.target.value}))}
                style={{width:"100%",padding:"11px 14px",borderRadius:10,border:`1.5px solid ${BORDER}`,
                  fontSize:13,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:14}}/>

              <p style={{fontSize:12,fontWeight:600,color:MUTED}}>
                {wasteOrderCtx
                  ? "El pedido sigue igual y se cobra normal — esto solo registra el costo del producto para volver a hacerlo."
                  : "Se descuenta el inventario de sus ingredientes (si el producto tiene receta)."}
              </p>
          </Sheet>
        );
      })()}

      {/* ── FASE 17: CAMBIAR PRODUCTO DE UN PEDIDO YA ENVIADO ──────── */}
      {swapTarget && (()=>{
        const swapProducts = products.filter(p=>p.id!==swapTarget.item.product_id);
        const chosen = swapProducts.find(p=>p.id===swapProductId);
        const newTotal = swapTarget.order.total - swapTarget.item.quantity*swapTarget.item.unit_price + (chosen ? swapTarget.item.quantity*chosen.price : 0);
        const closeSwap = () => { setSwapTarget(null); setSwapProductId(""); setSwapError(""); };
        return (
          <Sheet onClose={closeSwap} maxWidth={460} eyebrow="Cambiar producto"
            title={`#${swapTarget.order.order_number} · ${swapTarget.order.table_label}`}
            footer={
              <>
                {swapError && <p style={{fontSize:13,fontWeight:800,color:ALERT_RED,marginBottom:8}}>{swapError}</p>}
                <button disabled={!swapProductId||swapSaving} onClick={submitSwap}
                  style={{...btn(DARK,"#fff",!swapProductId||swapSaving),width:"100%",height:54,fontSize:16}}>
                  {swapSaving?"Guardando…":"Cambiar producto"}
                </button>
              </>
            }>
              <div style={{background:CREAM,borderRadius:12,padding:"10px 14px",marginBottom:14}}>
                <p style={{fontSize:11,fontWeight:800,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.08em",marginBottom:4}}>Se va a reemplazar</p>
                <p style={{fontSize:16,fontWeight:800,color:DARK}}>{swapTarget.item.quantity}× {swapTarget.item.product_name}</p>
              </div>

              <p style={{fontSize:11,fontWeight:800,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.1em",marginBottom:8}}>Nuevo producto</p>
              <select value={swapProductId} onChange={e=>setSwapProductId(e.target.value)}
                style={{width:"100%",height:50,padding:"0 14px",borderRadius:12,border:`1.5px solid ${BORDER}`,fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:14}}>
                <option value="">— Elegir producto —</option>
                {catsFor(swapProducts).map(cat=>{
                  const prods = swapProducts.filter(p=>p.category===cat);
                  if (!prods.length) return null;
                  return <optgroup key={cat} label={cat}>{prods.map(p=><option key={p.id} value={p.id}>{p.name} — {$(p.price)}</option>)}</optgroup>;
                })}
              </select>

              {chosen && (
                <div style={{background:"rgba(58,124,80,0.08)",border:"1px solid rgba(58,124,80,0.25)",borderRadius:12,padding:"10px 14px",marginBottom:14,display:"flex",justifyContent:"space-between"}}>
                  <span style={{fontSize:13,fontWeight:700,color:MUTED}}>Nuevo total del pedido</span>
                  <span style={{fontSize:16,fontWeight:900,color:GREEN}}>{$(newTotal)}</span>
                </div>
              )}

              <p style={{fontSize:12,fontWeight:600,color:MUTED}}>
                {swapTarget.item.item_status==="preparando"
                  ? "Este producto ya se estaba preparando: el reemplazo entra como nuevo para la estación. Si el original se desperdició, regístralo luego en “Dar de baja”."
                  : "No se descuenta ni repone inventario — el producto original nunca se llegó a preparar."}
              </p>
          </Sheet>
        );
      })()}

      {/* ── POPUP DE MESA (CAJA) — abre al tocar una mesa, mismo patrón
           que "Confirmar pedido" del mesero ─────────────────────── */}
      {payModalMesa && (()=>{
        const orders = mesaOrdersOf(cOrders, payModalMesa);
        if (!orders.length) return null;
        const total = orders.reduce((s,o)=>s+o.total,0);
        const pendingOrders = orders.filter(o=>o.payment_status==="pending" && o.status!=="cancelado");
        const pendingTotal = pendingOrders.reduce((s,o)=>s+o.total,0);
        const physicalTable = !/llevar|delivery|domicilio/i.test(payModalMesa);
        const canReleaseTable = physicalTable && orders.every(o=>o.payment_status==="paid" && o.status==="listo");
        const methodLabels={efectivo:"Efectivo",tarjeta:"Tarjeta",transferencia:"Transferencia"};
        const methodBg={efectivo:DARK,tarjeta:RED,transferencia:GOLD};
        const methodFg={efectivo:"#fff",tarjeta:"#fff",transferencia:DARK};
        const closeModal = () => { setPayModalMesa(null); setCashierMesa(null); setChargeIntent(null); };
        const canPayWholeMesa = paymentSchemaReady && pendingOrders.length>1 && !pendingOrders.some(o=>partiallyPaidOrders.has(o.id));
        // Cobro en dos pasos: tocar el método solo lo elige; el cobro se hace
        // con el botón de confirmar, que repite monto y método.
        const pickMethod = (target: string, m: "efectivo"|"tarjeta"|"transferencia") => {
          haptic();
          setChargeIntent(prev => prev?.target===target && prev.method===m ? null : {target, method:m});
        };
        // Efectivo: "¿con cuánto paga?" con montos rápidos y el vuelto calculado.
        const cashHelper = (amount: number) => {
          const received = parseFloat(cashReceived);
          const change = Math.round((received-amount)*100)/100;
          const quick = [...new Set([amount, Math.ceil(amount), Math.ceil(amount/5)*5, Math.ceil(amount/10)*10, 20, 50, 100]
            .map(v=>Math.round(v*100)/100).filter(v=>v>=amount))].slice(0,5);
          return (
            <div style={{background:"#fff",border:`1px solid ${BORDER}`,borderRadius:12,padding:"10px 12px",marginTop:9}}>
              <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
                <label style={{fontSize:13,fontWeight:800,color:MUTED,whiteSpace:"nowrap" as const}}>Paga con</label>
                <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" aria-label="Monto recibido en efectivo"
                  value={cashReceived} onChange={e=>setCashReceived(e.target.value)}
                  style={{flex:1,minWidth:0,height:44,borderRadius:10,border:`1.5px solid ${BORDER}`,padding:"0 12px",fontSize:18,fontWeight:900,fontFamily:FONT,color:DARK,background:CARD}}/>
              </div>
              <div style={{display:"flex",gap:6,flexWrap:"wrap" as const}}>
                {quick.map(v=>(
                  <button key={v} onClick={()=>{haptic();setCashReceived(v.toFixed(2));}}
                    style={{height:36,padding:"0 12px",borderRadius:99,border:`1.5px solid ${parseFloat(cashReceived)===v?DARK:BORDER}`,background:parseFloat(cashReceived)===v?DARK:"transparent",color:parseFloat(cashReceived)===v?"#fff":DARK,fontSize:13,fontWeight:800,fontFamily:FONT,cursor:"pointer"}}>
                    {v===amount?"Justo":Number.isInteger(v)?`$${v}`:$(v)}
                  </button>
                ))}
              </div>
              {!isNaN(received) && received>0 && (
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:10,padding:"10px 12px",borderRadius:10,
                  background:change>=0?"rgba(47,125,50,0.1)":"#FFEBEE"}}>
                  <span style={{fontSize:14,fontWeight:800,color:change>=0?GREEN:ALERT_RED}}>{change>=0?"Vuelto":"Falta"}</span>
                  <span style={{fontSize:24,fontWeight:900,color:change>=0?GREEN:ALERT_RED}}>{$(Math.abs(change))}</span>
                </div>
              )}
            </div>
          );
        };
        const confirmBtn = (label: string, amount: number, onConfirm: ()=>void, busy=false) => (
          <>
          {chargeIntent?.method==="efectivo" && cashHelper(amount)}
          <div style={{display:"flex",gap:8,marginTop:9}}>
            <button onClick={()=>setChargeIntent(null)} aria-label="Cancelar cobro" className="cb-icon-btn" style={{height:52,width:52}}>
              <IconClose size={20}/>
            </button>
            <button disabled={busy} onClick={onConfirm}
              style={{...btn(GREEN,"#fff",busy),flex:1,height:52,fontSize:15,gap:8,boxShadow:"0 6px 18px rgba(47,125,50,0.35)"}}>
              <IconCheck size={19} strokeWidth={2.6}/> {busy?"Cobrando…":`Cobrar ${$(amount)} · ${label}`}
            </button>
          </div>
          </>
        );
        return (
          <Sheet onClose={closeModal} maxWidth={500} eyebrow="Caja" title={payModalMesa}
            subtitle={`${orders.length} pedido${orders.length>1?"s":""}${pendingOrders.length?` · ${pendingOrders.length} por cobrar`:" · todo cobrado"}`}>

              <div style={{background:DARK,borderRadius:14,padding:"14px 16px",display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:16}}>
                <div>
                  <span style={{fontSize:13,color:"rgba(255,255,255,0.55)",fontWeight:700,display:"block"}}>{pendingTotal>0?"Por cobrar":"Total mesa"}</span>
                  {pendingTotal>0 && pendingTotal!==total && <span style={{fontSize:12,color:"rgba(255,255,255,0.4)",fontWeight:600}}>Total mesa {$(total)}</span>}
                </div>
                <span style={{fontSize:28,fontWeight:900,color:GOLD}}>{$(pendingTotal>0?pendingTotal:total)}</span>
              </div>

              {canReleaseTable && (
                <div style={{background:tableReleaseSchemaReady?"rgba(47,125,50,0.10)":"#FFF6DD",border:`1.5px solid ${tableReleaseSchemaReady?GREEN:GOLD}`,borderRadius:14,padding:"12px 14px",marginBottom:16}}>
                  {tableReleaseSchemaReady ? (
                    <>
                      <p style={{fontSize:14,fontWeight:800,color:GREEN,marginBottom:8}}>Todo está pagado y listo para entregar.</p>
                      <button onClick={()=>askConfirm(`¿Liberar ${payModalMesa}? La mesa quedará disponible para un nuevo cliente.`,()=>releaseTable(payModalMesa))}
                        style={{...btn(GREEN,"#fff"),width:"100%",height:50,fontSize:15}}>
                        Liberar mesa
                      </button>
                    </>
                  ) : (
                    <p style={{fontSize:13,fontWeight:800,color:"#7A560E"}}>Para liberar mesas falta aplicar Fase 13 en Supabase.</p>
                  )}
                </div>
              )}

              {/* Cobrar toda la mesa: pago es independiente de preparación. */}
              {canPayWholeMesa && (
                <div style={{marginBottom:18,paddingBottom:16,borderBottom:`1.5px dashed ${BORDER}`}}>
                  <p style={{fontSize:14,fontWeight:800,color:DARK,marginBottom:10}}>Cobrar mesa completa · {$(pendingTotal)}</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
                    {(["efectivo","tarjeta","transferencia"] as const).map(m=>{
                      const sel = chargeIntent?.target==="__mesa__" && chargeIntent.method===m;
                      return (
                        <button key={m} onClick={()=>pickMethod("__mesa__", m)} className={`cb-method${sel?" is-selected":""}`}
                          style={{...btn(methodBg[m],methodFg[m]),padding:"0 6px",minWidth:0,height:50,fontSize:13,color:methodFg[m],opacity:chargeIntent?.target==="__mesa__"&&!sel?0.45:1}}>
                          {methodLabels[m]}
                        </button>
                      );
                    })}
                  </div>
                  {chargeIntent?.target==="__mesa__" && confirmBtn(methodLabels[chargeIntent.method], pendingTotal,
                    ()=>{ const m=chargeIntent.method; setChargeIntent(null); payWholeMesa(pendingOrders, m); })}
                  <p style={{fontSize:12,fontWeight:600,color:MUTED,marginTop:8}}>Para dividir entre métodos o cobrar a cada uno por separado, usa los pedidos de abajo.</p>
                </div>
              )}

              {/* Un card por pedido */}
              <div style={{display:"flex",flexDirection:"column" as const,gap:12}}>
                {orders.map(o=>{
                  const isListo = o.status==="listo";
                  const busy = paying===o.id;
                  const hasPartial = partiallyPaidOrders.has(o.id);
                  const canPay = paymentSchemaReady && o.payment_status==="pending" && !hasPartial;
                  const canPayPerPerson = paymentSchemaReady && o.payment_status==="pending";
                  const expanded = expandedOrder===o.id;
                  const isPaid = o.payment_status==="paid";
                  return (
                    <div key={o.id} style={{background:isPaid?"rgba(47,125,50,0.07)":CREAM,borderRadius:14,padding:"12px 14px",border:`1px solid ${isPaid?"rgba(47,125,50,0.3)":"transparent"}`}}>
                      <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",gap:10,marginBottom:10}}>
                        <div style={{minWidth:0}}>
                          <p style={{fontSize:15,fontWeight:900,color:DARK,marginBottom:4}}>#{o.order_number}{o.customer_name?` · ${o.customer_name}`:""}</p>
                          <span style={badge(o.status)}>{o.payment_status==="paid" ? (o.status==="listo" ? "Pagado · listo para entregar" : "Pagado · en preparación") : (o.status==="listo" ? "Pendiente · listo para entregar" : "Pendiente · en preparación")}</span>
                        </div>
                        <div style={{display:"flex",flexDirection:"column" as const,alignItems:"flex-end",gap:6,flexShrink:0}}>
                          <span style={{fontSize:18,fontWeight:900,color:isPaid?GREEN:RED}}>{$(o.total)}</span>
                          <button onClick={()=>setExpandedOrder(expanded?null:o.id)} aria-expanded={expanded}
                            style={{fontSize:12,fontWeight:800,color:DARK,background:"#fff",border:`1px solid ${BORDER}`,borderRadius:10,padding:"0 10px",height:34,cursor:"pointer",fontFamily:FONT}}>
                            {expanded?"Ocultar ▲":`${(o.order_items||[]).length} items ▼`}
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div style={{background:"#fff",borderRadius:10,padding:"8px 12px",marginBottom:10,display:"flex",flexDirection:"column" as const,gap:5}}>
                          {(o.order_items||[]).map(i=>(
                            <div key={i.id}>
                              <div style={{display:"flex",justifyContent:"space-between",fontSize:14,fontWeight:700,color:DARK}}>
                                <span>{i.quantity}× {i.product_name}</span>
                                <span>{$(i.quantity*i.unit_price)}</span>
                              </div>
                              {i.notes && <p style={{fontSize:12,fontWeight:600,color:MUTED}}>Nota: {i.notes}</p>}
                            </div>
                          ))}
                          {(o.order_items||[]).length===0 && <p style={{fontSize:12,color:MUTED,fontWeight:600}}>Sin detalle de items</p>}
                        </div>
                      )}

                      {!paymentSchemaReady && <p style={{fontSize:12,color:ALERT_RED,fontWeight:700,marginBottom:8,background:"#fff",borderRadius:8,padding:"6px 10px"}}>Vista previa segura: no se puede cobrar hasta aplicar Fase 12</p>}
                      {paymentSchemaReady && !isPaid && !isListo && <p style={{fontSize:12,color:MUTED,fontWeight:600,marginBottom:8}}>Preparación en curso — el cobro ya se puede registrar.</p>}
                      {paymentSchemaReady && hasPartial && !isPaid && <p style={{fontSize:12,color:"#7A560E",fontWeight:700,marginBottom:8,background:"#FFF6DD",borderRadius:8,padding:"6px 10px"}}>Ya tiene cobros parciales por persona — sigue cobrando con &quot;Por consumo&quot; hasta cubrir todo.</p>}

                      {isPaid ? (
                        <p style={{display:"flex",alignItems:"center",gap:6,fontSize:14,fontWeight:800,color:GREEN,marginBottom:9}}><IconCheck size={18} strokeWidth={2.6}/> Cobrado</p>
                      ) : (
                        <>
                          <p style={{fontSize:11,fontWeight:800,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.08em",marginBottom:7}}>Método de pago</p>
                          <div className="payment-method-grid" style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:7}}>
                            {(["efectivo","tarjeta","transferencia"] as const).map(m=>{
                              const sel = chargeIntent?.target===o.id && chargeIntent.method===m;
                              return (
                                <button key={m} disabled={!canPay||busy} onClick={()=>pickMethod(o.id, m)} className={`cb-method${sel?" is-selected":""}`}
                                  style={{...btn(methodBg[m],methodFg[m],!canPay||busy),padding:"0 6px",minWidth:0,height:48,fontSize:13,color:!canPay||busy?"#B09080":methodFg[m],
                                    opacity:chargeIntent?.target===o.id&&!sel?0.45:1}}>
                                  {methodLabels[m]}
                                </button>
                              );
                            })}
                          </div>
                          {chargeIntent?.target===o.id && confirmBtn(methodLabels[chargeIntent.method], o.total,
                            ()=>{ const m=chargeIntent.method; setChargeIntent(null); cobrar(o.id,m,o.total); }, busy)}
                        </>
                      )}
                      <div className="order-service-actions" style={{display:"grid",gridTemplateColumns:"repeat(4,minmax(0,1fr))",gap:6,marginTop:9}}>
                        <button disabled={!canPay||busy} onClick={()=>{setChargeIntent(null);setSplitModal(o);setSplitAmounts({efectivo:"",tarjeta:"",transferencia:""});}}
                          style={{...btn("#fff",DARK,!canPay||busy),padding:"0 6px",minWidth:0,height:44,fontSize:13,gap:5,whiteSpace:"nowrap" as const,border:`1px solid ${BORDER}`}}>
                          <IconSplit size={15}/> Dividir
                        </button>
                        <button disabled={!canPayPerPerson||busy} onClick={()=>{setChargeIntent(null);openItemPayModal(o);}}
                          style={{...btn("#fff",DARK,!canPayPerPerson||busy),padding:"0 6px",minWidth:0,height:44,fontSize:13,gap:5,whiteSpace:"nowrap" as const,border:`1px solid ${BORDER}`}}>
                          <IconUsers size={15}/> Consumo
                        </button>
                        <button disabled={busy} onClick={()=>{setChargeIntent(null);setMoveOrder(o);}}
                          style={{...btn("#fff",DARK,busy),padding:"0 6px",minWidth:0,height:44,fontSize:13,gap:5,whiteSpace:"nowrap" as const,border:`1px solid ${BORDER}`}}>
                          <IconMove size={15}/> Mover
                        </button>
                        <button onClick={()=>{setChargeIntent(null);openReceipt(o);}}
                          style={{...btn("#fff",DARK),padding:"0 6px",minWidth:0,height:44,fontSize:13,gap:5,whiteSpace:"nowrap" as const,border:`1px solid ${BORDER}`}}>
                          <IconReceipt size={15}/> Recibo
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
          </Sheet>
        );
      })()}

      {/* ── MODAL MOVER PEDIDO ──────────────────────────────────── */}
      {moveOrder && (
        <Sheet onClose={()=>setMoveOrder(null)} maxWidth={460} eyebrow="Mover pedido"
          title={`#${moveOrder.order_number}${moveOrder.customer_name?` · ${moveOrder.customer_name}`:""}`}
          subtitle={`Ahora en ${moveOrder.table_label} — ¿a qué mesa lo movemos?`}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(130px,1fr))",gap:8}}>
              {mesasList.filter(m=>m!==moveOrder.table_label).map(m=>{
                const busyMesa = mesaOrdersOf(cOrders.length?cOrders:wOrders, m).length>0;
                return (
                  <button key={m} onClick={()=>doMoveOrder(moveOrder, m)}
                    style={{padding:"12px 10px",minHeight:58,borderRadius:12,fontSize:15,fontWeight:800,fontFamily:FONT,cursor:"pointer",textAlign:"left" as const,
                      background:busyMesa?"#fff":CREAM,border:`1.5px solid ${busyMesa?GOLD:BORDER}`,color:DARK,display:"flex",flexDirection:"column" as const,gap:2}}>
                    {m}
                    <span style={{fontSize:11,fontWeight:800,color:busyMesa?"#7A560E":MUTED}}>{busyMesa?"Ocupada":"Libre"}</span>
                  </button>
                );
              })}
            </div>
        </Sheet>
      )}

      {/* ── MODAL PAGO DIVIDIDO ─────────────────────────────────── */}
      {splitModal && (()=>{
        const labels={efectivo:"Efectivo",tarjeta:"Tarjeta",transferencia:"Transferencia"};
        const bgs={efectivo:DARK,tarjeta:RED,transferencia:GOLD};
        const fgs={efectivo:"#fff",tarjeta:"#fff",transferencia:DARK};
        const sum=["efectivo","tarjeta","transferencia"].reduce((s,m)=>s+(parseFloat(splitAmounts[m as keyof typeof splitAmounts])||0),0);
        const diff=Math.round((splitModal.total-sum)*100)/100;
        const ok=Math.abs(diff)<0.01;
        return (
          <Sheet onClose={()=>setSplitModal(null)} maxWidth={460} eyebrow="Pago dividido"
            title={`${splitModal.table_label} · ${$(splitModal.total)}`}
            subtitle="Escribe cuánto paga con cada método. «Resto» completa lo que falta."
            footer={
              <>
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",background:ok?GREEN:diff<0?"#FFEBEE":CREAM2,borderRadius:12,padding:"10px 14px",marginBottom:10}}>
                  <span style={{fontSize:14,fontWeight:800,color:ok?"#fff":diff<0?ALERT_RED:MUTED}}>
                    {ok?"Suma correcta":diff>0?`Faltan ${$(diff)}`:`Excede ${$(-diff)}`}
                  </span>
                  <span style={{fontSize:15,fontWeight:900,color:ok?"#fff":DARK}}>{$(sum)} / {$(splitModal.total)}</span>
                </div>
                <button disabled={!ok||paying===splitModal.id}
                  onClick={()=>{
                    const parts=(["efectivo","tarjeta","transferencia"] as const)
                      .map(m=>({method:m,amount:parseFloat(splitAmounts[m])||0}))
                      .filter(p=>p.amount>0);
                    cobrarSplit(splitModal,parts);
                  }}
                  style={{...btn(RED,"#fff",!ok||paying===splitModal.id),width:"100%",height:54,fontSize:16}}>
                  {paying===splitModal.id?"Guardando…":"Confirmar pago dividido"}
                </button>
              </>
            }>
            {(["efectivo","tarjeta","transferencia"] as const).map(m=>{
              const others = (["efectivo","tarjeta","transferencia"] as const).filter(x=>x!==m).reduce((s,x)=>s+(parseFloat(splitAmounts[x])||0),0);
              const rest = Math.max(0, Math.round((splitModal.total-others)*100)/100);
              return (
                <div key={m} style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                  <div style={{background:bgs[m],borderRadius:10,padding:"0 12px",height:48,display:"flex",alignItems:"center",minWidth:112}}>
                    <span style={{fontSize:14,fontWeight:800,color:fgs[m]}}>{labels[m]}</span>
                  </div>
                  <input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" aria-label={`Monto en ${labels[m]}`}
                    value={splitAmounts[m]}
                    onChange={e=>setSplitAmounts(p=>({...p,[m]:e.target.value}))}
                    style={{flex:1,minWidth:0,height:48,borderRadius:10,border:`1.5px solid ${BORDER}`,padding:"0 12px",fontSize:17,fontWeight:800,fontFamily:FONT,color:DARK,background:"#fff"}}/>
                  <button onClick={()=>setSplitAmounts(p=>({...p,[m]:rest?rest.toFixed(2):""}))} disabled={!rest}
                    style={{...btn(CREAM2,DARK,!rest),height:48,padding:"0 10px",fontSize:12,minHeight:48}}>Resto</button>
                </div>
              );
            })}
          </Sheet>
        );
      })()}

      {/* ── MODAL PAGO POR CONSUMO/PERSONA ──────────────────────── */}
      {itemPayModal && (()=>{
        const items = itemPayModal.order_items||[];
        const methodLabels={efectivo:"Efectivo",tarjeta:"Tarjeta",transferencia:"Transferencia"};
        const methodBg={efectivo:DARK,tarjeta:RED,transferencia:GOLD};
        const methodFg={efectivo:"#fff",tarjeta:"#fff",transferencia:DARK};
        const subtotal = items.reduce((s,i)=>s+(parseFloat(itemPayAlloc[i.id])||0)*i.unit_price,0);
        const anyPending = items.some(i=>(itemPayPending[i.id]?.pending ?? i.quantity) > 0.0001);
        const closeModal = () => setItemPayModal(null);
        const setAlloc = (id: string, v: number, max: number) => {
          haptic();
          const q = Math.max(0, Math.min(max, v));
          setItemPayAlloc(prev=>({...prev,[id]:q?String(q):""}));
        };
        return (
          <Sheet onClose={closeModal} maxWidth={480} eyebrow="Pago por consumo"
            title={`#${itemPayModal.order_number} · ${itemPayModal.table_label}`}
            subtitle={anyPending ? "Marca lo que consumió esta persona y con qué paga. Repite hasta cubrir todo." : undefined}
            footer={anyPending ? (
              <>
                {itemPayError && <p style={{fontSize:13,fontWeight:800,color:ALERT_RED,marginBottom:8}}>{itemPayError}</p>}
                <button disabled={itemPaySaving||subtotal<=0} onClick={submitItemPayment}
                  style={{...btn(RED,"#fff",itemPaySaving||subtotal<=0),width:"100%",height:54,fontSize:16}}>
                  {itemPaySaving?"Guardando…":subtotal>0?`Registrar pago · ${$(subtotal)} · ${methodLabels[itemPayMethod]}`:"Elige productos"}
                </button>
              </>
            ) : undefined}>

              {!anyPending ? (
                <div style={{background:"rgba(47,125,50,0.1)",border:`1.5px solid ${GREEN}`,borderRadius:12,padding:"14px 16px"}}>
                  <p style={{fontSize:15,fontWeight:800,color:GREEN}}>Todo el pedido está cobrado</p>
                </div>
              ) : (
                <>
                  <div style={{display:"flex",flexDirection:"column" as const,gap:8,marginBottom:14}}>
                    {items.map(i=>{
                      const p = itemPayPending[i.id] || {product_name:i.product_name, quantity:i.quantity, paid:0, pending:i.quantity};
                      if (p.pending<=0.0001) return (
                        <div key={i.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 12px",background:CREAM,borderRadius:10,opacity:0.55}}>
                          <span style={{fontSize:14,fontWeight:700,color:DARK}}>{i.product_name}</span>
                          <span style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:12,fontWeight:800,color:GREEN}}><IconCheck size={15}/> Cobrado</span>
                        </div>
                      );
                      const q = parseFloat(itemPayAlloc[i.id])||0;
                      return (
                        <div key={i.id} style={{display:"flex",alignItems:"center",gap:10,padding:"10px 12px",background:q>0?"#fff":CREAM,borderRadius:12,border:`1.5px solid ${q>0?RED:"transparent"}`}}>
                          <div style={{flex:1,minWidth:0}}>
                            <p style={{fontSize:14,fontWeight:800,color:DARK}}>{i.product_name}</p>
                            <p style={{fontSize:12,fontWeight:600,color:MUTED}}>Falta {p.pending} de {p.quantity} · {$(i.unit_price)} c/u</p>
                          </div>
                          <div style={{display:"flex",alignItems:"center",height:44,borderRadius:12,overflow:"hidden",border:`1.5px solid ${q>0?RED:BORDER}`,background:"#fff",flexShrink:0}}>
                            <button aria-label={`Quitar ${i.product_name}`} onClick={()=>setAlloc(i.id,q-1,p.pending)} disabled={q<=0}
                              style={{width:42,height:"100%",background:"transparent",color:q>0?RED:"#C9B99F",border:"none",display:"flex",alignItems:"center",justifyContent:"center"}}><IconMinus size={18} strokeWidth={2.6}/></button>
                            <span style={{minWidth:26,textAlign:"center" as const,fontSize:16,fontWeight:900,color:DARK}}>{q}</span>
                            <button aria-label={`Agregar ${i.product_name}`} onClick={()=>setAlloc(i.id,q+1,p.pending)} disabled={q>=p.pending}
                              style={{width:42,height:"100%",background:q>=p.pending?"#E8D8C4":RED,color:"#fff",border:"none",display:"flex",alignItems:"center",justifyContent:"center"}}><IconPlus size={18} strokeWidth={2.6}/></button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <input placeholder="Nombre de la persona (opcional)" value={itemPayPerson} onChange={e=>setItemPayPerson(e.target.value)}
                    style={{width:"100%",height:48,borderRadius:12,border:`1.5px solid ${BORDER}`,padding:"0 14px",fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:12}}/>

                  <p style={{fontSize:12,fontWeight:800,color:MUTED,marginBottom:8,textTransform:"uppercase" as const,letterSpacing:"0.06em"}}>Método de pago</p>
                  <div style={{display:"grid",gridTemplateColumns:"repeat(3,minmax(0,1fr))",gap:8}}>
                    {(["efectivo","tarjeta","transferencia"] as const).map(m=>(
                      <button key={m} onClick={()=>{haptic();setItemPayMethod(m);}} aria-pressed={itemPayMethod===m}
                        style={{...btn(itemPayMethod===m?methodBg[m]:"#fff",itemPayMethod===m?methodFg[m]:DARK),padding:"0 6px",minWidth:0,height:48,fontSize:13,
                          border:itemPayMethod===m?"none":`1.5px solid ${BORDER}`}}>
                        {methodLabels[m]}
                      </button>
                    ))}
                  </div>
                </>
              )}
          </Sheet>
        );
      })()}

      {modal && (
        <Sheet onClose={()=>setModal(false)} maxWidth={480} eyebrow="Confirmar pedido" title={mesa}
          subtitle={`${cartCount} producto${cartCount===1?"":"s"}`}
          footer={
            <>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",marginBottom:10}}>
                <span style={{fontSize:14,color:MUTED,fontWeight:800}}>Total</span>
                <span style={{fontSize:26,fontWeight:900,color:DARK}}>{$(cartTotal)}</span>
              </div>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1.8fr",gap:10}}>
                <button onClick={()=>setModal(false)} style={{...btn(CREAM2,DARK),height:54,padding:"0 10px",whiteSpace:"nowrap" as const}}>Agregar más</button>
                <button disabled={sending||!customerName.trim()||cartItems.length===0} onClick={sendToKitchen}
                  style={{...btn(RED,"#fff",sending||!customerName.trim()||cartItems.length===0),height:54,fontSize:16,fontWeight:900}}>
                  {sending?"Enviando…":!customerName.trim()?"Falta el nombre":"Enviar pedido"}
                </button>
              </div>
            </>
          }>
            <label style={{display:"block",fontSize:12,fontWeight:800,color:customerName.trim()?MUTED:RED,textTransform:"uppercase" as const,letterSpacing:"0.06em",marginBottom:6}}>
              Nombre del cliente {customerName.trim()?"":"· obligatorio"}
            </label>
            <input type="text" placeholder="Ej: Ana" autoComplete="off" enterKeyHint="done"
              value={customerName} onChange={e=>{setCustomerName(e.target.value);setCustomerNameEdited(true);}}
              style={{width:"100%",height:50,padding:"0 14px",borderRadius:12,border:`1.5px solid ${customerName.trim()?BORDER:RED}`,
                fontSize:16,fontWeight:700,fontFamily:FONT,color:DARK,background:"#fff",outline:"none",marginBottom:14}}/>

            <div style={{display:"flex",flexDirection:"column",gap:8,marginBottom:14}}>
              {cartItems.map(i=>{
                const allNotes = [...i.notes, i.customNote].filter(Boolean).join(", ");
                return (
                  <div key={i.id} style={{background:CREAM,borderRadius:12,padding:"10px 12px"}}>
                    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:10}}>
                      <div style={{minWidth:0,flex:1}}>
                        <p style={{fontSize:15,fontWeight:800,color:DARK,lineHeight:1.25}}>{i.name}</p>
                        <p style={{fontSize:13,fontWeight:900,color:RED}}>{$(i.qty*i.price)}</p>
                      </div>
                      <div style={{display:"flex",alignItems:"center",height:42,borderRadius:12,overflow:"hidden",border:`1.5px solid ${RED}`,background:"#fff",flexShrink:0}}>
                        <button aria-label={i.qty===1?`Quitar ${i.name}`:`Uno menos de ${i.name}`} onClick={()=>{haptic();i.qty===1?removeCartItem(i.id):changeQty(i.id,-1);}}
                          style={{width:42,height:"100%",background:"transparent",color:RED,border:"none",display:"flex",alignItems:"center",justifyContent:"center"}}>
                          {i.qty===1?<IconTrash size={17}/>:<IconMinus size={18} strokeWidth={2.6}/>}
                        </button>
                        <span style={{minWidth:26,textAlign:"center" as const,fontSize:16,fontWeight:900,color:DARK}}>{i.qty}</span>
                        <button aria-label={`Uno más de ${i.name}`} onClick={()=>{haptic();changeQty(i.id,1);}}
                          style={{width:42,height:"100%",background:RED,color:"#fff",border:"none",display:"flex",alignItems:"center",justifyContent:"center"}}>
                          <IconPlus size={18} strokeWidth={2.6}/>
                        </button>
                      </div>
                    </div>
                    {allNotes && <p style={{fontSize:12,fontWeight:700,color:MUTED,marginTop:6}}>Nota: {allNotes}</p>}
                  </div>
                );
              })}
              {cartItems.length===0 && <p style={{fontSize:14,color:MUTED,fontWeight:700,textAlign:"center" as const,padding:"10px 0"}}>Sin productos — agrega algo o cierra esta ventana</p>}
            </div>

            <input type="text" placeholder="Nota de mesa (opcional) — ej: alérgico al gluten"
              value={tableNote} onChange={e=>setTableNote(e.target.value)}
              style={{width:"100%",height:48,padding:"0 14px",borderRadius:12,border:`1.5px solid ${BORDER}`,
                fontSize:14,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"}}/>
        </Sheet>
      )}
      {/* ── COMPROBANTE (WhatsApp / imprimir) ───────────────────── */}
      {receipt && (()=>{
        const { order, pays } = receipt;
        const methodName: Record<string,string> = { efectivo:"Efectivo", tarjeta:"Tarjeta", transferencia:"Transferencia" };
        const paid = pays.reduce((s,p)=>s+p.amount,0);
        return (
          <Sheet onClose={()=>setReceipt(null)} maxWidth={420} eyebrow="Comprobante" title={`Pedido #${order.order_number}`}
            footer={
              <>
                <button disabled={!!receiptBusy} onClick={()=>{ haptic(); sendReceipt("png"); }}
                  style={{...btn("#1F7A4D","#fff",!!receiptBusy),width:"100%",height:54,fontSize:16,gap:8,marginBottom:8}}>
                  <IconShare size={18}/> {receiptBusy==="png"?"Preparando imagen…":"Enviar por WhatsApp (imagen)"}
                </button>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
                  <button disabled={!!receiptBusy} onClick={()=>{ haptic(); sendReceipt("pdf"); }}
                    style={{...btn("#fff",DARK,!!receiptBusy),height:48,gap:6,border:`1.5px solid ${BORDER}`}}>
                    <IconDownload size={16}/> {receiptBusy==="pdf"?"Generando…":"PDF"}
                  </button>
                  <button onClick={()=>window.print()} style={{...btn(DARK,"#fff"),height:48,gap:6}}><IconReceipt size={16}/> Imprimir</button>
                </div>
              </>
            }>
            <div className="cb-receipt" style={{background:"#fff",borderRadius:14,padding:"18px 16px",border:`1px dashed ${BORDER}`,fontFamily:FONT,color:DARK}}>
              <div style={{textAlign:"center" as const,marginBottom:12}}>
                <img src="/logo.jpg" alt="" style={{width:56,height:56,borderRadius:12,objectFit:"cover" as const,margin:"0 auto 6px",display:"block"}}/>
                <p style={{fontSize:17,fontWeight:900}}>Cabane Sandwiches</p>
                <p style={{fontSize:12,fontWeight:700,color:MUTED}}>{new Date(order.created_at).toLocaleString("es-EC",{day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit"})}</p>
                <p style={{fontSize:13,fontWeight:800,marginTop:4}}>{order.table_label}{order.customer_name?` · ${order.customer_name}`:""}</p>
              </div>
              <div style={{borderTop:`1px dashed ${BORDER}`,borderBottom:`1px dashed ${BORDER}`,padding:"10px 0",display:"flex",flexDirection:"column" as const,gap:6}}>
                {(order.order_items||[]).map(i=>(
                  <div key={i.id} style={{display:"flex",justifyContent:"space-between",gap:10,fontSize:14,fontWeight:700}}>
                    <span>{i.quantity}× {i.product_name}</span><span>{$(i.quantity*i.unit_price)}</span>
                  </div>
                ))}
              </div>
              <div style={{display:"flex",justifyContent:"space-between",fontSize:20,fontWeight:900,padding:"10px 0 6px"}}>
                <span>Total</span><span>{$(order.total)}</span>
              </div>
              {pays.map((p,idx)=>(
                <div key={idx} style={{display:"flex",justifyContent:"space-between",fontSize:13,fontWeight:700,color:MUTED}}>
                  <span>Pagado · {methodName[p.method]||p.method}</span><span>{$(p.amount)}</span>
                </div>
              ))}
              <p style={{fontSize:13,fontWeight:900,marginTop:8,color:order.payment_status==="paid"?GREEN:"#7A560E"}}>
                {order.payment_status==="paid" ? "Pagado" : paid>0 ? `Falta por pagar ${$(order.total-paid)}` : "Pendiente de pago"}
              </p>
              <p style={{fontSize:12,fontWeight:700,color:MUTED,textAlign:"center" as const,marginTop:12}}>¡Gracias por su visita!</p>
              <p style={{fontSize:10,fontWeight:700,color:MUTED,textAlign:"center" as const,marginTop:4,opacity:0.8}}>Comprobante interno de consumo — no es factura</p>
            </div>
          </Sheet>
        );
      })()}

      {/* ── EDITAR PRODUCTO ─────────────────────────────────────── */}
      {editProd && (
        <Sheet onClose={()=>setEditProd(null)} maxWidth={460} eyebrow="Editar producto" title={editProd.name||"Producto"}
          footer={
            <div style={{display:"grid",gridTemplateColumns:"auto 1fr",gap:10}}>
              <button onClick={()=>{const id=editProd.id;setEditProd(null);deleteProduct(id);}} aria-label="Eliminar producto"
                style={{...btn("rgba(198,40,40,0.1)",ALERT_RED),height:52,width:52,padding:0}}><IconTrash size={19}/></button>
              <button onClick={async()=>{await saveEditProd();toast("Producto actualizado");}} disabled={!editProd.name||!editProd.price}
                style={{...btn(RED,"#fff",!editProd.name||!editProd.price),height:52,fontSize:16}}>Guardar cambios</button>
            </div>
          }>
          {(()=>{
            const field = {width:"100%",height:48,padding:"0 14px",borderRadius:12,border:`1.5px solid ${BORDER}`,fontSize:15,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"};
            const lbl = (t:string) => <p style={{fontSize:11,fontWeight:800,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.08em",margin:"12px 0 6px"}}>{t}</p>;
            return (
              <>
                {lbl("Nombre")}
                <input value={editProd.name} onChange={e=>setEditProd(ep=>ep?{...ep,name:e.target.value}:ep)} style={field}/>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1.4fr",gap:10}}>
                  <div>{lbl("Precio")}<input type="number" inputMode="decimal" step="0.01" value={editProd.price} onChange={e=>setEditProd(ep=>ep?{...ep,price:e.target.value}:ep)} style={field}/></div>
                  <div>{lbl("Categoría")}
                    <select value={editProd.category} onChange={e=>setEditProd(ep=>ep?{...ep,category:e.target.value}:ep)} style={field}>
                      {catList.map(c=><option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                </div>
                {lbl("Qué lleva (sale en la carta del cliente)")}
                <textarea rows={3} placeholder="Ej: Pan artesanal, pollo a la plancha, queso gouda, lechuga y tomate" value={editProd.description} onChange={e=>setEditProd(ep=>ep?{...ep,description:e.target.value}:ep)}
                  style={{...field,height:"auto",padding:"12px 14px",resize:"vertical" as const}}/>
              </>
            );
          })()}
        </Sheet>
      )}

      {/* ── GESTIONAR USUARIO ───────────────────────────────────── */}
      {manageUser && editProfile && editRoles && resetPwFor && (()=>{
        const roleLabels: Record<Role,string> = { waiter:"Mesero", kitchen:"Cocina", bar:"Barra", cashier:"Caja", admin:"Admin" };
        const field = {width:"100%",height:48,padding:"0 14px",borderRadius:12,border:`1.5px solid ${BORDER}`,fontSize:15,fontWeight:600,fontFamily:FONT,color:DARK,background:"#fff",outline:"none"};
        const section = (t:string) => <p style={{fontSize:11,fontWeight:800,color:MUTED,textTransform:"uppercase" as const,letterSpacing:"0.08em",margin:"18px 0 8px"}}>{t}</p>;
        const close = () => { setManageUser(null); setEditProfile(null); setEditRoles(null); setResetPwFor(null); };
        return (
          <Sheet onClose={close} maxWidth={480} eyebrow="Gestionar usuario" title={manageUser.name} subtitle={manageUser.email||undefined}>
            {section("Datos")}
            <div style={{display:"flex",flexDirection:"column" as const,gap:8}}>
              <input aria-label="Nombre" placeholder="Nombre" value={editProfile.name} onChange={e=>setEditProfile({...editProfile,name:e.target.value})} style={field}/>
              <input aria-label="Email" placeholder="Email" type="email" value={editProfile.email} onChange={e=>setEditProfile({...editProfile,email:e.target.value})} style={field}/>
              <button disabled={!editProfile.name||!editProfile.email||(editProfile.name===manageUser.name&&editProfile.email===(manageUser.email||""))}
                onClick={async()=>{await patchUser({id:manageUser.id,name:editProfile.name,email:editProfile.email});toast("Datos guardados");close();}}
                style={{...btn(DARK,"#fff",!editProfile.name||!editProfile.email||(editProfile.name===manageUser.name&&editProfile.email===(manageUser.email||""))),height:46}}>Guardar datos</button>
            </div>

            {section("Roles")}
            <div style={{display:"flex",gap:6,flexWrap:"wrap" as const,marginBottom:8}}>
              {ROLE_ORDER.map(r=>{
                const on = editRoles.roles.includes(r);
                return (
                  <button key={r} type="button" aria-pressed={on} onClick={()=>{haptic();setEditRoles({...editRoles,roles:on?editRoles.roles.filter(x=>x!==r):[...editRoles.roles,r]});}}
                    style={{minHeight:42,padding:"6px 14px",borderRadius:999,fontSize:14,fontWeight:800,fontFamily:FONT,border:`1.5px solid ${on?DARK:BORDER}`,cursor:"pointer",background:on?DARK:"#fff",color:on?"#fff":MUTED,display:"inline-flex",alignItems:"center",gap:5}}>
                    {on && <IconCheck size={14} strokeWidth={3}/>}{roleLabels[r]}
                  </button>
                );
              })}
            </div>
            <button disabled={!editRoles.roles.length||editRoles.roles.slice().sort().join()===manageUser.roles.slice().sort().join()}
              onClick={async()=>{await updateUserRoles(manageUser.id,editRoles.roles);toast("Roles actualizados");close();}}
              style={{...btn(DARK,"#fff",!editRoles.roles.length||editRoles.roles.slice().sort().join()===manageUser.roles.slice().sort().join()),width:"100%",height:46}}>Guardar roles</button>

            {section("Contraseña")}
            <div style={{display:"flex",gap:8}}>
              <input aria-label="Nueva contraseña" placeholder="Nueva contraseña (mín. 6)" type="password" value={resetPwFor.password}
                onChange={e=>setResetPwFor({...resetPwFor,password:e.target.value})} style={{...field,flex:1,minWidth:0}}/>
              <button disabled={resetPwFor.password.length<6} onClick={async()=>{await patchUser({id:manageUser.id,password:resetPwFor.password});toast("Contraseña cambiada");close();}}
                style={{...btn(DARK,"#fff",resetPwFor.password.length<6),height:48,padding:"0 16px",flexShrink:0}}>Cambiar</button>
            </div>

            {section("Acceso")}
            <button onClick={()=>{const id=manageUser.id;close();removeUserProfile(id);}}
              style={{...btn("rgba(198,40,40,0.1)",ALERT_RED),width:"100%",height:46,gap:6}}><IconTrash size={17}/> Quitar acceso a {manageUser.name}</button>
          </Sheet>
        );
      })()}
    </div>
  );
}
