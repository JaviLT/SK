// ============================================================================
// mis-kaizens.js — Pantalla "Short Kaizen" (antes "Mis Kaizens" y, antes, "Solicitudes").
//
// Nov. 2026 (pedido de Javier): la pantalla quedó con 3 cosas —
//   1) Filtro de PERIODO (año + mes, por fecha de creación del SK). Por defecto
//      el mes en curso; "Todos los meses" para ver todo el año.
//   2) 4 KPIs (creados, pendientes, aceptados, rechazados) que al hacer clic
//      abren un popup con el listado de los SK que corresponden a ese KPI.
//   3) UNA gráfica de SK ACEPTADOS (nov. 2026) con drill-down según el rol:
//        - integrante / líder (un equipo): personas de su equipo.
//        - gerente (o quien ve varios equipos): equipos → clic → personas.
//        - mc / admin: departamentos → clic → equipos → clic → personas.
//      Ya no hay listado de SK ni mosaico de equipos debajo de los KPIs.
//
// La regla de visibilidad de los KPIs/popup NO cambió:
//   - solicitante: solo sus propios Short Kaizen enviados.
//   - lider:       los Short Kaizen de su propio Equipo Lean.
//   - gerente:     TODOS los Short Kaizen de su departamento.
//   - admin/mc:    todo, sin restricción.
// La gráfica usa `api.getKaizensTablero()` (todos los SK en versión ligera)
// porque un integrante/líder necesita ver cuántos SK hizo cada compañero de su
// equipo, y `GET /kaizens` solo le entrega los suyos.
// ============================================================================

import { el, formatDate, formatDateTime, shortId, parseFechaLocal, fechaLocalISO } from "../utils.js";
import { CONFIG } from "../config.js";
import { api } from "../api.js";
import { state, setState } from "../state.js";
import { claveEquipo } from "../lib/historico-sk.js";
import { crearResolvedorDeptoCreador } from "../lib/depto-creador.js";
import { loadChartJs } from "../lib/chart-loader.js";

const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

// Periodo elegido (por defecto, el mes en curso).
let anioSel = new Date().getFullYear();
let mesSel = String(new Date().getMonth() + 1); // "1".."12" | "todos"
let datosGrafica = { tablero: [], equipos: [], departamentos: [] };
let rutaGrafica = []; // [{ tipo: "depto"|"equipo", valor, depto? }]
// Filtros en cascada (junto a año y mes): departamento → equipo → integrante.
// La gráfica (drill-down) y los filtros son la misma selección: elegir una barra
// llena los filtros, y elegir un filtro mueve la gráfica.
let filtroDepto = "";
let filtroEquipo = ""; // nombre del equipo, o SIN_EQUIPO
let filtroInteg = ""; // nómina del integrante
let chartInstance = null;

// Modelo de 2-o-3 pasos (KaizenZX_Flujo_Definitivo_Aprobacion.md): `status`
// es la fuente de verdad confirmada por Jesús (nunca derivar del estado de
// las firmas — sería lógica duplicada y podría desincronizarse de lo que el
// backend considera el estado real). Valores exactos: pend_aprobacion1,
// pend_aprobacion2, pend_aprobacion3, done, rej_aprobacion1, rej_aprobacion2,
// rej_aprobacion3.
function estadoKaizen(k) {
  const NOMBRES_PASO = { aprobacion1: "Mejora Continua", aprobacion2: k.nombreAprobacion2 || "Aprobación 2", aprobacion3: k.nombreAprobacion3 || "Aprobación 3" };
  if (k.status === "done") return { label: "Aceptado", badge: "badge-done", grupo: "aceptado" };
  const m = /^(pend|rej)_(aprobacion[123])$/.exec(k.status || "");
  if (!m) return { label: k.status || "—", badge: "badge-nuevo", grupo: "pendiente" };
  const [, tipo, paso] = m;
  if (tipo === "rej") return { label: `Rechazado (${NOMBRES_PASO[paso]})`, badge: "badge-rej", grupo: "rechazado" };
  return { label: `Pend. ${NOMBRES_PASO[paso]}`, badge: "badge-pend", grupo: "pendiente" };
}

let departamentosCache = [];

const SIN_EQUIPO = "__sin_equipo__";

export async function render(container, params, isStale) {
  popupRestaurado = false;
  rutaGrafica = [];
  filtroDepto = ""; filtroEquipo = ""; filtroInteg = "";
  container.appendChild(el("div", { class: "view", id: "historial-view" }, [renderSkeleton()]));

  try {
    const [equipos, kaizens] = await Promise.all([api.getEquipos(), api.getKaizens()]);
    if (isStale && isStale()) return;
    // Sin dejar que una falla aquí tumbe la pantalla: la gráfica cae a los SK
    // que el rol ya puede ver si la vista de todos los SK no está disponible.
    const [deptosRaw, tablero] = await Promise.all([api.getDepartamentos().catch(() => []), api.getKaizensTablero().catch(() => kaizens)]);
    departamentosCache = (deptosRaw || []).map((d) => (typeof d === "string" ? { id: d, nombre: d } : d));
    if (isStale && isStale()) return;
    datosGrafica = { tablero, equipos, departamentos: departamentosCache };
    setState({ equipos, kaizens });
    paint(container);
  } catch (err) {
    if (isStale && isStale()) return;
    paintError(container, err);
  }
}

function renderSkeleton() {
  const rows = [1, 2, 3].map(() => el("div", { class: "skeleton", style: "height:72px;margin-bottom:12px" }));
  return el("div", {}, rows);
}

function paintError(container, err) {
  const view = container.querySelector("#historial-view") || container;
  view.innerHTML = "";
  view.appendChild(
    el("div", { class: "empty-state" }, [
      el("div", { class: "icon" }, ["⚠️"]),
      el("h3", {}, ["No se pudo cargar la información"]),
      el("p", {}, [err.message || "Intenta de nuevo en unos segundos."]),
    ])
  );
}

// Visibilidad de equipos (corrección oct. 2026, pendiente reportado por
// Javier: usuarios que deberían ver varios equipos no veían ninguno).
// Dos causas probables, ambas atendidas aquí:
//   1) `GET /equipos` ya no trae el NOMBRE del departamento por equipo (solo
//      `departamentoId`, o nada), así que el filtro viejo de gerente
//      (`eq.departamento === user.departamento`) no hacía match con nadie.
//      Ahora se resuelve el departamento igual que en el mosaico
//      (`departamentoDeEquipoLocal`), comparando sin mayúsculas/espacios, y
//      `user.departamento` puede traer varios departamentos separados por
//      coma (el contrato dice que un gerente puede tener varios).
//   2) Quien figura como Aprobador 2/3 de un equipo debe poder ver ese
//      equipo aunque su rol de sistema no sea "gerente" (p. ej. un
//      Aprobador 3 con rol lider/solicitante). Se agregan a su alcance
//      todos los equipos donde su nómina es `aprobador2Nomina` o
//      `aprobador3Nomina`.
// OJO: esto solo amplía lo que el frontend MUESTRA de lo que el backend ya
// entregó; si `GET /equipos`/`GET /kaizens` filtran por rol en el servidor,
// Jesús debe confirmar que también devuelven estos equipos (ver md de
// Jesús, punto de visibilidad).
const normalizaTexto = (v) => String(v?.nombre ?? v ?? "").trim().toLowerCase();

