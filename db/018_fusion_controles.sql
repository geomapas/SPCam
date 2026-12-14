-- 018_fusion_controles.sql
-- Nuevo permiso «fusionar_controles»: crear, ver y deshacer polígonos de control (unir puntos en un control), con
-- GET/PUT/DELETE /api/controles (API 0.15.0). La tabla SPCMTCONTR y la columna SPCMTREGIS.id_control ya existen (db/006),
-- así que NO se crea ninguna tabla. Se concede a los tres perfiles (todo «sí» hasta el final, como el resto).
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API que lo exige.

IF NOT EXISTS (SELECT 1 FROM dbo.permisos WHERE permiso_codigo = N'fusionar_controles')
    INSERT INTO dbo.permisos (permiso_codigo, descripcion)
    VALUES (N'fusionar_controles', N'Unir puntos en un polígono de control (crear, ver y deshacer)');

INSERT INTO dbo.rol_permisos (rol_codigo, permiso_codigo, concedido)
SELECT r.rol_codigo, N'fusionar_controles', 1
FROM dbo.roles r
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.rol_permisos rp
    WHERE rp.rol_codigo = r.rol_codigo AND rp.permiso_codigo = N'fusionar_controles'
);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'018_fusion_controles')
    INSERT INTO dbo.esquema_version (script) VALUES (N'018_fusion_controles');
