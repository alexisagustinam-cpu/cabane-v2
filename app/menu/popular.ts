// "Los más pedidos": sale de las ventas reales del sistema, no de una lista
// escrita a mano. Por cada categoría se marcan los 2 productos que más se
// pidieron en los últimos 30 días (pedidos cancelados no cuentan). Un producto
// necesita al menos MIN_UNITS vendidas para marcarse, así una categoría con
// pocas ventas no destaca algo que casi nadie pidió. Las categorías de menos
// de MIN_ITEMS platos no marcan ninguno.
//
// Sin imports: así las pruebas de node lo cargan directo.

export const POPULAR_DAYS = 30;
export const PER_SECTION = 2;
export const MIN_UNITS = 5;
// Una categoría con menos platos que esto no marca ninguno: con 2 o 3 platos,
// marcar los 2 más pedidos es marcar casi todo y la marca deja de decir algo.
export const MIN_ITEMS = 4;

export type SaleRow = { product_id: string | null; quantity: number | null };

export function salesByProduct(rows: SaleRow[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    if (!r.product_id || !r.quantity || r.quantity < 0) continue;
    m.set(r.product_id, (m.get(r.product_id) || 0) + r.quantity);
  }
  return m;
}

type Sec = { slug: string; items: { id: string; name: string }[] };

// Ids de los más pedidos de cada categoría (Extras no participa).
export function topSellers(sections: Sec[], sales: Map<string, number>, perSection = PER_SECTION, min = MIN_UNITS): Set<string> {
  const top = new Set<string>();
  for (const sec of sections) {
    if (sec.slug === "extras" || sec.items.length < MIN_ITEMS) continue;
    sec.items
      .map(it => ({ id: it.id, name: it.name, n: sales.get(it.id) || 0 }))
      .filter(x => x.n >= min)
      .sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, "es"))
      .slice(0, perSection)
      .forEach(x => top.add(x.id));
  }
  return top;
}

// Con ventas: la marca va en los más pedidos. Sin ventas (no se pudo leer la
// base, o todavía no hay suficientes): se queda la marca de la carta oficial.
export function withPopular<S extends { slug: string; items: { id: string; name: string; recommended?: boolean }[] }>(
  sections: S[], sales: Map<string, number> | null,
): { sections: S[]; mark: "popular" | "casa" } {
  const top = sales ? topSellers(sections, sales) : new Set<string>();
  if (top.size === 0) return { sections, mark: "casa" };
  return {
    mark: "popular",
    sections: sections.map(sec => ({ ...sec, items: sec.items.map(it => ({ ...it, recommended: top.has(it.id) })) })),
  };
}
