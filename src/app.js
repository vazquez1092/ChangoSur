import { isSupabaseConfigured } from './services/supabaseClient.js';
import {
  getProductoByEan,
  buscarComparativaProductos,
  upsertProducto,
  syncPendingChanges,
  obtenerHistorialPrecio,
} from './services/productosService.js';
import {
  getCart,
  addItem,
  updateQty,
  updateItemPrice,
  removeItem,
  clearCart,
  getTotal,
  getTotalCount,
  getBudget,
  setBudget,
} from './services/carritoService.js';
import {
  startScanner,
  stopScanner,
  getScannerState,
} from './services/scannerService.js';

// Formato moneda ARS
const ars = new Intl.NumberFormat('es-AR', {
  style: 'currency',
  currency: 'ARS',
  maximumFractionDigits: 2,
});

// Referencias DOM
const tabScan = document.getElementById('tab-scan');
const tabCart = document.getElementById('tab-cart');
const viewScan = document.getElementById('view-scan');
const viewCart = document.getElementById('view-cart');
const cartBadge = document.getElementById('cart-badge');
const headerTotal = document.getElementById('header-total');
const statusPill = document.getElementById('status-pill');

const btnToggleCamera = document.getElementById('btn-toggle-camera');
const scannerPlaceholder = document.getElementById('scanner-placeholder');
const scannerFlash = document.getElementById('scanner-flash');
const scannerError = document.getElementById('scanner-error');

const searchInput = document.getElementById('search-input');
const searchResults = document.getElementById('search-results');

const quickCard = document.getElementById('quick-card');
const qcNombre = document.getElementById('qc-nombre');
const qcMarca = document.getElementById('qc-marca');
const qcPrecio = document.getElementById('qc-precio');
const qcFecha = document.getElementById('qc-fecha');
const qcSource = document.getElementById('qc-source');
const qcHistory = document.getElementById('qc-history');
const qcHistoryList = document.getElementById('qc-history-list');
const btnQcAdd = document.getElementById('btn-qc-add');
const btnQcEdit = document.getElementById('btn-qc-edit');

const cartList = document.getElementById('cart-list');
const cartEmpty = document.getElementById('cart-empty');
const cartTotalEl = document.getElementById('cart-total');
const btnClearCart = document.getElementById('btn-clear-cart');

const budgetInput = document.getElementById('budget-input');
const budgetBar = document.getElementById('budget-bar');
const budgetStatus = document.getElementById('budget-status');

const modal = document.getElementById('product-modal');
const modalTitle = document.getElementById('modal-title');
const modalForm = document.getElementById('modal-form');
const mEan = document.getElementById('m-ean');
const mSucursal = document.getElementById('m-sucursal');
const mNombre = document.getElementById('m-nombre');
const mMarca = document.getElementById('m-marca');
const mCategoria = document.getElementById('m-categoria');
const mPrecio = document.getElementById('m-precio');
const btnModalCancel = document.getElementById('btn-modal-cancel');

const toastEl = document.getElementById('toast');

const SUCURSAL_LABELS = {
  la_anonima_junin: 'La Anónima',
  el_todo_junin: 'El Todo',
  coope_obrera_junin: 'Coope. Obrera',
};

let currentProduct = null;
let modalMode = 'new'; // 'new' | 'edit'
let toastTimer = null;

