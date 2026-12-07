require('dotenv').config();
const express = require('express');
const sql = require('mssql');
const cors = require('cors');
const crypto = require('crypto');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

const config = {
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  server: process.env.DB_SERVER,
  database: process.env.DB_NAME,
  options: { trustServerCertificate: true, encrypt: process.env.DB_ENCRYPT === 'true' }
};
const poolPromise = sql.connect(config);



const ESTADOS = ['pendiente', 'preparacion', 'lista', 'entregada'];

// =====================================================
//  Utilidades de autenticación (sin librerías extra)
// =====================================================
const SECRET = process.env.TOKEN_SECRET;
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
  return salt + ':' + hash;
}

function verificarPassword(pw, guardado) {
  const [salt, hash] = guardado.split(':');
  const calculado = crypto.scryptSync(pw, salt, 64);
  const original = Buffer.from(hash, 'hex');
  return calculado.length === original.length && crypto.timingSafeEqual(calculado, original);
}

function firmar(base) {
  return crypto.createHmac('sha256', SECRET).update(base).digest('hex');
}

function crearToken(idCliente) {
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000; // 7 días
  const base = idCliente + '.' + exp;
  return base + '.' + firmar(base);
}

// Devuelve id_cliente si el token es válido, o null
function clienteDesdeRequest(req) {
  const token = (req.headers.authorization || '').replace('Bearer ', '').trim();
  const partes = token.split('.');
  if (partes.length !== 3) return null;
  const [id, exp, sig] = partes;
  const esperado = firmar(id + '.' + exp);
  if (sig.length !== esperado.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(esperado))) return null;
  if (Date.now() > Number(exp)) return null;
  return Number(id);
}

// =====================================================
//  Funciones de órdenes
// =====================================================
async function cargarOrdenes(pool, idCliente) {
  const rq = pool.request();
  let where = '';
  if (idCliente) {
    rq.input('cli', sql.Int, idCliente);
    where = 'WHERE id_cliente = @cli';
  }
  const p = await rq.query(`
    SELECT TOP 200 id_pedido, folio, cliente, modalidad, forma_pago AS formaPago, total, estado,
           CONVERT(VARCHAR(5), fecha_registro, 108) AS horaRegistro,
           ISNULL(CONVERT(VARCHAR(5), fecha_entrega, 108), '-') AS horaEntrega
    FROM dbo.pedido ${where} ORDER BY id_pedido DESC`);
  const ids = p.recordset.map(o => o.id_pedido);
  let detalles = [];
  if (ids.length) {
    const d = await pool.request().query(
      `SELECT id_pedido, nombre, cantidad FROM dbo.pedido_detalle WHERE id_pedido IN (${ids.join(',')})`);
    detalles = d.recordset;
  }
  return p.recordset.map(o => ({
    folio: o.folio, cliente: o.cliente, modalidad: o.modalidad, formaPago: o.formaPago,
    total: Number(o.total), estado: o.estado,
    horaRegistro: o.horaRegistro, horaEntrega: o.horaEntrega,
    items: detalles.filter(x => x.id_pedido === o.id_pedido)
                   .map(x => ({ nombre: x.nombre, cantidad: x.cantidad }))
  }));
}

