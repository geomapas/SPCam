-- 008_tipo_geometria.sql
-- Nuevo tipo de respuesta GEOMETRIA (polígono dibujado en la app, guardado como GeoJSON en valor_texto)
-- y columna fila en fotos (fotos dentro de bloques repetibles). Idempotente, sin GO.

IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_SPCMTPREGU_tipo' AND parent_object_id = OBJECT_ID(N'dbo.SPCMTPREGU'))
  ALTER TABLE dbo.SPCMTPREGU DROP CONSTRAINT CK_SPCMTPREGU_tipo;
ALTER TABLE dbo.SPCMTPREGU ADD CONSTRAINT CK_SPCMTPREGU_tipo CHECK (tipo_respuesta IN
  (N'OPCION', N'OPCION_MULTIPLE', N'NUMERO_ENTERO', N'NUMERO_DECIMAL', N'TEXTO', N'FECHA_HORA', N'SI_NO', N'FOTO', N'CALCULADO', N'GEOMETRIA'));

IF COL_LENGTH(N'dbo.SPCMTFOTOS', N'fila') IS NULL
  ALTER TABLE dbo.SPCMTFOTOS ADD fila int NULL;   -- fila del bloque repetible al que pertenece la foto

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'008_tipo_geometria')
    INSERT INTO dbo.esquema_version (script) VALUES (N'008_tipo_geometria');
