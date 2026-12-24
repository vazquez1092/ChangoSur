/**
 * Cliente de Supabase para ChangoJunín.
 * Reemplaza SUPABASE_URL y SUPABASE_ANON_KEY con los valores de tu proyecto.
 * Si no están configurados, la app funciona automáticamente en modo local/offline
 * usando la caché en localStorage con los 10 productos de ejemplo.
 */
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

export const SUPABASE_URL = 'https://wxszzlaxiuipbkacrbyk.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_-YzmrNhqeMxuk3mQ-TSxlA_7j46Onwz';

export function isSupabaseConfigured() {
  return (
    Boolean(SUPABASE_URL) &&
    Boolean(SUPABASE_ANON_KEY) &&
    !SUPABASE_ANON_KEY.includes('PEGA-TU-CLAVE-PUBLICA') &&
    !SUPABASE_ANON_KEY.startsWith('sb_secret_')
  );
}

export const supabase = isSupabaseConfigured()
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
      },
    })
  : null;
