import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { buildMenu, displayName, cleanDescription, openStatus, price, joinEs, ingredientName, usefulIngredients, CATEGORY_ART, FALLBACK_ORDER } from "../app/menu/menu-data.ts";

const P = (name, category, p, extra = {}) => ({ id: name + category + p, name, category, price: p, description: null, ...extra });

test("the menu hides internal charges and keeps Extras last", () => {
  const menu = buildMenu([P("llevar", "Sánduches", 0.25), P("Papas", "Extras", 2.5), P("Clásico", "Sánduches", 5.5), P("Mojito", "Bebidas", 5.5)]);
  assert.deepEqual(menu.map(s => s.name), ["Sánduches", "Bebidas", "Extras"]);
  assert.ok(!menu[0].items.some(i => i.name.toLowerCase() === "llevar"));
});

test("the menu follows the category order from the database", () => {
  const menu = buildMenu([P("Mojito", "Bebidas", 5.5), P("Clásico", "Sánduches", 5.5)], ["Bebidas", "Sánduches"]);
  assert.deepEqual(menu.map(s => s.name), ["Bebidas", "Sánduches"]);
});

test("prices come straight from the products table", () => {
  const menu = buildMenu([P("El de la Casa", "Sánduches", 7.25)]);
  assert.equal(menu[0].items[0].price, 7.25);
  assert.equal(price(7.25), "$7.25");
  assert.equal(price(5), "$5.00");
});

test("a product loaded twice shows once, with the newest price", () => {
  const menu = buildMenu([
    P("Pistacho latte", "Cafés", 4.5, { id: "a", created_at: "2026-01-01" }),
    P("Pistacho latte", "Cafés", 4.75, { id: "b", created_at: "2026-05-01" }),
  ]);
  assert.equal(menu[0].items.length, 1);
  assert.equal(menu[0].items[0].price, 4.75);
});

test("categories use the logo-style drawing, or the image uploaded in Admin", () => {
  const menu = buildMenu([P("El de la Casa", "Sánduches", 7), P("Clásico", "Sánduches", 5.5), P("Latte", "Cafés", 3)],
    [{ name: "Sánduches" }, { name: "Cafés", menu_image: "https://x.supabase.co/storage/v1/object/public/carta/c.png" }]);
  assert.deepEqual(menu[0].items.map(i => i.name), ["Clásico", "El de la Casa"]);
  assert.equal(menu[0].image, "/carta-cat-sanduches.png");
  assert.equal(menu[1].image, "https://x.supabase.co/storage/v1/object/public/carta/c.png");
  assert.equal(buildMenu([P("Latte", "Cafés", 3)])[0].image, "/carta-cat-cafes.png");
  assert.equal(buildMenu([P("Algo", "Categoría nueva", 3)])[0].image, "/menu-figura.png");
  for (const cat of FALLBACK_ORDER.filter(c => c !== "Extras")) {
    assert.ok(CATEGORY_ART[cat], `falta el dibujo de ${cat}`);
    assert.ok(existsSync(new URL(`../public${CATEGORY_ART[cat]}`, import.meta.url)), `no existe ${CATEGORY_ART[cat]}`);
  }
  assert.equal(new Set(Object.values(CATEGORY_ART)).size, Object.keys(CATEGORY_ART).length);
  assert.doesNotMatch(carta, /La de la foto/);
});

test("a dish turned off in Admin → Carta does not show; its photo does", () => {
  const menu = buildMenu([P("Clásico", "Sánduches", 5.5, { menu_visible: false }), P("Chori", "Sánduches", 6.5, { menu_image: "/f.jpg" })]);
  assert.deepEqual(menu[0].items.map(i => i.name), ["Chori"]);
  assert.equal(menu[0].items[0].image, "/f.jpg");
});

