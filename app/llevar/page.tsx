// La misma carta, con carrito: el cliente arma su pedido y lo envía por
// WhatsApp al local (retiro o domicilio). Este es el enlace que va en
// Instagram, WhatsApp y Google. El pedido no entra al sistema: lo arma el
// mesero y confirma el pago por el chat.
import type { Metadata, Viewport } from "next";
import CartaClient from "../menu/CartaClient";
import { loadCarta } from "../menu/load";
import { INFO } from "../menu/info";
import { display, text } from "../menu/fonts";

export const revalidate = 60;

export const metadata: Metadata = {
  title: "Pide para llevar · Cabane Sandwiches",
  description: "Arma tu pedido de Cabane Sandwiches en Ibarra y envíalo por WhatsApp, para retirar o a domicilio.",
  openGraph: { title: "Pide para llevar · Cabane Sandwiches", images: ["/logo.jpg"] },
};

export const viewport: Viewport = { themeColor: "#DBC9B1" };

export default async function LlevarPage() {
  const { sections, takeaway, mark } = await loadCarta();
  return (
    <div className={`${display.variable} ${text.variable}`}>
      <CartaClient sections={sections} info={INFO} takeaway={takeaway} mark={mark} />
    </div>
  );
}
