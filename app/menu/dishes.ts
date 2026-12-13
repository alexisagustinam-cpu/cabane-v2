// Fotos y textos de cada plato para la carta.
//
// Fotos: hechas con IA (Google Flow) siguiendo la carta oficial de Cabane,
// todas en la misma "sesión" (mesa de madera, pared vino, luz de vela). Son
// referenciales: la carta lo dice debajo de cada foto. Cuando el local suba
// la foto real en Admin → Carta, esa reemplaza a esta sola, sin tocar código.
//
// Textos: la descripción de la carta oficial de Cabane (publicada en su
// Instagram, sección "Menú"). Si en Admin se escribe "Qué lleva", manda eso.
//
// Sin imports: así las pruebas de node lo cargan directo.

export const slugOf = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Platos con foto en public/carta/platos/<slug>.webp (la prueba revisa que existan).
export const DISH_PHOTOS = new Set([
  // Sánduches
  "clasico", "cabane-wich", "el-de-la-casa", "wuela-meet", "chori", "pollo-en-salsa", "pollo-a-la-plancha",
  "pollo-crujiente", "sloppy-joe", "vegetariano", "sanduche-clasico", "sanduche-especial", "sanduche-mixto", "sanduche-de-pernil",
  // Desayunos
  "clasico-desayuno", "napolitano", "campestre", "pancakes", "tostada-de-aguacate", "omelette", "tostada-francesa",
  // Clásicos, ensaladas, tablitas y para compartir
  "pollo-clasico-cabane", "chori-lomo-cabane", "cabane-salad", "tipo-cesar", "blita-clasica", "blita-cabane",
  "la-sabrosa", "la-jugosa", "mixta",
  // Bebidas
  "batidos", "copa-de-vino-tinto", "cuba-libre", "jamaica", "jugo-natural", "jugos", "latte-baileys", "limonada",
  "limonada-de-coco", "limonada-de-fresa", "milkshake", "mojito", "te-helado",
  // Cafés
  "americano", "aromatica", "cappuccino", "chocolate-caliente", "cinnamon-vanilla-ice-latte", "cinnamon-vanilla-latte",
  "coco-ice-latte", "coconut-matcha-ice-latte", "colada-morada", "cookies-cream-frappe", "dulce-de-leche-frappe",
  "dulce-de-leche-ice-latte", "frappe-pumpkin", "frappuccino", "frutos-rojos-ice-latte", "frutos-rojos-matcha-ice-latte",
  "ice-latte", "kinder-ice-latte", "latte-ferrero-rocher", "manzana-caramel-latte", "matcha-frappe", "matcha-latte",
  "moca-ice-latte", "mocaccino", "mocafrape", "nutella-cream-coffee", "pistacho-latte", "pumpkin-spice", "tiramisu-ice-latte",
  // Postres
  "cheesecake-de-arandanos", "cheesecake-de-avellana-y-ferrero-rocher", "cheesecake-de-nutella-y-kinder", "cheesecake-raffaello",
  "copa-tiramisu", "copa-tres-leches", "galleta-de-helado", "galleta-sola", "humeda-de-chocolate", "torta-de-zanahoria",
]);

export const dishPhoto = (name: string): string | null => {
  const slug = slugOf(name);
  return DISH_PHOTOS.has(slug) ? `/carta/platos/${slug}.webp` : null;
};

const BREAKFAST = " Incluye café y jugo.";

