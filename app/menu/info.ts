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
  address: "Sánchez y Cifuentes y José Miguel Leoro", // esquina, según el pin de Google Maps (código 8VRH+C8). Confirmar en el local
  mapsUrl: "https://www.google.com/maps/place/Cabane+sandwiches/@0.3410326,-78.1217045,17z/data=!4m6!3m5!1s0x8e2a3df2029c3fbb:0x7ff064147d4aa637!8m2!3d0.3410326!4d-78.1217045",
  // Copiado de la ficha de Google Maps el 2026-12-07. Si cambia allá, cambiarlo aquí.
  hours: {
    1: [["16:30", "22:00"]],
    2: [["16:30", "22:00"]],
    3: [["08:30", "12:00"], ["16:30", "22:00"]],
    4: [["08:30", "12:00"], ["16:30", "22:00"]],
    5: [["08:30", "12:00"], ["16:30", "22:00"]],
    6: [["08:30", "12:00"], ["16:30", "22:30"]],
    0: [["09:00", "13:00"], ["16:30", "21:00"]],
  },
  whatsapp: "593958853197", // número de la ficha de Google (095 885 3197). CONFIRMAR que es el WhatsApp de pedidos
  instagram: "https://www.instagram.com/cabanesandwiches.ec/",
  tiktok: null,
  googleReviewUrl: null,
  reviews: [],
};
