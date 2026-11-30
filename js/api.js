// ============================================================================
// api.js — Única puerta de entrada/salida de datos de la app.
//
// Ningún otro archivo debe usar `fetch` directo ni tocar `localStorage` para
// datos de negocio. Todo pasa por aquí, para que el día que el backend de
// Jesús esté listo, el cambio sea: apagar MOCK_MODE en config.js. Nada más.
//
// Contrato esperado del backend real (documentado también en README.md y en
// el documento de traspaso para Jesús — flujo de 3 pasos: Mejora Continua →
// Líder → Gerente):
//
//   POST   /auth/login              { nomina, password }        -> { token, user }
//                                    user.requiereCambioPassword indica si
//                                    hay que forzar el cambio de contraseña
//                                    antes de dejar entrar a la app.
//                                    user = { nomina, nombre, rol, equipo,
//                                    departamento, requiereCambioPassword }
//                                    — rol ∈ "solicitante" | "lider" |
//                                    "gerente" | "admin" (ya NO existe el
//                                    rol "aprobador": el paso de Mejora
//                                    Continua se resuelve por correo, no por
//                                    un usuario que inicia sesión). El
//                                    gerente ve/aprueba TODO su
//                                    "departamento" (puede tener varios
//                                    Equipos Lean), no un equipo asignado.
//   POST   /auth/cambiar-password   { passwordActual,
//                                      passwordNueva }           -> { ok: true }
//   GET    /departamentos                                        -> string[]
//   GET    /equipos                                              -> Equipo[]
//   GET    /kaizens                                              -> Kaizen[]
//   GET    /kaizens/:id                                          -> Kaizen
//   POST   /kaizens                 { ...datosDelFormulario }    -> Kaizen
//   GET    /approvals/:token                                     -> { kaizen, step }
//                                    step ∈ "aprobacion1" | "aprobacion2" |
//                                    "aprobacion3" (modelo de 2-o-3 pasos,
//                                    ver KaizenZX_Flujo_Definitivo_Aprobacion.md)
//   POST   /approvals/:token        { decision, password }       -> Kaizen
//                                    decision ∈ "aprobar" | "rechazar" — ya
//                                    NO se manda nombre/firma/razón: el
//                                    backend identifica a quien aprueba por
//                                    el token + su contraseña.
//   POST   /kaizens/:id/decision    { decision, razonRechazo? }  -> Kaizen
//                                    razonRechazo: obligatorio al rechazar (oct. 2026)
//                                    Aprobación de un clic desde la pestaña
//                                    "Solicitudes" (con sesión). Autoriza por
//                                    nómina exacta congelada en el kaizen,
//                                    nunca por rol.
//   POST   /equipos                 { nombre, departamentoId, liderEmail? } -> Equipo
//   PUT    /equipos/:id             { ...campos a actualizar }   -> Equipo
//   DELETE /equipos/:id                                          -> { ok: true }
//                                    Bloquea si el equipo tiene empleados o
//                                    kaizens históricos asociados.
//   POST   /equipos/:id/empleados   { nomina }                   -> Equipo
//   DELETE /equipos/empleados       { nomina }                   -> { ok: true }
//   GET    /empleados/:nomina                                    -> Empleado
//                                    Restringido a admin/mc.
//   POST   /empleados               { nomina, nombre,
//                                      departamentoId, equipoId?,
//                                      posicion, aprobador2Nomina?,
//                                      aprobador3Nomina? }
//                                    -> { nomina, nombre, passwordInicial,
//                                         aprobador2Nomina,
//                                         aprobador3Nomina, mensaje }
//                                    Alta de empleados nuevos
//                                    (KaizenZX_Alta_Empleados_Y_Cambio_Rol_
//                                    Listo.md, Jesús, sept. 2026).
//                                    Restringido a admin/mc. `equipoId` es
//                                    opcional. `posicion` ∈
//                                    "integrante"|"lider"|"gerente" — de
//                                    ahí el backend deriva el `rol` de
//                                    sistema, no se manda aparte.
//                                    `aprobador2Nomina`/`aprobador3Nomina`
//                                    se auto-rellenan desde `equipoId` si
//                                    no se mandan explícitos; mandar ""
//                                    fuerza dejarlos vacíos aunque el
//                                    equipo sí tenga uno asignado. 409 si
//                                    la nómina ya existe.
//                                    `passwordInicial` viene en texto
//                                    plano UNA SOLA VEZ en la respuesta —
//                                    no se puede volver a consultar, hay
//                                    que mostrarla en pantalla para que el
//                                    admin la copie.
//   POST   /usuarios/:nomina/rol    { rol }                      -> { nomina,
//                                      nombre, rolAnterior, rolNuevo,
//                                      mensaje }
//                                    Cambiar el rol de sistema de una
//                                    persona (mismo documento que alta de
//                                    empleados). Restringido a admin/mc.
//                                    `rol` ∈ "solicitante"|"lider"|
//                                    "gerente"|"admin" — NUNCA "mc" (400
//                                    si se intenta, bloqueo duro del
//                                    backend) y nunca el propio usuario
//                                    autenticado (400, bloqueo duro). Los
//                                    aprobadores reales de la persona
//                                    (aprobador2/3_nomina) NUNCA se tocan
//                                    al cambiar su rol. Si deja de ser
//                                    "gerente", el backend limpia solo sus
//                                    filas de `equipos_gerentes`/
//                                    `departamentos_gerentes`.
//   GET    /cambios-rol             (sin parámetros)              -> [{
//                                      id, nominaAfectada,
//                                      nombreAfectada, rolAnterior,
//                                      rolNuevo, nominaEjecutor,
//                                      nombreEjecutor, creadoEn }]
//                                    Historial de cambios de rol, más
//                                    reciente primero.
//
// Todas las respuestas de error deben usar código HTTP != 2xx y un body
// { error: "mensaje legible" } — este módulo ya sabe leer ese formato.
// ============================================================================

