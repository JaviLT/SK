-- SOLO LECTURA. SK cuya fecha_impl no coincide con el día real de creación (hora de México).
select id, creado_en,
       (creado_en at time zone 'America/Mexico_City')::date as dia_real_mx,
       fecha_id, fecha_impl
from kaizens
where fecha_impl <> (creado_en at time zone 'America/Mexico_City')::date
   or fecha_id   <> (creado_en at time zone 'America/Mexico_City')::date
order by creado_en desc;
-- Reparación (NO ejecutar sin revisar el resultado de arriba):
-- update kaizens set fecha_impl = (creado_en at time zone 'America/Mexico_City')::date
-- where fecha_impl <> (creado_en at time zone 'America/Mexico_City')::date;
