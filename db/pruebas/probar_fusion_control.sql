-- PRUEBA EN SECO de la unión de puntos en un control (API 0.15.0). NO deja nada en la base de datos: acaba en ROLLBACK.
-- Qué hace: coge DOS registros reales sin control, ejecuta el mismo lote SQL que usa PUT /api/controles/{id} y comprueba que
-- (1) se crea el control, (2) los dos registros quedan con su id_control, (3) repetir el envío no duplica nada.
-- Si hay menos de 2 registros libres, se para con un aviso. No es un script de esquema: NO se registra en esquema_version.
-- Si cambia LOTE_GUARDAR_CONTROL en api/src/domain/controles.ts, regenerar este texto.
SET NOCOUNT ON;
DECLARE @email nvarchar(320) = (SELECT TOP 1 email FROM dbo.usuarios WHERE es_superusuario = 1 AND activo = 1);
DECLARE @ids nvarchar(max) = (SELECT '[' + STRING_AGG('"' + LOWER(CAST(id_registro AS nvarchar(40))) + '"', ',') + ']'
                                FROM (SELECT TOP 2 id_registro FROM dbo.SPCMTREGIS WHERE eliminado_en IS NULL AND id_control IS NULL) x);
IF @ids IS NULL OR JSON_VALUE(@ids, '$[1]') IS NULL BEGIN PRINT 'Hacen falta al menos 2 registros sin control para probar.'; RETURN; END
DECLARE @id nvarchar(50) = LOWER(CAST(NEWID() AS nvarchar(50)));
DECLARE @geo nvarchar(max) = N'{"type":"Polygon","coordinates":[[[-3.1,39.4],[-3.1,39.6],[-2.9,39.6],[-2.9,39.4],[-3.1,39.4]]]}';
DECLARE @lote nvarchar(max) = N'SET XACT_ABORT ON;
DECLARE @idc uniqueidentifier = CAST(@id AS uniqueidentifier);
DECLARE @m TABLE (id uniqueidentifier PRIMARY KEY);
INSERT INTO @m (id) SELECT CAST([value] AS uniqueidentifier) FROM OPENJSON(@ids);

BEGIN TRANSACTION;

DECLARE @existe bit = 0, @creador nvarchar(320), @borrado datetime2(3);
SELECT @existe = 1, @creador = creado_por, @borrado = eliminado_en
  FROM dbo.SPCMTCONTR WITH (UPDLOCK, HOLDLOCK) WHERE id_control = @idc;

IF @existe = 1
BEGIN
  IF @borrado IS NOT NULL THROW 50404, N''no_encontrada'', 1;
  IF @gestor = 0 AND @creador <> @email THROW 50404, N''no_encontrada'', 1;
END

IF (SELECT COUNT(*) FROM dbo.SPCMTREGIS r JOIN @m m ON m.id = r.id_registro
     WHERE r.eliminado_en IS NULL AND (@gestor = 1 OR r.tecnico_email = @email)) <> (SELECT COUNT(*) FROM @m)
  THROW 50404, N''registro_no_encontrado'', 1;

IF EXISTS (SELECT 1 FROM dbo.SPCMTREGIS r JOIN @m m ON m.id = r.id_registro WHERE r.id_control IS NOT NULL AND r.id_control <> @idc)
  THROW 50409, N''ya_en_control'', 1;

IF @existe = 1
  UPDATE dbo.SPCMTCONTR SET nombre = @nombre, geometria = @geometria WHERE id_control = @idc;
ELSE
  INSERT INTO dbo.SPCMTCONTR (id_control, nombre, geometria, creado_por) VALUES (@idc, @nombre, @geometria, @email);

UPDATE dbo.SPCMTREGIS SET id_control = NULL WHERE id_control = @idc AND id_registro NOT IN (SELECT id FROM @m);
UPDATE dbo.SPCMTREGIS SET id_control = @idc WHERE id_registro IN (SELECT id FROM @m) AND (id_control IS NULL OR id_control <> @idc);

COMMIT TRANSACTION;
';
DECLARE @def nvarchar(max) = N'@id nvarchar(50), @email nvarchar(320), @gestor bit, @nombre nvarchar(200), @geometria nvarchar(max), @ids nvarchar(max)';

BEGIN TRANSACTION;
  EXEC sp_executesql @lote, @def, @id = @id, @email = @email, @gestor = 1, @nombre = N'PRUEBA', @geometria = @geo, @ids = @ids;
  EXEC sp_executesql @lote, @def, @id = @id, @email = @email, @gestor = 1, @nombre = N'PRUEBA', @geometria = @geo, @ids = @ids; -- repetir: idempotente
  SELECT (SELECT COUNT(*) FROM dbo.SPCMTCONTR WHERE id_control = CAST(@id AS uniqueidentifier)) AS controles_creados_esperado_1,
         (SELECT COUNT(*) FROM dbo.SPCMTREGIS WHERE id_control = CAST(@id AS uniqueidentifier)) AS registros_unidos_esperado_2;
ROLLBACK TRANSACTION;
SELECT (SELECT COUNT(*) FROM dbo.SPCMTCONTR WHERE id_control = CAST(@id AS uniqueidentifier)) AS tras_rollback_esperado_0;
