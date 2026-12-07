/* =====================================================
   CANGREBURGER · Portal de clientes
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
let modoAuth = "registro";
let carrito = [];
let sesion = null; // { token, cliente: { id, nombre, correo } }

try { sesion = JSON.parse(localStorage.getItem("cb_sesion")); } catch (e) { sesion = null; }

/* ==================== UTILIDADES ==================== */
const $ = id => document.getElementById(id);
const dinero = n => "$" + Number(n).toFixed(2);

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
  const headers = { "Content-Type": "application/json" };
  if (sesion && sesion.token) headers["Authorization"] = "Bearer " + sesion.token;
  const resp = await fetch(API + ruta, { ...opciones, headers });
  const datos = await resp.json().catch(() => ({}));
  if (resp.status === 401 && sesion) cerrarSesionUsuario(true);
  if (!resp.ok) throw new Error(datos.error || "Error de servidor");
  return datos;
}

function etiquetaEstado(estado) {
  const mapa = { pendiente: "Pendiente", preparacion: "En Parrilla", lista: "Lista", entregada: "Entregada" };
  return mapa[estado] || estado;
}

/* ==================== AUTENTICACIÓN ==================== */
function abrirModalAuth() { $("modal-auth").classList.remove("oculto"); }

function cerrarModalAuth() {
  $("modal-auth").classList.add("oculto");
  $("form-auth").reset();
}

function cambiarModoAuth(modo) {
  modoAuth = modo;
  $("auth-tab-registro").classList.toggle("active", modo === "registro");
  $("auth-tab-login").classList.toggle("active", modo === "login");
  $("campo-nombre-auth").classList.toggle("oculto", modo !== "registro");
  $("btn-submit-auth").textContent = modo === "registro" ? "Crear Cuenta" : "Iniciar Sesión";
}

async function procesarAuth(event) {
  event.preventDefault();
  const cuerpo = {
    correo: $("auth-correo").value.trim(),
    password: $("auth-password").value
  };
  if (modoAuth === "registro") cuerpo.nombre = $("auth-nombre").value.trim();

  try {
    const datos = await api(modoAuth === "registro" ? "/clientes/registro" : "/clientes/login", {
      method: "POST",
      body: JSON.stringify(cuerpo)
    });
    sesion = datos;
    localStorage.setItem("cb_sesion", JSON.stringify(sesion));
    cerrarModalAuth();
    actualizarUIUsuario();
    cargarMisPedidos();
  } catch (err) {
    alert(err.message);
  }
}

function cerrarSesionUsuario(expirada = false) {
  sesion = null;
  localStorage.removeItem("cb_sesion");
  $("cliente-nombre").value = "";
  actualizarUIUsuario();
  cargarMisPedidos();
  if (expirada === true) alert("Tu sesión expiró. Inicia sesión de nuevo.");
}

function actualizarUIUsuario() {
  if (sesion) {
    $("texto-usuario").textContent = `${sesion.cliente.nombre} (${sesion.cliente.correo})`;
    $("btn-abrir-auth").classList.add("oculto");
    $("btn-cerrar-sesion").classList.remove("oculto");
    if (!$("cliente-nombre").value) $("cliente-nombre").value = sesion.cliente.nombre;
  } else {
    $("texto-usuario").textContent = "Invitado · Regístrate o inicia sesión para guardar tus compras";
    $("btn-abrir-auth").classList.remove("oculto");
    $("btn-cerrar-sesion").classList.add("oculto");
  }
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

  $("catalogo-cliente").innerHTML = filtrados.map(prod => `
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
          <button class="btn-plus" title="Agregar al carrito" onclick="agregarProducto(${prod.id})">+</button>
        </div>
      </div>
    </div>
  `).join("");
}

/* ==================== CARRITO ==================== */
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
    tbody.innerHTML = `<tr><td colspan="4" class="vacio">Tu carrito está vacío</td></tr>`;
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

  totalEl.textContent = dinero(total);
}

