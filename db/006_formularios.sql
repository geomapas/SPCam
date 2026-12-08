-- 006_formularios.sql
-- Modelo genérico de formularios (DATOS.md v2, secciones 2, 3 y 8). Sustituye en la práctica a 004_muestreos.sql
-- (no se toca ni se borra: un script aplicado no se edita; ver nota al final).
-- Idempotente y sin GO (Query editor del portal). Nombres de tabla con código DEN002 provisional SPCM.
-- Fechas en UTC. Vacío = NULL. Nada se borra de verdad: eliminado_en.

-- ===== DEFINICIÓN =====
IF OBJECT_ID(N'dbo.SPCMTFORMU', N'U') IS NULL
CREATE TABLE dbo.SPCMTFORMU (            -- formularios
  id_formulario nvarchar(50)  NOT NULL CONSTRAINT PK_SPCMTFORMU PRIMARY KEY,
  nombre        nvarchar(200) NOT NULL,
  descripcion   nvarchar(1000) NULL,
  activo        bit NOT NULL CONSTRAINT DF_SPCMTFORMU_activo DEFAULT 1,
  eliminado_en  datetime2(3) NULL
);

IF OBJECT_ID(N'dbo.SPCMTVERSI', N'U') IS NULL
CREATE TABLE dbo.SPCMTVERSI (            -- formulario_versiones
  id_formulario nvarchar(50) NOT NULL,
  version       int NOT NULL,
  estado        nvarchar(10) NOT NULL CONSTRAINT DF_SPCMTVERSI_estado DEFAULT N'BORRADOR',
  publicada_en  datetime2(3) NULL,
  definicion_json nvarchar(max) NULL,    -- copia congelada que descarga la app
  CONSTRAINT PK_SPCMTVERSI PRIMARY KEY (id_formulario, version),
  CONSTRAINT FK_SPCMTVERSI_FORMU FOREIGN KEY (id_formulario) REFERENCES dbo.SPCMTFORMU (id_formulario),
  CONSTRAINT CK_SPCMTVERSI_estado CHECK (estado IN (N'BORRADOR', N'PUBLICADA', N'RETIRADA')),
  CONSTRAINT CK_SPCMTVERSI_json CHECK (definicion_json IS NULL OR ISJSON(definicion_json) = 1)
);

IF OBJECT_ID(N'dbo.SPCMTBLOQU', N'U') IS NULL
CREATE TABLE dbo.SPCMTBLOQU (            -- bloques
  id_formulario nvarchar(50) NOT NULL,
  version       int NOT NULL,
  codigo        nvarchar(50) NOT NULL,
  titulo        nvarchar(200) NOT NULL,
  orden         int NOT NULL,
  repetible     bit NOT NULL CONSTRAINT DF_SPCMTBLOQU_rep DEFAULT 0,
  min_filas     int NULL,
  max_filas     int NULL,
  condicion_pregunta nvarchar(50) NULL,  -- condición simple de igualdad que lo muestra
  condicion_valores  nvarchar(500) NULL, -- valores separados por coma
  CONSTRAINT PK_SPCMTBLOQU PRIMARY KEY (id_formulario, version, codigo),
  CONSTRAINT FK_SPCMTBLOQU_VERSI FOREIGN KEY (id_formulario, version) REFERENCES dbo.SPCMTVERSI (id_formulario, version)
);

IF OBJECT_ID(N'dbo.SPCMTCATAL', N'U') IS NULL
CREATE TABLE dbo.SPCMTCATAL (            -- catalogos
  codigo nvarchar(50)  NOT NULL CONSTRAINT PK_SPCMTCATAL PRIMARY KEY,
  nombre nvarchar(200) NOT NULL
);

IF OBJECT_ID(N'dbo.SPCMTOPCIO', N'U') IS NULL
CREATE TABLE dbo.SPCMTOPCIO (            -- catalogo_opciones
  catalogo  nvarchar(50)  NOT NULL,
  codigo    nvarchar(50)  NOT NULL,
  etiqueta  nvarchar(300) NOT NULL,
  orden     int NOT NULL,
  activa    bit NOT NULL CONSTRAINT DF_SPCMTOPCIO_activa DEFAULT 1,
  excluyente bit NOT NULL CONSTRAINT DF_SPCMTOPCIO_excl DEFAULT 0,  -- p. ej. NINGUNA: anula el resto en una selección múltiple
  CONSTRAINT PK_SPCMTOPCIO PRIMARY KEY (catalogo, codigo),
  CONSTRAINT FK_SPCMTOPCIO_CATAL FOREIGN KEY (catalogo) REFERENCES dbo.SPCMTCATAL (codigo)
);

