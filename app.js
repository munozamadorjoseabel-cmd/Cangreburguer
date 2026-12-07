/* =====================================================
   CANGREBURGER · Operación interna (index.html)
   Caja (Tableta 1) y Cocina / Supervisor (Tableta 2)
   Conectado a SQL Server mediante server.js (API /api)
   ===================================================== */

// Menú de CANGREBURGER con fotografía por producto
const PRODUCTOS = [
  { id: 1, nombre: "Doble Smash Bacon", categoria: "Hamburguesas", desc: "Doble carne, tocino, queso cheddar · 820 kcal", precio: 129, nuevo: true, foto: "img/doble-smash.jpg" },
  { id: 2, nombre: "Clásica Cangre", categoria: "Hamburguesas", desc: "Carne a la parrilla, lechuga y tomate · 540 kcal", precio: 89, nuevo: false, foto: "img/clasica-cangre.jpg" },
  { id: 3, nombre: "Crispy Chicken", categoria: "Pollo", desc: "Pechuga empanizada y mayo picante · 640 kcal", precio: 99, nuevo: false, foto: "img/crispy-chicken.jpg" },
  { id: 4, nombre: "Combo Familiar", categoria: "Combos", desc: "4 hamburguesas, papas y refrescos · Para 4 personas", precio: 399, nuevo: false, foto: "img/combo-familiar.jpg" },
  { id: 5, nombre: "Papas Cangre", categoria: "Complementos", desc: "Papas corte clásico sazonadas", precio: 45, nuevo: false, foto: "img/papas-cangre.jpg" },
  { id: 6, nombre: "Refresco 600ml", categoria: "Complementos", desc: "Bebida fría a elegir", precio: 29, nuevo: false, foto: "img/refresco.jpg" },
  { id: 7, nombre: "Promo 2x1 Clásicas", categoria: "Ofertas", desc: "Dos hamburguesas Clásica Cangre por $99", precio: 99, nuevo: true, foto: "img/promo-2x1.jpg" },
  { id: 8, nombre: "Combo Pollo -30%", categoria: "Ofertas", desc: "Crispy Chicken + Papas + Refresco con descuento", precio: 115, nuevo: false, foto: "img/combo-pollo.jpg" },
  { id: 9, nombre: "Malteada Cortesía", categoria: "Ofertas", desc: "Válida en compras mayores a $200", precio: 0, nuevo: false, foto: "img/malteada.jpg" }
];

const API = "/api";
let categoriaActual = "Todos";
let carrito = [];
let ordenes = []; // se cargan desde SQL Server

/* ==================== UTILIDADES ==================== */
const $ = id => document.getElementById(id);