test("names and descriptions are tidied for customers", () => {
  assert.equal(displayName("chesscake rafaelo"), "Cheesecake Raffaello");
  assert.equal(displayName("  matcha   latte "), "Matcha latte");
  assert.equal(cleanDescription("elegir 4 ingredientes cebolla, champis, jamon "), "Elegir 4 ingredientes cebolla, champiñones, jamón.");
  assert.equal(cleanDescription("   "), null);
});

test("open status uses Ecuador time, with morning and evening shifts", () => {
  const am = ["08:30", "12:00"], pm = ["16:30", "22:00"];
  const hours = { 0: [["09:00", "13:00"], ["16:30", "21:00"]], 1: [pm], 2: [pm], 3: [am, pm], 4: [am, pm], 5: [am, pm], 6: [am, ["16:30", "22:30"]] };
  // Lunes 2026-12-07 15:00 UTC = 10:00 en Ecuador; el lunes abre solo en la tarde
  assert.equal(openStatus(hours, new Date("2026-12-07T15:00:00Z")).text, "Cerrado, abre hoy a las 16:30");
  // Lunes 18:00 Ecuador
  assert.deepEqual(openStatus(hours, new Date("2026-12-07T23:00:00Z")), { open: true, text: "Abierto ahora, hasta las 22:00" });
  // Miércoles 10:00 Ecuador: turno de la mañana
  assert.equal(openStatus(hours, new Date("2026-12-09T15:00:00Z")).text, "Abierto ahora, hasta las 12:00");
  // Miércoles 14:00 Ecuador: entre turnos
  assert.equal(openStatus(hours, new Date("2026-12-09T19:00:00Z")).text, "Cerrado, abre hoy a las 16:30");
  // Martes 23:00 Ecuador → abre mañana miércoles en la mañana
  assert.equal(openStatus(hours, new Date("2026-12-09T04:00:00Z")).text, "Cerrado, abre mañana a las 08:30");
  // Sin días abiertos
  assert.equal(openStatus({ 0: null }, new Date("2026-12-07T15:00:00Z")).text, "Cerrado");
});

test("the menu shows the real hours, not a pointer to Instagram", () => {
  assert.doesNotMatch(carta, /Consúltalo en nuestro Instagram/);
});

import { readFileSync } from "node:fs";
const carta = readFileSync(new URL("../app/menu/CartaClient.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../app/client-app.tsx", import.meta.url), "utf8");

test("each dish with a recipe or description opens to show what it has", () => {
  assert.match(carta, /aria-expanded=\{open\}/);
  assert.match(carta, /Ver qué lleva/);
  assert.match(carta, /Ingredientes principales:/);
  // sin receta ni descripción no hay pestaña ni mensaje de relleno
  assert.match(carta, /if \(!hasDetail\(item\)\) return <h3 className=\{s\.itemHead\}>\{line\}<\/h3>;/);
  assert.doesNotMatch(carta, /Pregúntale al mesero/);
  // buscar un ingrediente abre los platos que lo llevan
  assert.match(carta, /\(!!q && norm\(detailText\(item\)\)\.includes\(q\)\)/);
});

test("ingredients come from the same recipes the inventory uses", () => {
  const menu = buildMenu(
    [P("Sánduche Especial", "Sánduches", 5.5, { id: "p1" }), P("Chori", "Sánduches", 6.5, { id: "p2" })],
    [],
    [{ product_id: "p1", ingredient_id: "i1" }, { product_id: "p1", ingredient_id: "i2" }, { product_id: "p1", ingredient_id: "i3" }, { product_id: "p1", ingredient_id: "i4" }],
    [{ id: "i1", name: "Tomate" }, { id: "i2", name: "Queso mozzarella" }, { id: "i3", name: "Jamón de espalda " }, { id: "i4", name: "Lechuga" }],
  );
  const especial = menu[0].items.find(i => i.name === "Sánduche Especial");
  assert.deepEqual(especial.ingredients, ["jamón de espalda", "queso mozzarella", "lechuga", "tomate"]);
  assert.equal(joinEs(especial.ingredients), "jamón de espalda, queso mozzarella, lechuga y tomate");
  assert.deepEqual(menu[0].items.find(i => i.name === "Chori").ingredients, []);
});

