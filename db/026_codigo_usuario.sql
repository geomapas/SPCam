-- 026_codigo_usuario.sql
-- «Código» de cada usuario: 3 caracteres (letras mayúsculas y números) que irán dentro del nombre del punto de cada ficha.
-- Todavía no se ha decidido cómo se asigna (3 números, letras y números o las 3 últimas del NIF): el campo ya existe y se
-- rellena a mano en Admin → Usuarios. Opcional (nulo = sin asignar) y no se puede repetir entre usuarios no eliminados.
-- API 0.24.0. Idempotente, sin GO. Ejecutar ANTES de desplegar la API que lo lee.

IF COL_LENGTH('dbo.usuarios', 'codigo') IS NULL
    ALTER TABLE dbo.usuarios ADD codigo NVARCHAR(3) NULL;

-- Solo A-Z y 0-9, exactamente 3 (la comparación es binaria para que las minúsculas no pasen)
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_usuarios_codigo')
    EXEC (N'ALTER TABLE dbo.usuarios ADD CONSTRAINT CK_usuarios_codigo CHECK (codigo IS NULL OR (LEN(codigo) = 3 AND codigo COLLATE Latin1_General_100_BIN2 NOT LIKE N''%[^A-Z0-9]%''))');

-- Único entre los usuarios que no están eliminados (el índice se crea con EXEC porque la columna es nueva en este mismo lote)
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_usuarios_codigo' AND object_id = OBJECT_ID(N'dbo.usuarios'))
    EXEC (N'CREATE UNIQUE INDEX UX_usuarios_codigo ON dbo.usuarios (codigo) WHERE codigo IS NOT NULL AND eliminado_en IS NULL');

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'026_codigo_usuario')
    INSERT INTO dbo.esquema_version (script) VALUES (N'026_codigo_usuario');