function esc(t) {
  return String(t).replace(/[&<>"']/g, c =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function fotoRespaldo(texto) {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='180' viewBox='0 0 320 180'>
    <rect width='320' height='180' fill='#e5e5e5'/>
    <text x='50%' y='50%' dominant-baseline='middle' text-anchor='middle' fill='#525252' font-family='sans-serif' font-size='14' font-weight='bold'>${esc(texto)}</text>
  </svg>`;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

function fallbackFoto(img) {
  img.onerror = null;
  img.src = fotoRespaldo(img.dataset.nombre || "Producto");
}

async function api(ruta, opciones = {}) {
  const resp = await fetch(API + ruta, {
    ...opciones,
    headers: { "Content-Type": "application/json" }
  });
  const datos = await resp.json().catch(() => ({}));
  if (!resp.ok) throw new Error(datos.error || "Error de servidor");
  return datos;
}

function etiquetaEstado(estado) {
  const mapa = { pendiente: "Pendiente", preparacion: "En Parrilla", lista: "Lista", entregada: "Entregada" };
  return mapa[estado] || estado;
}

/* ==================== INICIO Y SINCRONIZACIÓN ==================== */
document.addEventListener("DOMContentLoaded", () => {
  renderCatalogo();
  renderCarrito();
  cargarOrdenes();
  // Sincroniza con la base de datos cada 3 segundos
  // (así Caja y Cocina ven los pedidos de los clientes y los cambios de estado)
  setInterval(cargarOrdenes, 3000);
});

async function cargarOrdenes() {
  try {
    ordenes = await api("/ordenes");
    renderOrdenes();
  } catch (e) {
    console.error("No se pudieron cargar las órdenes:", e.message);
  }
}

/* ==================== VISTAS ==================== */
function cambiarVista(vista) {
  $("vista-admin").classList.toggle("oculto", vista !== "admin");
  $("vista-cocina").classList.toggle("oculto", vista !== "cocina");
  $("tab-admin").classList.toggle("active", vista === "admin");
  $("tab-cocina").classList.toggle("active", vista === "cocina");
  renderOrdenes();
}

/* ==================== CATÁLOGO ==================== */
function filtrarCategoria(cat, btn) {
  categoriaActual = cat;
  document.querySelectorAll("#filtros-categoria .filtro-btn").forEach(b => b.classList.remove("active"));
  if (btn) btn.classList.add("active");
  renderCatalogo();
}

function renderCatalogo() {
  const filtrados = categoriaActual === "Todos"
    ? PRODUCTOS
    : PRODUCTOS.filter(p => p.categoria === categoriaActual);

  $("catalogo-admin").innerHTML = filtrados.map(prod => `
    <div class="producto-card">
      <div class="producto-foto-box">
        ${prod.nuevo ? `<span class="tag-nuevo">NUEVO</span>` : ""}
        <img src="${esc(prod.foto)}" alt="Foto de ${esc(prod.nombre)}" class="producto-foto"
             data-nombre="${esc(prod.nombre)}" onerror="fallbackFoto(this)" />
      </div>
      <div class="producto-body">
        <div>
          <div class="producto-nombre">${esc(prod.nombre)}</div>
          <div class="producto-desc">${esc(prod.desc)}</div>
        </div>
        <div class="producto-footer">
          <span class="producto-precio">$${prod.precio}</span>
          <button class="btn-plus" title="Agregar a la orden" onclick="agregarProducto(${prod.id})">+</button>
        </div>
      </div>
    </div>
  `).join("");
}

/* ==================== CARRITO Y COBRO ==================== */
function agregarProducto(id) {
  const prod = PRODUCTOS.find(p => p.id === id);
  if (!prod) return;

  const totalActual = carrito.reduce((acc, i) => acc + i.precio * i.cantidad, 0);
  if (prod.id === 9 && totalActual < 200) {
    alert("La Malteada Cortesía aplica en compras mayores a $200.");
    return;
  }

  const existente = carrito.find(i => i.id === id);
  if (existente) existente.cantidad += 1;
  else carrito.push({ id: prod.id, nombre: prod.nombre, precio: prod.precio, cantidad: 1 });
  renderCarrito();
}

function cambiarCantidad(id, delta) {
  const item = carrito.find(i => i.id === id);
  if (!item) return;
  item.cantidad += delta;
  if (item.cantidad <= 0) carrito = carrito.filter(i => i.id !== id);
  renderCarrito();
}

function renderCarrito() {
  const tbody = $("detalle-orden");
  const totalEl = $("total-orden");

  if (carrito.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="vacio">Sin productos en la orden</td></tr>`;
    totalEl.textContent = "$0.00";
    return;
  }

  let total = 0;
  tbody.innerHTML = carrito.map(item => {
    const subtotal = item.precio * item.cantidad;
    total += subtotal;
    return `
      <tr>
        <td>${esc(item.nombre)}</td>
        <td>
          <button class="btn-mini" onclick="cambiarCantidad(${item.id}, -1)">-</button>
          <span style="margin: 0 6px;">${item.cantidad}</span>
          <button class="btn-mini" onclick="cambiarCantidad(${item.id}, 1)">+</button>
        </td>
        <td>$${subtotal.toFixed(2)}</td>
        <td><button class="btn-mini" onclick="cambiarCantidad(${item.id}, -${item.cantidad})">✕</button></td>
      </tr>
    `;
  }).join("");

  totalEl.textContent = `$${total.toFixed(2)}`;
}

async function confirmarPedido() {
  if (carrito.length === 0) {
    alert("Agrega al menos un producto antes de confirmar el pedido.");
    return;
  }

  const tieneMalteada = carrito.some(i => i.id === 9);
  const totalSinMalteada = carrito.filter(i => i.id !== 9)
    .reduce((acc, i) => acc + i.precio * i.cantidad, 0);
  if (tieneMalteada && totalSinMalteada < 200) {
    alert("La Malteada Cortesía aplica en compras mayores a $200. Quítala o agrega más productos.");
    return;
  }

  try {
    const nueva = await api("/ordenes", {
      method: "POST",
      body: JSON.stringify({
        cliente: $("cliente-nombre").value.trim() || "Mostrador",
        modalidad: $("tipo-pedido").value,
        formaPago: $("forma-pago").value,
        items: carrito
      })
    });

    mostrarTickets(nueva);
    carrito = [];
    $("cliente-nombre").value = "";
    renderCarrito();
    cargarOrdenes();
  } catch (e) {
    alert("No se pudo guardar la orden: " + e.message);
  }
}

/* ==================== TICKETS (Cliente + Supervisor/Cocina) ==================== */
function mostrarTickets(orden) {
  const detalle = orden.items.map(i => `
    <div class="ticket-linea">
      <span>${i.cantidad}x ${esc(i.nombre)}</span>
      <span>$${(i.precio * i.cantidad).toFixed(2)}</span>
    </div>
  `).join("");

  const ticketCliente = `
    <div class="ticket">
      <img src="logo-cangreburger.jpeg" alt="Cangreburger" class="ticket-logo" />
      <h4>CANGREBURGER · TICKET CLIENTE</h4>
      <p><strong>Folio:</strong> ${esc(orden.folio)}</p>
      <p><strong>Cliente / Ref.:</strong> ${esc(orden.cliente)}</p>
      <p><strong>Modalidad:</strong> ${esc(orden.modalidad)}</p>
      <p><strong>Hora:</strong> ${esc(orden.horaRegistro)} · <strong>Pago:</strong> ${esc(orden.formaPago)}</p>
      <hr style="margin: 8px 0; border-style: dashed;">
      ${detalle}
      <div class="ticket-total">
        <span>TOTAL PAGADO:</span>
        <span>$${orden.total.toFixed(2)}</span>
      </div>
      <p style="text-align:center; margin-top:10px;">¡Gracias por su preferencia!</p>
    </div>
  `;

  const ticketSupervisor = `
    <div class="ticket">
      <img src="logo-cangreburger.jpeg" alt="Cangreburger" class="ticket-logo" />
      <h4>TICKET SUPERVISOR / COCINA</h4>
      <p><strong>Folio:</strong> ${esc(orden.folio)} (${esc(orden.modalidad)})</p>
      <p><strong>Cliente / Ref.:</strong> ${esc(orden.cliente)}</p>
      <p><strong>Hora recepción:</strong> ${esc(orden.horaRegistro)}</p>
      <hr style="margin: 8px 0; border-style: dashed;">
      ${orden.items.map(i => `<p><strong>[ ${i.cantidad} ]</strong> ${esc(i.nombre)}</p>`).join("")}
      <p style="margin-top:10px;"><em>Enviar a parrilla y notificar al terminar.</em></p>
    </div>
  `;

  $("area-impresion").innerHTML = ticketCliente + ticketSupervisor;
  $("modal-tickets").classList.remove("oculto");
}

function cerrarModalTickets() { $("modal-tickets").classList.add("oculto"); }

/* ==================== FLUJO COCINA / ADMINISTRADOR ==================== */
async function actualizarEstadoOrden(folio, nuevoEstado) {
  try {
    await api("/ordenes", {
      method: "PUT",
      body: JSON.stringify({ folio, estado: nuevoEstado })
    });
    await cargarOrdenes();
  } catch (e) {
    alert("No se pudo actualizar la orden: " + e.message);
  }
}

function tarjetaOrden(o, pie, detalleMeta) {
  return `
    <div class="orden-card estado-${esc(o.estado)}">
      <div>
        <div class="orden-header">
          <span class="folio">${esc(o.folio)} · ${esc(o.cliente)}</span>
          <span class="pill pill-${esc(o.estado)}">${etiquetaEstado(o.estado)}</span>
        </div>
        <div class="orden-meta">${detalleMeta}</div>
        <ul class="orden-items">
          ${o.items.map(i => `<li><strong>${i.cantidad}x</strong> ${esc(i.nombre)}</li>`).join("")}
        </ul>
      </div>
      ${pie}
    </div>
  `;
}

function renderOrdenes() {
  const contenedorAdmin = $("lista-admin-ordenes");
  const contenedorCocina = $("lista-cocina-ordenes");
  const tbodyHistorial = $("tabla-historial-body");
  const badge = $("badge-pendientes");

  const activas = ordenes.filter(o => o.estado !== "entregada");
  const entregadas = ordenes.filter(o => o.estado === "entregada");
  const pendientesCocina = ordenes.filter(o => o.estado === "pendiente" || o.estado === "preparacion");

  if (badge) badge.textContent = pendientesCocina.length;

  if (contenedorAdmin) {
    contenedorAdmin.innerHTML = activas.length === 0
      ? `<p class="vacio">No hay órdenes activas en este momento.</p>`
      : activas.map(o => tarjetaOrden(
          o,
          o.estado === "lista"
            ? `<button class="btn btn-success btn-block" onclick="actualizarEstadoOrden('${esc(o.folio)}', 'entregada')">
                 Orden Lista - Registrar Entrega
               </button>`
            : `<button class="btn btn-disabled btn-block" disabled>En proceso en cocina...</button>`,
          `${esc(o.modalidad)} · ${esc(o.horaRegistro)} · ${esc(o.formaPago)} ($${o.total.toFixed(2)})`
        )).join("");
  }

  if (contenedorCocina) {
    contenedorCocina.innerHTML = pendientesCocina.length === 0
      ? `<p class="vacio">No hay órdenes pendientes en cocina.</p>`
      : pendientesCocina.map(o => tarjetaOrden(
          o,
          o.estado === "pendiente"
            ? `<button class="btn btn-warning btn-block" onclick="actualizarEstadoOrden('${esc(o.folio)}', 'preparacion')">
                 Enviar a Parrillero (Iniciar Preparación)
               </button>`
            : `<button class="btn btn-success btn-block" onclick="actualizarEstadoOrden('${esc(o.folio)}', 'lista')">
                 Notificar al Administrador (Orden Terminada)
               </button>`,
          `${esc(o.modalidad)} · Recibida: ${esc(o.horaRegistro)}`
        )).join("");
  }

  if (tbodyHistorial) {
    tbodyHistorial.innerHTML = entregadas.length === 0
      ? `<tr><td colspan="9" class="vacio">Aún no hay órdenes entregadas en el historial.</td></tr>`
      : entregadas.map(o => `
        <tr>
          <td><strong>${esc(o.folio)}</strong></td>
          <td>${esc(o.cliente)}</td>
          <td>${esc(o.modalidad)}</td>
          <td>${o.items.map(i => `${i.cantidad}x ${esc(i.nombre)}`).join(", ")}</td>
          <td>$${o.total.toFixed(2)}</td>
          <td>${esc(o.formaPago)}</td>
          <td>${esc(o.horaRegistro)}</td>
          <td>${esc(o.horaEntrega)}</td>
          <td><span class="pill pill-lista">Entregada</span></td>
        </tr>
      `).join("");
  }
}
