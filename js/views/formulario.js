// ============================================================================
// formulario.js — Nuevo Short Kaizen.
//
// Estructura en secciones, alineada al formato oficial MEJ-F-03 (sin copiar
// su diseño exacto — ver css/views.css para la identidad propia de la app):
//   1. ¿Quién identificó la mejora?   (automático desde la sesión)
//   2. ¿Dónde aplicará la mejora?     (departamento + área/línea/máquina + breve descripción)
//   3. Enfoque de la mejora           (Rentabilidad / Sustentabilidad / Bienestar del personal / Mejoras en el proceso, cada una con su detalle entre paréntesis)
//   4. Evidencia fotográfica          (foto + descripción del antes y del después, una junto a otra)
//   5. Estandarización y fechas       (estandarización, fecha de identificación, fecha de implementación automática, tiempo de implementación)
// ============================================================================

import { el, toast, compressImage, fechaLocalISO } from "../utils.js";
import { api } from "../api.js";
import { state, setState } from "../state.js";
import { ENFOQUES } from "../lib/enfoques.js";

export async function render(container, params, isStale) {
  if (!state.departamentos?.length) {
    try {
      const departamentos = await api.getDepartamentos();
      if (isStale && isStale()) return; // el usuario ya navegó a otra vista — no tocar el DOM
      setState({ departamentos });
    } catch {
      /* si falla, el select simplemente queda vacío y se avisa abajo */
    }
  }

  const user = state.user || {};
  const fotoAntesState = { dataUrl: null };
  const fotoDespuesState = { dataUrl: null };
  const hoyISO = fechaLocalISO(); // fecha local (no UTC: después de las 6 pm en México UTC ya es "mañana")
  // Identifica ESTE llenado del formulario. Si el envío se repite (reintento tras
  // un error), llega con la misma clave: el backend podrá reconocerlo y no
  // duplicar el SK (hoy lo ignora; el control real es la revisión de abajo).
  const claveEnvio = typeof crypto?.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  // true cuando un envío falló SIN saberse si el servidor alcanzó a guardar el SK.
  let envioIncierto = false;

  // ---- Sección 1: ¿Quién identificó la mejora? — solo lectura, viene de la sesión ----
  const quienSeccion = section("¿Quién identificó la mejora?", [
    row([readOnlyField("Equipo", user.equipo || "—"), readOnlyField("Nómina", user.nomina || "—")]),
    readOnlyField("Nombre", user.nombre || "—"),
  ]);

  // ---- Sección 2: ¿Dónde aplicará la mejora? ----
  const departamentoSelect = el(
    "select",
    { class: "select", id: "f-departamento", required: true },
    [
      el("option", { value: "" }, ["Selecciona un departamento…"]),
      // GET /departamentos ahora regresa { id, nombre }[] en el backend real
      // (antes era string[] en el mock) — se admite cualquiera de las 2
      // formas para no romper el modo mock. El value que se manda en
      // POST /kaizens sigue siendo el NOMBRE (kaizens-create espera
      // `departamento` como texto, no un id — a diferencia de
      // POST /equipos, que sí pide `departamentoId`).
      ...(state.departamentos || []).map((d) => {
        const nombre = typeof d === "string" ? d : d.nombre;
        return el("option", { value: nombre }, [nombre]);
      }),
    ]
  );
  const areaInput = el("input", { class: "input", id: "f-area", type: "text", required: true, placeholder: "Área / línea / máquina" });
  const breveDescInput = el("input", { class: "input", id: "f-breve", type: "text", required: true, placeholder: "Ej. Ajuste de guarda de banda transportadora" });

  const dondeSeccion = section("¿Dónde aplicará la mejora?", [
    field("Departamento *", departamentoSelect),
    field("Área / Línea / Máquina *", areaInput),
    field("Breve descripción de la mejora *", breveDescInput),
  ]);

  // ---- Sección 3: Enfoque de la mejora ----
  const enfoqueChecks = ENFOQUES.map(({ valor, principal, detalle }) =>
    el("label", { class: "enfoque-option" }, [
      el("input", { type: "checkbox", name: "enfoque", value: valor }),
      el("span", { class: "enfoque-texto" }, [el("span", { class: "enfoque-principal" }, [principal]), " ", el("span", { class: "enfoque-detalle" }, [`(${detalle})`])]),
    ])
  );
  const enfoqueSeccion = section("Enfoque de la mejora", [
    el("div", { class: "field" }, [el("div", { class: "enfoque-grid" }, enfoqueChecks)]),
  ]);

  // ---- Sección 4: Evidencia fotográfica (foto + descripción, antes/después lado a lado) ----
  const descAntesInput = el("textarea", { class: "textarea", id: "f-antes", required: true, placeholder: "¿Cómo estaba la situación antes?" });
  const descDespuesInput = el("textarea", { class: "textarea", id: "f-despues", required: true, placeholder: "¿Qué se hizo, cómo quedó después y qué beneficios trae?" });
  const fotoAntesBox = buildUploadBox("Foto/dibujo — antes", fotoAntesState);
  const fotoDespuesBox = buildUploadBox("Foto/dibujo — después", fotoDespuesState, { requerida: true });

  const fotosSeccion = section("Evidencia fotográfica", [
    el("div", { class: "field-row" }, [
      el("div", {}, [fotoAntesBox, field("Descripción del antes *", descAntesInput)]),
      el("div", {}, [fotoDespuesBox, field("Descripción del después y beneficios *", descDespuesInput)]),
    ]),
  ]);

  // ---- Sección 5: Estandarización y fechas ----
  const estandarizacionInput = el("textarea", { class: "textarea", id: "f-estandarizacion", placeholder: "¿Cómo se va a mantener esta mejora en el tiempo? (opcional)" });
  const fechaIdInput = el("input", { class: "input", id: "f-fechaid", type: "date", required: true, max: hoyISO });
  const fechaImplInput = el("input", { class: "input", id: "f-fechaimpl", type: "date", value: hoyISO, disabled: true });
  const tiempoInput = el("input", { class: "input", id: "f-tiempo", type: "number", min: "0", step: "0.5", placeholder: "0" });
  const unidadSelect = el("select", { class: "select", id: "f-unidad" }, [
    el("option", { value: "minutos" }, ["minutos"]),
    el("option", { value: "horas" }, ["horas"]),
    el("option", { value: "días" }, ["días"]),
  ]);

  const cierreSeccion = section("Estandarización y fechas", [
    field("Estandarización", estandarizacionInput),
    row([field("Fecha de identificación *", fechaIdInput), field("Fecha de implementación (automática)", fechaImplInput)]),
    row([field("Tiempo de implementación", tiempoInput), field("Unidad", unidadSelect)]),
  ]);

  const submitBtn = el("button", { class: "btn btn-accent", type: "submit" }, ["Enviar para aprobación"]);

  const form = el(
    "form",
    {
      onsubmit: async (e) => {
        e.preventDefault();
        const enfoques = Array.from(document.querySelectorAll('input[name="enfoque"]:checked')).map((c) => c.value);

        if (!departamentoSelect.value || !areaInput.value.trim() || !breveDescInput.value.trim() || !fechaIdInput.value) {
          toast("Completa los campos obligatorios (*) antes de continuar.", "tr");
          return;
        }
        if (!descAntesInput.value.trim() || !descDespuesInput.value.trim()) {
          toast("Describe la situación antes y después.", "tr");
          return;
        }
        if (!fotoDespuesState.dataUrl) {
          // La foto del "después" es obligatoria (evidencia de la mejora hecha).
          const caja = fotoDespuesBox.querySelector(".upload-box");
          caja?.classList.add("is-invalid");
          fotoDespuesBox.scrollIntoView({ behavior: "smooth", block: "center" });
          toast("La foto del después es obligatoria. Sube una foto o dibujo de cómo quedó la mejora.", "tr", 5000);
          return;
        }
        if (!enfoques.length) {
          toast("Selecciona al menos un enfoque de la mejora.", "tr");
          return;
        }

        const payload = {
          equipo: user.equipo,
          nomina: user.nomina,
          nombre: user.nombre,
          departamento: departamentoSelect.value,
          areaLinea: areaInput.value.trim(),
          breveDescripcion: breveDescInput.value.trim(),
          enfoques,
          descAntes: descAntesInput.value.trim(),
          descDespues: descDespuesInput.value.trim(),
          estandarizacion: estandarizacionInput.value.trim(),
          fechaId: fechaIdInput.value,
          fechaImpl: hoyISO,
          tiempoImpl: Number(tiempoInput.value || 0),
          unidadTiempo: unidadSelect.value,
          fotoAntes: fotoAntesState.dataUrl,
          fotoDespues: fotoDespuesState.dataUrl,
          claveEnvio,
        };

        submitBtn.disabled = true;
        submitBtn.textContent = "Enviando…";

        const terminarConExito = (yaGuardado) => {
          if (isStale && isStale()) return; // el usuario ya salió de esta vista por su cuenta
          toast(
            yaGuardado
              ? "Tu Kaizen sí se había guardado y ya está en revisión de Mejora Continua. No hace falta enviarlo otra vez."
              : "Kaizen registrado y enviado a Mejora Continua para su revisión.",
            "tg",
            yaGuardado ? 6000 : 3200
          );
          window.location.href = "mis-kaizens.html";
        };

        try {
          // Tras un error con resultado incierto, antes de volver a crear se revisa
          // si el SK anterior sí quedó guardado (evita el SK duplicado).
          if (envioIncierto && (await yaSeGuardo(payload))) {
            terminarConExito(true);
            return;
          }
          await api.crearKaizen(payload);
          terminarConExito(false);
        } catch (err) {
          // Resultado incierto: se agotó la espera, se cortó la conexión o el
          // servidor respondió 5xx. El SK puede haberse guardado aunque se vea error.
          const incierto = err.esTimeout || err.esRed || err.status >= 500;
          if (incierto) {
            envioIncierto = true;
            if (await yaSeGuardo(payload)) {
              terminarConExito(true);
              return;
            }
            toast(
              "No pudimos confirmar si tu Kaizen se guardó. Espera unos segundos y vuelve a presionar Enviar: antes de crearlo, el sistema revisa si ya quedó guardado, así que no se duplicará.",
              "tr",
              9000
            );
          } else {
            toast(err.message || "No se pudo registrar el kaizen.", "tr");
          }
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = "Enviar para aprobación";
        }

        // ¿Ya existe un SK mío, con esta misma descripción, creado en los últimos 15 min?
        async function yaSeGuardo(datos) {
          try {
            const norm = (t) => String(t || "").trim().replace(/\s+/g, " ").toLowerCase();
            const desde = Date.now() - 15 * 60 * 1000;
            const lista = await api.getKaizensTablero();
            return (
              (lista || []).find(
                (k) =>
                  String(k.nomina) === String(datos.nomina) &&
                  norm(k.breveDescripcion) === norm(datos.breveDescripcion) &&
                  new Date(k.creadoEn).getTime() >= desde
              ) || null
            );
          } catch {
            return null; // si no se puede revisar, se deja reintentar
          }
        }
      },
    },
    [
      quienSeccion,
      dondeSeccion,
      enfoqueSeccion,
      fotosSeccion,
      cierreSeccion,
      el("div", { class: "form-actions" }, [
        el("button", {
          class: "btn btn-outline", type: "button",
          onclick: () => { window.location.href = "mis-kaizens.html"; },
        }, ["Cancelar"]),
        submitBtn,
      ]),
    ]
  );

  container.appendChild(
    el("div", { class: "view" }, [el("div", { class: "view-header" }, [el("h1", {}, ["Nuevo Short Kaizen"])]), form])
  );
}