function departamentosDelUsuario(user) {
  const raw = user.departamento;
  const lista = Array.isArray(raw) ? raw : String(raw || "").split(/[,;|]/);
  return lista.map(normalizaTexto).filter(Boolean);
}

function equiposDondeEsAprobador(user) {
  const nomina = String(user.nomina || "");
  if (!nomina) return [];
  return state.equipos.filter((eq) => String(eq.aprobador2Nomina || "") === nomina || String(eq.aprobador3Nomina || "") === nomina);
}

// Equipos donde la persona figura como LÍDER (`equipos.lider_nomina`, ya
// disponible como `liderNomina` en GET /equipos). Quien es líder de un equipo
// debe ver todos los SK de ese equipo en su perfil, sin depender de que su
// rol de sistema sea "lider" (pedido de Javier, oct. 2026).
function equiposDondeEsLider(user) {
  const nomina = String(user.nomina || "");
  if (!nomina) return [];
  return state.equipos.filter((eq) => String(eq.liderNomina || "") === nomina);
}

// Une listas de SK sin repetir por id (gana la primera: la versión completa).
function unirKaizens(...listas) {
  const vistos = new Set();
  return listas.flat().filter((k) => (vistos.has(k.id) ? false : (vistos.add(k.id), true)));
}

function alcanceParaUsuario() {
  const user = state.user || {};
  const rol = user.rol;

  // Unión de equipos sin repetir por nombre.
  const unirEquipos = (...listas) => {
    const vistos = new Set();
    return listas.flat().filter((eq) => (vistos.has(eq.nombre) ? false : (vistos.add(eq.nombre), true)));
  };
  // Equipos extra a los que tiene acceso por ser Aprobador 2/3 o Líder.
  const comoAprobador =
    rol === "admin" || rol === "mc" ? [] : unirEquipos(equiposDondeEsAprobador(user), equiposDondeEsLider(user));
  const kaizensDeEquipos = (equipos, extra = () => false) => {
    const nombres = new Set(equipos.map((eq) => eq.nombre));
    return state.kaizens.filter((k) => nombres.has(k.equipo) || extra(k));
  };

  if (rol === "solicitante") {
    // El equipo propio también entra a `equiposVisibles` (lo usa la gráfica).
    const propio = state.equipos.filter((eq) => eq.nombre === user.equipo);
    if (comoAprobador.length) {
      return {
        mostrarMosaico: true,
        equiposVisibles: unirEquipos(propio, comoAprobador),
        kaizensVisibles: unirKaizens(
          kaizensDeEquipos(unirEquipos(propio, comoAprobador), (k) => k.nomina === user.nomina),
          datosGrafica.tablero.filter((k) => unirEquipos(propio, comoAprobador).some((eq) => eq.nombre === k.equipo))
        ),
        titulo: "Short Kaizen",
        subtitulo: "Short Kaizen de tus equipos",
      };
    }
    // Igual que el líder: el integrante ve los SK de todo su equipo. El listado
    // del servidor (`GET /kaizens`) puede traer solo los propios, así que se
    // completa con la lista general (`kaizens-resumen`) filtrada a su equipo.
    // Abrir el detalle de un compañero depende de que `kaizens-detail` lo permita.
    const nombresPropio = new Set(propio.map((eq) => eq.nombre));
    return {
      mostrarMosaico: false,
      equiposVisibles: propio,
      kaizensVisibles: unirKaizens(
        state.kaizens.filter((k) => k.nomina === user.nomina || nombresPropio.has(k.equipo)),
        datosGrafica.tablero.filter((k) => nombresPropio.has(k.equipo))
      ),
      titulo: "Short Kaizen",
      subtitulo: "Short Kaizen de tu equipo",
    };
  }

  if (rol === "lider") {
    const propios = state.equipos.filter((eq) => eq.nombre === user.equipo);
    const equiposVisibles = unirEquipos(propios, comoAprobador);
    const variosEquipos = equiposVisibles.length > 1;
    return {
      mostrarMosaico: variosEquipos,
      equiposVisibles,
      kaizensVisibles: kaizensDeEquipos(equiposVisibles, (k) => k.equipo === user.equipo),
      titulo: "Short Kaizen",
      subtitulo: variosEquipos ? "Selecciona un equipo para ver sus Short Kaizen" : "Short Kaizen de tu equipo",
    };
  }

  if (rol === "gerente") {
    const deptos = departamentosDelUsuario(user);
    const cacheDepto = {};
    state.kaizens.forEach((k) => {
      if (k.equipo && k.departamento) cacheDepto[k.equipo] = k.departamento;
    });
    const porDepartamento = state.equipos.filter((eq) => {
      const d = normalizaTexto(departamentoDeEquipoLocal(eq, cacheDepto));
      return d && deptos.includes(d);
    });
    const equiposVisibles = unirEquipos(porDepartamento, comoAprobador);
    return {
      mostrarMosaico: true,
      equiposVisibles,
      kaizensVisibles: kaizensDeEquipos(equiposVisibles, (k) => deptos.includes(normalizaTexto(k.departamento))),
      titulo: "Short Kaizen",
      subtitulo: "Selecciona un equipo para ver sus Short Kaizen",
    };
  }

  return {
    mostrarMosaico: true,
    equiposVisibles: state.equipos,
    kaizensVisibles: state.kaizens,
    titulo: "Short Kaizen",
    subtitulo: null,
  };
}

// ---- Periodo ----------------------------------------------------------------

function fechaCreacion(k) {
  const d = parseFechaLocal(k.creadoEn || k.fechaId || "");
  return Number.isNaN(d.getTime()) ? null : d;
}

function enPeriodo(k) {
  const d = fechaCreacion(k);
  if (!d || d.getFullYear() !== anioSel) return false;
  return mesSel === "todos" || String(d.getMonth() + 1) === mesSel;
}

function nombrePeriodo() {
  return mesSel === "todos" ? `Todos los meses ${anioSel}` : `${MESES[Number(mesSel) - 1]} ${anioSel}`;
}

function aniosDisponibles() {
  const anios = new Set([new Date().getFullYear()]);
  [...state.kaizens, ...datosGrafica.tablero].forEach((k) => {
    const d = fechaCreacion(k);
    if (d) anios.add(d.getFullYear());
  });
  return [...anios].sort((a, b) => b - a);
}

// ---- Filtros departamento › equipo › integrante ---------------------------------

function contextoFiltros() {
  const { tablero, equipos, departamentos } = datosGrafica;
  const cacheDepto = {};
  tablero.forEach((k) => {
    const d = k.departamentoSolicitante || k.departamento;
    if (k.equipo && d) cacheDepto[k.equipo] = d;
  });
  return {
    deptoDeEq: (eq) => departamentoDeEquipoLocal(eq, cacheDepto),
    deptoDe: crearResolvedorDeptoCreador(equipos, departamentos, tablero),
  };
}

const mismaClave = (a, b) => claveEquipo(a || "") === claveEquipo(b || "");

