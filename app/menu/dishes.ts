// Fotos y textos de cada plato para la carta.
//
// Fotos: de prueba, hechas con IA (Google Flow) a partir de las fotos reales
// del Instagram de Cabane. La ficha dice "Foto de referencia". Cuando el local
// suba la foto real en Admin → Carta, esa reemplaza a esta sola, sin tocar código.
//
// Textos: la descripción de la carta oficial de Cabane (publicada en su
// Instagram, sección "Menú"). Si en Admin se escribe "Qué lleva", manda eso.
//
// Sin imports: así las pruebas de node lo cargan directo.

export const slugOf = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Platos con foto: slug → archivo en public/carta/fotos (la prueba revisa que
// existan). Al cambiar una foto se cambia el nombre del archivo, para que ningún
// teléfono siga mostrando la anterior guardada.
export const DISH_PHOTOS: Record<string, string> = {
  "el-de-la-casa": "el-de-la-casa-v3.webp",
  "sloppy-joe": "sloppy-joe-v1.webp",
  "pollo-crujiente": "pollo-crujiente-v1.webp",
  "clasico-desayuno": "clasico-desayuno-v1.webp",
  "campestre": "campestre-v1.webp",
  "tostada-de-aguacate": "tostada-de-aguacate-v1.webp",
  "pancakes": "pancakes-v1.webp",
  "napolitano": "napolitano-v1.webp",
  "blita-cabane": "blita-cabane-v1.webp",
  "cheesecake-de-avellana-y-ferrero-rocher": "cheesecake-de-avellana-y-ferrero-rocher-v1.webp",
  "jamaica": "jamaica-v1.webp",
};

export const dishPhoto = (name: string): string | null => {
  const file = DISH_PHOTOS[slugOf(name)];
  return file ? `/carta/fotos/${file}` : null;
};

// Plato recortado, sin fondo (WebP transparente en public/carta/recortes), que
// se ve en la lista junto al nombre. El recorte sale de la misma foto de la ficha.
export const DISH_CUTOUTS: Record<string, string> = {
  "el-de-la-casa": "el-de-la-casa-v1.webp",
  "sloppy-joe": "sloppy-joe-v1.webp",
  "pollo-crujiente": "pollo-crujiente-v1.webp",
  "clasico-desayuno": "clasico-desayuno-v1.webp",
  "campestre": "campestre-v1.webp",
  "tostada-de-aguacate": "tostada-de-aguacate-v1.webp",
  "pancakes": "pancakes-v1.webp",
  "napolitano": "napolitano-v1.webp",
  "blita-cabane": "blita-cabane-v1.webp",
  "cheesecake-de-avellana-y-ferrero-rocher": "cheesecake-de-avellana-y-ferrero-rocher-v1.webp",
  "jamaica": "jamaica-v1.webp",
};

export const dishCutout = (name: string): string | null => {
  const file = DISH_CUTOUTS[slugOf(name)];
  return file ? `/carta/recortes/${file}` : null;
};

const BREAKFAST =" Incluye café y jugo.";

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
type Dish = { name: string; description: string | null; image: string | null; sampleImage?: boolean; recommended?: boolean; cutout?: string | null };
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
        // Solo con la foto de prueba: si el local sube su foto real, el recorte ya no le corresponde.
        cutout: sample ? dishCutout(item.name) : null,
      };
    }),
  }));
}
