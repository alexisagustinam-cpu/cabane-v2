// Carta pública (la abre el QR que muestra el mesero). Sin login. Lee los
// productos activos con la clave del servidor cuando existe; si no, con la
// clave pública (products ya se puede leer así). Se regenera cada minuto,
// así un cambio de precio en Admin llega solo a la carta.
import { createClient } from "@supabase/supabase-js";
import type { Metadata, Viewport } from "next";
import { Gloock, Barlow_Semi_Condensed } from "next/font/google";
import CartaClient from "./CartaClient";
import { buildMenu, type RawProduct, type RecipeLine, type Ingredient } from "./menu-data";
import { INFO } from "./info";

export const revalidate = 60;

const display = Gloock({ subsets: ["latin"], weight: "400", variable: "--f-display", display: "swap" });
const text = Barlow_Semi_Condensed({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--f-text", display: "swap" });

export const metadata: Metadata = {
  title: "Carta · Cabane Sandwiches",
  description: "Sánduches, desayunos, cafés y postres de Cabane Sandwiches en Ibarra. Precios actualizados.",
  openGraph: { title: "Carta · Cabane Sandwiches", images: ["/logo.jpg"] },
};

export const viewport: Viewport = { themeColor: "#DBC9B1" };

// Lo que lleva cada plato sale de las recetas de Admin → Inventario (las
// mismas que descuentan el inventario) y de su descripción en Productos.
async function getProducts(): Promise<{ products: RawProduct[]; order: string[]; recipes: RecipeLine[]; ingredients: Ingredient[] }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { products: [], order: [], recipes: [], ingredients: [] };
  const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
  const [{ data: cats }, { data: products }, { data: recipes }, { data: ingredients }] = await Promise.all([
    db.from("categories").select("name,sort").order("sort"),
    db.from("products").select("id,name,category,price,description,created_at").eq("is_active", true),
    db.from("recipes").select("product_id,ingredient_id"),
    db.from("ingredients").select("id,name"),
  ]);
  return {
    products: (products || []) as RawProduct[],
    order: (cats || []).map(c => c.name as string),
    recipes: (recipes || []) as RecipeLine[],
    ingredients: (ingredients || []) as Ingredient[],
  };
}

export default async function MenuPage() {
  const { products, order, recipes, ingredients } = await getProducts();
  const sections = buildMenu(products, order, recipes, ingredients);
  return (
    <div className={`${display.variable} ${text.variable}`}>
      <CartaClient sections={sections} info={INFO} />
    </div>
  );
}
