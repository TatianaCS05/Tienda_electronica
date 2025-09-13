// ================== ELEMENTOS DEL DOM ==================
const loginForm = document.getElementById("loginForm");
const usuarioSpan = document.getElementById("usuario");
const rolSpan = document.getElementById("rol");
const notificaciones = document.getElementById("notificaciones");
const appContainer = document.getElementById("app-container"); // tu contenedor principal de la app

// ✅ Función para mostrar notificaciones
function notificar(mensaje, tipo = "info") {
  const div = document.createElement("div");
  div.className = `notificacion ${tipo}`;
  div.innerText = mensaje;
  if (notificaciones) {
    notificaciones.appendChild(div);
    setTimeout(() => div.remove(), 3000);
  } else {
    alert(mensaje); // fallback en caso de que no exista el div
  }
}

async function mostrarVentasTotales() {
  try {
    const res = await fetch("/api/ventas-totales");
    if (!res.ok) throw new Error("No se pudieron obtener las ventas");
    
    const data = await res.json();
    notificar(`💰 Ventas totales: $${data.total}`, "success");
  } catch (error) {
    console.error("Error al obtener ventas:", error.message);
    notificar("⚠️ Error al obtener ventas totales", "error");
  }
}

// ✅ Validaciones
function esCorreoValido(correo) {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(correo);
}

function esNumeroValido(valor) {
  return /^[0-9]+$/.test(valor);
}

function esTextoValido(valor) {
  return /^[a-zA-ZÁÉÍÓÚáéíóúÑñ\s]+$/.test(valor);
}

// ================== LOGIN ==================
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    // 🔑 IDs actualizados para que coincidan con el nuevo HTML
    const userInput = document.getElementById("user_log");
    const passInput = document.getElementById("password_log");

    if (!userInput || !passInput) {
      console.error("⚠️ Inputs de login no encontrados en el DOM");
      return;
    }

    const user = userInput.value.trim();
    const password = passInput.value.trim();

    if (!user || !password) {
      return notificar("⚠️ Debes ingresar usuario y contraseña", "error");
    }

    try {
      const res = await fetch("/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user, password }),
      });

      const data = await res.json();

      if (data.success) {
        // Ocultar login y mostrar la app
        loginForm.style.display = "none";
        if (appContainer) appContainer.style.display = "block";

        if (usuarioSpan) usuarioSpan.textContent = data.user;
        if (rolSpan) rolSpan.textContent = data.rol;

        if (data.rol === "ADMIN") {
          const adminSection = document.getElementById("admin-section");
          if (adminSection) adminSection.style.display = "block";
        }

        mostrarProductos();
        notificar("✅ Sesión iniciada correctamente", "success");
      } else {
        notificar("❌ Credenciales incorrectas", "error");
      }
    } catch (error) {
      console.error("Error al iniciar sesión:", error);
      notificar("❌ Error en el servidor", "error");
    }
  });
}

// ================== MOSTRAR PRODUCTOS ==================
async function mostrarProductos() {
  try {
    const res = await fetch("/api/productos");
    if (!res.ok) throw new Error("Error al cargar productos");

    const productos = await res.json();
    const tbody = document.querySelector("#tabla-productos tbody");
    if (!tbody) return;

    tbody.innerHTML = "";
    productos.forEach((p) => {
      const fila = document.createElement("tr");
      fila.innerHTML = `<td>${p.id}</td><td>${p.nombre}</td><td>${p.stock}</td><td>${p.precio}</td>`;
      tbody.appendChild(fila);
    });
  } catch (error) {
    console.error("Error al mostrar productos:", error.message);
    notificar("⚠️ No se pudieron cargar los productos", "error");
  }
}

// ================== AGREGAR PRODUCTO ==================
async function agregarProducto() {
  const nombre = document.getElementById("nombreProducto")?.value.trim();
  const stock = document.getElementById("stockProducto")?.value.trim();
  const precio = document.getElementById("precioProducto")?.value.trim();

  if (!nombre || !stock || !precio) {
    return notificar("⚠️ Todos los campos son obligatorios", "error");
  }
  if (!esTextoValido(nombre)) {
    return notificar("⚠️ El nombre solo puede contener letras", "error");
  }
  if (!esNumeroValido(stock) || !esNumeroValido(precio)) {
    return notificar("⚠️ Stock y precio deben ser numéricos", "error");
  }

  const res = await fetch("/api/productos", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ nombre, stock, precio }),
  });

  const data = await res.json();
  notificar(data.message, res.ok ? "success" : "error");
  mostrarProductos();
}

// ================== PROCESAR DEVOLUCIÓN ==================
async function procesarDevolucion() {
  const id_pedido = document.getElementById("id_pedido")?.value.trim();
  const motivo = document.getElementById("motivo")?.value.trim();

  if (!id_pedido || !motivo) {
    return notificar("⚠️ Ingresa un ID de pedido y un motivo.", "error");
  }
  if (!esNumeroValido(id_pedido)) {
    return notificar("⚠️ El ID de pedido debe ser un número.", "error");
  }

  try {
    const res = await fetch("/api/devoluciones", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id_pedido, motivo }),
    });

    const data = await res.json();
    notificar(data.message, res.ok ? "success" : "error");
  } catch (error) {
    console.error("Error al procesar devolución:", error.message);
    notificar("❌ Error en el servidor", "error");
  }
}

// ================== REGISTRAR PEDIDO ==================
async function registrarPedido() {
  try {
    const nombreCliente = document.getElementById("nombreCliente")?.value.trim();
    const emailCliente = document.getElementById("emailCliente")?.value.trim();
    const idProducto = document.getElementById("idProductoPedido")?.value.trim();
    const cantidad = document.getElementById("cantidadPedido")?.value.trim();

    if (!nombreCliente || !emailCliente || !idProducto || !cantidad) {
      return notificar("⚠️ Completa todos los campos", "error");
    }
    if (!esTextoValido(nombreCliente)) {
      return notificar("⚠️ El nombre solo puede contener letras", "error");
    }
    if (!esCorreoValido(emailCliente)) {
      return notificar("⚠️ Ingresa un correo válido", "error");
    }
    if (!esNumeroValido(idProducto) || !esNumeroValido(cantidad)) {
      return notificar("⚠️ ID y cantidad deben ser numéricos", "error");
    }

    const pedido = {
      nombre_cliente: nombreCliente,
      email_cliente: emailCliente,
      id_producto: parseInt(idProducto, 10),
      cantidad: parseInt(cantidad, 10),
    };

    console.log("📦 Enviando pedido:", pedido);

    const response = await fetch("/api/pedidos", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pedido),
    });

    if (!response.ok) {
      const error = await response.json();
      throw new Error(error.error || "Error al registrar pedido");
    }

    notificar("✅ Pedido registrado correctamente", "success");

    document.getElementById("nombreCliente").value = "";
    document.getElementById("emailCliente").value = "";
    document.getElementById("idProductoPedido").value = "";
    document.getElementById("cantidadPedido").value = "";
  } catch (error) {
    console.error("Error al registrar pedido:", error.message);
    notificar("❌ " + error.message, "error");
  }
}

// ================== CERRAR SESIÓN ==================
function salir() {
  location.reload();
}
