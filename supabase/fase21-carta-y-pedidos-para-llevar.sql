-- ============================================================
-- FASE 21 — Carta pública configurable + pedidos para llevar
-- Ejecutar COMPLETO en Supabase → SQL Editor (idempotente).
-- Requiere fase5-config.sql (categories) y fase1-seguridad.sql (my_role()).
--
-- Qué agrega:
--  1. products.menu_visible / products.menu_image: ocultar un plato de la
--     carta (sigue a la venta en el sistema) y su foto propia.
--  2. categories.menu_image: foto o dibujo de la categoría en la carta.
--  3. menu_settings: una sola fila con el interruptor de pedidos para
--     llevar, el horario y los minutos mínimos para retirar.
--  4. Bucket público "carta" para las fotos que se suben desde Admin.
-- Los pedidos para llevar entran por /api/carta/pedido con la clave del
-- servidor: el cliente no escribe directo en orders.
-- ============================================================

-- 1. Productos
alter table products add column if not exists menu_visible boolean not null default true;
alter table products add column if not exists menu_image text;

-- 2. Categorías
alter table categories add column if not exists menu_image text;

-- La carta pública lee categorías sin sesión (para el orden y la foto).
drop policy if exists categories_public_select on categories;
create policy categories_public_select on categories for select to anon using (true);

-- 3. Ajustes de la carta (una sola fila, id = 1)
create table if not exists menu_settings (
  id               int primary key default 1 check (id = 1),
  takeaway_enabled boolean not null default false,
  takeaway_from    text not null default '11:00',   -- hora de Ecuador, HH:MM
  takeaway_until   text not null default '21:00',
  pickup_minutes   int  not null default 20 check (pickup_minutes between 5 and 180),
  updated_at       timestamptz not null default now()
);
insert into menu_settings (id) values (1) on conflict (id) do nothing;

alter table menu_settings enable row level security;
drop policy if exists menu_settings_select on menu_settings;
create policy menu_settings_select on menu_settings for select to anon, authenticated using (true);
drop policy if exists menu_settings_write on menu_settings;
create policy menu_settings_write on menu_settings for update to authenticated
  using (my_role() = 'admin') with check (my_role() = 'admin');

-- 4. Fotos de la carta (lectura pública; se suben con la clave del servidor)
insert into storage.buckets (id, name, public)
values ('carta', 'carta', true)
on conflict (id) do update set public = true;