function opcionesDepto(alcance, ctx) {
  const nombres = new Map();
  alcance.equiposVisibles.forEach((eq) => {
    const d = ctx.deptoDeEq(eq);
    if (d && !nombres.has(claveEquipo(d))) nombres.set(claveEquipo(d), d);
  });
  return [...nombres.values()].sort((a, b) => a.localeCompare(b, "es"));
}

function aceptadosDeDepto(nombre, ctx) {
  return datosGrafica.tablero.filter((k) => k.status === "done" && enPeriodo(k) && mismaClave(ctx.deptoDe(k), nombre)).length;
}

function opcionesEquipo(alcance, ctx) {
  if (!filtroDepto) return [];
  const vistos = new Set();
  const lista = alcance.equiposVisibles
    .filter((eq) => mismaClave(ctx.deptoDeEq(eq), filtroDepto))
    .filter((eq) => (vistos.has(claveEquipo(eq.nombre)) ? false : (vistos.add(claveEquipo(eq.nombre)), true)))
    .map((eq) => [eq.nombre, eq.nombre])
    .sort((a, b) => a[1].localeCompare(b[1], "es"));
  const haySinEquipo = datosGrafica.tablero.some((k) => !k.equipo && mismaClave(ctx.deptoDe(k), filtroDepto));
  if (haySinEquipo) lista.push([SIN_EQUIPO, "Sin equipo"]);
  return lista;
}

function opcionesIntegrantes(ctx) {
  if (!filtroEquipo) return [];
  const mapa = new Map();
  if (filtroEquipo !== SIN_EQUIPO) {
    const eq = datosGrafica.equipos.find((e) => mismaClave(e.nombre, filtroEquipo));
    (eq?.miembros || []).forEach((m) => mapa.set(String(m.nomina), m.nombre || String(m.nomina)));
  }
  datosGrafica.tablero.forEach((k) => {
    const delEquipo = filtroEquipo === SIN_EQUIPO ? !k.equipo && mismaClave(ctx.deptoDe(k), filtroDepto) : k.equipo && mismaClave(k.equipo, filtroEquipo);
    if (delEquipo) mapa.set(String(k.nomina || k.nombre), mapa.get(String(k.nomina || k.nombre)) || k.nombre || String(k.nomina));
  });
  return [...mapa.entries()].map(([nomina, nombre]) => [nomina, nombre]).sort((a, b) => a[1].localeCompare(b[1], "es"));
}

// La gráfica y los filtros comparten la misma selección.
function rutaDesdeFiltros() {
  const ruta = [];
  if (filtroDepto) ruta.push({ tipo: "depto", valor: filtroDepto });
  if (filtroEquipo) ruta.push({ tipo: "equipo", valor: filtroEquipo, depto: filtroDepto || null });
  return ruta;
}

function setRuta(ruta) {
  rutaGrafica = ruta;
  const d = ruta.find((p) => p.tipo === "depto");
  const e = ruta.find((p) => p.tipo === "equipo");
  filtroEquipo = e ? e.valor : "";
  filtroDepto = d ? d.valor : e?.depto || "";
  if (e && !filtroDepto) {
    // Raíz "equipos" (gerente): el departamento del equipo elegido.
    const eq = datosGrafica.equipos.find((x) => mismaClave(x.nombre, e.valor));
    filtroDepto = (eq && contextoFiltros().deptoDeEq(eq)) || "";
  }
  filtroInteg = "";
}

function buildFiltrosSeleccion(container, alcance) {
  const ctx = contextoFiltros();
  const cambiar = (fn) => (ev) => { fn(ev.target.value); rutaGrafica = rutaDesdeFiltros(); paint(container); };
  const opciones = (lista, actual, todos) => [
    el("option", { value: "" }, [todos]),
    ...lista.map(([valor, texto]) => el("option", { value: valor, selected: valor === actual || undefined }, [texto])),
  ];

  const deptos = opcionesDepto(alcance, ctx).map((n) => [n, `${n} (${aceptadosDeDepto(n, ctx)} aceptados)`]);
  const equipos = opcionesEquipo(alcance, ctx);
  const integrantes = opcionesIntegrantes(ctx);
  nombreIntegranteSel = (integrantes.find(([n]) => n === filtroInteg) || [])[1] || "";

  const selDepto = el("select", { class: "select", "aria-label": "Departamento", onchange: cambiar((v) => { filtroDepto = v; filtroEquipo = ""; filtroInteg = ""; }) }, opciones(deptos, filtroDepto, "Todos los departamentos"));
  const selEquipo = el("select", { class: "select", "aria-label": "Equipo", disabled: !filtroDepto || undefined, onchange: cambiar((v) => { filtroEquipo = v; filtroInteg = ""; }) }, opciones(equipos, filtroEquipo, "Todos los equipos"));
  const selInteg = el("select", { class: "select", "aria-label": "Integrante", disabled: !filtroEquipo || undefined, onchange: cambiar((v) => { filtroInteg = v; }) }, opciones(integrantes, filtroInteg, "Todos los integrantes"));
  return [
    el("div", { class: "field mk-campo mk-campo-depto", style: "margin-bottom:0" }, [el("label", {}, ["Departamento"]), selDepto]),
    el("div", { class: "field mk-campo", style: "margin-bottom:0" }, [el("label", {}, ["Equipo"]), selEquipo]),
    el("div", { class: "field mk-campo", style: "margin-bottom:0" }, [el("label", {}, ["Integrante"]), selInteg]),
  ];
}

function buildSelectorPeriodo(container) {
  const repintar = () => paint(container);
  const selectAnio = el(
    "select",
    { class: "select", style: "max-width:120px", onchange: (e) => { anioSel = Number(e.target.value); repintar(); } },
    aniosDisponibles().map((y) => el("option", { value: String(y), selected: y === anioSel || undefined }, [String(y)]))
  );
  const selectMes = el(
    "select",
    { class: "select", style: "max-width:200px", onchange: (e) => { mesSel = e.target.value; repintar(); } },
    [
      ...MESES.map((nombre, i) => el("option", { value: String(i + 1), selected: mesSel === String(i + 1) || undefined }, [nombre])),
      el("option", { value: "todos", selected: mesSel === "todos" || undefined }, ["Todos los meses"]),
    ]
  );
  return el("div", { style: "display:flex;gap:12px;flex-wrap:wrap" }, [
    el("div", { class: "field", style: "margin-bottom:0" }, [el("label", {}, ["Año"]), selectAnio]),
    el("div", { class: "field", style: "margin-bottom:0" }, [el("label", {}, ["Mes"]), selectMes]),
  ]);
}

