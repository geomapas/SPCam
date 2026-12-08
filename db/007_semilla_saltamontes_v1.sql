-- 007_semilla_saltamontes_v1.sql
-- Formulario SALTAMONTES_20M2, versión 1 (publicada). Datos de DATOS.md v2 §4.
-- Idempotente: si la versión 1 ya existe, no hace nada. Un cambio = versión 2 en un script nuevo.
-- Sin GO (Query editor del portal).

SET XACT_ABORT ON;
BEGIN TRANSACTION;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'HABITAT')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'HABITAT', N'Tipo de hábitat');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'HABITAT', N'PASTIZAL_DEHESA', N'Pastizal / Dehesa ganadera', 1, 1, 0),
    (N'HABITAT', N'ERIAL_BALDIO', N'Erial / Baldío, zona de cría / canuto', 2, 1, 0),
    (N'HABITAT', N'CEREAL_INVIERNO', N'Cultivo: cereal de invierno', 3, 1, 0),
    (N'HABITAT', N'OLIVAR_VINEDO', N'Cultivo: olivar / viñedo', 4, 1, 0),
    (N'HABITAT', N'LINDE_CUNETA', N'Linde / cuneta / vía pecuaria', 5, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'VEGETACION')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'VEGETACION', N'Estado de la vegetación');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'VEGETACION', N'VERDE_MENOR_5', N'Verde < 5 cm', 1, 1, 0),
    (N'VEGETACION', N'VERDE_5_15', N'Verde 5–15 cm', 2, 1, 0),
    (N'VEGETACION', N'VERDE_MAYOR_15', N'Verde > 15 cm', 3, 1, 0),
    (N'VEGETACION', N'AGOSTADO', N'Agostado', 4, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESTADO_CULTIVO')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESTADO_CULTIVO', N'Estado del cultivo');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESTADO_CULTIVO', N'CRECIMIENTO_VERDE', N'Crecimiento verde', 1, 1, 0),
    (N'ESTADO_CULTIVO', N'ESPIGADO_ENVERO', N'Espigado / envero', 2, 1, 0),
    (N'ESTADO_CULTIVO', N'RASTROJO_COSECHADO', N'Rastrojo / cosechado', 3, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'SALTAMONTES_ESPECIE')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'SALTAMONTES_ESPECIE', N'Especies de saltamontes');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'SALTAMONTES_ESPECIE', N'DOCIOSTAURUS_SP', N'Dociostaurus sp.', 1, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'DOCIOSTAURUS_MAROCCANUS', N'Dociostaurus maroccanus', 2, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'DOCIOSTAURUS_HISPANICUS', N'Dociostaurus hispanicus', 3, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'DOCIOSTAURUS_JAGOI_GENEI', N'Dociostaurus jagoi / genei', 4, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'GOMPHOCERIPPUS_APICALIS', N'Gomphocerippus apicalis', 5, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'CALLIPTAMUS_SP', N'Calliptamus sp.', 6, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'OEDIPODA_SP', N'Oedipoda sp.', 7, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'ANACRIDIUM_AEGYPTUM', N'Anacridium aegyptum', 8, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'LOCUSTA_MIGRATORIA', N'Locusta migratoria', 9, 1, 0),
    (N'SALTAMONTES_ESPECIE', N'OTRO', N'Otro (foto; detalle en observaciones)', 10, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'SALTAMONTES_ESTADIO')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'SALTAMONTES_ESTADIO', N'Estadio del saltamontes');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'SALTAMONTES_ESTADIO', N'N1', N'Ninfa N1', 1, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'N2', N'Ninfa N2', 2, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'N3', N'Ninfa N3', 3, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'N4', N'Ninfa N4', 4, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'N5', N'Ninfa N5', 5, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'ADULTO', N'Adulto', 6, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'COPULA', N'Cópula', 7, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'HEMBRA_GRAVIDA', N'Hembra grávida', 8, 1, 0),
    (N'SALTAMONTES_ESTADIO', N'RODAL_PUESTA', N'Rodal de puesta', 9, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'OTRAS_GRUPO')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'OTRAS_GRUPO', N'Grupos de otras especies');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'OTRAS_GRUPO', N'NINGUNA', N'Ninguna', 1, 1, 1),
    (N'OTRAS_GRUPO', N'ENSIFEROS', N'Ensíferos', 2, 1, 0),
    (N'OTRAS_GRUPO', N'MANTODEOS', N'Mantodeos', 3, 1, 0),
    (N'OTRAS_GRUPO', N'ARACNIDOS', N'Arácnidos', 4, 1, 0),
    (N'OTRAS_GRUPO', N'COLEOPTEROS', N'Coleópteros', 5, 1, 0),
    (N'OTRAS_GRUPO', N'AVES', N'Aves', 6, 1, 0),
    (N'OTRAS_GRUPO', N'REPTILES', N'Reptiles', 7, 1, 0),
    (N'OTRAS_GRUPO', N'ANFIBIOS', N'Anfibios', 8, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_ENSIFEROS')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_ENSIFEROS', N'Especies de ensíferos');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_ENSIFEROS', N'DECTICUS_ALBIFRONS', N'Decticus albifrons', 1, 1, 0),
    (N'ESPECIES_ENSIFEROS', N'TETTIGONIA_VIRIDISSIMA', N'Tettigonia viridissima', 2, 1, 0),
    (N'ESPECIES_ENSIFEROS', N'STEROPLEURUS_SP', N'Steropleurus sp.', 3, 1, 0),
    (N'ESPECIES_ENSIFEROS', N'PYCNOGASTER_SP', N'Pycnogaster sp.', 4, 1, 0),
    (N'ESPECIES_ENSIFEROS', N'PHANEROPTERA_SP', N'Phaneroptera sp.', 5, 1, 0),
    (N'ESPECIES_ENSIFEROS', N'OTRO', N'Otro', 6, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_MANTODEOS')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_MANTODEOS', N'Especies de mantodeos');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_MANTODEOS', N'MANTIS_RELIGIOSA', N'Mantis religiosa', 1, 1, 0),
    (N'ESPECIES_MANTODEOS', N'AMELES_SP', N'Ameles sp.', 2, 1, 0),
    (N'ESPECIES_MANTODEOS', N'APTEROMANTIS_APTERA', N'Apteromantis aptera', 3, 1, 0),
    (N'ESPECIES_MANTODEOS', N'OTRO', N'Otro', 4, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_ARACNIDOS')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_ARACNIDOS', N'Especies de arácnidos');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_ARACNIDOS', N'ACULEPEIRA_ARMIDA', N'Aculepeira armida', 1, 1, 0),
    (N'ESPECIES_ARACNIDOS', N'ARGIOPE_LOBATA', N'Argiope lobata', 2, 1, 0),
    (N'ESPECIES_ARACNIDOS', N'LYCOSA_HISPANICA', N'Lycosa hispanica', 3, 1, 0),
    (N'ESPECIES_ARACNIDOS', N'SYNEMA_GLOBOSUM', N'Synema globosum', 4, 1, 0),
    (N'ESPECIES_ARACNIDOS', N'ESCORPION_BUTHUS', N'Escorpión (Buthus)', 5, 1, 0),
    (N'ESPECIES_ARACNIDOS', N'ARANA_CAMELLO', N'Araña camello', 6, 1, 0),
    (N'ESPECIES_ARACNIDOS', N'OTRO', N'Otro', 7, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_COLEOPTEROS')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_COLEOPTEROS', N'Especies de coleópteros');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_COLEOPTEROS', N'TRICHODES_SP', N'Trichodes sp.', 1, 1, 0),
    (N'ESPECIES_COLEOPTEROS', N'MYLABRIS_SP', N'Mylabris sp.', 2, 1, 0),
    (N'ESPECIES_COLEOPTEROS', N'OTRO', N'Otro', 3, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_AVES')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_AVES', N'Especies de aves');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_AVES', N'ALAUDIDAE', N'Alaudidae (alondras, cogujadas)', 1, 1, 0),
    (N'ESPECIES_AVES', N'CIGUENA', N'Cigüeña', 2, 1, 0),
    (N'ESPECIES_AVES', N'MILANO', N'Milano', 3, 1, 0),
    (N'ESPECIES_AVES', N'CERNICALO', N'Cernícalo', 4, 1, 0),
    (N'ESPECIES_AVES', N'BUSARDO_RATONERO', N'Busardo ratonero', 5, 1, 0),
    (N'ESPECIES_AVES', N'OTRO', N'Otro', 6, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_REPTILES')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_REPTILES', N'Especies de reptiles');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_REPTILES', N'LAGARTIJA_CENICIENTA', N'Lagartija cenicienta', 1, 1, 0),
    (N'ESPECIES_REPTILES', N'LAGARTO_OCELADO', N'Lagarto ocelado', 2, 1, 0),
    (N'ESPECIES_REPTILES', N'CULEBRA_ESCALERA', N'Culebra de escalera', 3, 1, 0),
    (N'ESPECIES_REPTILES', N'CULEBRA_BASTARDA', N'Culebra bastarda', 4, 1, 0),
    (N'ESPECIES_REPTILES', N'VIBORA', N'Víbora', 5, 1, 0),
    (N'ESPECIES_REPTILES', N'OTRO', N'Otro', 6, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'ESPECIES_ANFIBIOS')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'ESPECIES_ANFIBIOS', N'Especies de anfibios');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'ESPECIES_ANFIBIOS', N'SAPO_CORREDOR', N'Sapo corredor', 1, 1, 0),
    (N'ESPECIES_ANFIBIOS', N'GALLIPATO', N'Gallipato', 2, 1, 0),
    (N'ESPECIES_ANFIBIOS', N'SALAMANDRA', N'Salamandra', 3, 1, 0),
    (N'ESPECIES_ANFIBIOS', N'RANA_COMUN', N'Rana común', 4, 1, 0),
    (N'ESPECIES_ANFIBIOS', N'OTRO', N'Otro', 5, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTCATAL WHERE codigo = N'VIENTO')
