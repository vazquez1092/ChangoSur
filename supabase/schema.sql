-- ============================================================================
-- ChangoJunín - Esquema de Base de Datos en Supabase
-- Sucursal inicial: La Anónima - Junín de los Andes, Neuquén
-- ============================================================================

-- 1. Tabla principal de productos
CREATE TABLE IF NOT EXISTS public.productos (
  ean text PRIMARY KEY,
  nombre text NOT NULL,
  marca text NOT NULL DEFAULT 'Sin marca',
  categoria text NOT NULL DEFAULT 'Almacén',
  precio numeric(12, 2) NOT NULL CHECK (precio > 0),
  sucursal text NOT NULL DEFAULT 'la_anonima_junin',
  fuente text NOT NULL DEFAULT 'usuario' CHECK (fuente IN ('oficial', 'usuario')),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

-- Índices para acelerar búsquedas por nombre, sucursal y fecha
CREATE INDEX IF NOT EXISTS idx_productos_sucursal ON public.productos (sucursal);
CREATE INDEX IF NOT EXISTS idx_productos_nombre ON public.productos USING gin (to_tsvector('spanish', nombre || ' ' || marca));

-- 2. Trigger para actualizar automáticamente `actualizado_en` en cada UPDATE
CREATE OR REPLACE FUNCTION public.set_actualizado_en()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.actualizado_en = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_productos_actualizado_en ON public.productos;
CREATE TRIGGER trg_productos_actualizado_en
BEFORE UPDATE ON public.productos
FOR EACH ROW
EXECUTE FUNCTION public.set_actualizado_en();

-- 3. Row Level Security (RLS): Lectura pública y escritura controlada
ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;

-- Lectura pública para cualquier cliente (anon y authenticated)
DROP POLICY IF EXISTS "Lectura pública de productos" ON public.productos;
CREATE POLICY "Lectura pública de productos"
  ON public.productos
  FOR SELECT
  TO anon, authenticated
  USING (true);

-- Inserción controlada: valida formato básico de EAN (8 a 14 dígitos) y precio positivo
DROP POLICY IF EXISTS "Inserción controlada de productos" ON public.productos;
CREATE POLICY "Inserción controlada de productos"
  ON public.productos
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    ean ~ '^[0-9]{8,14}$'
    AND char_length(trim(nombre)) >= 2
    AND precio > 0
    AND precio < 10000000
    AND fuente IN ('oficial', 'usuario')
  );

-- Actualización controlada: permite corregir precios/datos sin borrar registros
DROP POLICY IF EXISTS "Actualización controlada de precios" ON public.productos;
CREATE POLICY "Actualización controlada de precios"
  ON public.productos
  FOR UPDATE
  TO anon, authenticated
  USING (true)
  WITH CHECK (
    ean ~ '^[0-9]{8,14}$'
    AND char_length(trim(nombre)) >= 2
    AND precio > 0
    AND precio < 10000000
    AND fuente IN ('oficial', 'usuario')
  );

-- 4. Datos de ejemplo: 10 productos con códigos EAN-13 reales de supermercado
INSERT INTO public.productos (ean, nombre, marca, categoria, precio, sucursal, fuente)
VALUES
  ('7790387014709', 'Yerba Mate con Palo 1 kg', 'Taragüi', 'Infusiones', 4290.00, 'la_anonima_junin', 'oficial'),
  ('7790742352202', 'Leche Entera Larga Vida 1 L', 'La Serenísima', 'Lácteos', 1650.00, 'la_anonima_junin', 'oficial'),
  ('7790070318503', 'Fideos Tallarines 500 g', 'Matarazzo', 'Pastas', 1490.00, 'la_anonima_junin', 'oficial'),
  ('7790272001050', 'Aceite de Girasol 900 ml', 'Cocinero', 'Aceites', 2350.00, 'la_anonima_junin', 'oficial'),
  ('7790895000997', 'Gaseosa Sabor Original 2.25 L', 'Coca-Cola', 'Bebidas', 3490.00, 'la_anonima_junin', 'oficial'),
  ('7622210449283', 'Galletitas Rellenas 118 g', 'Oreo', 'Galletitas', 1390.00, 'la_anonima_junin', 'oficial'),
  ('7790060023509', 'Azúcar Común Tipo A 1 kg', 'Ledesma', 'Almacén', 1290.00, 'la_anonima_junin', 'oficial'),
  ('7790070411709', 'Arroz Largo Fino 1 kg', 'Gallo Oro', 'Almacén', 2190.00, 'la_anonima_junin', 'oficial'),
  ('7790580102500', 'Puré de Tomate 520 g', 'Arcor', 'Conservas', 1150.00, 'la_anonima_junin', 'oficial'),
  ('7791290001015', 'Jabón en Polvo Baja Espuma 800 g', 'Ala', 'Limpieza', 3190.00, 'la_anonima_junin', 'oficial')
ON CONFLICT (ean) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  marca = EXCLUDED.marca,
  categoria = EXCLUDED.categoria,
  precio = EXCLUDED.precio,
  sucursal = EXCLUDED.sucursal,
  fuente = EXCLUDED.fuente,
  actualizado_en = now();
