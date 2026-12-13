// Arma la carta pública a partir de la tabla products, tal como está en la
// base: precios siempre al día, sin datos copiados a mano. Aquí solo se
// ordena, se ocultan cargos internos y se pulen los nombres para el cliente
// (el nombre guardado en la base no se toca).

export interface RawProduct {
  id: string;
  name: string;
  category: string;
  price: number;
  description: string | null;
  created_at?: string | null;
  menu_visible?: boolean | null; // false = no sale en la carta (Admin → Carta)
  menu_image?: string | null;
}
export interface RawCategory { name: string; sort?: number | null; menu_image?: string | null }
export interface RecipeLine { product_id: string; ingredient_id: string }
export interface Ingredient { id: string; name: string }
export interface MenuItem {
  id: string; name: string; price: number; description: string | null; ingredients: string[]; image: string | null;
  sampleImage?: boolean;  // foto referencial (IA), no la real del local
  cutout?: string | null; // el plato recortado sin fondo, para la lista
  recommended?: boolean;  // lleva la chica: de los más pedidos (ventas) o, sin ventas, de la carta oficial
}
export interface MenuSection { name: string; slug: string; image: string; items: MenuItem[] }

// Orden de respaldo cuando no se puede leer la tabla categories.
export const FALLBACK_ORDER = ["Desayunos", "Sánduches", "Clásicos", "Para Compartir", "Tablitas", "Ensaladas", "Cafés", "Bebidas", "Postres", "Extras"];

// Dibujo de cada categoría, con la chica del logo (hechos en Google Flow).
// Una categoría nueva sin dibujo usa el logo. Desde Admin → Carta se cambia por otra imagen.
export const CATEGORY_ART: Record<string, string> = {
  "Desayunos": "/carta-cat-desayunos.png",
  "Sánduches": "/carta-cat-sanduches.png",
  "Clásicos": "/carta-cat-clasicos.png",
  "Para Compartir": "/carta-cat-para-compartir.png",
  "Tablitas": "/carta-cat-tablitas.png",
  "Ensaladas": "/carta-cat-ensaladas.png",
  "Cafés": "/carta-cat-cafes.png",
  "Bebidas": "/carta-cat-bebidas.png",
  "Postres": "/carta-cat-postres.png",
};
export const LOGO_ART = "/menu-figura.png";

// Cargos internos del sistema de pedidos que el cliente no pide de la carta.
const HIDDEN = new Set(["llevar"]);

// Nombres con errores de escritura en la base: se muestran bien escritos.
const NAME_FIX: Record<string, string> = {
  "chesscake avellana y ferrero rocher": "Cheesecake de avellana y Ferrero Rocher",
  "chesscake de arándanos": "Cheesecake de arándanos",
  "chesscake nutrella y kinder": "Cheesecake de Nutella y Kinder",
  "chesscake rafaelo": "Cheesecake Raffaello",
  "humeda de chocolate": "Húmeda de chocolate",
  "nutella cream coffe": "Nutella cream coffee",
  "porcion pollo": "Porción de pollo extra",
  "sanduche pernil": "Sánduche de pernil",
  "capuccino": "Cappuccino",
  "cookies&cream frappe": "Cookies & cream frappé",
  "cinnamon vanilla ice latte": "Cinnamon vanilla ice latte",
  "copa tiramisu": "Copa tiramisú",
  "tiramisu ice latte": "Tiramisú ice latte",
  "mazeratto tiramisu": "Mazeratto tiramisú",
};

const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
const capFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function displayName(raw: string): string {
  const clean = raw.trim().replace(/\s+/g, " ");
  return NAME_FIX[key(clean)] ?? capFirst(clean);
}

export function cleanDescription(raw: string | null): string | null {
  const d = raw?.trim().replace(/\s+/g, " ");
  if (!d) return null;
  return capFirst(d.replace(/\bchampis\b/i, "champiñones").replace(/\bjamon\b/i, "jamón")) + (/[.!?]$/.test(d) ? "" : ".");
}

// Ingredientes del inventario, escritos para el cliente. "Mezcla …" es como
// se lleva el inventario; al cliente se le dice qué es.
const INGREDIENT_FIX: Record<string, string> = {
  "nutrella": "Nutella",
  "mezcla cheesecake": "cheesecake",
  "mezcla tiramisu": "tiramisú",
  "mezcla tres leches": "tres leches",
  "mezcla pancakes": "masa de pancakes",
  "gaseosa / cola": "cola",
  "pan baguette": "pan baguette",
};
// Orden en que se nombran: pan, proteínas, queso, vegetales, lo demás.
const INGREDIENT_RANK = ["masa", "cheesecake", "tiramisú", "tres leches", "café", "chocolate", "ron", "leche", "pan", "tostada", "pollo", "chorizo", "jamón", "jamonada", "salame", "huevo", "queso", "aguacate", "lechuga", "tomate", "cebolla"];

export function ingredientName(raw: string): string {
  const k = key(raw);
  if (INGREDIENT_FIX[k]) return INGREDIENT_FIX[k];
  const clean = raw.trim().replace(/\s+/g, " ");
  // Nombres propios (marcas) quedan igual; lo demás va en minúscula dentro de la frase.
  return /^[A-ZÁÉÍÓÚ][a-záéíóúñ]+ [A-Z]/.test(clean) ? clean : clean.charAt(0).toLowerCase() + clean.slice(1);
}

