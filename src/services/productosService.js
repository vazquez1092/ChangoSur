/**
 * Servicio de productos para ChangoJunín.
 * - Arranque limpio (sin catálogo precargado).
 * - Búsqueda bajo demanda (caché local instantánea + revalidación en segundo plano).
 * - Cola offline en localStorage para sincronizar al recuperar señal.
 * - Registro opcional y seguro en `chango_historial_precios`.
 */
import { supabase, isSupabaseConfigured } from './supabaseClient.js';

const CACHE_KEY = 'changojunin_productos_cache_v1';
const QUEUE_KEY = 'changojunin_sync_queue_v1';
const TABLE_NAME = 'chango_productos';
const HISTORY_TABLE = 'chango_historial_precios';
const SUCURSAL_DEFAULT = 'la_anonima_junin';
const TODAS_SUCURSALES = ['la_anonima_junin', 'el_todo_junin', 'coope_obrera_junin'];

function readCache() {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeCache(cacheMap) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cacheMap));
  } catch {
    // Ignorar errores de cuota
  }
}

function saveToCache(producto) {
  if (!producto?.ean) return;
  const cache = readCache();
  cache[producto.ean] = producto;
  writeCache(cache);
}

function readQueue() {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // Ignorar errores de cuota
  }
}

function enqueueSync(payload) {
  const queue = readQueue().filter(
    (item) => !(item.ean === payload.ean && item.sucursal === payload.sucursal)
  );
  queue.push(payload);
  writeQueue(queue);
}

async function fetchFromSupabase(ean) {
  if (!navigator.onLine || !isSupabaseConfigured() || !supabase) return null;
  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('*')
      .eq('ean', ean)
      .eq('sucursal', SUCURSAL_DEFAULT)
      .maybeSingle();

    if (!error && data) {
      saveToCache(data);
      return data;
    }
  } catch {
    // Fallo de red o 404 silencioso
  }
  return null;
}

/**
 * Búsqueda bajo demanda:
 * 1) Si existe en caché local, responde al instante y revalida en segundo plano.
 * 2) Si no existe en caché, consulta Supabase.
 */
export async function getProductoByEan(ean, { onRevalidated } = {}) {
  const cleanEan = String(ean || '').trim();
  if (!cleanEan) return { producto: null, source: 'none' };

  const cache = readCache();
  const cached = cache[cleanEan] || null;

  if (cached) {
    // Revalidación en segundo plano sin bloquear el escaneo
    fetchFromSupabase(cleanEan).then((fresh) => {
      if (!fresh) return;
      const freshTime = new Date(fresh.actualizado_en || 0).getTime();
      const cachedTime = new Date(cached.actualizado_en || 0).getTime();
      if (freshTime > cachedTime || Number(fresh.precio) !== Number(cached.precio)) {
        onRevalidated?.(fresh);
      }
    });
    return { producto: cached, source: 'cache' };
  }

  const remote = await fetchFromSupabase(cleanEan);
  if (remote) {
    return { producto: remote, source: 'supabase' };
  }

  return { producto: null, source: 'none' };
}

/**
 * Buscador manual sobre la caché local y Supabase.
 */
export async function searchProductos(query) {
  const q = String(query || '').trim().toLowerCase();
  const localList = Object.values(readCache());

  if (!q) {
    return localList
      .sort((a, b) => new Date(b.actualizado_en || 0) - new Date(a.actualizado_en || 0))
      .slice(0, 12);
  }

  if (navigator.onLine && isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase
        .from(TABLE_NAME)
        .select('*')
        .eq('sucursal', SUCURSAL_DEFAULT)
        .or(`nombre.ilike.%${q}%,marca.ilike.%${q}%,ean.ilike.%${q}%`)
        .limit(20);

      if (!error && Array.isArray(data)) {
        data.forEach(saveToCache);
        if (data.length > 0) return data;
      }
    } catch {
      // Fallback a búsqueda local
    }
  }

  return localList.filter(
    (p) =>
      p.ean.includes(q) ||
      (p.nombre && p.nombre.toLowerCase().includes(q)) ||
      (p.marca && p.marca.toLowerCase().includes(q))
  );
}

/**
 * Intenta registrar el cambio de precio en `chango_historial_precios` si existe.
 */
