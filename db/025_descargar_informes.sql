-- 025_descargar_informes.sql
-- Permiso nuevo «descargar_informes»: botones «Informe Excel» e «Informe PDF» de la pestaña Datos.
-- Lo tiene el rol Gestor (y, como siempre, el superusuario). Técnico y Colaborador no.
-- Idempotente, sin GO. Ejecutar antes de subir la web nueva (si no, el permiso no aparece en la matriz de Gestión → Permisos).

IF NOT EXISTS (SELECT 1 FROM dbo.permisos WHERE permiso_codigo = N'descargar_informes')
    INSERT INTO dbo.permisos (permiso_codigo, descripcion) VALUES (N'descargar_informes', N'Descargar informes (Excel y PDF)');

DECLARE @acordada TABLE (rol_codigo NVARCHAR(30), permiso_codigo NVARCHAR(60), concedido BIT);
INSERT INTO @acordada (rol_codigo, permiso_codigo, concedido) VALUES
    (N'tecnico', N'descargar_informes', 0),
    (N'colaborador', N'descargar_informes', 0),
    (N'gestor', N'descargar_informes', 1);

-- Solo se da de alta si no existe: si ya se cambió desde la matriz, no se pisa.
INSERT INTO dbo.rol_permisos (rol_codigo, permiso_codigo, concedido)
SELECT o.rol_codigo, o.permiso_codigo, o.concedido
FROM @acordada o
WHERE NOT EXISTS (SELECT 1 FROM dbo.rol_permisos d WHERE d.rol_codigo = o.rol_codigo AND d.permiso_codigo = o.permiso_codigo);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'025_descargar_informes')
    INSERT INTO dbo.esquema_version (script) VALUES (N'025_descargar_informes');