function formatRelativeAge(isoDate) {
  if (!isoDate) return 'Recién';
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (Number.isNaN(diffMs) || diffMs < 60000) return 'Recién';
  const mins = Math.floor(diffMs / 60000);
  if (mins < 60) return `Hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `Hace ${hours} h`;
  const days = Math.floor(hours / 24);
  return `Hace ${days} d`;
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden', 'opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.classList.add('opacity-0');
    setTimeout(() => toastEl.classList.add('hidden'), 200);
  }, 2200);
}

function updateConnectionStatus() {
  const online = navigator.onLine;
  const configured = isSupabaseConfigured();
  if (!online) {
    statusPill.textContent = 'Sin señal (Caché)';
    statusPill.className = 'text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium';
  } else if (!configured) {
    statusPill.textContent = 'Modo Local';
    statusPill.className = 'text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium';
  } else {
    statusPill.textContent = 'En línea';
    statusPill.className = 'text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium';
  }
}

function switchTab(target) {
  const isScan = target === 'scan';
  viewScan.classList.toggle('hidden', !isScan);
  viewCart.classList.toggle('hidden', isScan);

  tabScan.className = isScan
    ? 'flex-1 py-3 text-center font-semibold text-teal-700 border-t-2 border-teal-700 bg-teal-50/50'
    : 'flex-1 py-3 text-center font-medium text-slate-500 border-t-2 border-transparent';

  tabCart.className = !isScan
    ? 'flex-1 py-3 text-center font-semibold text-teal-700 border-t-2 border-teal-700 bg-teal-50/50 relative'
    : 'flex-1 py-3 text-center font-medium text-slate-500 border-t-2 border-transparent relative';
}

function flashScanner() {
  scannerFlash.classList.remove('hidden');
  setTimeout(() => scannerFlash.classList.add('hidden'), 220);
}

async function handleDetectedEan(ean) {
  flashScanner();
  const { producto } = await getProductoByEan(ean, {
    onRevalidated: (fresh) => {
      if (currentProduct?.ean === fresh.ean) {
        showQuickCard(fresh);
      }
      updateItemPrice(fresh.ean, fresh.precio, fresh.nombre, fresh.marca);
      renderCart();
      showToast('Precio actualizado');
    },
  });

  if (producto) {
    showQuickCard(producto);
  } else {
    openProductModal({ ean, isNew: true });
  }
}

function showQuickCard(producto) {
  currentProduct = producto;
  qcNombre.textContent = producto.nombre;
  qcMarca.textContent = `${producto.marca || 'Sin marca'} · EAN ${producto.ean}`;
  qcPrecio.textContent = ars.format(producto.precio);

  qcFecha.textContent = `Actualizado: ${formatRelativeAge(producto.actualizado_en)}`;
  const isOficial = producto.fuente === 'oficial';
  qcSource.textContent = isOficial ? 'Oficial' : 'Vecinos';
  qcSource.className = isOficial
    ? 'text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-teal-50 text-teal-700'
    : 'text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-50 text-amber-700';

  quickCard.classList.remove('hidden');
  quickCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  qcHistory.classList.add('hidden');
  qcHistoryList.innerHTML = '';
  obtenerHistorialPrecio(producto.ean, producto.sucursal || 'la_anonima_junin').then((rows) => {
    if (!rows || rows.length === 0 || currentProduct?.ean !== producto.ean) return;
    qcHistoryList.innerHTML = rows
      .map((r) => {
        const prev = Number(r.precio_anterior);
        const next = Number(r.precio_nuevo);
        const diffPct = prev > 0 ? ((next - prev) / prev) * 100 : 0;
        const sign = diffPct > 0 ? '+' : '';
        const color = diffPct > 0 ? 'text-rose-600' : diffPct < 0 ? 'text-emerald-600' : 'text-slate-500';
        const fecha = r.cambiado_en
          ? new Date(r.cambiado_en).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })
          : '';
        return `
          <li class="flex items-center justify-between text-slate-600">
            <span>${fecha} · ${ars.format(prev)} → <strong class="text-slate-800">${ars.format(next)}</strong></span>
            <span class="font-semibold ${color}">${sign}${diffPct.toFixed(1)}%</span>
          </li>
        `;
      })
      .join('');
    qcHistory.classList.remove('hidden');
  });
}

function openProductModal({ ean, sucursal = 'la_anonima_junin', producto = null, isNew = false }) {
  modalMode = isNew ? 'new' : 'edit';
  modalTitle.textContent = isNew ? 'Alta rápida en góndola' : 'Corregir precio en góndola';
  mEan.value = ean || producto?.ean || '';
  mSucursal.value = producto?.sucursal || sucursal;
  mNombre.value = producto?.nombre || '';
  mMarca.value = producto?.marca || '';
  mCategoria.value = producto?.categoria || 'Almacén';
  mPrecio.value = producto?.precio ? String(producto.precio) : '';

  modal.classList.remove('hidden');
  if (isNew) {
    mNombre.focus();
  } else {
    mPrecio.focus();
    mPrecio.select();
  }
}

function closeProductModal() {
  modal.classList.add('hidden');
}

function renderCart() {
  const items = getCart();
  const total = getTotal(items);
  const count = getTotalCount(items);

  headerTotal.textContent = ars.format(total);
  cartTotalEl.textContent = ars.format(total);
  cartBadge.textContent = String(count);
  cartBadge.classList.toggle('hidden', count === 0);

  cartEmpty.classList.toggle('hidden', items.length > 0);
  cartList.innerHTML = '';

  items.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'bg-white rounded-xl p-3.5 shadow-sm border border-slate-200 flex items-center justify-between gap-3';
    li.innerHTML = `
      <div class="min-w-0 flex-1">
        <p class="font-semibold text-slate-800 truncate">${item.nombre}</p>
        <p class="text-xs text-slate-500">${item.marca} · ${ars.format(item.precio)} c/u</p>
        <p class="text-sm font-bold text-teal-700 mt-0.5">${ars.format(item.precio * item.cantidad)}</p>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        <button data-action="dec" data-ean="${item.ean}" class="w-9 h-9 rounded-lg bg-slate-100 active:bg-slate-200 font-bold text-lg text-slate-700">−</button>
        <span class="w-7 text-center font-semibold text-slate-800">${item.cantidad}</span>
        <button data-action="inc" data-ean="${item.ean}" class="w-9 h-9 rounded-lg bg-teal-100 active:bg-teal-200 font-bold text-lg text-teal-800">+</button>
        <button data-action="del" data-ean="${item.ean}" aria-label="Eliminar" class="w-9 h-9 rounded-lg text-rose-600 active:bg-rose-50 font-bold text-base ml-1">✕</button>
      </div>
    `;
    cartList.appendChild(li);
  });

  renderBudget(total);
}

function renderBudget(total) {
  const budget = getBudget();
  if (!budget) {
    budgetBar.style.width = '0%';
    budgetBar.className = 'h-2.5 rounded-full bg-teal-600 transition-all';
    budgetStatus.textContent = 'Definí un presupuesto opcional para controlar tu gasto.';
    budgetStatus.className = 'text-xs text-slate-500 mt-1.5';
    return;
  }

  const pct = Math.min(100, Math.round((total / budget) * 100));
  budgetBar.style.width = `${pct}%`;

  if (total > budget) {
    budgetBar.className = 'h-2.5 rounded-full bg-rose-600 transition-all';
    budgetStatus.textContent = `¡Te pasaste por ${ars.format(total - budget)}! (${pct}%)`;
    budgetStatus.className = 'text-xs text-rose-600 font-semibold mt-1.5';
  } else if (pct >= 85) {
    budgetBar.className = 'h-2.5 rounded-full bg-amber-500 transition-all';
    budgetStatus.textContent = `Cuidado: estás al ${pct}% del presupuesto (quedan ${ars.format(budget - total)}).`;
    budgetStatus.className = 'text-xs text-amber-700 font-semibold mt-1.5';
  } else {
    budgetBar.className = 'h-2.5 rounded-full bg-teal-600 transition-all';
    budgetStatus.textContent = `Te quedan ${ars.format(budget - total)} (${pct}% usado).`;
    budgetStatus.className = 'text-xs text-slate-600 mt-1.5';
  }
}

async function renderSearch(query) {
  const groups = await buscarComparativaProductos(query);
  searchResults.innerHTML = '';

  if (groups.length === 0) {
    const cleanQ = String(query || '').trim();
    const isEan = /^[0-9]{8,14}$/.test(cleanQ);
    searchResults.innerHTML = `
      <div class="bg-white p-4 rounded-xl border border-slate-200 text-center space-y-2.5">
        <p class="text-sm text-slate-500">Sin resultados${cleanQ ? ` para "${cleanQ}"` : ''}.</p>
        <button id="btn-manual-add" type="button"
          class="w-full py-2.5 rounded-xl bg-teal-700 active:bg-teal-800 text-white font-semibold text-sm">
          + Cargar producto / precio manualmente
        </button>
      </div>
    `;
    document.getElementById('btn-manual-add')?.addEventListener('click', () => {
      openProductModal({
        ean: isEan ? cleanQ : String(Date.now()).slice(-13),
        isNew: true,
      });
    });
    return;
  }

  groups.slice(0, 8).forEach((group) => {
    const card = document.createElement('div');
    card.className = 'bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm space-y-2.5';

    const bestLabel = group.masBarato
      ? `<span class="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">Más barato en ${SUCURSAL_LABELS[group.masBarato.sucursal]}</span>`
      : '';

    const rowsHtml = Object.entries(SUCURSAL_LABELS)
      .map(([sucKey, sucName]) => {
        const item = group.sucursales[sucKey];
        if (!item) {
          return `
            <div class="flex items-center justify-between text-xs py-1.5 border-t border-slate-100">
              <span class="text-slate-500 font-medium">${sucName}</span>
              <div class="flex items-center gap-2">
                <span class="text-slate-400">Sin precio</span>
                <button type="button" data-cmp-edit="${group.ean}" data-suc="${sucKey}"
                  class="px-2 py-1 rounded bg-slate-100 text-slate-700 font-semibold">Cargar</button>
              </div>
            </div>
          `;
        }

        const isOficial = item.fuente === 'oficial';
        const badgeClass = isOficial ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700';
        const badgeText = isOficial ? 'Oficial' : 'Vecinos';
        const age = formatRelativeAge(item.actualizado_en);

        return `
          <div class="flex items-center justify-between gap-2 py-1.5 border-t border-slate-100">
            <div class="min-w-0">
              <div class="flex items-center gap-1.5">
                <span class="text-xs font-semibold text-slate-700">${sucName}</span>
                <span class="text-[10px] font-semibold px-1.5 py-0.5 rounded ${badgeClass}">${badgeText}</span>
              </div>
              <p class="text-[10px] text-slate-400">${age}</p>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
              <span class="font-bold text-teal-700 text-sm">${ars.format(item.precio)}</span>
              <button type="button" data-cmp-add="${group.ean}" data-suc="${sucKey}"
                class="px-2.5 py-1 rounded-lg bg-teal-700 text-white text-xs font-bold">+</button>
              <button type="button" data-cmp-edit="${group.ean}" data-suc="${sucKey}"
                class="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold">Corregir</button>
            </div>
          </div>
        `;
      })
      .join('');

    card.innerHTML = `
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <p class="font-bold text-slate-800 text-sm leading-tight">${group.nombre}</p>
          <p class="text-xs text-slate-500">${group.marca} · ${group.ean}</p>
        </div>
        ${bestLabel}
      </div>
      <div>${rowsHtml}</div>
    `;

    card.querySelectorAll('button[data-cmp-add]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const suc = btn.dataset.suc;
        const prod = group.sucursales[suc];
        if (!prod) return;
        addItem(prod, 1);
        renderCart();
        showToast(`+1 ${prod.nombre} (${SUCURSAL_LABELS[suc]})`);
      });
    });

    card.querySelectorAll('button[data-cmp-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const suc = btn.dataset.suc;
        const prod = group.sucursales[suc] || {
          ean: group.ean,
          sucursal: suc,
          nombre: group.nombre,
          marca: group.marca,
          categoria: group.categoria,
        };
        openProductModal({ ean: group.ean, sucursal: suc, producto: prod, isNew: !group.sucursales[suc] });
      });
    });

    searchResults.appendChild(card);
  });
}

// Eventos
tabScan.addEventListener('click', () => switchTab('scan'));
tabCart.addEventListener('click', () => switchTab('cart'));

btnToggleCamera.addEventListener('click', async () => {
  scannerError.classList.add('hidden');
  if (getScannerState()) {
    await stopScanner();
    btnToggleCamera.textContent = 'Activar cámara';
    scannerPlaceholder.classList.remove('hidden');
  } else {
    scannerPlaceholder.classList.add('hidden');
    btnToggleCamera.textContent = 'Detener cámara';
    await startScanner('reader', handleDetectedEan, (errMsg) => {
      scannerError.textContent = errMsg;
      scannerError.classList.remove('hidden');
      scannerPlaceholder.classList.remove('hidden');
      btnToggleCamera.textContent = 'Activar cámara';
    });
  }
});

btnQcAdd.addEventListener('click', () => {
  if (!currentProduct) return;
  addItem(currentProduct, 1);
  renderCart();
  showToast(`+1 ${currentProduct.nombre}`);
});

btnQcEdit.addEventListener('click', () => {
  if (!currentProduct) return;
  openProductModal({ ean: currentProduct.ean, producto: currentProduct, isNew: false });
});

cartList.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, ean } = btn.dataset;
  if (action === 'inc') updateQty(ean, 1);
  if (action === 'dec') updateQty(ean, -1);
  if (action === 'del') removeItem(ean);
  renderCart();
});

btnClearCart.addEventListener('click', () => {
  if (getCart().length === 0) return;
  clearCart();
  renderCart();
  showToast('Carrito vaciado');
});

budgetInput.addEventListener('input', () => {
  setBudget(budgetInput.value);
  renderBudget(getTotal());
});

let searchDebounce = null;
searchInput.addEventListener('input', () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(() => renderSearch(searchInput.value), 300);
});

btnModalCancel.addEventListener('click', closeProductModal);

modalForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const ean = mEan.value.trim();
  const precio = Number(mPrecio.value);
  const nombre = mNombre.value.trim() || `Producto ${ean}`;

  if (!ean || !(precio > 0)) {
    showToast('Ingresá un precio válido');
    return;
  }

  const payload = {
    ean,
    sucursal: mSucursal.value || 'la_anonima_junin',
    nombre,
    marca: mMarca.value.trim() || 'Sin marca',
    categoria: mCategoria.value.trim() || 'Almacén',
    precio,
    fuente: 'usuario',
  };

  const { producto, synced } = await upsertProducto(payload);

  if (modalMode === 'edit') {
    updateItemPrice(producto.ean, producto.precio, producto.nombre, producto.marca);
  } else {
    addItem(producto, 1);
  }

  renderCart();
  showQuickCard(producto);
  closeProductModal();
  showToast(synced ? 'Precio guardado en Supabase' : 'Guardado offline (se sincronizará)');
});

// Inicialización
async function handleOnlineSync() {
  updateConnectionStatus();
  const count = await syncPendingChanges();
  if (count > 0) {
    showToast(`${count} cambio(s) sincronizado(s)`);
  }
}

window.addEventListener('online', handleOnlineSync);
window.addEventListener('offline', updateConnectionStatus);

const savedBudget = getBudget();
if (savedBudget) budgetInput.value = String(savedBudget);

updateConnectionStatus();
renderCart();
renderSearch('');
syncPendingChanges();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
