// Carta pública que abre el QR de la mesa. Sin login y sin carrito: en la
// mesa el pedido lo toma el mesero. Se regenera cada minuto, así un cambio
// en Admin (precio, receta, plato oculto, imagen) llega solo a la carta.
import type { Metadata, Viewport } from "next";
import CartaClient from "./CartaClient";
import { loadCarta } from "./load";
import { INFO } from "./info";
import { display, text } from "./fonts";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Carta · Cabane Sandwiches",
  description: "Sánduches, desayunos, cafés y postres de Cabane Sandwiches en Ibarra. Precios actualizados.",
  openGraph: { title: "Carta · Cabane Sandwiches", images: ["/logo.jpg"] },
};

export const viewport: Viewport = { themeColor: "#DBC9B1" };

export default async function MenuPage() {
  const { sections, mark } = await loadCarta();
  return (
    <div className={`${display.variable} ${text.variable}`}>
      <CartaClient sections={sections} info={INFO} mark={mark} />
    </div>
  );
}
