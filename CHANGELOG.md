# Short Kaizen — Historial de versiones

Cada entrega sube la versión (`APP_VERSION` en `js/config.js`). La versión y la fecha de build se ven abajo en la app ("Short Kaizen vX.Y.Z · fecha") y en el nombre del zip, para confirmar que está publicada la más reciente.

## 1.8.0 — 2026-12-21
- La pantalla "Mis Kaizens" ahora se llama **"Short Kaizen"** (pestaña del menú, título de la pantalla y de la pestaña del navegador). En el menú móvil también.
- **Filtros de Departamento › Equipo › Integrante** junto a Año y Mes. Equipo se habilita al elegir un departamento e Integrante al elegir un equipo; al cambiar un filtro de arriba se limpian los de abajo. Los filtros y la gráfica son la misma selección (hacer clic en una barra llena los filtros y viceversa), y afectan KPI, listados y gráfica. Cada departamento muestra cuántos SK aceptados tiene en el periodo, para ubicar los que tienen 0. Las opciones respetan lo que cada perfil puede ver.
- **Imprimir solo para Mejora Continua** (y el administrador): el botón desaparece para los demás roles. Imprime los KPI y la gráfica con los filtros aplicados (periodo, departamento, equipo e integrante). Nuevo botón "Deptos. con 0 aceptados (N)" que imprime la lista de departamentos sin SK aceptados en el periodo, con sus equipos, creados, pendientes y rechazados.
- **Integrantes con la misma vista que los líderes:** ven los KPI, el listado y la gráfica de todo su equipo. Para abrir el detalle del SK de un compañero falta un ajuste en `kaizens-detail` (propuesta en `backend/PARA_JESUS_integrantes_ven_su_equipo.md`, sin aplicar); mientras tanto el listado funciona y el detalle de compañeros mostrará el error del servidor.
- Al volver del detalle, el popup se reabre también con los filtros de departamento/equipo/integrante.

