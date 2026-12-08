-- ============================================================
-- FASE 22 — Carta: WhatsApp de pedidos y formas de pago de la web
-- Ejecutar COMPLETO en Supabase → SQL Editor (idempotente).
-- Requiere la Fase 21 (tabla menu_settings).
--
--  web_payments: formas de pago que ve el cliente en /llevar, separadas
--                por coma (Transferencia, Efectivo, Tarjeta).
--                Por defecto solo Transferencia: el pago se asegura antes.
--  web_whatsapp: número que recibe los pedidos (solo dígitos, con 593).
-- Se cambian desde Admin → Carta. No toca pedidos ni ventas.
-- ============================================================
alter table menu_settings add column if not exists web_payments text not null default 'Transferencia';
alter table menu_settings add column if not exists web_whatsapp text;
