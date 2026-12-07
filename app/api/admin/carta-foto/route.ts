// Admin → Carta: sube la foto de un plato o de una categoría al bucket
// público "carta" (Fase 21) y la guarda en products/categories.menu_image.
// DELETE quita la foto (la carta vuelve al dibujo o a no mostrar foto).
import { requireAdmin } from "../_shared";

const TABLE = { product: "products", category: "categories" } as const;
const MAX_BYTES = 3 * 1024 * 1024;

export async function POST(req: Request) {
  const ctx = await requireAdmin(req);
  if ("error" in ctx) return Response.json({ error: ctx.error }, { status: ctx.status });
  const form = await req.formData().catch(() => null);
  const kind = String(form?.get("kind") || "") as keyof typeof TABLE;
  const id = String(form?.get("id") || "");
  const file = form?.get("file");
  if (!(kind in TABLE) || !/^[0-9a-f-]{36}$/i.test(id)) return Response.json({ error: "Falta a qué plato o categoría va la foto" }, { status: 400 });
  if (!(file instanceof File) || !/^image\/(jpeg|png|webp)$/.test(file.type)) return Response.json({ error: "La foto tiene que ser JPG, PNG o WEBP" }, { status: 400 });
  if (file.size > MAX_BYTES) return Response.json({ error: "La foto pesa más de 3 MB" }, { status: 400 });

  const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
  const path = `${kind}/${id}-${Date.now()}.${ext}`;
  const { error: upErr } = await ctx.admin.storage.from("carta").upload(path, file, { contentType: file.type, upsert: false });
  if (upErr) return Response.json({ error: /bucket/i.test(upErr.message) ? "Falta correr la Fase 21 en Supabase (bucket carta)" : upErr.message }, { status: 400 });
  const url = ctx.admin.storage.from("carta").getPublicUrl(path).data.publicUrl;
  const { error } = await ctx.admin.from(TABLE[kind]).update({ menu_image: url }).eq("id", id);
  if (error) return Response.json({ error: /menu_image/.test(error.message) ? "Falta correr la Fase 21 en Supabase" : error.message }, { status: 400 });
  return Response.json({ ok: true, url });
}

export async function DELETE(req: Request) {
  const ctx = await requireAdmin(req);
  if ("error" in ctx) return Response.json({ error: ctx.error }, { status: ctx.status });
  const { kind, id } = await req.json().catch(() => ({}));
  if (!(kind in TABLE) || !/^[0-9a-f-]{36}$/i.test(String(id))) return Response.json({ error: "Datos incompletos" }, { status: 400 });
  const { error } = await ctx.admin.from(TABLE[kind as keyof typeof TABLE]).update({ menu_image: null }).eq("id", id);
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ ok: true });
}