function section(title, children) {
  return el("div", { class: "card", style: "margin-bottom:20px" }, [el("h3", {}, [title]), el("div", { class: "form-grid" }, children)]);
}
function row(children) {
  return el("div", { class: "field-row" }, children);
}
function field(labelText, inputEl) {
  const id = inputEl.getAttribute("id");
  return el("div", { class: "field" }, [el("label", { for: id }, [labelText]), inputEl]);
}
function readOnlyField(labelText, value) {
  return el("div", { class: "field" }, [el("label", {}, [labelText]), el("div", { class: "readonly-field" }, [value])]);
}

function buildUploadBox(labelText, targetState, { requerida = false } = {}) {
  const fileInput = el("input", { type: "file", accept: "image/*", class: "visually-hidden" });
  const textoVacio = `📷 ${labelText}${requerida ? " *" : ""} — toca para subir`;
  const box = el("div", { class: "upload-box" }, [el("span", {}, [textoVacio])]);

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files[0];
    if (!file) return;
    box.innerHTML = "";
    box.appendChild(el("span", {}, ["Procesando imagen…"]));
    try {
      const dataUrl = await compressImage(file, { maxWidth: 900, quality: 0.72 });
      targetState.dataUrl = dataUrl;
      box.classList.add("has-image");
      box.classList.remove("is-invalid");
      box.innerHTML = "";
      box.appendChild(el("img", { src: dataUrl, alt: labelText }));
    } catch (err) {
      toast("No se pudo procesar la imagen.", "tr");
      box.innerHTML = "";
      box.appendChild(el("span", {}, [textoVacio]));
    }
  });

  box.addEventListener("click", () => fileInput.click());
  return el("div", { class: "field" }, [el("label", {}, [requerida ? `${labelText} *` : labelText]), box, fileInput]);
}

export function unmount() {}