import { CONFIG } from "./config.js";
import { mockBackend } from "./lib/mock-backend.js";

const SESSION_KEY = "sk_session_token"; // solo el token de sesión, nunca una contraseña

// Mapeo de rutas lógicas -> Supabase Edge Functions (cada función vive en su
// propia URL, a diferencia del backend con API_BASE_URL único que se había
// asumido originalmente). Ver guía de integración de Jesús (TI).
const FUNCTION_MAP = [
  { method: "POST", pattern: /^\/auth\/login$/, fn: "auth-login" },
  { method: "GET", pattern: /^\/auth\/session$/, fn: "auth-session" },
  { method: "POST", pattern: /^\/auth\/cambiar-password$/, fn: "auth-cambiar-password" }, // pendiente en el backend, ver doc para Jesús
  { method: "GET", pattern: /^\/departamentos$/, fn: "departamentos-list" }, // pendiente en el backend, ver doc para Jesús
  // Asignación masiva de grupo de departamento (Proceso Productivo / Áreas
  // de Servicio / Administrativos) — confirmado con Jesús en
  // KaizenZX_Respuesta_Grupo_Departamento_Y_Mc.md (sept. 2026), pendiente de
  // construir de su lado. `GET /departamentos` va a incluir el campo
  // `grupo` (null mientras no se asigne) en la misma respuesta de arriba.
  { method: "POST", pattern: /^\/departamentos\/grupo$/, fn: "departamentos-asignar-grupo" }, // pendiente en el backend, ver doc para Jesús
  { method: "GET", pattern: /^\/equipos$/, fn: "equipos-list" },
  { method: "GET", pattern: /^\/kaizens$/, fn: "kaizens-list" },
  // Vista LIGERA de TODOS los SK para cualquier usuario con sesión (Tablero
  // general, Todos los SK, gráfica de Mis Kaizen) — función NUEVA pedida a
  // Jesús (KaizenZX_Restablecer_Password_Y_Cambios_v160.md, nov. 2026).
  { method: "GET", pattern: /^\/kaizens-resumen$/, fn: "kaizens-resumen" },
  { method: "GET", pattern: /^\/kaizens\/(.+)$/, fn: "kaizens-detail" },
  { method: "POST", pattern: /^\/kaizens$/, fn: "kaizens-create" },
  { method: "GET", pattern: /^\/approvals\/(.+)$/, fn: "approvals-get" },
  { method: "POST", pattern: /^\/approvals\/(.+)$/, fn: "approvals-post" },
  // Aprobación de un clic desde la pestaña "Solicitudes" (ya con sesión
  // iniciada) — pendiente en el backend real, ver docs/PARA_JESUS.md.
  { method: "POST", pattern: /^\/kaizens\/(.+)\/decision$/, fn: "kaizens-decision" },
  // Administración de equipos/empleados — Fase 5, ya construidas por Jesús.
  //
  // BUG CORREGIDO (KaizenZX_Bugs_Frontend_Quitar_Eliminar.md, reportado por
  // Jesús): `resolveUrl()` usa `FUNCTION_MAP.find(...)`, que se queda con la
  // PRIMERA regla que haga match — no la más específica. El patrón genérico
  // `DELETE /equipos/(.+)` (equipos-delete) hacía match también con
  // "/equipos/empleados" (capturando "empleados" como si fuera un id de
  // equipo) porque estaba declarado ANTES que el patrón específico de
  // equipos-empleados-remove. Resultado: `eliminarEmpleado()` nunca llegaba
  // a `equipos-empleados-remove` — llamaba a `equipos-delete` con un id
  // inexistente ("empleados"). Fix: el patrón específico va primero, y de
  // paso se excluye "empleados" del patrón genérico como segunda capa de
  // seguridad (`(?!empleados$)`), para que este tipo de colisión no pueda
  // repetirse aunque cambie el orden del arreglo en el futuro.
  { method: "POST", pattern: /^\/equipos$/, fn: "equipos-create" },
  { method: "PUT", pattern: /^\/equipos\/(.+)$/, fn: "equipos-update" },
  { method: "DELETE", pattern: /^\/equipos\/empleados$/, fn: "equipos-empleados-remove" },
  { method: "DELETE", pattern: /^\/equipos\/(?!empleados$)(.+)$/, fn: "equipos-delete" },
  { method: "POST", pattern: /^\/equipos\/(.+)\/empleados$/, fn: "equipos-empleados-add" },
  { method: "GET", pattern: /^\/empleados\/(.+)$/, fn: "empleados-get" },
  // Alta de empleados + cambio de rol de sistema, ya construidas por Jesús
  // (KaizenZX_Alta_Empleados_Y_Cambio_Rol_Listo.md, sept. 2026).
  { method: "POST", pattern: /^\/empleados$/, fn: "empleados-create" },
  { method: "POST", pattern: /^\/usuarios\/(.+)\/rol$/, fn: "usuarios-cambiar-rol" },
  // Restablecer contraseña (admin/mc) — función NUEVA pedida a Jesús, oct.
  // 2026 (KaizenZX_Restablecer_Password.md); aún sin desplegar.
  { method: "POST", pattern: /^\/usuarios\/(.+)\/restablecer-password$/, fn: "usuarios-restablecer-password" },
  { method: "GET", pattern: /^\/cambios-rol$/, fn: "cambios-rol-list" },
  // Consumo de Supabase (solo admin/mc) — función NUEVA, solo lectura (backend/consumo-supabase.ts).
  { method: "GET", pattern: /^\/consumo$/, fn: "consumo-supabase" },
];