## 1.7.0 — 2026-12-18
Imagen institucional de Zubex aplicada a toda la plataforma (skill "Imagen institucional Zubex", versión 3).
- **Logo oficial:** el encabezado (menú superior, en todas las pantallas), el login y "cambiar contraseña" usan el logo oficial de Zubex en blanco sobre el azul de marca #0D18A8 (archivos oficiales de Mercadotecnia en `assets/`, sin modificar; 54 px de alto). Lo mismo en el banner del detalle del SK, la hoja de GEMBA 4, la hoja de impresión de Mis Kaizens y el PDF del formato MEJ-F-03. Junto al logo queda el nombre del producto "Short Kaizen". El menú superior sube de 64 a 80 px de alto para respetar el tamaño mínimo del logo; se ajustaron espacios y el nombre de usuario largo se recorta con "…" (nombre completo al pasar el cursor) para que las 6 pestañas de Mejora Continua/Administrador sigan cabiendo desde 1280 px.
- **Pie institucional:** la barra inferior ahora dice "Zubex Industrial S.A. de C.V. · Short Kaizen vX.Y.Z · fecha" con fondo #f8fafc (modo oscuro: el fondo de página).
- **Nota metodológica y fecha de generación:** se agregaron a Mis Kaizens, Todos los SK y GEMBA 4 (en pantalla; la hoja de GEMBA no la imprime); el Tablero general ya la tenía. La hoja de impresión y el Excel llevan su nota y "Generado".
- **Tipografía:** la pila de fuentes pasa a "Lab Grotesque, Poppins, Segoe UI" (si la persona tiene Lab Grotesque instalada se usa; si no, Poppins como hasta ahora).
- **Colores por categoría:** se agregaron Corrugado (#3730a3) y Refilado (#0369a1) a los colores fijos por departamento de las gráficas (Mis Kaizens y GEMBA 4). El resto de colores ya cumplía la paleta; no se cambiaron tipos de gráfica ni tarjetas KPI.
- **Excel (`exportarExcel` en admin.js):** formato institucional — logo oficial en A1, título en azul Zubex, generado + nota metodológica, encabezado #0D18A8 con texto blanco, filas alternas #ECEDF8, fuente Calibri y fila de encabezado inmovilizada. Nota: ese botón ya no está conectado a ninguna pantalla; el formato queda listo por si se reactiva.
- Se conservan el ícono SK de la pestaña y de la pantalla de carga (no son el logo de encabezado). Solo front.

## 1.6.13 — 2026-12-18
- Nuevo Kaizen: la vista previa de la foto/dibujo (antes y después) ahora muestra la imagen COMPLETA, sin recortarla: se ajusta al recuadro y se centra (antes se llenaba el recuadro y se cortaban los bordes, por ejemplo en una imagen cuadrada). Recuadro un poco más alto en pantallas anchas. Solo cambia la vista previa; la imagen que se envía ya iba completa. Solo front.

## 1.6.12 — 2026-12-18
- El contador de Solicitudes del menú se actualiza solo, sin recargar la página: revisa cada 60 segundos mientras la pestaña está visible (no consulta si está en segundo plano) y de inmediato al volver a la pestaña. Si alguien crea un SK que te toca aprobar, el número aparece en máximo 1 minuto. Solo front; la lista de la pantalla Solicitudes no se recarga sola (para no moverla mientras se revisa), se actualiza al entrar o al decidir un SK.

## 1.6.11 — 2026-12-18
- El botón "Solicitudes" del menú (escritorio y móvil) ahora muestra un globo rojo con el número de Short Kaizen pendientes de la firma de la persona; si no hay ninguno, no aparece nada y queda solo el texto. El número se calcula con la misma regla que la pantalla Solicitudes (nueva `js/lib/pendientes.js`, compartida), se actualiza en cada página y al aprobar/rechazar. Cambio solo en el front.

## 1.6.10 — 2026-12-18
- Mis Kaizens: nuevo botón "Imprimir" junto a los selectores de año y mes. Imprime una hoja carta horizontal con encabezado de marca, los filtros aplicados (periodo y departamento/equipo elegido en la gráfica), los 4 KPI y la gráfica de SK aceptados, con nota metodológica y fecha de generación. La gráfica se dibuja aparte con colores legibles en papel, aunque la pantalla esté en tema oscuro. Cambio solo en el front.

## 1.6.9 — 2026-12-18
- Mis Kaizens: los 4 KPI (creados, pendientes, aceptados, rechazados) ahora siguen a la gráfica. Al elegir un departamento (o un equipo dentro de un departamento, o "Sin equipo") los KPI se recalculan solo con los SK de esa selección; al regresar con "Atrás" o las migas vuelven al total. El subtítulo y el título del popup de "Ver listado" indican la selección activa. Mismo criterio de departamento que usa la gráfica (departamento de quien creó el SK). Cambio solo en el front.

## 1.6.8 — 2026-11-30
- Se corrigió que la "Fecha de implementación" (y la de identificación) se mostraran un día antes en el detalle del SK. Causa: no era Supabase ni el formato guardado, sino la zona horaria en el front. (1) Al mostrar, una fecha "2026-11-30" se interpretaba como medianoche UTC y en México (UTC-6) aparecía como 29 de noviembre; ahora se interpreta como fecha local. (2) Al crear un SK, la fecha automática se sacaba con la hora UTC, así que los SK creados después de las 6 pm (hora de México) quedaban guardados con la fecha del día siguiente; ahora se toma de la hora local. Por eso solo fallaba en algunos SK.
- Mismo ajuste en Dashboard, Gemba 4, Histórico, Todos los SK, Mis Kaizens, PDF, Excel (nombre del archivo) y agrupación por mes del Tablero (un SK del día 1 ya no cuenta en el mes anterior).
- Los SK ya guardados después de las 6 pm pueden mostrar un día adelante; se revisan con una consulta SQL de solo lectura (carpeta `backend/`, pendiente de aprobar). Cambio solo en el front.

## 1.6.7 — 2026-11-18
- Administración → Acciones → "Consumo de Supabase" (solo admin y Mejora Continua): muestra cuánto ocupan las fotos (Storage, límite 1 GB) y la base de datos (límite 500 MB), los SK creados, el peso promedio de fotos por SK, los SK por mes y una proyección de cuántos meses faltan para llenarse, más las tablas más grandes. Solo lectura. Requiere la función nueva `consumo-supabase` y la función SQL `consumo_supabase()` (carpeta `backend/`); mientras no estén desplegadas la pantalla avisa que aún no está disponible. No incluye Egress, usuarios activos ni logs (solo existen en el panel de Supabase).

## 1.6.6 — 2026-11-17
- Nuevo Kaizen: se corrigió el SK duplicado cuando aparecía "error de servidor" al enviar. Causa: el formulario esperaba la respuesta solo 15 s y el servidor tarda más (sube fotos, guarda y envía los correos a Mejora Continua antes de contestar), así que el navegador marcaba error aunque el SK ya estaba guardado; al reenviar se creaba otro. Ahora (1) el envío espera hasta 60 s; (2) si falla con resultado incierto (tiempo agotado, sin conexión o error 5xx), antes de dejar reenviar revisa si tu SK ya quedó guardado (mismo usuario y descripción, últimos 15 min) y, si sí, te lo avisa y te lleva a Mis Kaizens sin crear otro; (3) el mensaje ya no dice "Intenta de nuevo" a ciegas. Los errores claros (por ejemplo, datos inválidos) se muestran como siempre.
- El formulario manda una clave única por envío (`claveEnvio`) para que el backend pueda reconocer reintentos; el backend actual la ignora (propuesta en `backend/` pendiente de revisar).

## 1.6.5 — 2026-11-11
- Nuevo Kaizen: la foto/dibujo del "después" ahora es obligatoria. La etiqueta lleva asterisco; si se intenta enviar sin ella, el formulario no se envía, marca el recuadro en rojo, baja hasta él y avisa con un mensaje. La foto del "antes" sigue siendo opcional. Cambio solo en el front (no requiere cambios en Supabase).

## 1.6.4 — 2026-11-10
- Detalle del SK: a la izquierda del botón "Exportar PDF", dentro de la franja azul, se muestran los datos de control del formato: Sistema de Gestión de Inocuidad y Calidad · Formato: Short Kaizen · Fecha de Revisión: 4 de noviembre 2026 · Clave: MEJ-F-03 · Revisión: 08. Los datos viven en `js/lib/formato-sk.js` (un solo lugar para actualizar la próxima revisión).
- Exportar PDF: ahora se descarga con el formato oficial MEJ-F-03 Rev. 08 (hoja carta horizontal, mismas secciones, recuadros y posiciones que el PDF de Mejora Continua), con el folio SK-XXXX en el recuadro "Folio". Las fotos ya no se deforman (se ajustan a su recuadro sin estirarse). Si un texto no cabe, se reduce la letra y, si aun así no cabe, se corta con "… (ver hoja 2)" y el texto completo va en una hoja de continuación. La Estandarización (que el formato Rev. 08 no tiene como recuadro) también va en esa hoja cuando existe. La descarga mensual en ZIP de Administración usa el mismo PDF.

## 1.6.3 — 2026-11-09
- Mis Kaizen: la gráfica ahora cuenta solo los SK aceptados (los KPIs de arriba no cambian).
- Nuevo Kaizen → "Enfoque de la mejora": cada opción muestra el texto completo ("Rentabilidad (Ahorros)", "Sustentabilidad (Enfoque de reducción del impacto ambiental)", "Bienestar del personal (Seguridad, Ergonomía)", "Mejoras en el proceso (8S, 7 Desperdicios + 1, Calidad, Merma, Entregas)"). Lo que va entre paréntesis se ve en cursiva, más pequeño y en gris. El mismo texto completo se muestra en el detalle del SK, el PDF y el Excel. El valor guardado en el SK no cambió.

## 1.6.2 — 2026-11-06
- Tablero general: se agregó al histórico de Mejora Continua el número de SK de OCTUBRE 2026 por equipo (archivo Libro2). Con "Todos los meses" y en OCTUBRE el tablero y GEMBA 4 usan ese número; noviembre en adelante siguen saliendo de los SK implementados en la app.
- El archivo nuevo trae además dos equipos que no estaban antes: LAS PAPAS y MC (con sus datos de enero a octubre). Si no coinciden con ningún equipo del catálogo, aparecen en "Histórico sin coincidencia en el catálogo" y no suman a los KPIs.

## 1.6.1 — 2026-11-05
- Nuevo Kaizen → "Enfoque de la mejora": los 4 textos ahora muestran solo lo que iba entre paréntesis: "Ahorros", "Enfoque de reducción del impacto ambiental", "Seguridad, Ergonomía" y "8S, 7 Desperdicios + 1, Calidad, Merma, Entregas". El mismo texto se ve en el detalle del SK, en el PDF y en el Excel de administración (también para los SK ya creados). El valor guardado en el SK no cambió.

## 1.6.0 — 2026-11-04
- Tablero general: todos los usuarios ven lo mismo que Mejora Continua (todos los departamentos, equipos y SK). Usa la vista ligera `kaizens-resumen` (pendiente en el backend; mientras no exista cae a `GET /kaizens`).
- Todos los SK: ahora la ven todos. Cada persona ve solo los SK de su departamento; Mejora Continua y administrador ven todos. Nuevo filtro de equipo (con opción "Sin equipo"). El departamento de un SK es el de quien lo creó.
- Mis Kaizen: se quitó el listado de SK y el de equipos. Los 4 KPIs ahora son clicables y abren un popup con los SK que corresponden (con filtro Todos/Pendientes/Aceptados/Rechazados). Nuevo filtro de año y mes (por defecto el mes en curso, o "Todos los meses").
- Mis Kaizen: nueva gráfica de SK creados con drill-down por rol: integrante/líder ven las personas de su equipo; gerente ve equipos y al hacer clic las personas; Mejora Continua y administrador ven departamentos → equipos → personas.
- GEMBA 4: los SK pendientes de aprobación se cuentan en el departamento de quien creó el SK, no en el departamento donde se aplicará la mejora.

## 1.5.0 — 2026-10-28
- Nueva pantalla "Todos los SK" (solo Mejora Continua y administrador): lista de todos los Short Kaizen creados con filtros de estatus, departamento, mes y año (por fecha de creación). Al abrir un SK y pulsar "Volver" se conservan los filtros.
- La barra de navegación ya no parte los textos en dos líneas ni desborda la página con 6 pestañas.

## 1.4.2 — 2026-10-24
- Administración → Acciones → "Restablecer contraseña": ahora basta escribir la nómina y el nombre aparece solo (búsqueda automática al dejar de escribir; el botón "Buscar" se conserva). Con el botón de confirmación se genera la contraseña temporal y la persona debe cambiarla al iniciar sesión. Disponible para Mejora Continua y administrador.

## 1.4.1 — 2026-10-23
- GEMBA 4: el nombre de la persona con más SK se muestra completo (se acomoda en 2 líneas y reduce el tamaño si es muy largo).
- PDF de cada SK: corregido el encimado del título "Enfoque de la mejora" con el primer enfoque; los enfoques largos ahora saltan de línea.
- Mis Kaizen: el popup del equipo solo se reabre al regresar con el botón "Volver" del detalle; si se sale por otra pestaña del menú y se regresa, ya no queda abierto.

## 1.4.0 — 2026-10-22
- Nueva sección "GEMBA 4" (solo Mejora Continua y administrador): hoja de resultados del mes con KPIs (SK implementados, meta, % cumplimiento, persona con más SK), avance por departamento vs. meta y pendientes de aprobación por departamento. Filtro de año y mes, botón Imprimir en tamaño carta horizontal.

## 1.3.0 — 2026-10-21
- Administración → Acciones → "Descargar SK del mes (PDF)": el admin elige año y mes y descarga un ZIP con un PDF por cada Short Kaizen creado en ese mes (cualquier estatus). Se genera en el navegador, sin backend nuevo.
- El PDF individual ahora pesa ~110 KB en vez de ~2 MB (logo reducido); el código del PDF quedó compartido en `js/lib/sk-pdf.js`. Se agregó JSZip en `assets/vendor/`.

## 1.2.1 — 2026-10-20
- Tablero general: los 4 equipos del histórico que no coincidían por nombre (C4 CEDIS = "C4", ENTREGA2 LEAN = "Entrega2", LOS INALCANZABLES = "Los Incalcanzables", MORTAL KOMPRAS = "Motal Kompras") ahora se enlazan con su equipo del catálogo. Aceptan también el nombre corregido si algún día se arregla en el catálogo.

## 1.2.0 — 2026-10-20
- Tablero general: nuevo filtro de AÑO (por default el año en curso) y meses en MAYÚSCULAS.
- Con "Todos los meses" ya no hay barra de progreso: cada equipo muestra el número de SK de cada mes (ENE–DIC) y su total. La barra se queda solo al elegir un mes específico.
- Histórico de Mejora Continua (enero–septiembre 2026, 31 equipos) cargado desde `assets/data/historico-sk.json`; de octubre en adelante cuenta los SK implementados reales de la app. Equipos del archivo sin coincidencia de nombre con el catálogo aparecen en un grupo aparte y no suman a los indicadores.

## 1.1.0 — 2026-10-16
- Mis Kaizen: los SK de un equipo se ven en un popup con filtro (Todos / Pendientes / Aceptados / Rechazados).
- Detalle: "Volver" regresa a la página de origen (Mis Kaizen o Solicitudes); desde Mis Kaizen reabre el popup del equipo con su filtro.
- Dashboard: corregidas las gráficas Top 5 (Chart.js, ExcelJS y jsPDF ahora van dentro del proyecto en `assets/vendor/`).
- Aprobador 2 y 3 ven la pestaña Solicitudes y pueden aprobar/rechazar.
- Cambios previos acumulados: contraseña temporal / restablecer contraseña, mostrar contraseña en login, líder por nómina e integrante del equipo, motivo de rechazo obligatorio.

## 1.0.0
- Primera versión estable.
