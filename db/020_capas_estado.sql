-- 020_capas_estado.sql
-- Estado de cada capa del proyecto POR USUARIO, para que web y móvil vean lo mismo:
--   en_panel      1 = cargada en el panel de capas · 0 = quitada del panel (sigue en la nube y se recupera con «Añadir capa»)
--   visible       1 = encendida en el mapa
--   orden         posición en el panel (menor = más arriba y dibujada encima); NULL = sin ordenar (se usa la fecha de creación)
--   version_datos sube en 1 cada vez que se suben las geometrías: un dispositivo con una versión anterior las vuelve a bajar
-- Cada capa es de un solo usuario (compartir da una copia), así que el estado vive en la propia fila de dbo.capas.
-- «Eliminar definitivamente» (DELETE /api/capas/{id}, API 0.18.0) usa la columna eliminado_en que ya existía.
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.18.0.

IF COL_LENGTH(N'dbo.capas', N'en_panel') IS NULL
    ALTER TABLE dbo.capas ADD en_panel BIT NOT NULL CONSTRAINT DF_capas_en_panel DEFAULT 1;
IF COL_LENGTH(N'dbo.capas', N'visible') IS NULL
    ALTER TABLE dbo.capas ADD visible BIT NOT NULL CONSTRAINT DF_capas_visible DEFAULT 1;
IF COL_LENGTH(N'dbo.capas', N'orden') IS NULL
    ALTER TABLE dbo.capas ADD orden INT NULL;
IF COL_LENGTH(N'dbo.capas', N'version_datos') IS NULL
    ALTER TABLE dbo.capas ADD version_datos INT NOT NULL CONSTRAINT DF_capas_version_datos DEFAULT 1;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'020_capas_estado')
    INSERT INTO dbo.esquema_version (script) VALUES (N'020_capas_estado');