function paint(container) {
  const view = container.querySelector("#historial-view");
  view.innerHTML = "";
  if (chartInstance) { chartInstance.destroy(); chartInstance = null; }

  const alcance = alcanceParaUsuario();
  // Los KPIs siguen a la gráfica: al elegir un departamento o equipo (drill-down)
  // se filtran solo a los SK de esa selección.
  const kaizensPeriodo = filtrarPorRuta(alcance.kaizensVisibles.filter(enPeriodo));
  const seleccion = etiquetaSeleccion();
  nombreSeleccion = seleccion;

  view.appendChild(
    el("div", { class: "view-header" }, [
      el("div", {}, [el("h1", {}, [alcance.titulo]), el("p", {}, [`${alcance.subtitulo || "Short Kaizen creados"} — ${nombrePeriodo()}${seleccion ? ` · ${seleccion}` : ""}`])]),
      el("div", { class: "mk-header-acciones" }, [
        buildSelectorPeriodo(container),
        ...buildFiltrosSeleccion(container, alcance),
        ...(puedeImprimir() ? buildBotonesImpresion(alcance, kaizensPeriodo) : []),
      ]),
    ])
  );

  view.appendChild(buildStatsRow(kaizensPeriodo));
  view.appendChild(buildGraficaCard(container, alcance));
  view.appendChild(
    el("p", { class: "methodology-note" }, [
      "Nota metodológica: los indicadores cuentan los Short Kaizen creados en el periodo elegido (por fecha de creación) según su estatus actual, dentro del alcance de tu perfil; la gráfica cuenta solo los SK aceptados (con todas las aprobaciones). Al elegir un departamento o equipo en la gráfica, los indicadores se filtran a esa selección. ",
      `Generado: ${formatDateTime(new Date())}.`,
    ])
  );

  // Al volver desde el detalle se reabre el popup con su filtro (y el periodo).
  if (!popupRestaurado) {
    popupRestaurado = true;
    const guardado = leerPopupGuardado();
    if (guardado) {
      anioSel = guardado.anio;
      mesSel = guardado.mes;
      filtroDepto = guardado.depto;
      filtroEquipo = guardado.equipo;
      filtroInteg = guardado.integ;
      rutaGrafica = rutaDesdeFiltros();
      paint(container);
      abrirPopupLista(filtrarPorRuta(alcance.kaizensVisibles.filter(enPeriodo)), guardado.filtro);
    }
  }
}

// ---- Filtro de los KPIs según la selección de la gráfica ----
let nombreSeleccion = "";
let nombreIntegranteSel = "";

function etiquetaSeleccion() {
  const ultimo = rutaGrafica[rutaGrafica.length - 1];
  let base = "";
  if (ultimo) {
    if (ultimo.tipo === "equipo") {
      const eq = ultimo.valor === SIN_EQUIPO ? "Sin equipo" : ultimo.valor;
      base = ultimo.depto ? `${eq} (${ultimo.depto})` : eq;
    } else base = ultimo.valor;
  }
  return filtroInteg ? `${base ? `${base} · ` : ""}${nombreIntegranteSel || filtroInteg}` : base;
}

// Misma regla de departamento que usa la gráfica (depto de quien creó el SK).
function filtrarPorRuta(kaizens) {
  const porDepEq = filtrarDeptoEquipo(kaizens);
  return filtroInteg ? porDepEq.filter((k) => String(k.nomina || k.nombre) === String(filtroInteg)) : porDepEq;
}

function filtrarDeptoEquipo(kaizens) {
  const ultimo = rutaGrafica[rutaGrafica.length - 1];
  if (!ultimo) return kaizens;
  if (ultimo.tipo === "equipo" && ultimo.valor !== SIN_EQUIPO) {
    return kaizens.filter((k) => k.equipo && claveEquipo(k.equipo) === claveEquipo(ultimo.valor));
  }
  const { tablero, equipos, departamentos } = datosGrafica;
  const deptoDe = crearResolvedorDeptoCreador(equipos, departamentos, tablero);
  const deptoBuscado = ultimo.tipo === "equipo" ? ultimo.depto : ultimo.valor;
  const delDepto = (k) => { const d = deptoDe(k); return d && claveEquipo(d) === claveEquipo(deptoBuscado); };
  if (ultimo.tipo === "equipo") return kaizens.filter((k) => !k.equipo && delDepto(k)); // "Sin equipo" del depto
  return kaizens.filter(delDepto);
}

// ---- Navegación al detalle y estado del popup ----
const CLAVE_POPUP = "sk_mk_popup";
let popupRestaurado = false;

function leerPopupGuardado() {
  try {
    // Se consume SIEMPRE (para que no quede viejo), pero el popup solo se
    // reabre si se regresó con el botón "Volver" del detalle (sk_mk_restaurar).
    const raw = sessionStorage.getItem(CLAVE_POPUP);
    const restaurar = sessionStorage.getItem("sk_mk_restaurar") === "1";
    sessionStorage.removeItem(CLAVE_POPUP);
    sessionStorage.removeItem("sk_mk_restaurar");
    if (!restaurar) return null;
    const v = raw && JSON.parse(raw);
    if (!v || typeof v !== "object") return null;
    const mes = v.mes === "todos" || (/^\d+$/.test(String(v.mes)) && Number(v.mes) >= 1 && Number(v.mes) <= 12) ? String(v.mes) : mesSel;
    const anio = Number.isFinite(Number(v.anio)) ? Number(v.anio) : anioSel;
    return {
      filtro: FILTROS.some((f) => f.id === v.filtro) ? v.filtro : "todos",
      mes,
      anio,
      depto: typeof v.depto === "string" ? v.depto : "",
      equipo: typeof v.equipo === "string" ? v.equipo : "",
      integ: typeof v.integ === "string" ? v.integ : "",
    };
  } catch {
    return null;
  }
}

function abrirDetalle(k, popup) {
  if (popup) {
    try { sessionStorage.setItem(CLAVE_POPUP, JSON.stringify({ ...popup, mes: mesSel, anio: anioSel, depto: filtroDepto, equipo: filtroEquipo, integ: filtroInteg })); } catch { /* sin storage: solo vuelve a la página */ }
  }
  window.location.href = `detalle.html?id=${encodeURIComponent(k.id)}&from=mis-kaizens`;
}

// ---- Popup de SK (al hacer clic en un KPI), con filtro por estatus ----
const FILTROS = [
  { id: "todos", label: "Todos", grupo: null },
  { id: "pendiente", label: "Pendientes", grupo: "pendiente" },
  { id: "aceptado", label: "Aceptados", grupo: "aceptado" },
  { id: "rechazado", label: "Rechazados", grupo: "rechazado" },
];

