-- 019_entidad_usuarios.sql
-- Dato informativo «entidad» de cada usuario: JCCM, GEACAM o EXTERNO (códigos, no textos). Sirve para filtrar en
-- Gestión → Usuarios y roles; no da ni quita permisos. Nulo = sin indicar (los usuarios que ya existen).
-- API 0.17.0. Idempotente, sin GO. Ejecutar ANTES de desplegar la API que la lee.

IF COL_LENGTH('dbo.usuarios', 'entidad') IS NULL
    ALTER TABLE dbo.usuarios ADD entidad NVARCHAR(10) NULL;

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_usuarios_entidad')
    EXEC (N'ALTER TABLE dbo.usuarios ADD CONSTRAINT CK_usuarios_entidad CHECK (entidad IS NULL OR entidad IN (N''JCCM'', N''GEACAM'', N''EXTERNO''))');

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'019_entidad_usuarios')
    INSERT INTO dbo.esquema_version (script) VALUES (N'019_entidad_usuarios');