// Descripciones de la carta oficial, con la ortografía corregida.
export const DISH_TEXT: Record<string, string> = {
  "clasico": "Base fresca de lechuga y tomate, con jamón, salame y queso, y la mayonesa de la casa.",
  "cabane-wich": "Mezcla de jamones y salame, con aceitunas, pickles y queso al orégano, y la mayonesa de la casa.",
  "el-de-la-casa": "Base de queso crema, lechuga fresca y tomates deshidratados, con aguacate, mezcla de jamones, tocino, salame, aceitunas, pickles y queso al orégano, y la salsa de la casa.",
  "wuela-meet": "Fajitas de lomo con pimientos y cebollas salteados, cubiertas con queso derretido y la salsa de la casa.",
  "chori": "Chorizo de hierbas y queso mozzarella, con bastante chimichurri y la salsa de la casa.",
  "pollo-en-salsa": "Trozos de pollo a la plancha con lechuga fresca, tomate y la mayonesa de la casa.",
  "pollo-a-la-plancha": "Pollo a la plancha sobre lechuga y tomate, con queso derretido, champiñones salteados y la mayonesa de la casa.",
  "pollo-crujiente": "Pollo empanizado crujiente con lechuga, tomate y pickles, queso derretido, tocino crocante y la salsa de la casa.",
  "sloppy-joe": "Carne tipo boloñesa en salsa casera, con pickles, abundante queso fundido y la salsa de la casa.",
  "vegetariano": "Base de queso crema, lechuga y tomates deshidratados, con aguacate, champiñones salteados, aceitunas, pickles, queso al orégano y la salsa de la casa.",
  "clasico-desayuno": "Mini sánduche de jamón y queso, huevos revueltos con jamón y fruta fresca." + BREAKFAST,
  "napolitano": "Salsa pomodoro con queso derretido y dos huevos, champiñones salteados y tostadas crujientes." + BREAKFAST,
  "campestre": "Tostadas crujientes, dos huevos fritos, chorizo y tocino crocante, con fruta fresca." + BREAKFAST,
  "pancakes": "Dos pancakes suaves, huevos revueltos y tocino crocante, con fruta fresca." + BREAKFAST,
  "tostada-de-aguacate": "Pan tostado con aguacate cremoso, dos huevos al gusto y champiñones salteados, con fruta fresca." + BREAKFAST,
  "pollo-clasico-cabane": "Filete de pollo a la plancha con papas crujientes y una porción de ensalada fresca.",
  "chori-lomo-cabane": "Filete de lomo de 170 g a la plancha y chorizo de hierbas, con papas crujientes y una porción de ensalada fresca.",
  "tipo-cesar": "Lechuga fresca con trozos de pollo a la plancha, crutones, queso y el aderezo de la casa.",
  "cabane-salad": "Lechuga fresca con tomate, zanahoria rallada, pimientos, champiñones, aceitunas, jamón y queso, con la vinagreta de la casa.",
  "porcion-de-pollo-extra": "120 g de pollo a la plancha para sumar a tu ensalada.",
  "blita-clasica": "Quesos en cubos y jamones, con crutones crocantes, aceitunas, mermelada, salami y frutas frescas.",
  "blita-cabane": "Quesos y jamones con salami y chorizo de hierbas, crutones crocantes, aceitunas, pickles, queso crema, mermelada y frutas frescas.",
  "la-sabrosa": "Base de papas fritas crujientes con fajitas de lomo y verduras salteadas, cubierta de queso derretido.",
  "la-jugosa": "Base de papas fritas crujientes con fajitas de pollo y verduras salteadas, cubierta de queso derretido.",
  "mixta": "Base de papas fritas crujientes con fajitas de pollo y lomo y verduras salteadas, cubierta de queso derretido.",
};

// Los que la carta oficial marca con la chica del logo.
export const RECOMMENDED = ["el-de-la-casa", "wuela-meet", "pollo-crujiente", "mixta", "cheesecake-de-avellana-y-ferrero-rocher", "cheesecake-de-nutella-y-kinder"];

// Completa cada plato con su foto, su texto y si es recomendado. Lo que se
// cargó en Admin (foto real, "Qué lleva") tiene prioridad.
type Dish = { name: string; description: string | null; image: string | null; sampleImage?: boolean; recommended?: boolean };
export function withDishExtras<S extends { items: Dish[] }>(sections: S[]): S[] {
  return sections.map(sec => ({
    ...sec,
    items: sec.items.map(item => {
      const slug = slugOf(item.name);
      const sample = item.image ? null : dishPhoto(item.name);
      return {
        ...item,
        description: item.description || DISH_TEXT[slug] || null,
        image: item.image || sample,
        sampleImage: !!sample,
        recommended: RECOMMENDED.includes(slug),
      };
    }),
  }));
}
