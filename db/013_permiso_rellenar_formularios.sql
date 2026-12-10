-- 013_permiso_rellenar_formularios.sql
-- Nuevo permiso «rellenar_formularios»: descargar los formularios asignados y enviar registros (GET /api/formularios,
-- PUT /api/registros/{id}). Se concede a los tres perfiles (todo «sí» hasta el final, como el resto).
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.4.1 (que ya lo exige).

IF NOT EXISTS (SELECT 1 FROM dbo.permisos WHERE permiso_codigo = N'rellenar_formularios')
    INSERT INTO dbo.permisos (permiso_codigo, descripcion)
    VALUES (N'rellenar_formularios', N'Descargar los formularios asignados y enviar registros');

INSERT INTO dbo.rol_permisos (rol_codigo, permiso_codigo, concedido)
SELECT r.rol_codigo, N'rellenar_formularios', 1
FROM dbo.roles r
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.rol_permisos rp
    WHERE rp.rol_codigo = r.rol_codigo AND rp.permiso_codigo = N'rellenar_formularios'
);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'013_permiso_rellenar_formularios')
    INSERT INTO dbo.esquema_version (script) VALUES (N'013_permiso_rellenar_formularios');
