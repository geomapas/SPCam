-- PRUEBA EN SECO del guardado de registros (API 0.4.0). NO deja nada en la base de datos: acaba en ROLLBACK.
-- Qué hace: ejecuta DOS VECES el mismo lote SQL que usará la API (PUT /api/registros/{id}) con un registro de
-- prueba de LANGOSTA_2026 v2 y comprueba que (1) se crean registro, respuestas y fotos; (2) el segundo envío
-- actualiza en vez de duplicar y marca como eliminado lo que ya no viene (no lo borra).
-- No es un script de esquema: NO se registra en esquema_version y NO se ejecuta nunca más de una vez por cambio.
-- Cómo: Query editor de spcam-dev → pegar TODO → Run. Resultado esperado: una tabla final con la columna «resultado» en OK en todas las filas.
-- Generado a partir de LOTE_GUARDAR_REGISTRO (api/src/domain/registros.ts): si ese lote cambia, hay que regenerarlo.

SET NOCOUNT ON;
DECLARE @resultado TABLE (orden int IDENTITY(1,1), comprobacion nvarchar(80), valor nvarchar(100), esperado nvarchar(100));
DECLARE @modificado TABLE (modificado_en datetime2(3));
DECLARE @lote nvarchar(max) = N'
SET XACT_ABORT ON;
DECLARE @idr uniqueidentifier = CAST(@id AS uniqueidentifier);
DECLARE @idf nvarchar(50), @ver int, @punto nvarchar(100), @fecha datetime2(3), @lat float, @lon float, @alt float, @prec float, @est nvarchar(10);
SELECT @idf = idf, @ver = ver, @punto = punto, @fecha = fecha, @lat = lat, @lon = lon, @alt = alt, @prec = prec, @est = est
  FROM OPENJSON(@reg) WITH (idf nvarchar(50) ''$.id_formulario'', ver int ''$.version'', punto nvarchar(100) ''$.nombre_punto'',
       fecha datetime2(3) ''$.fecha_hora'', lat float ''$.lat'', lon float ''$.lon'', alt float ''$.altitud_m'', prec float ''$.precision_m'', est nvarchar(10) ''$.estado'');

BEGIN TRANSACTION;

DECLARE @tecnico nvarchar(320), @estadoPrevio nvarchar(10), @idfPrevio nvarchar(50), @verPrevia int, @borrado datetime2(3);
SELECT @tecnico = tecnico_email, @estadoPrevio = estado, @idfPrevio = id_formulario, @verPrevia = version, @borrado = eliminado_en
  FROM dbo.SPCMTREGIS WITH (UPDLOCK, HOLDLOCK) WHERE id_registro = @idr;

IF @tecnico IS NOT NULL
BEGIN
  IF @borrado IS NOT NULL THROW 50404, N''no_encontrada'', 1;
  IF @gestor = 0 AND (@tecnico <> @email OR @estadoPrevio = N''VALIDADO'') THROW 50403, N''prohibido'', 1;
  IF @idfPrevio <> @idf OR @verPrevia <> @ver THROW 50400, N''formulario_distinto'', 1;
  UPDATE dbo.SPCMTREGIS
     SET nombre_punto = @punto, fecha_hora = @fecha, lat = @lat, lon = @lon, altitud_m = @alt, precision_m = @prec,
         estado = @est, modificado_en = SYSUTCDATETIME(), enviado_en = SYSUTCDATETIME()
   WHERE id_registro = @idr;
END
ELSE
BEGIN
  INSERT INTO dbo.SPCMTREGIS (id_registro, id_formulario, version, nombre_punto, tecnico_email, fecha_hora, lat, lon, altitud_m, precision_m, estado, enviado_en)
  VALUES (@idr, @idf, @ver, @punto, @email, @fecha, @lat, @lon, @alt, @prec, @est, SYSUTCDATETIME());
END;

-- Respuestas
IF EXISTS (SELECT 1 FROM dbo.SPCMTRESPU r JOIN OPENJSON(@resp) WITH (id uniqueidentifier ''$.id'') j ON r.id_respuesta = j.id WHERE r.id_registro <> @idr)
  THROW 50409, N''respuesta_de_otro_registro'', 1;
UPDATE dbo.SPCMTRESPU SET eliminado_en = SYSUTCDATETIME()
 WHERE id_registro = @idr AND eliminado_en IS NULL
   AND id_respuesta NOT IN (SELECT id FROM OPENJSON(@resp) WITH (id uniqueidentifier ''$.id''));
