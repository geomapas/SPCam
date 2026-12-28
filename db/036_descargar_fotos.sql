-- 036_descargar_fotos.sql
-- Permiso nuevo «descargar_fotos»: opción «Fotos» del botón Descargas de la pestaña Datos (zip con las fotos de lo filtrado).
-- Lo tiene el rol Gestor (y, como siempre, el superusuario). Técnico y Colaborador no.
-- Idempotente, sin GO. Ejecutar antes de subir la web nueva.

IF NOT EXISTS (SELECT 1 FROM dbo.permisos WHERE permiso_codigo = N'descargar_fotos')
    INSERT INTO dbo.permisos (permiso_codigo, descripcion) VALUES (N'descargar_fotos', N'Descargar las fotos de lo filtrado (zip)');

DECLARE @acordada TABLE (rol_codigo NVARCHAR(30), permiso_codigo NVARCHAR(60), concedido BIT);
INSERT INTO @acordada (rol_codigo, permiso_codigo, concedido) VALUES
    (N'tecnico', N'descargar_fotos', 0),
    (N'colaborador', N'descargar_fotos', 0),
    (N'gestor', N'descargar_fotos', 1);

INSERT INTO dbo.rol_permisos (rol_codigo, permiso_codigo, concedido)
SELECT o.rol_codigo, o.permiso_codigo, o.concedido
FROM @acordada o
WHERE NOT EXISTS (SELECT 1 FROM dbo.rol_permisos d WHERE d.rol_codigo = o.rol_codigo AND d.permiso_codigo = o.permiso_codigo);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'036_descargar_fotos')
    INSERT INTO dbo.esquema_version (script) VALUES (N'036_descargar_fotos');
