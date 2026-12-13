// Lee de la base todo lo que muestra la carta: productos, categorías,
// recetas, ingredientes y los ajustes de pedidos para llevar. Se usa en
// /menu (mesa) y /llevar (con carrito). Pide "*" para seguir funcionando
// aunque la Fase 21 todavía no esté corrida (columnas nuevas ausentes).
import { createClient } from "@supabase/supabase-js";
import { buildMenu, type RawProduct, type RawCategory, type RecipeLine, type Ingredient, type MenuSection } from "./menu-data";
import { withDishExtras } from "./dishes";
import { POPULAR_DAYS, salesByProduct, withPopular, type SaleRow } from "./popular";
import { DEFAULT_TAKEAWAY, settingsFrom, type TakeawaySettings } from "./takeaway";

// Ventas de los últimos 30 días, sumadas por producto. Solo con la llave de
// servidor (las ventas no son públicas). Se guardan 30 minutos en memoria para
// no leer miles de filas cada vez que se regenera la carta (cada minuto).
let salesMemo: { at: number; sales: Map<string, number> } | null = null;
const SALES_TTL = 30 * 60_000;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type DB = ReturnType<typeof createClient<any>>;
async function loadSales(db: DB): Promise<Map<string, number> | null> {
  if (salesMemo && Date.now() - salesMemo.at < SALES_TTL) return salesMemo.sales;
  const since = new Date(Date.now() - POPULAR_DAYS * 86_400_000).toISOString();
  const rows: SaleRow[] = [];
  const PAGE = 1000;
  for (let from = 0; from < 20 * PAGE; from += PAGE) {
    const { data, error } = await db.from("order_items")
      .select("product_id,quantity,orders!inner(created_at,status)")
      .neq("orders.status", "cancelado").gte("orders.created_at", since)
      .order("id").range(from, from + PAGE - 1);
    if (error) return null;
    rows.push(...((data || []) as SaleRow[]));
    if (!data || data.length < PAGE) break;
  }
  const sales = salesByProduct(rows);
  salesMemo = { at: Date.now(), sales };
  return sales;
}

export async function loadCarta(): Promise<{ sections: MenuSection[]; takeaway: TakeawaySettings; mark: "popular" | "casa" }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { sections: [], takeaway: settingsFrom(DEFAULT_TAKEAWAY, process.env), mark: "casa" };
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const [{ data: cats }, { data: products }, { data: recipes }, { data: ingredients }, { data: settings }] = await Promise.all([
    db.from("categories").select("*").order("sort"),
    db.from("products").select("*").eq("is_active", true),
    db.from("recipes").select("product_id,ingredient_id"),
    db.from("ingredients").select("id,name"),
    db.from("menu_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  const sales = process.env.SUPABASE_SERVICE_ROLE_KEY ? await loadSales(db).catch(() => null) : null;
  const { sections, mark } = withPopular(
    withDishExtras(buildMenu((products || []) as RawProduct[], (cats || []) as RawCategory[], (recipes || []) as RecipeLine[], (ingredients || []) as Ingredient[])),
    sales,
  );
  return { sections, mark, takeaway: settingsFrom(settings as Partial<TakeawaySettings> | null, process.env) };
}
