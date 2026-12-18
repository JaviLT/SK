// ============================================================================
// pendientes.js — Qué Short Kaizen están pendientes de la firma de la persona.
// Lo usan la pantalla Solicitudes y el contador del botón "Solicitudes" del
// menú (shell.js), para que ambos coincidan siempre.
// ============================================================================

// `status` es la fuente de verdad (confirmado por Jesús, no derivar de las
// firmas). Valores: pend_aprobacion1/2/3, done, rej_aprobacion1/2/3.
export function estadoActual(k) {
  const m = /^pend_(aprobacion[123])$/.exec(k.status || "");
  if (!m) return null; // ya cerrado (done o rechazado)
  const paso = m[1];
  const info = {
    aprobacion1: { paso: 1, label: "Mejora Continua", nomina: null },
    aprobacion2: { paso: 2, label: k.nombreAprobacion2 || "Aprobación 2", nomina: k.nominaAprobacion2 },
    aprobacion3: { paso: 3, label: k.nombreAprobacion3 || "Aprobación 3", nomina: k.nominaAprobacion3 },
  };
  return info[paso];
}

/** SK pendientes de decisión de `user`, dado el listado de `kaizens`. */
export function pendientesDe(user, kaizens) {
  user = user || {};
  kaizens = kaizens || [];
  const pendientes = kaizens
    .map((k) => ({ k, actual: estadoActual(k) }))
    .filter(({ actual }) => actual);

  if (user.rol === "admin") return pendientes.map(({ k }) => k);

  // Pasos 2 y 3: coincidencia exacta de nómina contra el paso actual — nunca
  // por rol/equipo/departamento (confirmado por Jesús: `email` no es
  // confiable). Aplica a CUALQUIER rol (también solicitante y mc): quien es
  // Aprobador 2/3 decide aunque su rol de sistema no sea líder ni gerente.
  const porNomina = ({ actual }) =>
    (actual.paso === 2 || actual.paso === 3) && String(actual.nomina || "") === String(user.nomina || "");
  // mc además decide el paso 1 (cualquier cuenta mc).
  if (user.rol === "mc") return pendientes.filter((p) => p.actual.paso === 1 || porNomina(p)).map(({ k }) => k);
  return pendientes.filter(porNomina).map(({ k }) => k);
}

