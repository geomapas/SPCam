-- 035_numero_foto.sql
-- Número de cada foto dentro de su ficha (1, 2, 3…): el nombre de la foto es «<nombre del punto>_<número>».
-- Las fotos anteriores se quedan sin número (NULL). Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.34.0.
IF COL_LENGTH(N'dbo.SPCMTFOTOS', N'numero') IS NULL
    ALTER TABLE dbo.SPCMTFOTOS ADD numero SMALLINT NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'035_numero_foto')
    INSERT INTO dbo.esquema_version (script) VALUES (N'035_numero_foto');