async function tryLogPriceHistory(previous, nextPayload) {
  if (!previous || Number(previous.precio) === Number(nextPayload.precio)) return;
  if (!navigator.onLine || !isSupabaseConfigured() || !supabase) return;

  try {
    await supabase.from(HISTORY_TABLE).insert({
      ean: nextPayload.ean,
      sucursal: nextPayload.sucursal,
      precio_anterior: Number(previous.precio),
      precio_nuevo: Number(nextPayload.precio),
      fuente: nextPayload.fuente,
    });
  } catch {
    // Silencioso: no rompe la app si la tabla aún no existe
  }
}

/**
 * Crea o actualiza un producto/precio en `chango_productos` (onConflict: 'ean,sucursal').
 * Si no hay conexión, encola la operación en localStorage.
 */
export async function upsertProducto({
  ean,
  sucursal = SUCURSAL_DEFAULT,
  nombre,
  marca = 'Sin marca',
  categoria = 'Almacén',
  precio,
  fuente = 'usuario',
}) {
  const cleanEan = String(ean).trim();
  const previous = readCache()[cleanEan] || null;

  const payload = {
    ean: cleanEan,
    sucursal,
    nombre: String(nombre || `Producto ${cleanEan}`).trim(),
    marca: String(marca || 'Sin marca').trim(),
    categoria: String(categoria || 'Almacén').trim(),
    precio: Number(precio),
    fuente,
    actualizado_en: new Date().toISOString(),
  };

  if (sucursal === SUCURSAL_DEFAULT) {
    saveToCache(payload);
  }

  if (navigator.onLine && isSupabaseConfigured() && supabase) {
    try {
      await tryLogPriceHistory(previous, payload);

      const { data, error } = await supabase
        .from(TABLE_NAME)
        .upsert(payload, { onConflict: 'ean,sucursal' })
        .select()
        .single();

      if (!error && data) {
        saveToCache(data);
        return { producto: data, synced: true };
      }
    } catch {
      // Si falla la red, encolamos abajo
    }
  }

  enqueueSync(payload);
  return { producto: payload, synced: false };
}

/**
 * Sincroniza operaciones pendientes encoladas sin conexión.
 */
export async function syncPendingChanges() {
  const queue = readQueue();
  if (queue.length === 0 || !navigator.onLine || !isSupabaseConfigured() || !supabase) {
    return 0;
  }

  const remaining = [];
  let syncedCount = 0;

  for (const item of queue) {
    try {
      const { data, error } = await supabase
        .from(TABLE_NAME)
        .upsert(item, { onConflict: 'ean,sucursal' })
        .select()
        .single();

      if (!error && data) {
        saveToCache(data);
        syncedCount += 1;
      } else {
        remaining.push(item);
      }
    } catch {
      remaining.push(item);
    }
  }

  writeQueue(remaining);
  return syncedCount;
}

export function getPendingSyncCount() {
  return readQueue().length;
}

/**
 * Consulta multi-sucursal por EAN para comparar precios entre locales de Junín de los Andes.
 */
