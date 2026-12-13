// Lee de la base todo lo que muestra la carta: productos, categorías,
// recetas, ingredientes y los ajustes de pedidos para llevar. Se usa en
// /menu (mesa) y /llevar (con carrito). Pide "*" para seguir funcionando
// aunque la Fase 21 todavía no esté corrida (columnas nuevas ausentes).
import { createClient } from "@supabase/supabase-js";
import { buildMenu, type RawProduct, type RawCategory, type RecipeLine, type Ingredient, type MenuSection } from "./menu-data";
import { withDishExtras } from "./dishes";
import { DEFAULT_TAKEAWAY, settingsFrom, type TakeawaySettings } from "./takeaway";

export async function loadCarta(): Promise<{ sections: MenuSection[]; takeaway: TakeawaySettings }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { sections: [], takeaway: settingsFrom(DEFAULT_TAKEAWAY, process.env) };
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const [{ data: cats }, { data: products }, { data: recipes }, { data: ingredients }, { data: settings }] = await Promise.all([
    db.from("categories").select("*").order("sort"),
    db.from("products").select("*").eq("is_active", true),
    db.from("recipes").select("product_id,ingredient_id"),
    db.from("ingredients").select("id,name"),
    db.from("menu_settings").select("*").eq("id", 1).maybeSingle(),
  ]);
  return {
    sections: withDishExtras(buildMenu((products || []) as RawProduct[], (cats || []) as RawCategory[], (recipes || []) as RecipeLine[], (ingredients || []) as Ingredient[])),
    takeaway: settingsFrom(settings as Partial<TakeawaySettings> | null, process.env),
  };
}