MERGE dbo.SPCMTRESPU AS t
USING (SELECT id, pregunta, fila, vopcion, vnumero, vtexto, vfecha
         FROM OPENJSON(@resp) WITH (id uniqueidentifier ''$.id'', pregunta nvarchar(50) ''$.pregunta'', fila int ''$.fila'',
              vopcion nvarchar(50) ''$.valor_opcion'', vnumero decimal(18,4) ''$.valor_numero'',
              vtexto nvarchar(max) ''$.valor_texto'', vfecha datetime2(3) ''$.valor_fecha'')) AS s
   ON t.id_respuesta = s.id
WHEN MATCHED THEN UPDATE SET pregunta = s.pregunta, fila = s.fila, valor_opcion = s.vopcion, valor_numero = s.vnumero,
                             valor_texto = s.vtexto, valor_fecha = s.vfecha, eliminado_en = NULL
WHEN NOT MATCHED THEN INSERT (id_respuesta, id_registro, pregunta, fila, valor_opcion, valor_numero, valor_texto, valor_fecha)
     VALUES (s.id, @idr, s.pregunta, s.fila, s.vopcion, s.vnumero, s.vtexto, s.vfecha);

-- Fotos (el archivo ya está en Storage)
IF EXISTS (SELECT 1 FROM dbo.SPCMTFOTOS r JOIN OPENJSON(@fotos) WITH (id uniqueidentifier ''$.id'') j ON r.id_foto = j.id WHERE r.id_registro <> @idr)
  THROW 50409, N''foto_de_otro_registro'', 1;
UPDATE dbo.SPCMTFOTOS SET eliminado_en = SYSUTCDATETIME()
 WHERE id_registro = @idr AND eliminado_en IS NULL
   AND id_foto NOT IN (SELECT id FROM OPENJSON(@fotos) WITH (id uniqueidentifier ''$.id''));
MERGE dbo.SPCMTFOTOS AS t
USING (SELECT id, pregunta, fila, ruta, fecha_hora, lat, lon, rumbo
         FROM OPENJSON(@fotos) WITH (id uniqueidentifier ''$.id'', pregunta nvarchar(50) ''$.pregunta'', fila int ''$.fila'',
              ruta nvarchar(500) ''$.ruta'', fecha_hora datetime2(3) ''$.fecha_hora'', lat float ''$.lat'', lon float ''$.lon'',
              rumbo float ''$.orientacion_grados'')) AS s
   ON t.id_foto = s.id
WHEN MATCHED THEN UPDATE SET pregunta = s.pregunta, fila = s.fila, ruta_almacenamiento = s.ruta, fecha_hora = s.fecha_hora,
                             lat = s.lat, lon = s.lon, orientacion_grados = s.rumbo, eliminado_en = NULL
WHEN NOT MATCHED THEN INSERT (id_foto, id_registro, pregunta, fila, ruta_almacenamiento, fecha_hora, lat, lon, orientacion_grados)
     VALUES (s.id, @idr, s.pregunta, s.fila, s.ruta, s.fecha_hora, s.lat, s.lon, s.rumbo);