IF OBJECT_ID(N'dbo.SPCMTPREGU', N'U') IS NULL
CREATE TABLE dbo.SPCMTPREGU (            -- preguntas
  id_formulario nvarchar(50) NOT NULL,
  version       int NOT NULL,
  bloque        nvarchar(50) NOT NULL,
  codigo        nvarchar(50) NOT NULL,
  texto         nvarchar(500) NOT NULL,
  ayuda         nvarchar(1000) NULL,
  tipo_respuesta nvarchar(20) NOT NULL,
  catalogo      nvarchar(50) NULL,
  obligatoria   bit NOT NULL CONSTRAINT DF_SPCMTPREGU_obl DEFAULT 0,
  orden         int NOT NULL,
  unidad        nvarchar(20) NULL,
  valor_min     decimal(18,4) NULL,
  valor_max     decimal(18,4) NULL,
  pregunta_padre nvarchar(50) NULL,
  valores_padre  nvarchar(500) NULL,     -- valores separados por coma ("contiene" si la padre es múltiple)
  calculo       nvarchar(50) NULL,       -- nombre del cálculo predefinido en el código de la app
  nombre_columna nvarchar(60) NULL,      -- columna al exportar
  CONSTRAINT PK_SPCMTPREGU PRIMARY KEY (id_formulario, version, codigo),
  CONSTRAINT FK_SPCMTPREGU_BLOQU FOREIGN KEY (id_formulario, version, bloque) REFERENCES dbo.SPCMTBLOQU (id_formulario, version, codigo),
  CONSTRAINT FK_SPCMTPREGU_CATAL FOREIGN KEY (catalogo) REFERENCES dbo.SPCMTCATAL (codigo),
  CONSTRAINT FK_SPCMTPREGU_PADRE FOREIGN KEY (id_formulario, version, pregunta_padre) REFERENCES dbo.SPCMTPREGU (id_formulario, version, codigo),
  CONSTRAINT CK_SPCMTPREGU_tipo CHECK (tipo_respuesta IN (N'OPCION', N'OPCION_MULTIPLE', N'NUMERO_ENTERO', N'NUMERO_DECIMAL', N'TEXTO', N'FECHA_HORA', N'SI_NO', N'FOTO', N'CALCULADO'))
);

IF OBJECT_ID(N'dbo.SPCMTFOUSU', N'U') IS NULL
CREATE TABLE dbo.SPCMTFOUSU (            -- formulario_usuarios (permiso asignar_formularios)
  id_formulario nvarchar(50)  NOT NULL,
  email         nvarchar(320) NOT NULL,
  CONSTRAINT PK_SPCMTFOUSU PRIMARY KEY (id_formulario, email),
  CONSTRAINT FK_SPCMTFOUSU_FORMU FOREIGN KEY (id_formulario) REFERENCES dbo.SPCMTFORMU (id_formulario),
  CONSTRAINT FK_SPCMTFOUSU_usuario FOREIGN KEY (email) REFERENCES dbo.usuarios (email)
);

-- ===== DATOS (los rellena la app) =====
IF OBJECT_ID(N'dbo.SPCMTCONTR', N'U') IS NULL
CREATE TABLE dbo.SPCMTCONTR (            -- controles (polígono de control; solo existe al fusionar puntos)
  id_control   uniqueidentifier NOT NULL CONSTRAINT PK_SPCMTCONTR PRIMARY KEY,
  nombre       nvarchar(200) NULL,
  geometria    nvarchar(max) NULL,       -- polígono en GeoJSON (WGS84)
  creado_por   nvarchar(320) NULL,
  creado_en    datetime2(3) NOT NULL CONSTRAINT DF_SPCMTCONTR_creado DEFAULT SYSUTCDATETIME(),
  eliminado_en datetime2(3) NULL,
  CONSTRAINT FK_SPCMTCONTR_usuario FOREIGN KEY (creado_por) REFERENCES dbo.usuarios (email),
  CONSTRAINT CK_SPCMTCONTR_json CHECK (geometria IS NULL OR ISJSON(geometria) = 1)
);

IF OBJECT_ID(N'dbo.SPCMTREGIS', N'U') IS NULL
CREATE TABLE dbo.SPCMTREGIS (            -- registros (un muestreo)
  id_registro   uniqueidentifier NOT NULL CONSTRAINT PK_SPCMTREGIS PRIMARY KEY,   -- UUID creado en el dispositivo
  id_formulario nvarchar(50) NOT NULL,
  version       int NOT NULL,
  nombre_punto  nvarchar(100) NULL,
  id_control    uniqueidentifier NULL,   -- vacío si el punto es su propio control
  tecnico_email nvarchar(320) NOT NULL,
  fecha_hora    datetime2(3) NOT NULL,
  lat           float NULL,
  lon           float NULL,
  altitud_m     float NULL,
  precision_m   float NULL,
  estado        nvarchar(10) NOT NULL CONSTRAINT DF_SPCMTREGIS_estado DEFAULT N'BORRADOR',
  creado_en     datetime2(3) NOT NULL CONSTRAINT DF_SPCMTREGIS_creado DEFAULT SYSUTCDATETIME(),
  modificado_en datetime2(3) NOT NULL CONSTRAINT DF_SPCMTREGIS_modif DEFAULT SYSUTCDATETIME(),  -- hora del servidor
  enviado_en    datetime2(3) NULL,
  eliminado_en  datetime2(3) NULL,
  CONSTRAINT FK_SPCMTREGIS_VERSI FOREIGN KEY (id_formulario, version) REFERENCES dbo.SPCMTVERSI (id_formulario, version),
  CONSTRAINT FK_SPCMTREGIS_usuario FOREIGN KEY (tecnico_email) REFERENCES dbo.usuarios (email),
  CONSTRAINT FK_SPCMTREGIS_CONTR FOREIGN KEY (id_control) REFERENCES dbo.SPCMTCONTR (id_control),
  CONSTRAINT CK_SPCMTREGIS_estado CHECK (estado IN (N'BORRADOR', N'COMPLETO', N'VALIDADO')),
  CONSTRAINT CK_SPCMTREGIS_coord CHECK ((lat IS NULL OR lat BETWEEN -90 AND 90) AND (lon IS NULL OR lon BETWEEN -180 AND 180))
);