export async function buscarPreciosEnOtrosLocales(ean) {
  const cleanEan = String(ean || '').trim();
  if (!cleanEan || !navigator.onLine || !isSupabaseConfigured() || !supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from(TABLE_NAME)
      .select('ean, sucursal, nombre, marca, precio, fuente, actualizado_en')
      .eq('ean', cleanEan)
      .in('sucursal', TODAS_SUCURSALES);

    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/**
 * Busca productos por EAN exacto o nombre/marca y agrupa resultados por EAN
 * entre la_anonima_junin, el_todo_junin y coope_obrera_junin.
 */
export async function buscarComparativaProductos(termino) {
  const q = String(termino || '').trim();
  let rows = [];

  if (navigator.onLine && isSupabaseConfigured() && supabase) {
    try {
      let query = supabase
        .from(TABLE_NAME)
        .select('*')
        .in('sucursal', TODAS_SUCURSALES);

      if (q) {
        if (/^[0-9]{8,14}$/.test(q)) {
          query = query.eq('ean', q);
        } else {
          query = query.or(`nombre.ilike.%${q}%,marca.ilike.%${q}%,ean.ilike.%${q}%`);
        }
      } else {
        query = query.order('actualizado_en', { ascending: false });
      }

      const { data, error } = await query.limit(30);
      if (!error && Array.isArray(data)) {
        rows = data;
        data.forEach((p) => {
          if (p.sucursal === SUCURSAL_DEFAULT) saveToCache(p);
        });
      }
    } catch {
      // Fallback a caché local
    }
  }

  if (rows.length === 0) {
    const qLower = q.toLowerCase();
    const localList = Object.values(readCache());
    rows = qLower
      ? localList.filter(
          (p) =>
            p.ean.includes(qLower) ||
            (p.nombre && p.nombre.toLowerCase().includes(qLower)) ||
            (p.marca && p.marca.toLowerCase().includes(qLower))
        )
      : localList.slice(0, 12);
  }

  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.ean)) {
      grouped.set(row.ean, {
        ean: row.ean,
        nombre: row.nombre,
        marca: row.marca || 'Sin marca',
        categoria: row.categoria || 'Almacén',
        sucursales: {},
        masBarato: null,
      });
    }
    const entry = grouped.get(row.ean);
    entry.sucursales[row.sucursal] = row;

    const precio = Number(row.precio);
    if (!entry.masBarato || precio < entry.masBarato.precio) {
      entry.masBarato = { sucursal: row.sucursal, precio };
    }
  }

  return Array.from(grouped.values());
}

/**
 * Obtiene los últimos 5 cambios de precio de un producto en `chango_historial_precios`.
 */
export async function obtenerHistorialPrecio(ean, sucursal = SUCURSAL_DEFAULT) {
  const cleanEan = String(ean || '').trim();
  if (!cleanEan || !navigator.onLine || !isSupabaseConfigured() || !supabase) {
    return [];
  }

  try {
    const { data, error } = await supabase
      .from(HISTORY_TABLE)
      .select('precio_anterior, precio_nuevo, fuente, cambiado_en')
      .eq('ean', cleanEan)
      .eq('sucursal', sucursal)
      .order('cambiado_en', { ascending: false })
      .limit(5);

    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

/**
 * Busca productos por EAN exacto o nombre/marca y agrupa resultados por EAN
 * entre la_anonima_junin, el_todo_junin y coope_obrera_junin.
 */
export async function buscarComparativaProductos(termino) {
  const q = String(termino || '').trim();
  let rows = [];

  if (navigator.onLine && isSupabaseConfigured() && supabase) {
    try {
      let query = supabase
        .from(TABLE_NAME)
        .select('*')
        .in('sucursal', TODAS_SUCURSALES);

      if (q) {
        if (/^[0-9]{8,14}$/.test(q)) {
          query = query.eq('ean', q);
        } else {
          query = query.or(`nombre.ilike.%${q}%,marca.ilike.%${q}%,ean.ilike.%${q}%`);
        }
      } else {
        query = query.order('actualizado_en', { ascending: false });
      }

      const { data, error } = await query.limit(30);
      if (!error && Array.isArray(data)) {
        rows = data;
        data.forEach((p) => {
          if (p.sucursal === SUCURSAL_DEFAULT) saveToCache(p);
        });
      }
    } catch {
      // Fallback a caché local
    }
  }

  if (rows.length === 0) {
    const qLower = q.toLowerCase();
    const localList = Object.values(readCache());
    rows = qLower
      ? localList.filter(
          (p) =>
            p.ean.includes(qLower) ||
            (p.nombre && p.nombre.toLowerCase().includes(qLower)) ||
            (p.marca && p.marca.toLowerCase().includes(qLower))
        )
      : localList.slice(0, 12);
  }

  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.ean)) {
      grouped.set(row.ean, {
        ean: row.ean,
        nombre: row.nombre,
        marca: row.marca || 'Sin marca',
        categoria: row.categoria || 'Almacén',
        sucursales: {},
        masBarato: null,
      });
    }
    const entry = grouped.get(row.ean);
    entry.sucursales[row.sucursal] = row;

    const precio = Number(row.precio);
    if (!entry.masBarato || precio < entry.masBarato.precio) {
      entry.masBarato = { sucursal: row.sucursal, precio };
    }
  }

  return Array.from(grouped.values());
}