function abrirPopupLista(kaizens, filtroInicial = "todos") {
  let filtro = filtroInicial;

  const chips = el("div", { class: "filtro-chips", role: "tablist" });
  const lista = el("div", {});
  const cerrarBtn = el("button", { class: "modal-close", type: "button", "aria-label": "Cerrar" }, ["✕"]);

  const overlay = el("div", { class: "modal-overlay" }, [
    el("div", { class: "modal modal-lg", role: "dialog", "aria-modal": "true" }, [
      el("div", { class: "modal-head" }, [el("h3", {}, [`Short Kaizen — ${nombrePeriodo()}${nombreSeleccion ? ` · ${nombreSeleccion}` : ""}`]), cerrarBtn]),
      chips,
      lista,
    ]),
  ]);

  const pintar = () => {
    chips.innerHTML = "";
    FILTROS.forEach((f) => {
      const n = f.grupo ? kaizens.filter((k) => estadoKaizen(k).grupo === f.grupo).length : kaizens.length;
      chips.appendChild(
        el(
          "button",
          { class: `filtro-chip${f.id === filtro ? " is-active" : ""}`, type: "button", role: "tab", "aria-selected": String(f.id === filtro), onclick: () => { filtro = f.id; pintar(); } },
          [`${f.label} (${n})`]
        )
      );
    });
    const grupo = FILTROS.find((f) => f.id === filtro).grupo;
    const visibles = (grupo ? kaizens.filter((k) => estadoKaizen(k).grupo === grupo) : kaizens)
      .slice()
      .sort((a, b) => (fechaCreacion(b)?.getTime() || 0) - (fechaCreacion(a)?.getTime() || 0));
    lista.innerHTML = "";
    lista.appendChild(buildList(visibles, (k) => abrirDetalle(k, { filtro })));
  };

  const cerrar = () => {
    document.removeEventListener("keydown", onKey);
    overlay.remove();
  };
  const onKey = (ev) => { if (ev.key === "Escape") cerrar(); };
  cerrarBtn.addEventListener("click", cerrar);
  overlay.addEventListener("click", (ev) => { if (ev.target === overlay) cerrar(); });
  document.addEventListener("keydown", onKey);
  document.body.appendChild(overlay);
  pintar();
}

function contarKpis(kaizens) {
  const grupos = kaizens.map((k) => estadoKaizen(k).grupo);
  return {
    total: kaizens.length,
    pendientes: grupos.filter((g) => g === "pendiente").length,
    aceptados: grupos.filter((g) => g === "aceptado").length,
    rechazados: grupos.filter((g) => g === "rechazado").length,
  };
}

function buildStatsRow(kaizens) {
  const counts = contarKpis(kaizens);
  // [etiqueta, valor, filtro con el que se abre el popup]
  const items = [
    ["Short Kaizen creados", counts.total, "todos"],
    ["Pendientes de aprobación", counts.pendientes, "pendiente"],
    ["Aceptados", counts.aceptados, "aceptado"],
    ["Rechazados", counts.rechazados, "rechazado"],
  ];
  return el(
    "div",
    { class: "stats-row stats-row-4" },
    items.map(([label, value, filtro]) => {
      const abrir = () => abrirPopupLista(kaizens, filtro);
      return el(
        "div",
        {
          class: "kpi-card kpi-card-click",
          role: "button",
          tabindex: "0",
          title: "Ver el listado de estos Short Kaizen",
          onclick: abrir,
          onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrir(); } },
        },
        [el("div", { class: "kpi-label" }, [label]), el("div", { class: "kpi-value" }, [String(value)]), el("div", { class: "kpi-link" }, ["Ver listado ›"])]
      );
    })
  );
}

// Departamento de un equipo, misma lógica de prioridad que
// departamentoDeEquipo() en js/views/admin.js (duplicada aquí a propósito
// — este archivo no comparte módulos con admin.js — pero con el mismo
// orden de prioridad para no dar resultados distintos entre pantallas):
// 1) `departamentoId` directo si el backend ya lo trae (21.1, en camino),
// 2) `departamento` como string si viene así,
// 3) inferido cruzando el historial de Short Kaizen del equipo (los
//    kaizens sí traen `departamento`), marcado como estimado,
// 4) "Departamento sin clasificar" si no hay ninguna pista (equipo sin
//    kaizens todavía y sin `departamentoId`/`departamento`).
function departamentoDeEquipoLocal(eq, equipoDepartamentoCache) {
  if (eq.departamentoId) {
    // String() en ambos lados: el backend manda el id como número y el
    // catálogo puede traerlo como string (mismo bug que en admin.js, 31.1).
    const match = departamentosCache.find((d) => String(d.id) === String(eq.departamentoId));
    return match?.nombre || String(eq.departamentoId);
  }
  if (eq.departamento) return eq.departamento;
  return equipoDepartamentoCache[eq.nombre] || null;
}

// ---- Gráfica de SK aceptados, con drill-down según el rol ---------------------

const COLORES_DEPTO = [
  [/extru/, "#1e40af"],
  [/prueba/, "#0284c7"],
  [/mantenimiento/, "#0e7490"],
  [/impresi/, "#b91c1c"],
  [/bolseo/, "#15803d"],
  [/corrugado/, "#3730a3"],
  [/refilado/, "#0369a1"],
];
const COLOR_MARCA = "#0D18A8";
const COLOR_DEPTO_RESTO = ["#4f5fd5", "#227EF6", "#64748b", "#94a3b8", "#0D18A8"];

function colorDepto(nombre, i) {
  const n = String(nombre).toLowerCase();
  const fijo = COLORES_DEPTO.find(([re]) => re.test(n));
  return fijo ? fijo[1] : COLOR_DEPTO_RESTO[i % COLOR_DEPTO_RESTO.length];
}

// Nivel de arranque según el rol: mc/admin → departamentos; gerente o quien ve
// varios equipos → equipos; integrante/líder de un solo equipo → personas.
function inicioGrafica(alcance) {
  const rol = (state.user || {}).rol;
  if (rol === "mc" || rol === "admin") return "deptos";
  if (rol === "gerente" || alcance.equiposVisibles.length > 1) return "equipos";
  return "personas";
}