test("inventory names are written for customers", () => {
  assert.equal(ingredientName("Nutrella"), "Nutella");
  assert.equal(ingredientName("Mezcla cheesecake"), "cheesecake");
  assert.equal(ingredientName("Cerveza Stella"), "Cerveza Stella");
});

test("Admin tells that the description is what the customer reads in the menu", () => {
  assert.match(admin, /Qué lleva \(sale en la carta del cliente\)/);
});

test("a recipe that only repeats the dish name is not shown", () => {
  assert.deepEqual(usefulIngredients("Cerveza Club", ["Cerveza Club"]), []);
  assert.deepEqual(usefulIngredients("Gaseosa", ["cola"]), []);
  assert.deepEqual(usefulIngredients("Mojito", ["ron"]), []);
  assert.deepEqual(usefulIngredients("Cheesecake de arándanos", ["cheesecake", "arándanos"]), []);
  assert.deepEqual(usefulIngredients("Cheesecake de avellana y Ferrero Rocher", ["cheesecake", "avellanas"]), []);
  assert.deepEqual(usefulIngredients("Cuba Libre", ["ron", "cola"]), ["ron", "cola"]);
  assert.deepEqual(usefulIngredients("Pollo a la Plancha", ["pollo a la plancha", "lechuga", "tomate"]), ["pollo a la plancha", "lechuga", "tomate"]);
  assert.deepEqual(usefulIngredients("Copa tres leches", ["tres leches", "crema batida"]), ["tres leches", "crema batida"]);
});

import { statSync } from "node:fs";
import { DISH_CUTOUTS, DISH_PHOTOS, DISH_TEXT, RECOMMENDED, withDishExtras, dishPhoto, slugOf } from "../app/menu/dishes.ts";

test("every dish photo listed exists, light enough for a phone", () => {
  for (const [slug, file] of Object.entries(DISH_PHOTOS)) {
    const f = new URL(`../public/carta/fotos/${file}`, import.meta.url);
    assert.ok(existsSync(f), `falta la foto de ${slug}: ${file}`);
    assert.ok(statSync(f).size < 160_000, `${file} pesa demasiado`);
  }
  assert.equal(dishPhoto("El de la Casa"), "/carta/fotos/el-de-la-casa-v3.webp");
  assert.equal(dishPhoto("Agua con Gas"), null);
});

test("the photo uploaded in Admin wins over the sample one; the sample says it is referential", () => {
  const [sec] = withDishExtras([{ items: [
    { name: "El de la Casa", description: null, image: null },
    { name: "Chori", description: null, image: "https://x.supabase.co/storage/v1/object/public/carta/real.jpg" },
    { name: "Agua con Gas", description: null, image: null },
  ] }]);
  assert.equal(sec.items[0].image, "/carta/fotos/el-de-la-casa-v3.webp");
  assert.equal(sec.items[0].sampleImage, true);
  assert.equal(sec.items[1].image, "https://x.supabase.co/storage/v1/object/public/carta/real.jpg");
  assert.equal(sec.items[1].sampleImage, false);
  assert.equal(sec.items[2].image, null);
  assert.equal(sec.items[2].sampleImage, false);
});

test("cutouts exist, are tiny, and only go with the sample photo", () => {
  for (const [slug, file] of Object.entries(DISH_CUTOUTS)) {
    const f = new URL(`../public/carta/recortes/${file}`, import.meta.url);
    assert.ok(existsSync(f), `falta el recorte de ${slug}: ${file}`);
    assert.ok(statSync(f).size < 60_000, `${file} pesa demasiado`);
    assert.ok(DISH_PHOTOS[slug], `${slug} tiene recorte pero no foto`);
  }
  const [sec] = withDishExtras([{ items: [
    { name: "El de la Casa", description: null, image: null },
    { name: "El de la Casa", description: null, image: "https://x.supabase.co/storage/v1/object/public/carta/real.jpg" },
    { name: "Agua con Gas", description: null, image: null },
  ] }]);
  assert.equal(sec.items[0].cutout, "/carta/recortes/el-de-la-casa-v1.webp");
  assert.equal(sec.items[1].cutout, null);
  assert.equal(sec.items[2].cutout, null);
});

