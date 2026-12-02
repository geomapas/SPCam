-- SPCam · 900 · Acceso de la Function App a la base de datos (identidad administrada)
-- Ejecutar conectado como ADMINISTRADOR ENTRA del servidor (no con usuario SQL).
-- Mínimo privilegio: solo leer y escribir datos; la Function no puede crear ni borrar tablas.
-- EDITA @funcion: debe ser el nombre exacto de la Function App (salida «functionNombre» del Bicep).

DECLARE @funcion SYSNAME = N'func-spcam-dev';
DECLARE @sql NVARCHAR(MAX);

IF NOT EXISTS (SELECT 1 FROM sys.database_principals WHERE name = @funcion)
BEGIN
    SET @sql = N'CREATE USER ' + QUOTENAME(@funcion) + N' FROM EXTERNAL PROVIDER';
    EXEC (@sql);
END

SET @sql = N'ALTER ROLE db_datareader ADD MEMBER ' + QUOTENAME(@funcion);
EXEC (@sql);

SET @sql = N'ALTER ROLE db_datawriter ADD MEMBER ' + QUOTENAME(@funcion);
EXEC (@sql);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'900_permisos_funcion')
    INSERT INTO dbo.esquema_version (script) VALUES (N'900_permisos_funcion');