/* ==================== CONFIRMAR COMPRA ==================== */
async function confirmarPedido() {
  if (!sesion) {
    alert("Inicia sesión o regístrate para confirmar tu compra.");
    abrirModalAuth();
    return;
  }
  if (carrito.length === 0) {
    alert("Agrega al menos un producto antes de confirmar el pedido.");
    return;
  }

  // Regla de la Malteada Cortesía: compra mayor a $200 sin contar la malteada
  const tieneMalteada = carrito.some(i => i.id === 9);
  const totalSinMalteada = carrito.filter(i => i.id !== 9)
    .reduce((acc, i) => acc + i.precio * i.cantidad, 0);
  if (tieneMalteada && totalSinMalteada < 200) {
    alert("La Malteada Cortesía aplica en compras mayores a $200. Quítala o agrega más productos.");
    return;
  }

  try {
    const orden = await api("/ordenes", {
      method: "POST",
      body: JSON.stringify({
        cliente: $("cliente-nombre").value.trim() || sesion.cliente.nombre,
        modalidad: $("tipo-pedido").value,
        formaPago: $("forma-pago").value,
        items: carrito
      })
    });

    carrito = [];
    $("cliente-nombre").value = sesion.cliente.nombre;
    renderCarrito();
    mostrarTicket(orden);
    cargarMisPedidos();
  } catch (e) {
    alert("No se pudo enviar el pedido: " + e.message);
  }
}

function mostrarTicket(orden) {
  const detalle = orden.items.map(i => `
    <div class="ticket-linea">
      <span>${i.cantidad}x ${esc(i.nombre)}</span>
      <span>$${(i.precio * i.cantidad).toFixed(2)}</span>
    </div>
  `).join("");

  $("area-impresion").innerHTML = `
    <div class="ticket">
     <img src="logo-cangreburger.jpeg" alt="Logo Cangreburger" class="ticket-logo" />
      <h4>CANGREBURGER · TICKET CLIENTE</h4>
      <p><strong>Folio:</strong> ${esc(orden.folio)}</p>
      <p><strong>Cliente / Ref.:</strong> ${esc(orden.cliente)}</p>
      <p><strong>Modalidad:</strong> ${esc(orden.modalidad)}</p>
      <p><strong>Hora:</strong> ${esc(orden.horaRegistro)} · <strong>Pago:</strong> ${esc(orden.formaPago)}</p>
      <hr style="margin: 8px 0; border-style: dashed;">
      ${detalle}
      <div class="ticket-total">
        <span>TOTAL:</span>
        <span>$${orden.total.toFixed(2)}</span>
      </div>
      <p style="text-align:center; margin-top:10px;">¡Gracias por su preferencia!</p>
    </div>
  `;
  $("modal-tickets").classList.remove("oculto");
}

function cerrarModalTickets() { $("modal-tickets").classList.add("oculto"); }

/* ==================== MIS PEDIDOS (desde la base de datos) ==================== */
async function cargarMisPedidos() {
  const cont = $("lista-cliente-ordenes");

  if (!sesion) {
    cont.innerHTML = `<p class="vacio">Inicia sesión para ver el seguimiento de tus pedidos.</p>`;
    return;
  }

  try {
    const ordenes = await api("/clientes/ordenes");
    cont.innerHTML = ordenes.length === 0
      ? `<p class="vacio">Aún no tienes pedidos registrados en esta cuenta.</p>`
      : ordenes.map(o => `
        <div class="orden-card estado-${esc(o.estado)}">
          <div>
            <div class="orden-header">
              <span class="folio">${esc(o.folio)} · ${esc(o.cliente)}</span>
              <span class="pill pill-${esc(o.estado)}">${etiquetaEstado(o.estado)}</span>
            </div>
            <div class="orden-meta">${esc(o.modalidad)} · ${esc(o.horaRegistro)} · Total: $${o.total.toFixed(2)}</div>
            <ul class="orden-items">
              ${o.items.map(i => `<li>${i.cantidad}x ${esc(i.nombre)}</li>`).join("")}
            </ul>
          </div>
          <div class="orden-meta" style="margin-bottom:0;">
            ${o.estado === "entregada" ? `Entregado a las ${esc(o.horaEntrega)}` : "Seguimiento en tiempo real con cocina"}
          </div>
        </div>
      `).join("");
  } catch (e) {
    cont.innerHTML = `<p class="vacio">No se pudieron cargar tus pedidos.</p>`;
  }
}

/* ==================== INICIO ==================== */
document.addEventListener("DOMContentLoaded", () => {
  cambiarModoAuth("registro");
  actualizarUIUsuario();
  renderCatalogo();
  renderCarrito();
  cargarMisPedidos();
  // Actualiza el seguimiento cada 5 segundos
  setInterval(() => { if (sesion) cargarMisPedidos(); }, 5000);
});