COMMIT TRANSACTION;
SELECT modificado_en FROM dbo.SPCMTREGIS WHERE id_registro = @idr;
';
DECLARE @def nvarchar(300) = N'@id nvarchar(36), @email nvarchar(320), @gestor bit, @reg nvarchar(max), @resp nvarchar(max), @fotos nvarchar(max)';
DECLARE @id nvarchar(36) = N'99999999-9999-4999-8999-999999999999';
-- Usuario de prueba: un usuario real y activo de la tabla (el superusuario si existe).
DECLARE @email nvarchar(320) = (SELECT TOP 1 email FROM dbo.usuarios WHERE activo = 1 AND eliminado_en IS NULL ORDER BY es_superusuario DESC);
DECLARE @reg1 nvarchar(max) = N'{"id_formulario":"LANGOSTA_2026","version":2,"nombre_punto":"PRUEBA-2026-302-2","fecha_hora":"2026-12-08T20:30:05.371","lat":39.45,"lon":-3.05,"altitud_m":640,"precision_m":4.5,"estado":"COMPLETO"}';
DECLARE @resp1 nvarchar(max) = N'[{"id":"aaaaaaaa-0000-4000-8000-000000000001","pregunta":"cuadricula","fila":null,"valor_opcion":null,"valor_numero":null,"valor_texto":"302","valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000002","pregunta":"viento","fila":null,"valor_opcion":"B3","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000003","pregunta":"nubosidad","fila":null,"valor_opcion":null,"valor_numero":4,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000004","pregunta":"presencia_saltamontes","fila":null,"valor_opcion":"SI","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000005","pregunta":"especie","fila":1,"valor_opcion":"DOCIOSTAURUS_MAROCCANUS","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000006","pregunta":"estadio","fila":1,"valor_opcion":"N3","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000007","pregunta":"animales_20m2","fila":1,"valor_opcion":null,"valor_numero":12,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000008","pregunta":"densidad_fila_ind_m2","fila":1,"valor_opcion":null,"valor_numero":0.6,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000009","pregunta":"area_afectada","fila":1,"valor_opcion":null,"valor_numero":null,"valor_texto":"{\"type\":\"Polygon\",\"coordinates\":[[[-3.1,39.4],[-3.1,39.5],[-3,39.5],[-3.1,39.4]]]}","valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000010","pregunta":"especie","fila":2,"valor_opcion":"OTRO","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000011","pregunta":"grupos_otras_especies","fila":null,"valor_opcion":"AVES","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000012","pregunta":"grupos_otras_especies","fila":null,"valor_opcion":"REPTILES","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000013","pregunta":"animales_total","fila":null,"valor_opcion":null,"valor_numero":12,"valor_texto":null,"valor_fecha":null}]';
DECLARE @fot1 nvarchar(max) = N'[{"id":"aaaaaaaa-0000-4000-8000-000000000050","pregunta":"foto_pasto","fila":null,"ruta":"fotos/99999999-9999-4999-8999-999999999999/aaaaaaaa-0000-4000-8000-000000000050.jpg","fecha_hora":null,"lat":39.45,"lon":-3.05,"orientacion_grados":90},{"id":"aaaaaaaa-0000-4000-8000-000000000051","pregunta":"especie_otro_foto","fila":2,"ruta":"fotos/99999999-9999-4999-8999-999999999999/aaaaaaaa-0000-4000-8000-000000000051.jpg","fecha_hora":null,"lat":null,"lon":null,"orientacion_grados":null}]';
DECLARE @reg2 nvarchar(max) = N'{"id_formulario":"LANGOSTA_2026","version":2,"nombre_punto":"PRUEBA-2026-302-2","fecha_hora":"2026-12-08T20:30:05.371","lat":39.45,"lon":-3.05,"altitud_m":640,"precision_m":4.5,"estado":"BORRADOR"}';
DECLARE @resp2 nvarchar(max) = N'[{"id":"aaaaaaaa-0000-4000-8000-000000000001","pregunta":"cuadricula","fila":null,"valor_opcion":null,"valor_numero":null,"valor_texto":"302","valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000004","pregunta":"presencia_saltamontes","fila":null,"valor_opcion":"SI","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000005","pregunta":"especie","fila":1,"valor_opcion":"DOCIOSTAURUS_MAROCCANUS","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000006","pregunta":"estadio","fila":1,"valor_opcion":"N3","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000007","pregunta":"animales_20m2","fila":1,"valor_opcion":null,"valor_numero":15,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000008","pregunta":"densidad_fila_ind_m2","fila":1,"valor_opcion":null,"valor_numero":0.6,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000009","pregunta":"area_afectada","fila":1,"valor_opcion":null,"valor_numero":null,"valor_texto":"{\"type\":\"Polygon\",\"coordinates\":[[[-3.1,39.4],[-3.1,39.5],[-3,39.5],[-3.1,39.4]]]}","valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000010","pregunta":"especie","fila":2,"valor_opcion":"OTRO","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000011","pregunta":"grupos_otras_especies","fila":null,"valor_opcion":"AVES","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000012","pregunta":"grupos_otras_especies","fila":null,"valor_opcion":"REPTILES","valor_numero":null,"valor_texto":null,"valor_fecha":null},{"id":"aaaaaaaa-0000-4000-8000-000000000013","pregunta":"animales_total","fila":null,"valor_opcion":null,"valor_numero":12,"valor_texto":null,"valor_fecha":null}]';
DECLARE @fot2 nvarchar(max) = N'[{"id":"aaaaaaaa-0000-4000-8000-000000000050","pregunta":"foto_pasto","fila":null,"ruta":"fotos/99999999-9999-4999-8999-999999999999/aaaaaaaa-0000-4000-8000-000000000050.jpg","fecha_hora":null,"lat":39.45,"lon":-3.05,"orientacion_grados":90}]';