function resolveUrl(path, method) {
  const match = FUNCTION_MAP.find((r) => r.method === method && r.pattern.test(path));
  if (!match) throw new Error(`No hay mapeo para ${method} ${path}`);
  const captured = path.match(match.pattern)?.[1];
  const base = `${CONFIG.SUPABASE_FUNCTIONS_URL}/${match.fn}`;
  return captured ? `${base}/${captured}` : base;
}

async function request(path, { method = "GET", body, timeoutMs } = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs || CONFIG.REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(resolveUrl(path, method), {
      method,
      headers: {
        "Content-Type": "application/json",
        "apikey": CONFIG.SUPABASE_ANON_KEY,
        ...(getSessionToken() ? { Authorization: `Bearer ${getSessionToken()}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    // Si el body no es JSON válido (p.ej. el backend regresó texto plano o
    // el body viene vacío), no perder silenciosamente el mensaje real del
    // servidor: se incluye un fragmento del texto crudo en el fallback, en
    // vez de solo "Error de red (status)" sin contexto — así, si vuelve a
    // pasar algo como el bug reportado por Jesús (mensaje genérico en vez
    // del error real de `equipos-delete`), el toast da una pista real de
    // qué llegó del servidor en vez de esconderlo.
    const rawText = await res.clone().text().catch(() => "");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      // Cambio de contraseña inicial exigido por el backend (propuesta de
      // Jesús, oct. 2026): 403 con { code: "password_change_required" }.
      if (res.status === 403 && data.code === "password_change_required") {
        setRequiereCambioPassword(true);
        if (!/cambiar-password\.html$/.test(window.location.pathname)) {
          window.location.replace("cambiar-password.html");
        }
      }
      const fallback = rawText ? `Error de red (${res.status}): ${rawText.slice(0, 200)}` : `Error de red (${res.status})`;
      const errServidor = new Error(data.error || fallback);
      errServidor.status = res.status; // permite distinguir un 5xx (resultado incierto) de un rechazo claro
      throw errServidor;
    }
    return data;
  } catch (err) {
    if (err.name === "AbortError") {
      const errTiempo = new Error("El servidor no respondió a tiempo.");
      errTiempo.esTimeout = true;
      throw errTiempo;
    }
    // Sin conexión / conexión cortada: tampoco se sabe si el servidor llegó a guardar.
    if (err instanceof TypeError) err.esRed = true;
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

function getSessionToken() {
  return sessionStorage.getItem(SESSION_KEY);
}
const REQ_PW_KEY = "sk_req_pw";
function getRequiereCambioPassword() {
  try { return sessionStorage.getItem(REQ_PW_KEY) === "1"; } catch { return false; }
}
function setRequiereCambioPassword(valor) {
  try {
    if (valor) sessionStorage.setItem(REQ_PW_KEY, "1");
    else sessionStorage.removeItem(REQ_PW_KEY);
  } catch { /* sin sessionStorage: se ignora */ }
}
function setSessionToken(token) {
  if (token) sessionStorage.setItem(SESSION_KEY, token);
  else sessionStorage.removeItem(SESSION_KEY);
}

export const api = {
  isMock() {
    return CONFIG.MOCK_MODE;
  },

  async login(nomina, password) {
    const result = CONFIG.MOCK_MODE
      ? await mockBackend.login(nomina, password)
      : await request("/auth/login", { method: "POST", body: { nomina, password } });
    setSessionToken(result.token);
    // `auth-session` NO devuelve `requiereCambioPassword` (confirmado por
    // Jesús, oct. 2026): se guarda al iniciar sesión para que recargar la
    // página no permita saltarse el cambio obligatorio de contraseña.
    setRequiereCambioPassword(Boolean(result.user?.requiereCambioPassword));
    return result.user;
  },

  logout() {
    setSessionToken(null);
    setRequiereCambioPassword(false);
  },

  hasSession() {
    return Boolean(getSessionToken());
  },

  async restoreSession() {
    const token = getSessionToken();
    if (!token) return null;
    if (CONFIG.MOCK_MODE) return mockBackend.getSession(token);
    try {
      const user = await request("/auth/session");
      // Si el backend algún día la devuelve, manda el backend; si no, la
      // que se guardó al iniciar sesión.
      if (user && typeof user.requiereCambioPassword !== "boolean") {
        user.requiereCambioPassword = getRequiereCambioPassword();
      }
      return user;
    } catch {
      setSessionToken(null);
      return null;
    }
  },

  /** Cambio de contraseña obligatorio en el primer login (ver ¿Qué falta del backend? en el doc para Jesús) */
  async cambiarPassword(passwordActual, passwordNueva) {
    const result = CONFIG.MOCK_MODE
      ? await mockBackend.cambiarPassword(passwordActual, passwordNueva)
      : await request("/auth/cambiar-password", { method: "POST", body: { passwordActual, passwordNueva } });
    // Jesús propone que el cambio de contraseña devuelva un token nuevo (ya
    // sin la marca de cambio pendiente): si llega, se reemplaza el actual.
    if (result && typeof result.token === "string" && result.token) setSessionToken(result.token);
    setRequiereCambioPassword(false);
    return result;
  },

  async getDepartamentos() {
    return CONFIG.MOCK_MODE ? mockBackend.getDepartamentos() : request("/departamentos");
  },

  /**
   * Asigna un grupo (proceso_productivo | areas_servicio | administrativo)
   * a varios departamentos de un jalón — pedido por Javier para el
   * Dashboard (KaizenZX_Grupos_Departamento_Dashboard.md), confirmado por
   * Jesús como endpoint de asignación masiva (aún sin construir de su
   * lado a la fecha de este código).
   */
  async asignarGrupoDepartamentos(grupo, departamentoIds) {
    return CONFIG.MOCK_MODE
      ? mockBackend.asignarGrupoDepartamentos(grupo, departamentoIds)
      : request("/departamentos/grupo", {
          method: "POST",
          // El backend exige enteros positivos (400 "Todos los departamentoIds
          // deben ser enteros positivos." si llegan como texto): los ids salen
          // de atributos del DOM y llegan como string, se convierten aquí.
          body: { grupo, departamentoIds: (departamentoIds || []).map((id) => (/^\d+$/.test(String(id)) ? Number(id) : id)) },
        });
  },

  async getEquipos() {
    return CONFIG.MOCK_MODE ? mockBackend.getEquipos() : request("/equipos");
  },

  async getKaizens() {
    return CONFIG.MOCK_MODE ? mockBackend.getKaizens() : request("/kaizens");
  },

  /**
   * Todos los SK en versión ligera (sin fotos ni firmas), visibles para
   * cualquier usuario: alimenta el Tablero general, Todos los SK y la gráfica
   * de Mis Kaizen. Si la función `kaizens-resumen` aún no está desplegada se
   * usa `GET /kaizens` (que el backend filtra por rol) y se avisa en consola.
   */
  async getKaizensTablero() {
    if (CONFIG.MOCK_MODE) return mockBackend.getKaizens();
    try {
      const data = await request("/kaizens-resumen");
      return Array.isArray(data) ? data : data?.kaizens || [];
    } catch (err) {
      console.warn("[api] kaizens-resumen no disponible, se usa GET /kaizens (solo lo que el rol puede ver):", err.message);
      return request("/kaizens");
    }
  },

  async getKaizen(id) {
    return CONFIG.MOCK_MODE ? mockBackend.getKaizen(id) : request(`/kaizens/${encodeURIComponent(id)}`);
  },

  async crearKaizen(payload) {
    // 60 s (no los 15 s de siempre): el servidor sube las fotos, guarda y envía
    // los correos a Mejora Continua antes de contestar; con 15 s el navegador
    // cortaba la espera aunque el SK sí se hubiera guardado (→ SK duplicados).
    return CONFIG.MOCK_MODE
      ? mockBackend.crearKaizen(payload)
      : request("/kaizens", { method: "POST", body: payload, timeoutMs: 60000 });
  },

  /**
   * Aprobación/rechazo desde la app (Solicitudes o detalle del SK; los links
   * por token/contraseña ya no existen desde oct. 2026) — no pide contraseña otra vez: el
   * backend real debe identificar a quien decide por la sesión (el token
   * Bearer ya enviado en cada request), nunca por un campo del body.
   */
  async aprobarEnApp(kaizenId, decision, razonRechazo = null) {
    const { state } = await import("./state.js");
    // `razonRechazo` solo viaja al rechazar (obligatorio — lo pide el modal de
    // js/lib/motivo-rechazo.js). El backend lo guarda en
    // `rechazoAprobacionNRazon` y lo incluye en el correo al solicitante.
    const body = { decision };
    if (decision === "rechazar") body.razonRechazo = String(razonRechazo || "").trim();
    return CONFIG.MOCK_MODE
      ? mockBackend.aprobarEnApp(kaizenId, decision, state.user, body.razonRechazo)
      : request(`/kaizens/${encodeURIComponent(kaizenId)}/decision`, { method: "POST", body });
  },

  // ---- Administración de equipos/empleados (Fase 5) ----

  async crearEquipo(payload) {
    return CONFIG.MOCK_MODE ? mockBackend.crearEquipo(payload) : request("/equipos", { method: "POST", body: payload });
  },

  async actualizarEquipo(equipoId, payload) {
    return CONFIG.MOCK_MODE
      ? mockBackend.actualizarEquipo(equipoId, payload)
      : request(`/equipos/${encodeURIComponent(equipoId)}`, { method: "PUT", body: payload });
  },

  async eliminarEquipo(equipoId) {
    return CONFIG.MOCK_MODE
      ? mockBackend.eliminarEquipo(equipoId)
      : request(`/equipos/${encodeURIComponent(equipoId)}`, { method: "DELETE" });
  },

  async agregarEmpleado(equipoId, nomina) {
    return CONFIG.MOCK_MODE
      ? mockBackend.agregarEmpleado(equipoId, { nomina })
      : request(`/equipos/${encodeURIComponent(equipoId)}/empleados`, { method: "POST", body: { nomina } });
  },

  async eliminarEmpleado(nomina) {
    return CONFIG.MOCK_MODE
      ? mockBackend.eliminarEmpleado(nomina)
      : request("/equipos/empleados", { method: "DELETE", body: { nomina } });
  },

  async buscarEmpleadoPorNomina(nomina) {
    return CONFIG.MOCK_MODE
      ? mockBackend.buscarEmpleadoPorNomina(nomina)
      : request(`/empleados/${encodeURIComponent(nomina)}`);
  },

  // ---- Alta de empleados + cambio de rol de sistema (Fase 5.5) ----
  // KaizenZX_Alta_Empleados_Y_Cambio_Rol_Listo.md, Jesús, sept. 2026.

  async crearEmpleado(payload) {
    return CONFIG.MOCK_MODE ? mockBackend.crearEmpleado(payload) : request("/empleados", { method: "POST", body: payload });
  },

  async cambiarRolUsuario(nomina, rol) {
    return CONFIG.MOCK_MODE
      ? mockBackend.cambiarRolUsuario(nomina, rol)
      : request(`/usuarios/${encodeURIComponent(nomina)}/rol`, { method: "POST", body: { rol } });
  },

  /**
   * Restablece la contraseña de un usuario (solo admin/mc). El backend genera
   * una contraseña temporal, la devuelve UNA vez y marca a la persona para
   * cambiarla en su próximo inicio de sesión.
   * -> { nomina, nombre, passwordTemporal, mensaje }
   */
  async restablecerPassword(nomina) {
    return CONFIG.MOCK_MODE
      ? mockBackend.restablecerPassword(nomina)
      : request(`/usuarios/${encodeURIComponent(nomina)}/restablecer-password`, { method: "POST", body: {} });
  },

  /**
   * Consumo de Supabase (solo admin/mc).
   * GET /consumo -> { baseDatos:{bytes,limiteBytes}, storage:{bytes,objetos,limiteBytes},
   *   kaizens:{total,conFotos,tablaBytes,porMes:[{mes:"YYYY-MM",total}]}, tablas:[{tabla,bytes}], generadoEn }
   */
  async getConsumo() {
    return CONFIG.MOCK_MODE ? mockBackend.getConsumo() : request("/consumo");
  },

  async getHistorialCambiosRol() {
    return CONFIG.MOCK_MODE ? mockBackend.getHistorialCambiosRol() : request("/cambios-rol");
  },
};