function rank(name: string): number {
  const n = key(name);
  const i = INGREDIENT_RANK.findIndex(r => n.startsWith(r));
  return i < 0 ? INGREDIENT_RANK.length : i;
}

export function sortIngredients(names: string[]): string[] {
  return [...new Set(names)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b, "es"));
}

// Palabras sueltas sin acento ni plural, para comparar nombres.
const STOP = new Set(["de", "del", "a", "al", "la", "el", "en", "y", "con", "los", "las"]);
const words = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().split(/[^a-z0-9]+/)
  .filter(w => w && !STOP.has(w)).map(w => w.replace(/(es|s)$/, ""));

// La receta solo se muestra si le dice algo al cliente que el nombre no dice.
// "Cerveza Club: cerveza Club" o "Gaseosa: cola" no aportan nada; un solo
// ingrediente tampoco (en bebidas es la base del inventario, no la receta).
export function usefulIngredients(dishName: string, ingredients: string[]): string[] {
  if (ingredients.length < 2) return [];
  const inName = new Set(words(dishName));
  const adds = ingredients.some(i => words(i).some(w => !inName.has(w)));
  return adds ? ingredients : [];
}

// "jamón, queso y tomate"
export function joinEs(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} y ${list[list.length - 1]}`;
}

export function slugify(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function buildMenu(products: RawProduct[], categories: (string | RawCategory)[] = [], recipes: RecipeLine[] = [], ingredients: Ingredient[] = []): MenuSection[] {
  const cats = categories.map(c => typeof c === "string" ? { name: c } as RawCategory : c);
  const categoryOrder = cats.map(c => c.name);
  const catImage = new Map(cats.filter(c => c.menu_image).map(c => [c.name, c.menu_image as string]));
  const ingName = new Map(ingredients.map(i => [i.id, ingredientName(i.name)]));
  const recipeOf = new Map<string, string[]>();
  for (const r of recipes) {
    const n = ingName.get(r.ingredient_id);
    if (!n) continue;
    recipeOf.set(r.product_id, [...(recipeOf.get(r.product_id) || []), n]);
  }

  // Un mismo nombre cargado dos veces: queda el más reciente.
  const byName = new Map<string, RawProduct>();
  for (const p of products) {
    if (HIDDEN.has(key(p.name)) || p.menu_visible === false) continue;
    const k = `${p.category}::${key(p.name)}`;
    const prev = byName.get(k);
    if (!prev || (p.created_at || "") > (prev.created_at || "")) byName.set(k, p);
  }
  const list = [...byName.values()];

  const base = categoryOrder.length ? categoryOrder : FALLBACK_ORDER;
  const present = [...new Set(list.map(p => p.category))];
  const order = [
    ...base.filter(c => c !== "Extras" && present.includes(c)),
    ...present.filter(c => !base.includes(c) && c !== "Extras").sort(),
    ...(present.includes("Extras") ? ["Extras"] : []),
  ];

  return order.map(cat => {
    const items = list
      .filter(p => p.category === cat)
      .map(p => {
        const name = displayName(p.name);
        return {
          id: p.id,
          name,
          price: Number(p.price),
          description: cleanDescription(p.description),
          ingredients: usefulIngredients(name, sortIngredients(recipeOf.get(p.id) || [])),
          image: p.menu_image || null,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
    return { name: cat, slug: slugify(cat), image: catImage.get(cat) || CATEGORY_ART[cat] || LOGO_ART, items };
  }).filter(s => s.items.length);
}

export const price = (n: number) => `$${n.toFixed(2)}`;

// ── Horario ──────────────────────────────────────────────────────────
// Días: 0 domingo … 6 sábado. null = cerrado ese día.
// Turnos de cada día (0 = domingo), en hora de Ecuador. Un día puede tener
// dos turnos (mañana y tarde); null = cerrado.
export type WeekHours = Record<number, [string, string][] | null>;

const toMin = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

// Ecuador continental está todo el año en UTC-5 (sin horario de verano).
export function ecuadorNow(d: Date): { day: number; minutes: number } {
  const t = new Date(d.getTime() - 5 * 3600_000);
  return { day: t.getUTCDay(), minutes: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

export function openStatus(hours: WeekHours, now: Date): { open: boolean; text: string } {
  const { day, minutes } = ecuadorNow(now);
  const today = hours[day] || [];
  const current = today.find(([a, b]) => minutes >= toMin(a) && minutes < toMin(b));
  if (current) return { open: true, text: `Abierto ahora, hasta las ${current[1]}` };
  const later = today.find(([a]) => minutes < toMin(a));
  if (later) return { open: false, text: `Cerrado, abre hoy a las ${later[0]}` };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7, h = hours[d];
    if (h && h.length) return { open: false, text: `Cerrado, abre ${i === 1 ? "mañana" : `el ${DAY_NAMES[d].toLowerCase()}`} a las ${h[0][0]}` };
  }
  return { open: false, text: "Cerrado" };
}

export const DAY_NAMES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