function barrasDeGrafica(alcance) {
  const user = state.user || {};
  const { tablero, equipos, departamentos } = datosGrafica;
  // La gráfica cuenta solo los SK ACEPTADOS (status "done"), creados en el periodo elegido.
  const sk = tablero.filter((k) => k.status === "done" && enPeriodo(k));
  const deptoDe = crearResolvedorDeptoCreador(equipos, departamentos, tablero);
  const cacheDepto = {};
  tablero.forEach((k) => {
    const d = k.departamentoSolicitante || k.departamento;
    if (k.equipo && d) cacheDepto[k.equipo] = d;
  });
  const deptoDeEquipo = (eq) => departamentoDeEquipoLocal(eq, cacheDepto);
  const skDeEquipo = (nombre) => sk.filter((k) => k.equipo && claveEquipo(k.equipo) === claveEquipo(nombre));
  const ultimo = rutaGrafica[rutaGrafica.length - 1];
  const inicio = inicioGrafica(alcance);

  // Personas de un equipo (o de "sin equipo" de un departamento): integrantes
  // del catálogo + quien haya creado SK ahí aunque ya no figure como miembro.
  const personas = (miembros, skPersonas) => {
    const mapa = new Map();
    (miembros || []).forEach((m) => mapa.set(String(m.nomina), { label: m.nombre || String(m.nomina), value: 0, nomina: String(m.nomina) }));
    skPersonas.forEach((k) => {
      const id = String(k.nomina || k.nombre);
      if (!mapa.has(id)) mapa.set(id, { label: k.nombre || id, value: 0, nomina: id });
      mapa.get(id).value += 1;
    });
    return [...mapa.values()]
      .filter((p) => !filtroInteg || p.nomina === String(filtroInteg))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "es"));
  };

  const barrasEquipos = (listaEquipos, deptoNombre) => {
    const vistos = new Set();
    const bars = listaEquipos
      .filter((eq) => (vistos.has(claveEquipo(eq.nombre)) ? false : (vistos.add(claveEquipo(eq.nombre)), true)))
      .map((eq) => ({ label: eq.nombre, value: skDeEquipo(eq.nombre).length, siguiente: { tipo: "equipo", valor: eq.nombre, depto: deptoNombre } }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "es"));
    if (deptoNombre) {
      const sinEquipo = sk.filter((k) => !k.equipo && deptoDe(k) && claveEquipo(deptoDe(k)) === claveEquipo(deptoNombre)).length;
      if (sinEquipo) bars.push({ label: "Sin equipo", value: sinEquipo, siguiente: { tipo: "equipo", valor: SIN_EQUIPO, depto: deptoNombre } });
    }
    return bars;
  };

  // --- Nivel actual ---
  if (ultimo?.tipo === "equipo") {
    if (ultimo.valor === SIN_EQUIPO) {
      const delDepto = sk.filter((k) => !k.equipo && deptoDe(k) && claveEquipo(deptoDe(k)) === claveEquipo(ultimo.depto));
      return { titulo: `Sin equipo — ${ultimo.depto}`, bars: personas([], delDepto), color: COLOR_MARCA, unidad: "persona" };
    }
    const eq = equipos.find((e) => claveEquipo(e.nombre) === claveEquipo(ultimo.valor));
    return { titulo: ultimo.valor, bars: personas(eq?.miembros, skDeEquipo(ultimo.valor)), color: COLOR_MARCA, unidad: "persona" };
  }
  if (ultimo?.tipo === "depto") {
    const delDepto = equipos.filter((eq) => deptoDeEquipo(eq) && claveEquipo(deptoDeEquipo(eq)) === claveEquipo(ultimo.valor));
    return { titulo: ultimo.valor, bars: barrasEquipos(delDepto, ultimo.valor), color: COLOR_MARCA, unidad: "equipo" };
  }
  // Raíz
  if (inicio === "deptos") {
    const porDepto = new Map();
    equipos.forEach((eq) => {
      const nombre = deptoDeEquipo(eq) || "Sin clasificar";
      if (!porDepto.has(claveEquipo(nombre))) porDepto.set(claveEquipo(nombre), nombre);
    });
    const bars = [...porDepto.values()].map((nombre) => ({
      label: nombre,
      value: sk.filter((k) => (deptoDe(k) ? claveEquipo(deptoDe(k)) === claveEquipo(nombre) : claveEquipo(nombre) === claveEquipo("Sin clasificar"))).length,
      siguiente: { tipo: "depto", valor: nombre },
    }));
    const sinClasificar = sk.filter((k) => !deptoDe(k)).length;
    if (sinClasificar && !porDepto.has(claveEquipo("Sin clasificar"))) bars.push({ label: "Sin clasificar", value: sinClasificar, siguiente: null });
    bars.sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "es"));
    bars.forEach((b, i) => { b.color = colorDepto(b.label, i); });
    return { titulo: "Departamentos", bars, color: null, unidad: "departamento" };
  }
  if (inicio === "equipos") {
    return { titulo: "Equipos", bars: barrasEquipos(alcance.equiposVisibles, null), color: COLOR_MARCA, unidad: "equipo" };
  }
  // Integrante / líder de un solo equipo (o integrante sin equipo)
  const eq = alcance.equiposVisibles[0];
  if (eq) return { titulo: eq.nombre, bars: personas(eq.miembros, skDeEquipo(eq.nombre)), color: COLOR_MARCA, unidad: "persona" };
  const propios = sk.filter((k) => String(k.nomina) === String(user.nomina));
  return { titulo: "Short Kaizen", bars: [{ label: user.nombre || String(user.nomina), value: propios.length }], color: COLOR_MARCA, unidad: "persona" };
}

function buildGraficaCard(container, alcance) {
  const nivel = barrasDeGrafica(alcance);
  const inicio = inicioGrafica(alcance);
  const raizLabel = inicio === "deptos" ? "Departamentos" : inicio === "equipos" ? "Equipos" : null;

  // Migas de pan: Departamentos › Depto › Equipo (o Equipos › Equipo).
  const migas = [];
  if (raizLabel) {
    migas.push({ label: raizLabel, ruta: [] });
    rutaGrafica.forEach((paso, i) => migas.push({ label: paso.valor === SIN_EQUIPO ? "Sin equipo" : paso.valor, ruta: rutaGrafica.slice(0, i + 1) }));
  }
  const migasEl = el(
    "div",
    { class: "grafica-migas" },
    migas.flatMap((m, i) => {
      const esUltima = i === migas.length - 1;
      const parte = esUltima
        ? el("span", { class: "grafica-miga is-actual" }, [m.label])
        : el("button", { class: "grafica-miga", type: "button", onclick: () => { setRuta(m.ruta); paint(container); } }, [m.label]);
      return esUltima ? [parte] : [parte, el("span", { class: "grafica-sep" }, ["›"])];
    })
  );

  const total = nivel.bars.reduce((sum, b) => sum + b.value, 0);
  const hayDrill = nivel.bars.some((b) => b.siguiente);
  const subtitulo = `${total} Short Kaizen aceptados — ${nombrePeriodo()}` + (hayDrill ? ` · Haz clic en un ${nivel.unidad} para ver el detalle` : "");

  const ancho = Math.max(0, nivel.bars.length * 68);
  const canvas = el("canvas");
  const inner = el("div", { class: "grafica-inner", style: `min-width:${ancho}px` }, [canvas]);
  const wrap = el("div", { class: "grafica-scroll" }, [inner]);

  const card = el("div", { class: "card grafica-card" }, [
    el("div", { class: "grafica-head" }, [
      el("div", {}, [el("h3", {}, [`SK aceptados — ${nivel.titulo}`]), el("p", { class: "hint" }, [subtitulo])]),
      rutaGrafica.length || filtroInteg
        ? el("button", { class: "btn btn-outline btn-sm", type: "button", onclick: () => { if (filtroInteg) { filtroInteg = ""; } else { setRuta(rutaGrafica.slice(0, -1)); } paint(container); } }, ["‹ Atrás"])
        : null,
    ]),
    migas.length > 1 ? migasEl : null,
    nivel.bars.length ? wrap : el("p", { class: "hint" }, ["No hay datos para mostrar."]),
  ]);

  if (nivel.bars.length) dibujarGrafica(canvas, nivel, container);
  return card;
}

