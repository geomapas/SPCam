-- 024_quitar_ver_fotos.sql
-- «ver_fotos» ya no existe como permiso aparte: quien puede ver el detalle de una ficha ve sus fotos
-- (el alcance —solo las suyas o las de todos— lo marca «ver_fichas_propias» / «ver_fichas_de_todos»).
-- Idempotente, sin GO. Ejecutar después de la 023 (no hace falta si la 023 ya se ejecutó sin esa fila: no pasa nada).
DELETE FROM dbo.rol_permisos WHERE permiso_codigo = N'ver_fotos';
DELETE FROM dbo.permisos WHERE permiso_codigo = N'ver_fotos';

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'024_quitar_ver_fotos')
    INSERT INTO dbo.esquema_version (script) VALUES (N'024_quitar_ver_fotos');