BEGIN
  INSERT INTO dbo.SPCMTCATAL (codigo, nombre) VALUES (N'VIENTO', N'Viento');
  INSERT INTO dbo.SPCMTOPCIO (catalogo, codigo, etiqueta, orden, activa, excluyente) VALUES
    (N'VIENTO', N'CALMA', N'Calma (< 5 km/h)', 1, 1, 0),
    (N'VIENTO', N'BRISA_DEBIL', N'Brisa débil (5–15 km/h)', 2, 1, 0),
    (N'VIENTO', N'MODERADO', N'Moderado (15–30 km/h)', 3, 1, 0);
END;

IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTVERSI WHERE id_formulario = N'SALTAMONTES_20M2' AND version = 1)
BEGIN
  IF NOT EXISTS (SELECT 1 FROM dbo.SPCMTFORMU WHERE id_formulario = N'SALTAMONTES_20M2')
    INSERT INTO dbo.SPCMTFORMU (id_formulario, nombre, descripcion, activo) VALUES (N'SALTAMONTES_20M2', N'Saltamontes · transecto de 20 m²', N'Prospección de saltamontes en transecto de 20 m²', 1);

  INSERT INTO dbo.SPCMTVERSI (id_formulario, version, estado, publicada_en, definicion_json) VALUES (N'SALTAMONTES_20M2', 1, N'PUBLICADA', SYSUTCDATETIME(),
N'{"id_formulario":"SALTAMONTES_20M2","version":1,"nombre":"Saltamontes · transecto de 20 m²","bloques":[{"codigo":"IDENTIFICACION","titulo":"Identificación","orden":1,"repetible":false,"min_filas":null,"max_filas":null,"condicion":null,"preguntas":[{"codigo":"cuadricula","texto":"Cuadrícula","ayuda":null,"tipo_respuesta":"TEXTO","catalogo":null,"obligatoria":true,"orden":1,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"cuadricula"}]},{"codigo":"HABITAT","titulo":"Tipo de hábitat","orden":2,"repetible":false,"min_filas":null,"max_filas":null,"condicion":null,"preguntas":[{"codigo":"habitat","texto":"Hábitat","ayuda":null,"tipo_respuesta":"OPCION","catalogo":"HABITAT","obligatoria":true,"orden":1,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"habitat"},{"codigo":"estado_vegetacion","texto":"Estado de la vegetación","ayuda":null,"tipo_respuesta":"OPCION","catalogo":"VEGETACION","obligatoria":false,"orden":2,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"habitat","valores":["PASTIZAL_DEHESA"]},"calculo":null,"nombre_columna":"estado_vegetacion"},{"codigo":"estado_cultivo","texto":"Estado del cultivo","ayuda":null,"tipo_respuesta":"OPCION","catalogo":"ESTADO_CULTIVO","obligatoria":false,"orden":3,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"habitat","valores":["CEREAL_INVIERNO","OLIVAR_VINEDO"]},"calculo":null,"nombre_columna":"estado_cultivo"}]},{"codigo":"PRESENCIA","titulo":"Presencia de saltamontes","orden":3,"repetible":false,"min_filas":null,"max_filas":null,"condicion":null,"preguntas":[{"codigo":"presencia_saltamontes","texto":"¿Hay saltamontes?","ayuda":null,"tipo_respuesta":"SI_NO","catalogo":null,"obligatoria":true,"orden":1,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"presencia_saltamontes"},{"codigo":"animales_total","texto":"Animales en total","ayuda":null,"tipo_respuesta":"CALCULADO","catalogo":null,"obligatoria":false,"orden":2,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":"SALT_ANIMALES_TOTAL","nombre_columna":"animales_total"},{"codigo":"superficie_m2","texto":"Superficie del transecto","ayuda":null,"tipo_respuesta":"CALCULADO","catalogo":null,"obligatoria":false,"orden":3,"unidad":"m²","valor_min":null,"valor_max":null,"condicion":null,"calculo":"SALT_SUPERFICIE_M2","nombre_columna":"superficie_m2"},{"codigo":"densidad_ind_m2","texto":"Densidad","ayuda":null,"tipo_respuesta":"CALCULADO","catalogo":null,"obligatoria":false,"orden":4,"unidad":"ind/m²","valor_min":null,"valor_max":null,"condicion":null,"calculo":"SALT_DENSIDAD","nombre_columna":"densidad_ind_m2"}]},{"codigo":"ESPECIES_SALTAMONTES","titulo":"Especies de saltamontes","orden":4,"repetible":true,"min_filas":1,"max_filas":null,"condicion":{"pregunta":"presencia_saltamontes","valores":["SI"]},"preguntas":[{"codigo":"especie","texto":"Especie","ayuda":null,"tipo_respuesta":"OPCION","catalogo":"SALTAMONTES_ESPECIE","obligatoria":true,"orden":1,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"especie"},{"codigo":"estadio","texto":"Estadio","ayuda":null,"tipo_respuesta":"OPCION","catalogo":"SALTAMONTES_ESTADIO","obligatoria":true,"orden":2,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"estadio"},{"codigo":"animales_20m2","texto":"Animales en 20 m²","ayuda":null,"tipo_respuesta":"NUMERO_ENTERO","catalogo":null,"obligatoria":true,"orden":3,"unidad":null,"valor_min":0,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"animales_20m2"}]},{"codigo":"OTRAS_ESPECIES","titulo":"Presencia de otras especies","orden":5,"repetible":false,"min_filas":null,"max_filas":null,"condicion":null,"preguntas":[{"codigo":"grupos_otras_especies","texto":"Grupos presentes","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"OTRAS_GRUPO","obligatoria":false,"orden":1,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"grupos_otras_especies"},{"codigo":"especies_ensiferos","texto":"Especies de ensíferos","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_ENSIFEROS","obligatoria":false,"orden":2,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["ENSIFEROS"]},"calculo":null,"nombre_columna":"especies_ensiferos"},{"codigo":"especies_mantodeos","texto":"Especies de mantodeos","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_MANTODEOS","obligatoria":false,"orden":3,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["MANTODEOS"]},"calculo":null,"nombre_columna":"especies_mantodeos"},{"codigo":"especies_aracnidos","texto":"Especies de arácnidos","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_ARACNIDOS","obligatoria":false,"orden":4,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["ARACNIDOS"]},"calculo":null,"nombre_columna":"especies_aracnidos"},{"codigo":"especies_coleopteros","texto":"Especies de coleópteros","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_COLEOPTEROS","obligatoria":false,"orden":5,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["COLEOPTEROS"]},"calculo":null,"nombre_columna":"especies_coleopteros"},{"codigo":"especies_aves","texto":"Especies de aves","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_AVES","obligatoria":false,"orden":6,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["AVES"]},"calculo":null,"nombre_columna":"especies_aves"},{"codigo":"especies_reptiles","texto":"Especies de reptiles","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_REPTILES","obligatoria":false,"orden":7,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["REPTILES"]},"calculo":null,"nombre_columna":"especies_reptiles"},{"codigo":"especies_anfibios","texto":"Especies de anfibios","ayuda":null,"tipo_respuesta":"OPCION_MULTIPLE","catalogo":"ESPECIES_ANFIBIOS","obligatoria":false,"orden":8,"unidad":null,"valor_min":null,"valor_max":null,"condicion":{"pregunta":"grupos_otras_especies","valores":["ANFIBIOS"]},"calculo":null,"nombre_columna":"especies_anfibios"}]},{"codigo":"CAMARA_METEO","titulo":"Cámara y meteo","orden":6,"repetible":false,"min_filas":null,"max_filas":null,"condicion":null,"preguntas":[{"codigo":"fotos","texto":"Fotos","ayuda":null,"tipo_respuesta":"FOTO","catalogo":null,"obligatoria":false,"orden":1,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"fotos"},{"codigo":"temperatura_c","texto":"Temperatura","ayuda":null,"tipo_respuesta":"NUMERO_DECIMAL","catalogo":null,"obligatoria":false,"orden":2,"unidad":"°C","valor_min":-10,"valor_max":55,"condicion":null,"calculo":null,"nombre_columna":"temperatura_c"},{"codigo":"viento","texto":"Viento","ayuda":null,"tipo_respuesta":"OPCION","catalogo":"VIENTO","obligatoria":false,"orden":3,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"viento"},{"codigo":"observaciones","texto":"Observaciones","ayuda":null,"tipo_respuesta":"TEXTO","catalogo":null,"obligatoria":false,"orden":4,"unidad":null,"valor_min":null,"valor_max":null,"condicion":null,"calculo":null,"nombre_columna":"observaciones"}]}],"catalogos":{"HABITAT":{"nombre":"Tipo de hábitat","opciones":[{"codigo":"PASTIZAL_DEHESA","etiqueta":"Pastizal / Dehesa ganadera","orden":1,"excluyente":false},{"codigo":"ERIAL_BALDIO","etiqueta":"Erial / Baldío, zona de cría / canuto","orden":2,"excluyente":false},{"codigo":"CEREAL_INVIERNO","etiqueta":"Cultivo: cereal de invierno","orden":3,"excluyente":false},{"codigo":"OLIVAR_VINEDO","etiqueta":"Cultivo: olivar / viñedo","orden":4,"excluyente":false},{"codigo":"LINDE_CUNETA","etiqueta":"Linde / cuneta / vía pecuaria","orden":5,"excluyente":false}]},"VEGETACION":{"nombre":"Estado de la vegetación","opciones":[{"codigo":"VERDE_MENOR_5","etiqueta":"Verde < 5 cm","orden":1,"excluyente":false},{"codigo":"VERDE_5_15","etiqueta":"Verde 5–15 cm","orden":2,"excluyente":false},{"codigo":"VERDE_MAYOR_15","etiqueta":"Verde > 15 cm","orden":3,"excluyente":false},{"codigo":"AGOSTADO","etiqueta":"Agostado","orden":4,"excluyente":false}]},"ESTADO_CULTIVO":{"nombre":"Estado del cultivo","opciones":[{"codigo":"CRECIMIENTO_VERDE","etiqueta":"Crecimiento verde","orden":1,"excluyente":false},{"codigo":"ESPIGADO_ENVERO","etiqueta":"Espigado / envero","orden":2,"excluyente":false},{"codigo":"RASTROJO_COSECHADO","etiqueta":"Rastrojo / cosechado","orden":3,"excluyente":false}]},"SALTAMONTES_ESPECIE":{"nombre":"Especies de saltamontes","opciones":[{"codigo":"DOCIOSTAURUS_SP","etiqueta":"Dociostaurus sp.","orden":1,"excluyente":false},{"codigo":"DOCIOSTAURUS_MAROCCANUS","etiqueta":"Dociostaurus maroccanus","orden":2,"excluyente":false},{"codigo":"DOCIOSTAURUS_HISPANICUS","etiqueta":"Dociostaurus hispanicus","orden":3,"excluyente":false},{"codigo":"DOCIOSTAURUS_JAGOI_GENEI","etiqueta":"Dociostaurus jagoi / genei","orden":4,"excluyente":false},{"codigo":"GOMPHOCERIPPUS_APICALIS","etiqueta":"Gomphocerippus apicalis","orden":5,"excluyente":false},{"codigo":"CALLIPTAMUS_SP","etiqueta":"Calliptamus sp.","orden":6,"excluyente":false},{"codigo":"OEDIPODA_SP","etiqueta":"Oedipoda sp.","orden":7,"excluyente":false},{"codigo":"ANACRIDIUM_AEGYPTUM","etiqueta":"Anacridium aegyptum","orden":8,"excluyente":false},{"codigo":"LOCUSTA_MIGRATORIA","etiqueta":"Locusta migratoria","orden":9,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro (foto; detalle en observaciones)","orden":10,"excluyente":false}]},"SALTAMONTES_ESTADIO":{"nombre":"Estadio del saltamontes","opciones":[{"codigo":"N1","etiqueta":"Ninfa N1","orden":1,"excluyente":false},{"codigo":"N2","etiqueta":"Ninfa N2","orden":2,"excluyente":false},{"codigo":"N3","etiqueta":"Ninfa N3","orden":3,"excluyente":false},{"codigo":"N4","etiqueta":"Ninfa N4","orden":4,"excluyente":false},{"codigo":"N5","etiqueta":"Ninfa N5","orden":5,"excluyente":false},{"codigo":"ADULTO","etiqueta":"Adulto","orden":6,"excluyente":false},{"codigo":"COPULA","etiqueta":"Cópula","orden":7,"excluyente":false},{"codigo":"HEMBRA_GRAVIDA","etiqueta":"Hembra grávida","orden":8,"excluyente":false},{"codigo":"RODAL_PUESTA","etiqueta":"Rodal de puesta","orden":9,"excluyente":false}]},"OTRAS_GRUPO":{"nombre":"Grupos de otras especies","opciones":[{"codigo":"NINGUNA","etiqueta":"Ninguna","orden":1,"excluyente":true},{"codigo":"ENSIFEROS","etiqueta":"Ensíferos","orden":2,"excluyente":false},{"codigo":"MANTODEOS","etiqueta":"Mantodeos","orden":3,"excluyente":false},{"codigo":"ARACNIDOS","etiqueta":"Arácnidos","orden":4,"excluyente":false},{"codigo":"COLEOPTEROS","etiqueta":"Coleópteros","orden":5,"excluyente":false},{"codigo":"AVES","etiqueta":"Aves","orden":6,"excluyente":false},{"codigo":"REPTILES","etiqueta":"Reptiles","orden":7,"excluyente":false},{"codigo":"ANFIBIOS","etiqueta":"Anfibios","orden":8,"excluyente":false}]},"ESPECIES_ENSIFEROS":{"nombre":"Especies de ensíferos","opciones":[{"codigo":"DECTICUS_ALBIFRONS","etiqueta":"Decticus albifrons","orden":1,"excluyente":false},{"codigo":"TETTIGONIA_VIRIDISSIMA","etiqueta":"Tettigonia viridissima","orden":2,"excluyente":false},{"codigo":"STEROPLEURUS_SP","etiqueta":"Steropleurus sp.","orden":3,"excluyente":false},{"codigo":"PYCNOGASTER_SP","etiqueta":"Pycnogaster sp.","orden":4,"excluyente":false},{"codigo":"PHANEROPTERA_SP","etiqueta":"Phaneroptera sp.","orden":5,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":6,"excluyente":false}]},"ESPECIES_MANTODEOS":{"nombre":"Especies de mantodeos","opciones":[{"codigo":"MANTIS_RELIGIOSA","etiqueta":"Mantis religiosa","orden":1,"excluyente":false},{"codigo":"AMELES_SP","etiqueta":"Ameles sp.","orden":2,"excluyente":false},{"codigo":"APTEROMANTIS_APTERA","etiqueta":"Apteromantis aptera","orden":3,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":4,"excluyente":false}]},"ESPECIES_ARACNIDOS":{"nombre":"Especies de arácnidos","opciones":[{"codigo":"ACULEPEIRA_ARMIDA","etiqueta":"Aculepeira armida","orden":1,"excluyente":false},{"codigo":"ARGIOPE_LOBATA","etiqueta":"Argiope lobata","orden":2,"excluyente":false},{"codigo":"LYCOSA_HISPANICA","etiqueta":"Lycosa hispanica","orden":3,"excluyente":false},{"codigo":"SYNEMA_GLOBOSUM","etiqueta":"Synema globosum","orden":4,"excluyente":false},{"codigo":"ESCORPION_BUTHUS","etiqueta":"Escorpión (Buthus)","orden":5,"excluyente":false},{"codigo":"ARANA_CAMELLO","etiqueta":"Araña camello","orden":6,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":7,"excluyente":false}]},"ESPECIES_COLEOPTEROS":{"nombre":"Especies de coleópteros","opciones":[{"codigo":"TRICHODES_SP","etiqueta":"Trichodes sp.","orden":1,"excluyente":false},{"codigo":"MYLABRIS_SP","etiqueta":"Mylabris sp.","orden":2,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":3,"excluyente":false}]},"ESPECIES_AVES":{"nombre":"Especies de aves","opciones":[{"codigo":"ALAUDIDAE","etiqueta":"Alaudidae (alondras, cogujadas)","orden":1,"excluyente":false},{"codigo":"CIGUENA","etiqueta":"Cigüeña","orden":2,"excluyente":false},{"codigo":"MILANO","etiqueta":"Milano","orden":3,"excluyente":false},{"codigo":"CERNICALO","etiqueta":"Cernícalo","orden":4,"excluyente":false},{"codigo":"BUSARDO_RATONERO","etiqueta":"Busardo ratonero","orden":5,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":6,"excluyente":false}]},"ESPECIES_REPTILES":{"nombre":"Especies de reptiles","opciones":[{"codigo":"LAGARTIJA_CENICIENTA","etiqueta":"Lagartija cenicienta","orden":1,"excluyente":false},{"codigo":"LAGARTO_OCELADO","etiqueta":"Lagarto ocelado","orden":2,"excluyente":false},{"codigo":"CULEBRA_ESCALERA","etiqueta":"Culebra de escalera","orden":3,"excluyente":false},{"codigo":"CULEBRA_BASTARDA","etiqueta":"Culebra bastarda","orden":4,"excluyente":false},{"codigo":"VIBORA","etiqueta":"Víbora","orden":5,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":6,"excluyente":false}]},"ESPECIES_ANFIBIOS":{"nombre":"Especies de anfibios","opciones":[{"codigo":"SAPO_CORREDOR","etiqueta":"Sapo corredor","orden":1,"excluyente":false},{"codigo":"GALLIPATO","etiqueta":"Gallipato","orden":2,"excluyente":false},{"codigo":"SALAMANDRA","etiqueta":"Salamandra","orden":3,"excluyente":false},{"codigo":"RANA_COMUN","etiqueta":"Rana común","orden":4,"excluyente":false},{"codigo":"OTRO","etiqueta":"Otro","orden":5,"excluyente":false}]},"VIENTO":{"nombre":"Viento","opciones":[{"codigo":"CALMA","etiqueta":"Calma (< 5 km/h)","orden":1,"excluyente":false},{"codigo":"BRISA_DEBIL","etiqueta":"Brisa débil (5–15 km/h)","orden":2,"excluyente":false},{"codigo":"MODERADO","etiqueta":"Moderado (15–30 km/h)","orden":3,"excluyente":false}]}}}');

  INSERT INTO dbo.SPCMTBLOQU (id_formulario, version, codigo, titulo, orden, repetible, min_filas, max_filas, condicion_pregunta, condicion_valores) VALUES
    (N'SALTAMONTES_20M2', 1, N'IDENTIFICACION', N'Identificación', 1, 0, NULL, NULL, NULL, NULL),
    (N'SALTAMONTES_20M2', 1, N'HABITAT', N'Tipo de hábitat', 2, 0, NULL, NULL, NULL, NULL),
    (N'SALTAMONTES_20M2', 1, N'PRESENCIA', N'Presencia de saltamontes', 3, 0, NULL, NULL, NULL, NULL),
    (N'SALTAMONTES_20M2', 1, N'ESPECIES_SALTAMONTES', N'Especies de saltamontes', 4, 1, 1, NULL, N'presencia_saltamontes', N'SI'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'Presencia de otras especies', 5, 0, NULL, NULL, NULL, NULL),
    (N'SALTAMONTES_20M2', 1, N'CAMARA_METEO', N'Cámara y meteo', 6, 0, NULL, NULL, NULL, NULL);

  INSERT INTO dbo.SPCMTPREGU (id_formulario, version, bloque, codigo, texto, ayuda, tipo_respuesta, catalogo, obligatoria, orden, unidad, valor_min, valor_max, pregunta_padre, valores_padre, calculo, nombre_columna) VALUES
    (N'SALTAMONTES_20M2', 1, N'IDENTIFICACION', N'cuadricula', N'Cuadrícula', NULL, N'TEXTO', NULL, 1, 1, NULL, NULL, NULL, NULL, NULL, NULL, N'cuadricula'),
    (N'SALTAMONTES_20M2', 1, N'HABITAT', N'habitat', N'Hábitat', NULL, N'OPCION', N'HABITAT', 1, 1, NULL, NULL, NULL, NULL, NULL, NULL, N'habitat'),
    (N'SALTAMONTES_20M2', 1, N'HABITAT', N'estado_vegetacion', N'Estado de la vegetación', NULL, N'OPCION', N'VEGETACION', 0, 2, NULL, NULL, NULL, N'habitat', N'PASTIZAL_DEHESA', NULL, N'estado_vegetacion'),
    (N'SALTAMONTES_20M2', 1, N'HABITAT', N'estado_cultivo', N'Estado del cultivo', NULL, N'OPCION', N'ESTADO_CULTIVO', 0, 3, NULL, NULL, NULL, N'habitat', N'CEREAL_INVIERNO,OLIVAR_VINEDO', NULL, N'estado_cultivo'),
    (N'SALTAMONTES_20M2', 1, N'PRESENCIA', N'presencia_saltamontes', N'¿Hay saltamontes?', NULL, N'SI_NO', NULL, 1, 1, NULL, NULL, NULL, NULL, NULL, NULL, N'presencia_saltamontes'),
    (N'SALTAMONTES_20M2', 1, N'PRESENCIA', N'animales_total', N'Animales en total', NULL, N'CALCULADO', NULL, 0, 2, NULL, NULL, NULL, NULL, NULL, N'SALT_ANIMALES_TOTAL', N'animales_total'),
    (N'SALTAMONTES_20M2', 1, N'PRESENCIA', N'superficie_m2', N'Superficie del transecto', NULL, N'CALCULADO', NULL, 0, 3, N'm²', NULL, NULL, NULL, NULL, N'SALT_SUPERFICIE_M2', N'superficie_m2'),
    (N'SALTAMONTES_20M2', 1, N'PRESENCIA', N'densidad_ind_m2', N'Densidad', NULL, N'CALCULADO', NULL, 0, 4, N'ind/m²', NULL, NULL, NULL, NULL, N'SALT_DENSIDAD', N'densidad_ind_m2'),
    (N'SALTAMONTES_20M2', 1, N'ESPECIES_SALTAMONTES', N'especie', N'Especie', NULL, N'OPCION', N'SALTAMONTES_ESPECIE', 1, 1, NULL, NULL, NULL, NULL, NULL, NULL, N'especie'),
    (N'SALTAMONTES_20M2', 1, N'ESPECIES_SALTAMONTES', N'estadio', N'Estadio', NULL, N'OPCION', N'SALTAMONTES_ESTADIO', 1, 2, NULL, NULL, NULL, NULL, NULL, NULL, N'estadio'),
    (N'SALTAMONTES_20M2', 1, N'ESPECIES_SALTAMONTES', N'animales_20m2', N'Animales en 20 m²', NULL, N'NUMERO_ENTERO', NULL, 1, 3, NULL, 0, NULL, NULL, NULL, NULL, N'animales_20m2'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'grupos_otras_especies', N'Grupos presentes', NULL, N'OPCION_MULTIPLE', N'OTRAS_GRUPO', 0, 1, NULL, NULL, NULL, NULL, NULL, NULL, N'grupos_otras_especies'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_ensiferos', N'Especies de ensíferos', NULL, N'OPCION_MULTIPLE', N'ESPECIES_ENSIFEROS', 0, 2, NULL, NULL, NULL, N'grupos_otras_especies', N'ENSIFEROS', NULL, N'especies_ensiferos'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_mantodeos', N'Especies de mantodeos', NULL, N'OPCION_MULTIPLE', N'ESPECIES_MANTODEOS', 0, 3, NULL, NULL, NULL, N'grupos_otras_especies', N'MANTODEOS', NULL, N'especies_mantodeos'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_aracnidos', N'Especies de arácnidos', NULL, N'OPCION_MULTIPLE', N'ESPECIES_ARACNIDOS', 0, 4, NULL, NULL, NULL, N'grupos_otras_especies', N'ARACNIDOS', NULL, N'especies_aracnidos'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_coleopteros', N'Especies de coleópteros', NULL, N'OPCION_MULTIPLE', N'ESPECIES_COLEOPTEROS', 0, 5, NULL, NULL, NULL, N'grupos_otras_especies', N'COLEOPTEROS', NULL, N'especies_coleopteros'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_aves', N'Especies de aves', NULL, N'OPCION_MULTIPLE', N'ESPECIES_AVES', 0, 6, NULL, NULL, NULL, N'grupos_otras_especies', N'AVES', NULL, N'especies_aves'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_reptiles', N'Especies de reptiles', NULL, N'OPCION_MULTIPLE', N'ESPECIES_REPTILES', 0, 7, NULL, NULL, NULL, N'grupos_otras_especies', N'REPTILES', NULL, N'especies_reptiles'),
    (N'SALTAMONTES_20M2', 1, N'OTRAS_ESPECIES', N'especies_anfibios', N'Especies de anfibios', NULL, N'OPCION_MULTIPLE', N'ESPECIES_ANFIBIOS', 0, 8, NULL, NULL, NULL, N'grupos_otras_especies', N'ANFIBIOS', NULL, N'especies_anfibios'),
    (N'SALTAMONTES_20M2', 1, N'CAMARA_METEO', N'fotos', N'Fotos', NULL, N'FOTO', NULL, 0, 1, NULL, NULL, NULL, NULL, NULL, NULL, N'fotos'),
    (N'SALTAMONTES_20M2', 1, N'CAMARA_METEO', N'temperatura_c', N'Temperatura', NULL, N'NUMERO_DECIMAL', NULL, 0, 2, N'°C', -10, 55, NULL, NULL, NULL, N'temperatura_c'),
    (N'SALTAMONTES_20M2', 1, N'CAMARA_METEO', N'viento', N'Viento', NULL, N'OPCION', N'VIENTO', 0, 3, NULL, NULL, NULL, NULL, NULL, NULL, N'viento'),
    (N'SALTAMONTES_20M2', 1, N'CAMARA_METEO', N'observaciones', N'Observaciones', NULL, N'TEXTO', NULL, 0, 4, NULL, NULL, NULL, NULL, NULL, NULL, N'observaciones');
END;

COMMIT TRANSACTION;

-- Comprobaciones:
-- SELECT COUNT(*) FROM dbo.SPCMTBLOQU WHERE id_formulario = N'SALTAMONTES_20M2';  -- 6
-- SELECT COUNT(*) FROM dbo.SPCMTPREGU WHERE id_formulario = N'SALTAMONTES_20M2';  -- 23
-- SELECT COUNT(*) FROM dbo.SPCMTCATAL;  -- 14

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'007_semilla_saltamontes_v1')
    INSERT INTO dbo.esquema_version (script) VALUES (N'007_semilla_saltamontes_v1');