test("the menu footer credits AutomAI Labs and Agustín Mejías", () => {
  const src = readFileSync(new URL("../app/menu/CartaClient.tsx", import.meta.url), "utf8");
  assert.match(src, /href="https:\/\/www\.automailabs\.com"/);
  assert.match(src, />AutomAI Labs</);
  assert.match(src, />Agustín Mejías</);
  assert.match(src, /href="https:\/\/www\.instagram\.com\/agustinmejias_\/"/);
});

test("descriptions come from the official menu, unless Admin wrote one", () => {
  const [sec] = withDishExtras([{ items: [
    { name: "El de la Casa", description: null, image: null },
    { name: "Chori", description: "Lo que escribió el local.", image: null },
    { name: "Campestre", description: null, image: null },
  ] }]);
  assert.match(sec.items[0].description, /queso crema.*aguacate.*salsa de la casa/);
  assert.equal(sec.items[1].description, "Lo que escribió el local.");
  assert.match(sec.items[2].description, /Incluye café y jugo\.$/);
  for (const [slug, t] of Object.entries(DISH_TEXT)) {
    assert.match(t, /^[A-ZÁÉÍÓÚ0-9].*\.$/, `${slug}: debe empezar en mayúscula y terminar en punto`);
    assert.doesNotMatch(t, /  |chesscake|Mas porcion|acompañas/i, `${slug}: error de escritura`);
  }
});

test("the house recommendations are the ones the official menu marks with the girl", () => {
  assert.deepEqual(RECOMMENDED, ["el-de-la-casa", "wuela-meet", "pollo-crujiente", "mixta", "cheesecake-de-avellana-y-ferrero-rocher", "cheesecake-de-nutella-y-kinder"]);
  const [sec] = withDishExtras([{ items: [{ name: "Wuela-Meet", description: null, image: null }, { name: "Chori", description: null, image: null }] }]);
  assert.equal(sec.items[0].recommended, true);
  assert.equal(sec.items[1].recommended, false);
  assert.equal(slugOf("Cheesecake de avellana y Ferrero Rocher"), "cheesecake-de-avellana-y-ferrero-rocher");
});

test("the table menu (/menu) has no cart; only /llevar can order", () => {
  const menuPage = readFileSync(new URL("../app/menu/page.tsx", import.meta.url), "utf8");
  const llevarPage = readFileSync(new URL("../app/llevar/page.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(menuPage, /takeaway=/);
  assert.match(llevarPage, /takeaway=\{takeaway\}/);
  assert.match(carta, /const canOrder = !!takeaway && /);
});

test("a dish with photo opens its sheet in one tap; the sheet closes by swipe, X, outside tap or Escape", () => {
  assert.match(carta, /if \(item\.image\) return \(/);
  assert.match(carta, /aria-haspopup="dialog" onClick=\{\(\) => setFicha\(item\)\}/);
  assert.match(carta, /role="dialog" aria-modal="true"/);
  assert.match(carta, /e\.key === "Escape"/);
  assert.match(carta, /onTouchEnd=\{onTouchEnd\}/);
  assert.match(carta, /\{item\.sampleImage && <p className=\{s\.fichaNote\}>Foto de referencia\.<\/p>\}/);
  // no hay una sección aparte de recomendados que saque al cliente de la carta
  assert.doesNotMatch(carta, /Recomendados de la casa<\/h2>/);
});

test("a dish without photo still opens in place to show what it has", () => {
  assert.match(carta, /\{open \? "Ocultar" : "Ver qué lleva"\}/);
  assert.match(carta, /const hasDetail = \(i: MenuItem\) => !!i\.description \|\| i\.ingredients\.length > 0;/);
});