IF @email IS NULL THROW 50001, N'No hay ningún usuario activo en dbo.usuarios', 1;
IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTVERSI WHERE id_formulario = N'LANGOSTA_2026' AND version = 2) THROW 50002, N'Falta LANGOSTA_2026 v2 (db/012)', 1;

BEGIN TRANSACTION;

-- Envío 1: registro nuevo
INSERT INTO @modificado EXEC sp_executesql @lote, @def, @id = @id, @email = @email, @gestor = 0, @reg = @reg1, @resp = @resp1, @fotos = @fot1;
INSERT INTO @resultado (comprobacion, valor, esperado) VALUES
  (N'1.er envío · registros', CAST((SELECT COUNT(*) FROM dbo.SPCMTREGIS WHERE id_registro = @id) AS nvarchar(20)), N'1'),
  (N'1.er envío · estado', (SELECT estado FROM dbo.SPCMTREGIS WHERE id_registro = @id), N'COMPLETO'),
  (N'1.er envío · respuestas activas', CAST((SELECT COUNT(*) FROM dbo.SPCMTRESPU WHERE id_registro = @id AND eliminado_en IS NULL) AS nvarchar(20)), N'13'),
  (N'1.er envío · fotos activas', CAST((SELECT COUNT(*) FROM dbo.SPCMTFOTOS WHERE id_registro = @id AND eliminado_en IS NULL) AS nvarchar(20)), N'2'),
  (N'1.er envío · geometría guardada', CASE WHEN EXISTS (SELECT 1 FROM dbo.SPCMTRESPU WHERE id_registro = @id AND pregunta = N'area_afectada' AND ISJSON(valor_texto) = 1) THEN N'sí' ELSE N'NO' END, N'sí'),
  (N'1.er envío · hora del servidor devuelta', CASE WHEN EXISTS (SELECT 1 FROM @modificado) THEN N'sí' ELSE N'NO' END, N'sí');

-- Envío 2: el mismo registro editado (sin viento ni nubosidad, animales 12 → 15, una foto menos, ahora BORRADOR)
INSERT INTO @modificado EXEC sp_executesql @lote, @def, @id = @id, @email = @email, @gestor = 0, @reg = @reg2, @resp = @resp2, @fotos = @fot2;
INSERT INTO @resultado (comprobacion, valor, esperado) VALUES
  (N'2.º envío · registros (no duplica)', CAST((SELECT COUNT(*) FROM dbo.SPCMTREGIS WHERE id_registro = @id) AS nvarchar(20)), N'1'),
  (N'2.º envío · estado', (SELECT estado FROM dbo.SPCMTREGIS WHERE id_registro = @id), N'BORRADOR'),
  (N'2.º envío · respuestas activas', CAST((SELECT COUNT(*) FROM dbo.SPCMTRESPU WHERE id_registro = @id AND eliminado_en IS NULL) AS nvarchar(20)), N'11'),
  (N'2.º envío · respuestas marcadas eliminadas', CAST((SELECT COUNT(*) FROM dbo.SPCMTRESPU WHERE id_registro = @id AND eliminado_en IS NOT NULL) AS nvarchar(20)), N'2'),
  (N'2.º envío · animales de la fila 1', (SELECT CAST(CAST(valor_numero AS int) AS nvarchar(20)) FROM dbo.SPCMTRESPU WHERE id_registro = @id AND pregunta = N'animales_20m2' AND fila = 1 AND eliminado_en IS NULL), N'15'),
  (N'2.º envío · fotos activas', CAST((SELECT COUNT(*) FROM dbo.SPCMTFOTOS WHERE id_registro = @id AND eliminado_en IS NULL) AS nvarchar(20)), N'1'),
  (N'2.º envío · fotos marcadas eliminadas', CAST((SELECT COUNT(*) FROM dbo.SPCMTFOTOS WHERE id_registro = @id AND eliminado_en IS NOT NULL) AS nvarchar(20)), N'1');

ROLLBACK TRANSACTION;

INSERT INTO @resultado (comprobacion, valor, esperado) VALUES
  (N'Tras ROLLBACK · registros de prueba que quedan', CAST((SELECT COUNT(*) FROM dbo.SPCMTREGIS WHERE id_registro = @id) AS nvarchar(20)), N'0');

SELECT comprobacion, valor, esperado, CASE WHEN valor = esperado THEN N'OK' ELSE N'FALLA' END AS resultado FROM @resultado ORDER BY orden;