// ---- Listar órdenes (panel interno) ----
app.get('/api/ordenes', async (req, res) => {
  try {
    const pool = await poolPromise;
    res.json(await cargarOrdenes(pool, null));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---- Crear orden (panel interno o cliente con sesión) ----
app.post('/api/ordenes', async (req, res) => {
  const d = req.body;
  if (!d.items || !d.items.length) return res.status(400).json({ error: 'La orden no tiene productos.' });
  const total = d.items.reduce((a, i) => a + Number(i.precio) * Number(i.cantidad), 0);
  const idCliente = clienteDesdeRequest(req); // null si es del mostrador

  try {
    const pool = await poolPromise;
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
      const r = await new sql.Request(tx)
        .input('cli', sql.NVarChar(100), d.cliente || 'Mostrador')
        .input('mod', sql.NVarChar(30), d.modalidad)
        .input('pago', sql.NVarChar(30), d.formaPago)
        .input('total', sql.Decimal(10, 2), total)
        .input('idc', sql.Int, idCliente)
        .query(`INSERT INTO dbo.pedido (folio, cliente, modalidad, forma_pago, total, id_cliente)
                OUTPUT INSERTED.id_pedido, CONVERT(VARCHAR(5), INSERTED.fecha_registro, 108) AS hora
                VALUES ('TMP', @cli, @mod, @pago, @total, @idc)`);
      const id = r.recordset[0].id_pedido;
      const hora = r.recordset[0].hora;
      const folio = 'CB-' + String(id).padStart(4, '0');

      await new sql.Request(tx)
        .input('id', sql.Int, id).input('folio', sql.VarChar(15), folio)
        .query('UPDATE dbo.pedido SET folio=@folio WHERE id_pedido=@id');

      for (const i of d.items) {
        await new sql.Request(tx)
          .input('id', sql.Int, id)
          .input('prod', sql.Int, i.id)
          .input('nom', sql.NVarChar(100), i.nombre)
          .input('pre', sql.Decimal(10, 2), i.precio)
          .input('can', sql.Int, i.cantidad)
          .query(`INSERT INTO dbo.pedido_detalle (id_pedido, id_producto, nombre, precio, cantidad)
                  VALUES (@id, @prod, @nom, @pre, @can)`);
      }
      await tx.commit();
      res.json({ folio, cliente: d.cliente || 'Mostrador', modalidad: d.modalidad, formaPago: d.formaPago,
                 total, estado: 'pendiente', horaRegistro: hora, horaEntrega: '-', items: d.items });
    } catch (e) { await tx.rollback(); throw e; }
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---- Cambiar estado ----
app.put('/api/ordenes', async (req, res) => {
  try {
    const { folio, estado } = req.body;
    if (!ESTADOS.includes(estado)) return res.status(400).json({ error: 'Estado no válido.' });
    const pool = await poolPromise;
    const r = await pool.request()
      .input('f', sql.VarChar(15), folio)
      .input('e', sql.VarChar(20), estado)
      .query(`UPDATE dbo.pedido SET estado=@e,
              fecha_entrega = CASE WHEN @e='entregada' THEN SYSDATETIME() ELSE fecha_entrega END
              WHERE folio=@f`);
    if (r.rowsAffected[0] === 0) return res.status(404).json({ error: 'Orden no encontrada.' });
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// =====================================================
//  Clientes (portal externo)
// =====================================================

// ---- Registro ----
app.post('/api/clientes/registro', async (req, res) => {
  try {
    const nombre = (req.body.nombre || '').trim();
    const correo = (req.body.correo || '').trim().toLowerCase();
    const password = req.body.password || '';
    if (!nombre) return res.status(400).json({ error: 'Escribe tu nombre completo.' });
    if (!/^\S+@\S+\.\S+$/.test(correo)) return res.status(400).json({ error: 'Correo no válido.' });
    if (password.length < 4) return res.status(400).json({ error: 'La contraseña debe tener mínimo 4 caracteres.' });

    const pool = await poolPromise;
    const existe = await pool.request().input('c', sql.NVarChar(150), correo)
      .query('SELECT 1 FROM dbo.cliente WHERE correo=@c');
    if (existe.recordset.length) return res.status(409).json({ error: 'Ese correo ya está registrado.' });

    const r = await pool.request()
      .input('n', sql.NVarChar(100), nombre)
      .input('c', sql.NVarChar(150), correo)
      .input('p', sql.NVarChar(300), hashPassword(password))
      .query(`INSERT INTO dbo.cliente (nombre, correo, password_hash)
              OUTPUT INSERTED.id_cliente VALUES (@n, @c, @p)`);
    const id = r.recordset[0].id_cliente;
    res.json({ token: crearToken(id), cliente: { id, nombre, correo } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---- Login ----
app.post('/api/clientes/login', async (req, res) => {
  try {
    const correo = (req.body.correo || '').trim().toLowerCase();
    const password = req.body.password || '';
    const pool = await poolPromise;
    const r = await pool.request().input('c', sql.NVarChar(150), correo)
      .query('SELECT id_cliente, nombre, correo, password_hash FROM dbo.cliente WHERE correo=@c');
    const u = r.recordset[0];
    if (!u || !verificarPassword(password, u.password_hash))
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    res.json({ token: crearToken(u.id_cliente), cliente: { id: u.id_cliente, nombre: u.nombre, correo: u.correo } });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// ---- Mis pedidos (solo los del cliente con sesión) ----
app.get('/api/clientes/ordenes', async (req, res) => {
  const idCliente = clienteDesdeRequest(req);
  if (!idCliente) return res.status(401).json({ error: 'Sesión no válida.' });
  try {
    const pool = await poolPromise;
    res.json(await cargarOrdenes(pool, idCliente));
  } catch (e) { res.status(500).json({ error: e.message }); }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('Servidor en puerto ' + PORT));