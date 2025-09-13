const express = require('express');
const bodyParser = require('body-parser');
const session = require('express-session');
const { Pool } = require('pg');
const path = require('path');

const app = express();
const PORT = 3000;

// ===== Middlewares =====
app.use(express.static('public'));
app.use(bodyParser.json());
app.use(express.json());
app.use(session({
  secret: 'secret-key',
  resave: false,
  saveUninitialized: true,
  cookie: { secure: false } // para entorno local
}));

// ===== Variable global para el pool según el usuario logueado =====
let pool = null;

// ===== Middleware de roles =====
function requireRole(...rolesPermitidos) {
  return (req, res, next) => {
    if (!req.session.rol) {
      return res.status(401).json({ message: "No autenticado" });
    }
    if (!rolesPermitidos.includes(req.session.rol)) {
      return res.status(403).json({ message: `🚫 No tienes autorización para realizar esta operación` });
    }
    next();
  };
}

// ===== LOGIN dinámico (usa usuario/contraseña del formulario) =====
app.post('/login', async (req, res) => {
  const { user, password } = req.body;

  try {
    // Creamos el pool con las credenciales dadas por el usuario
    pool = new Pool({
      host: 'localhost',
      port: 5432,
      database: 'tienda',
      user,
      password
    });

    // Test de conexión
    await pool.query('SELECT NOW()');

    // Ahora validamos qué rol asignar en base al usuario
    let rol = '';
    if (user === 'admin_tienda') rol = 'ADMIN';
    if (user === 'empleado_tienda') rol = 'EMPLEADO';

    if (!rol) {
      return res.status(403).json({ success: false, message: "Usuario no permitido" });
    }

    req.session.user = user;
    req.session.rol = rol;

    res.json({ success: true, user, rol });
  } catch (err) {
    console.error("Error al iniciar sesión:", err.message);
    res.status(401).json({ success: false, error: "Credenciales incorrectas o sin permisos" });
  }
});

// ===== RUTAS CRUD =====

// ADMIN: puede insertar productos
app.post('/api/productos', requireRole('ADMIN'), async (req, res) => {
  const { nombre, stock, precio } = req.body;
  try {
    await pool.query(
      "INSERT INTO productos(nombre, stock, precio) VALUES($1, $2, $3)",
      [nombre, stock, precio]
    );
    res.json({ message: "✅ Producto insertado correctamente" });
  } catch (err) {
    res.status(500).json({ message: "Error al insertar producto", error: err.message });
  }
});

// TODOS: pueden ver productos
app.get('/api/productos', async (_req, res) => {
  try {
    const { rows } = await pool.query("SELECT * FROM productos ORDER BY id ASC");
    res.json(rows);
  } catch (err) {
    res.status(500).json({ message: "Error al mostrar productos", error: err.message });
  }
});

// EMPLEADO + ADMIN: actualizar productos
app.put('/api/productos/:id', requireRole('EMPLEADO', 'ADMIN'), async (req, res) => {
  const { id } = req.params;
  const { stock, precio } = req.body;
  try {
    await pool.query(
      "UPDATE productos SET stock=$1, precio=$2 WHERE id=$3",
      [stock, precio, id]
    );
    res.json({ message: "✅ Producto actualizado correctamente" });
  } catch (err) {
    res.status(500).json({ message: "Error al actualizar producto", error: err.message });
  }
});

// EMPLEADO + ADMIN: eliminar productos
app.delete('/api/productos/:id', requireRole('EMPLEADO', 'ADMIN'), async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query("DELETE FROM productos WHERE id=$1", [id]);
    res.json({ message: "✅ Producto eliminado correctamente" });
  } catch (err) {
    res.status(500).json({ message: "Error al eliminar producto", error: err.message });
  }
});

app.post("/api/pedidos", async (req, res) => {
  const { nombre_cliente, email_cliente, id_producto, cantidad } = req.body;

  if (!nombre_cliente || !email_cliente || !id_producto || !cantidad) {
    return res.status(400).json({ error: "Faltan datos obligatorios" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Buscar cliente por email
    let result = await client.query(
      "SELECT id FROM clientes WHERE email = $1",
      [email_cliente]
    );

    let clienteId;
    if (result.rows.length > 0) {
      clienteId = result.rows[0].id;
    } else {
      result = await client.query(
        "INSERT INTO clientes(nombre, email) VALUES ($1, $2) RETURNING id",
        [nombre_cliente, email_cliente]
      );
      clienteId = result.rows[0].id;
    }

    // Obtener precio
    result = await client.query("SELECT precio FROM productos WHERE id = $1", [
      id_producto,
    ]);

    if (result.rows.length === 0) {
      throw new Error("Producto no encontrado");
    }

    const precio = result.rows[0].precio;
    const total = precio * cantidad;

    // Insertar pedido
    const insertPedido = await client.query(
      "INSERT INTO pedidos(id_cliente, id_producto, cantidad, total) VALUES ($1, $2, $3, $4) RETURNING *",
      [clienteId, id_producto, cantidad, total]
    );

    await client.query("COMMIT");
    res.status(201).json({ message: "Pedido registrado", pedido: insertPedido.rows[0] });

  } catch (err) {
    await client.query("ROLLBACK");
    console.error("❌ Error al registrar pedido:", err.message);
    res.status(500).json({ error: "Error en el servidor: " + err.message });
  } finally {
    client.release();
  }
});


// EMPLEADO: procesar devolución
app.post('/api/devoluciones', async (req, res) => {
  try {
    const { id_pedido, motivo } = req.body;
    console.log("📥 Recibido devolución:", id_pedido, motivo); // <--- Debug

    // 1. Obtener datos del pedido
    const pedido = await pool.query(
      "SELECT id_producto, cantidad FROM pedidos WHERE id = $1",
      [id_pedido]
    );
    console.log("📦 Pedido encontrado:", pedido.rows);

    if (pedido.rows.length === 0) {
      return res.status(404).json({ message: "⚠️ Pedido no encontrado" });
    }

    const { id_producto, cantidad } = pedido.rows[0];

    // 2. Insertar en devoluciones
    await pool.query(
      "INSERT INTO devoluciones(id_pedido, motivo) VALUES($1,$2)",
      [id_pedido, motivo]
    );

    // 3. Aumentar stock del producto
    await pool.query(
      "UPDATE productos SET stock = stock + $1 WHERE id = $2",
      [cantidad, id_producto]
    );

    // 4. Eliminar el pedido
    await pool.query("DELETE FROM pedidos WHERE id = $1", [id_pedido]);

    res.json({ message: "✅ Devolución procesada correctamente" });

  } catch (err) {
    console.error("❌ Error en devolución:", err); // <--- Log detallado
    res.status(500).json({ message: "Error al procesar devolución", error: err.message });
  }
});

app.get("/api/ventas-totales", async (req, res) => {
  try {
    const result = await pool.query("SELECT ventas_totales() AS total");
    res.json({ total: result.rows[0].total });
  } catch (error) {
    console.error("Error al obtener ventas totales:", error.message);
    res.status(500).json({ error: "Error al obtener ventas totales" });
  }
});

// ===== Servidor =====
app.listen(PORT, () => {
  console.log(`Servidor corriendo en http://localhost:${PORT}`);
});
