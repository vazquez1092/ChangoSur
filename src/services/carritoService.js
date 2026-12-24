/**
 * Servicio de Carrito persistente en localStorage + Presupuesto máximo.
 */
const CART_KEY = 'changojunin_carrito_v1';
const BUDGET_KEY = 'changojunin_presupuesto_v1';

export function getCart() {
  try {
    const raw = localStorage.getItem(CART_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveCart(items) {
  localStorage.setItem(CART_KEY, JSON.stringify(items));
  return items;
}

export function addItem(producto, cantidad = 1) {
  const items = getCart();
  const idx = items.findIndex((i) => i.ean === producto.ean);

  if (idx >= 0) {
    items[idx].cantidad += cantidad;
    items[idx].precio = Number(producto.precio);
    items[idx].nombre = producto.nombre;
    items[idx].marca = producto.marca || items[idx].marca;
  } else {
    items.unshift({
      ean: producto.ean,
      nombre: producto.nombre,
      marca: producto.marca || 'Sin marca',
      precio: Number(producto.precio),
      cantidad,
    });
  }

  return saveCart(items);
}

export function updateQty(ean, delta) {
  const items = getCart()
    .map((item) =>
      item.ean === ean ? { ...item, cantidad: item.cantidad + delta } : item
    )
    .filter((item) => item.cantidad > 0);

  return saveCart(items);
}

export function updateItemPrice(ean, precio, nombre, marca) {
  const items = getCart().map((item) =>
    item.ean === ean
      ? {
          ...item,
          precio: Number(precio),
          nombre: nombre || item.nombre,
          marca: marca || item.marca,
        }
      : item
  );
  return saveCart(items);
}

export function removeItem(ean) {
  const items = getCart().filter((item) => item.ean !== ean);
  return saveCart(items);
}

export function clearCart() {
  return saveCart([]);
}

export function getTotal(items = getCart()) {
  return items.reduce((sum, item) => sum + Number(item.precio) * item.cantidad, 0);
}

export function getTotalCount(items = getCart()) {
  return items.reduce((sum, item) => sum + item.cantidad, 0);
}

export function getBudget() {
  const raw = localStorage.getItem(BUDGET_KEY);
  const num = Number(raw);
  return Number.isFinite(num) && num > 0 ? num : 0;
}

export function setBudget(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) {
    localStorage.removeItem(BUDGET_KEY);
    return 0;
  }
  localStorage.setItem(BUDGET_KEY, String(num));
  return num;
}