async function dibujarGrafica(canvas, nivel, container) {
  let Chart;
  try {
    Chart = await loadChartJs();
  } catch (err) {
    console.error("[mis-kaizens] No se pudo cargar Chart.js:", err);
    canvas.replaceWith(el("p", { class: "hint" }, ["No se pudo cargar la librería de gráficas. Recarga la página; si persiste, avisa a soporte."]));
    return;
  }
  if (!canvas.isConnected) return; // la pantalla se repintó mientras cargaba la librería
  const etiquetas = nivel.bars.map((b) => b.label);
  const colores = nivel.bars.map((b) => b.color || nivel.color || COLOR_MARCA);
  // Número encima de cada columna (sin plugin externo).
  const valorEncima = {
    id: "valorEncima",
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = "600 12px 'Lab Grotesque', Poppins, 'Segoe UI', sans-serif";
      ctx.fillStyle = getComputedStyle(document.body).color || "#1f2937";
      ctx.textAlign = "center";
      chart.getDatasetMeta(0).data.forEach((bar, i) => ctx.fillText(String(nivel.bars[i].value), bar.x, bar.y - 6));
      ctx.restore();
    },
  };
  try {
    chartInstance = new Chart(canvas.getContext("2d"), {
      type: "bar",
      data: { labels: etiquetas, datasets: [{ data: nivel.bars.map((b) => b.value), backgroundColor: colores, borderRadius: 4, maxBarThickness: 56 }] },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 20 } },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => `${c.parsed.y} SK aceptados` } } },
        scales: {
          y: { beginAtZero: true, ticks: { precision: 0 }, title: { display: true, text: "SK aceptados" } },
          x: {
            ticks: {
              autoSkip: false,
              maxRotation: 50,
              callback(value) {
                const l = this.getLabelForValue(value);
                return l.length > 22 ? `${l.slice(0, 21)}…` : l;
              },
            },
          },
        },
        onClick: (_evt, els) => {
          const b = els.length ? nivel.bars[els[0].index] : null;
          // Se repinta fuera del evento: destruir la gráfica dentro de su propio
          // onClick hace que Chart.js lance "handleEvent of undefined".
          if (b?.siguiente) setTimeout(() => { setRuta([...rutaGrafica, b.siguiente]); paint(container); }, 0);
        },
        onHover: (evt, els) => {
          const b = els.length ? nivel.bars[els[0].index] : null;
          if (evt.native?.target) evt.native.target.style.cursor = b?.siguiente ? "pointer" : "default";
        },
      },
      plugins: [valorEncima],
    });
  } catch (err) {
    console.error("[mis-kaizens] Error al dibujar la gráfica:", err);
    canvas.replaceWith(el("p", { class: "hint" }, ["No se pudo dibujar la gráfica."]));
  }
}

// ---- Impresión: solo Mejora Continua (y el administrador) ----
// Pedido de Javier (dic. 2026): el botón Imprimir es de Mejora Continua. Se
// deja también al administrador (rol que puede todo en la app); si debe ser
// solo `mc`, basta quitar "admin" de esta lista.
const ROLES_IMPRIMIR = ["mc", "admin"];
function puedeImprimir() {
  return ROLES_IMPRIMIR.includes((state.user || {}).rol);
}

// Departamentos con 0 SK aceptados en el periodo (con sus números) — para
// imprimirlos juntos o para elegirlos en el filtro y ver su detalle.
function deptosSinAceptados(alcance) {
  const ctx = contextoFiltros();
  const { tablero } = datosGrafica;
  return opcionesDepto(alcance, ctx)
    .filter((n) => aceptadosDeDepto(n, ctx) === 0)
    .map((nombre) => {
      const sk = tablero.filter((k) => enPeriodo(k) && mismaClave(ctx.deptoDe(k), nombre));
      const equipos = alcance.equiposVisibles.filter((eq) => mismaClave(ctx.deptoDeEq(eq), nombre)).length;
      const c = contarKpis(sk);
      return { nombre, equipos, creados: c.total, pendientes: c.pendientes, rechazados: c.rechazados };
    });
}

function buildBotonesImpresion(alcance, kaizensPeriodo) {
  const botones = [
    el("button", { class: "btn btn-outline mk-imprimir", type: "button", title: "Imprimir los KPI y la gráfica con los filtros aplicados", onclick: () => imprimirReporte(alcance, kaizensPeriodo) }, ["🖨 Imprimir"]),
  ];
  // Solo con "Todos los departamentos" y si hay alguno con 0 aceptados.
  const sinAceptados = filtroDepto ? [] : deptosSinAceptados(alcance);
  if (sinAceptados.length) {
    botones.push(
      el("button", { class: "btn btn-outline mk-imprimir", type: "button", title: "Imprimir la lista de departamentos que no tienen SK aceptados en el periodo", onclick: () => imprimirSinAceptados(sinAceptados) }, [`🖨 Deptos. con 0 aceptados (${sinAceptados.length})`])
    );
  }
  return botones;
}

// ---- Impresión: KPI + gráfica con los filtros aplicados (periodo y selección) ----
// Se arma una hoja aparte (visible solo al imprimir) con colores legibles en
// papel, sin importar el tema claro/oscuro de la pantalla. La gráfica se dibuja
// en un canvas fuera de pantalla y se inserta como imagen.
async function imagenGraficaImpresion(nivel) {
  if (!nivel.bars.length) return null;
  const Chart = await loadChartJs();
  const canvas = document.createElement("canvas");
  canvas.width = 1400;
  canvas.height = 520;
  const colores = nivel.bars.map((b) => b.color || nivel.color || COLOR_MARCA);
  const valorEncima = {
    id: "valorEncimaImpresion",
    afterDatasetsDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.font = "600 15px 'Lab Grotesque', Poppins, 'Segoe UI', sans-serif";
      ctx.fillStyle = "#0f172a";
      ctx.textAlign = "center";
      chart.getDatasetMeta(0).data.forEach((bar, i) => ctx.fillText(String(nivel.bars[i].value), bar.x, bar.y - 8));
      ctx.restore();
    },
  };
  const fondoBlanco = {
    id: "fondoBlanco",
    beforeDraw(chart) {
      const { ctx } = chart;
      ctx.save();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, chart.width, chart.height);
      ctx.restore();
    },
  };
  const chart = new Chart(canvas.getContext("2d"), {
    type: "bar",
    data: { labels: nivel.bars.map((b) => b.label), datasets: [{ data: nivel.bars.map((b) => b.value), backgroundColor: colores, borderRadius: 4, maxBarThickness: 64 }] },
    options: {
      responsive: false,
      animation: false,
      layout: { padding: { top: 26 } },
      plugins: { legend: { display: false }, tooltip: { enabled: false } },
      scales: {
        y: { beginAtZero: true, ticks: { precision: 0, color: "#334155", font: { size: 13 } }, grid: { color: "#e2e8f0" }, title: { display: true, text: "SK aceptados", color: "#334155", font: { size: 13 } } },
        x: { grid: { display: false }, ticks: { autoSkip: false, maxRotation: 50, color: "#334155", font: { size: 12 }, callback(v) { const l = this.getLabelForValue(v); return l.length > 24 ? `${l.slice(0, 23)}…` : l; } } },
      },
    },
    plugins: [fondoBlanco, valorEncima],
  });
  const dataUrl = canvas.toDataURL("image/png");
  chart.destroy();
  return dataUrl;
}

