# Cambio solicitado: los integrantes ven los SK de su equipo (para Jesús)

**De:** Javier (Frontend) · **Estado:** PROPUESTA — no aplicar en producción hasta revisar el impacto juntos.

## Qué pidió el negocio
Hoy un usuario con rol `solicitante` (integrante) solo ve sus propios Short Kaizen. Se quiere que vea los de **sus compañeros de equipo**, igual que el líder.

## Qué ya hace el frontend (v1.8.0)
- En la pantalla "Short Kaizen" (antes "Mis Kaizens") el integrante ve los KPI, el listado de los KPI y la gráfica de **todo su equipo**. Para el listado completa lo que trae `GET /kaizens` con la lista general de `kaizens-resumen` (que no filtra por rol), filtrada a su equipo (`user.equipo`).
- Por eso **no hace falta cambiar nada para ver conteos y listados**.

## Qué falta en el backend
Al hacer clic en un SK de un compañero, el frontend llama `GET /kaizens/:id` (`kaizens-detail`), que hoy responde error si el SK no es del propio usuario. Para que se abra el detalle:

1. **`kaizens-detail`**: permitir la consulta cuando `kaizens.equipo` = equipo de la sesión (el mismo criterio con el que hoy se resuelve la visibilidad del líder), sin importar el rol.
2. **`kaizens-list`** (opcional, para que `GET /kaizens` ya traiga todo el equipo y el frontend no dependa del resumen): mismo criterio.
3. Solo lectura: **no cambia** quién puede aprobar/rechazar (`kaizens-decision` sigue autorizando por rol/nómina de aprobación).

## Impacto a revisar antes de aplicar
- Los integrantes verán también las **fotos y descripciones** de los SK de su equipo en el detalle (mismo nivel de acceso que ya tiene el líder).
- `kaizens-list` con fotos incluidas pesa más para los integrantes (la lista de su equipo en vez de solo los suyos). Si es mucho, devolver la versión sin fotos en la lista.
- El equipo de la sesión debe leerse de donde se registran los movimientos de equipo (igual que `auth-login`/`auth-session`), no de la columna vieja.
- Sin equipo asignado: el integrante sigue viendo solo los suyos.

## Mientras no se aplique
El integrante ve el listado de su equipo, pero al abrir el detalle de un compañero aparece el mensaje de error del servidor. Sus propios SK se abren normal.