IF OBJECT_ID(N'dbo.SPCMTRESPU', N'U') IS NULL
CREATE TABLE dbo.SPCMTRESPU (            -- respuestas (una columna de valor por respuesta, según el tipo)
  id_respuesta uniqueidentifier NOT NULL CONSTRAINT PK_SPCMTRESPU PRIMARY KEY,   -- UUID creado en el dispositivo
  id_registro  uniqueidentifier NOT NULL,
  pregunta     nvarchar(50) NOT NULL,    -- código de la pregunta
  fila         int NULL,                 -- solo en bloques repetibles (1, 2, 3…)
  valor_opcion nvarchar(50) NULL,        -- OPCION / OPCION_MULTIPLE (una fila por opción) / SI_NO ('SI' | 'NO')
  valor_numero decimal(18,4) NULL,       -- NUMERO_ENTERO / NUMERO_DECIMAL / CALCULADO
  valor_texto  nvarchar(max) NULL,
  valor_fecha  datetime2(3) NULL,
  eliminado_en datetime2(3) NULL,
  CONSTRAINT FK_SPCMTRESPU_REGIS FOREIGN KEY (id_registro) REFERENCES dbo.SPCMTREGIS (id_registro),
  CONSTRAINT CK_SPCMTRESPU_un_valor CHECK (
    (CASE WHEN valor_opcion IS NULL THEN 0 ELSE 1 END) + (CASE WHEN valor_numero IS NULL THEN 0 ELSE 1 END)
  + (CASE WHEN valor_texto  IS NULL THEN 0 ELSE 1 END) + (CASE WHEN valor_fecha  IS NULL THEN 0 ELSE 1 END) <= 1)
);

IF OBJECT_ID(N'dbo.SPCMTFOTOS', N'U') IS NULL
CREATE TABLE dbo.SPCMTFOTOS (            -- fotos (el archivo va a Storage: fotos/{id_registro}/{id_foto}.jpg)
  id_foto      uniqueidentifier NOT NULL CONSTRAINT PK_SPCMTFOTOS PRIMARY KEY,
  id_registro  uniqueidentifier NOT NULL,
  pregunta     nvarchar(50) NULL,
  ruta_almacenamiento nvarchar(500) NULL,
  fecha_hora   datetime2(3) NULL,
  lat          float NULL,
  lon          float NULL,
  orientacion_grados float NULL,
  eliminado_en datetime2(3) NULL,
  CONSTRAINT FK_SPCMTFOTOS_REGIS FOREIGN KEY (id_registro) REFERENCES dbo.SPCMTREGIS (id_registro)
);

-- ===== ÍNDICES =====
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SPCMTREGIS_tecnico' AND object_id = OBJECT_ID(N'dbo.SPCMTREGIS'))
  CREATE INDEX IX_SPCMTREGIS_tecnico ON dbo.SPCMTREGIS (tecnico_email, modificado_en);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SPCMTREGIS_formu' AND object_id = OBJECT_ID(N'dbo.SPCMTREGIS'))
  CREATE INDEX IX_SPCMTREGIS_formu ON dbo.SPCMTREGIS (id_formulario, version, estado);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SPCMTREGIS_control' AND object_id = OBJECT_ID(N'dbo.SPCMTREGIS'))
  CREATE INDEX IX_SPCMTREGIS_control ON dbo.SPCMTREGIS (id_control) WHERE id_control IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SPCMTRESPU_registro' AND object_id = OBJECT_ID(N'dbo.SPCMTRESPU'))
  CREATE INDEX IX_SPCMTRESPU_registro ON dbo.SPCMTRESPU (id_registro, pregunta, fila);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_SPCMTFOTOS_registro' AND object_id = OBJECT_ID(N'dbo.SPCMTFOTOS'))
  CREATE INDEX IX_SPCMTFOTOS_registro ON dbo.SPCMTFOTOS (id_registro);

-- ===== REGISTRO EN esquema_version =====
IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'006_modelo_formularios')
    INSERT INTO dbo.esquema_version (script) VALUES (N'006_modelo_formularios');

-- NOTAS:
-- * dbo.formularios, dbo.formulario_versiones y dbo.formulario_asignaciones (002) y las tablas de 004_muestreos.sql
--   quedan sin usar: este modelo (DATOS.md v2) las sustituye. Se retirarán con un script nuevo cuando el código
--   deje de leerlas; no se editan 002 ni 004.
