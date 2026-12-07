// Datos del local que muestra la carta pública. Lo que esté en null no se
// muestra (la sección se acomoda sola). Las reseñas tienen que ser reales:
// copiadas de Google o Instagram, con el nombre que puso la persona.
import type { WeekHours } from "./menu-data";

export interface Review { author: string; text: string; stars: 1 | 2 | 3 | 4 | 5; source: string }

export const INFO: {
  city: string;
  address: string | null;
  mapsUrl: string | null;
  hours: WeekHours | null;
  whatsapp: string | null; // solo números, con código de país: "5939…"
  instagram: string | null;
  tiktok: string | null;
  googleReviewUrl: string | null;
  reviews: Review[];
} = {
  city: "Ibarra, Ecuador",
  address: null,
  mapsUrl: null,
  hours: null,
  whatsapp: null,
  instagram: "https://www.instagram.com/cabanesandwiches.ec/",
  tiktok: null,
  googleReviewUrl: null,
  reviews: [],
};