// Arma la hoja de impresión (encabezado de marca, filtros, cuerpo, nota y pie) y
// abre el diálogo de impresión. Solo se ve al imprimir (css/views.css).
async function imprimirHoja({ subtitulo, filtros, cuerpo, nota }) {
  const user = state.user || {};
  const hoy = new Date();
  const generado = `${formatDate(fechaLocalISO(hoy))} ${String(hoy.getHours()).padStart(2, "0")}:${String(hoy.getMinutes()).padStart(2, "0")}`;
  const hoja = el("div", { class: "mk-print-sheet" }, [
    el("div", { class: "mk-print-head" }, [
      el("img", { src: "assets/Zubex_Blanco_Logo.svg", alt: "Zubex", class: "mk-print-logo" }),
      el("div", {}, [
        el("div", { class: "mk-print-title" }, ["Short Kaizen — Resumen"]),
        el("div", { class: "mk-print-sub" }, [subtitulo]),
      ]),
    ]),
    el("div", { class: "mk-print-filtros" }, filtros.map(([etiqueta, valor]) => el("span", {}, [el("b", {}, [`${etiqueta}: `]), valor]))),
    ...cuerpo,
    el("div", { class: "mk-print-nota" }, [`Nota metodológica: ${nota}`]),
    el("div", { class: "mk-print-pie" }, [`Generado: ${generado} · ${user.nombre || user.nomina || ""} · Zubex Industrial S.A. de C.V. · Short Kaizen v${CONFIG.APP_VERSION}`]),
  ]);

  const limpiar = () => {
    window.removeEventListener("afterprint", limpiar);
    document.body.classList.remove("mk-printing");
    hoja.remove();
  };
  window.addEventListener("afterprint", limpiar);
  document.body.appendChild(hoja);
  document.body.classList.add("mk-printing");
  // Deja que el navegador pinte la hoja (y cargue el logo) antes de abrir el diálogo.
  const logo = hoja.querySelector("img");
  if (logo && !logo.complete) await new Promise((r) => { logo.onload = r; logo.onerror = r; });
  setTimeout(() => window.print(), 50);
}

async function imprimirReporte(alcance, kaizensPeriodo) {
  const counts = contarKpis(kaizensPeriodo);
  const nivel = barrasDeGrafica(alcance);
  let img = null;
  try {
    img = await imagenGraficaImpresion(nivel);
  } catch (err) {
    console.error("[mis-kaizens] No se pudo preparar la gráfica para imprimir:", err);
  }
  const kpis = [
    ["Short Kaizen creados", counts.total, "#0D18A8"],
    ["Pendientes de aprobación", counts.pendientes, "#0D18A8"],
    ["Aceptados", counts.aceptados, "#166534"],
    ["Rechazados", counts.rechazados, "#991b1b"],
  ];
  const nombreEquipoSel = filtroEquipo === SIN_EQUIPO ? "Sin equipo" : filtroEquipo;
  await imprimirHoja({
    subtitulo: alcance.titulo,
    filtros: [
      ["Periodo", nombrePeriodo()],
      ["Departamento", filtroDepto || "Todos"],
      ["Equipo", nombreEquipoSel || "Todos"],
      ["Integrante", filtroInteg ? nombreIntegranteSel || filtroInteg : "Todos"],
    ],
    cuerpo: [
      el("div", { class: "mk-print-kpis" }, kpis.map(([label, valor, color]) =>
        el("div", { class: "mk-print-kpi" }, [el("div", { class: "mk-print-kpi-label" }, [label]), el("div", { class: "mk-print-kpi-valor", style: `color:${color}` }, [String(valor)])])
      )),
      el("div", { class: "mk-print-grafica" }, [
        el("div", { class: "mk-print-grafica-titulo" }, [`SK aceptados — ${nivel.titulo}`]),
        img ? el("img", { src: img, alt: "Gráfica de SK aceptados" }) : el("p", {}, ["No hay datos para mostrar en la gráfica."]),
      ]),
    ],
    nota: "los indicadores cuentan los Short Kaizen creados en el periodo (por fecha de creación) según su estatus actual; la gráfica cuenta solo los SK aceptados. Los filtros indican el departamento, equipo e integrante elegidos.",
  });
}

async function imprimirSinAceptados(lista) {
  const total = lista.reduce((n, d) => n + d.creados, 0);
  await imprimirHoja({
    subtitulo: "Departamentos con 0 SK aceptados",
    filtros: [
      ["Periodo", nombrePeriodo()],
      ["Departamentos con 0 aceptados", String(lista.length)],
    ],
    cuerpo: [
      el("table", { class: "mk-print-tabla" }, [
        el("thead", {}, [el("tr", {}, ["Departamento", "Equipos", "SK creados", "Pendientes", "Rechazados", "Aceptados"].map((t, i) => el("th", { class: i ? "num" : "" }, [t])))]),
        el("tbody", {}, lista.map((d) =>
          el("tr", {}, [
            el("td", {}, [d.nombre]),
            ...[d.equipos, d.creados, d.pendientes, d.rechazados, 0].map((n) => el("td", { class: "num" }, [String(n)])),
          ])
        )),
        el("tfoot", {}, [el("tr", {}, [el("td", {}, ["Total"]), el("td", { class: "num" }, [String(lista.reduce((n, d) => n + d.equipos, 0))]), el("td", { class: "num" }, [String(total)]), el("td", { class: "num" }, [String(lista.reduce((n, d) => n + d.pendientes, 0))]), el("td", { class: "num" }, [String(lista.reduce((n, d) => n + d.rechazados, 0))]), el("td", { class: "num" }, ["0"])])]),
      ]),
    ],
    nota: "se listan los departamentos que no tienen ningún Short Kaizen aceptado (con todas las aprobaciones) entre los creados en el periodo. Los demás números cuentan los SK creados en el periodo por su estatus actual, en el departamento de quien los creó.",
  });
}

function buildList(kaizens, onOpen) {
  const filtered = kaizens;
  if (!filtered.length) {
    return el("div", { class: "empty-state" }, [
      el("div", { class: "icon" }, ["📭"]),
      el("h3", {}, ["Sin Short Kaizen"]),
      el("p", {}, ["Aún no hay kaizens para mostrar aquí."]),
    ]);
  }
  // Pedido de Javier (sept. 2026): al filtrar por un equipo (clic en su
  // tarjeta), este listado debe dejar ver con claridad 3 datos de cada
  // Short Kaizen — quién lo creó, su descripción breve, y su estatus. Se
  // amplió para todos los usos de buildList() (no solo el filtrado por
  // equipo), ya que es la misma información útil en cualquier contexto
  // donde se muestra esta lista (solicitante/líder sin mosaico también se
  // benefician de ver la descripción breve de un vistazo).
  return el(
    "div",
    { class: "kaizen-list" },
    filtered.map((k) => {
      const meta = estadoKaizen(k);
      return el(
        "div",
        {
          class: "kaizen-row",
          onclick: () => onOpen(k),
        },
        [
          el("div", { class: "kr-main" }, [
            el("div", { class: "kr-title" }, [`SK-${shortId(k.id)} · ${k.areaLinea || k.donde || "—"}`]),
            el("div", { class: "kr-sub" }, [`Creado por ${k.nombre || "—"} (${k.nomina || "—"}) · ${k.equipo || "Sin equipo"} · ${formatDate(k.fechaId)}`]),
            k.breveDescripcion ? el("div", { class: "kr-desc" }, [k.breveDescripcion]) : null,
          ].filter(Boolean)),
          el("span", { class: `badge ${meta.badge}` }, [meta.label]),
        ]
      );
    })
  );
}

export function unmount() {
  if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
}
