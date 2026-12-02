-- SPCam · 004 · Muestreos de saltamontes (20 m²) y tablas hijas
-- Sigue DATOS.md: códigos (no textos), snake_case, NULL = «no aplica», UUID del dispositivo,
-- borrado lógico (eliminado_en). Los nombres de columna son los de las tablas que recibe el cliente.
--
-- IMPORTANTE:
--  · Las columnas marcadas «provisional» están inferidas de DATOS.md; se confirman con la ficha JSON
--    (paso 5). Cualquier cambio posterior va en un script nuevo (005 en adelante, no se edita este).
--  · Un BORRADOR puede estar incompleto: solo el estado COMPLETO exige los campos mínimos de abajo.
--    El resto de reglas de validación viven en la app / API, no aquí.
--  · Aún sin decidir (DATOS.md, «Por decidir»): unicidad de nombre_punto con varios técnicos sin
--    conexión y vínculo con el recinto SIGPAC. Por eso nombre_punto NO es único y no hay columna SIGPAC.

IF OBJECT_ID(N'dbo.muestreos') IS NULL
CREATE TABLE dbo.muestreos (
    id_muestreo               UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_muestreos PRIMARY KEY,
    version_ficha             NVARCHAR(100)    NOT NULL,                 -- p. ej. muestreo-saltamontes@1
    nombre_punto              NVARCHAR(60)     NULL,                     -- año-cuadrícula-secuencial (provisional)
    tecnico_email             NVARCHAR(320)    NOT NULL,
    estado_codigo             NVARCHAR(10)     NOT NULL,                 -- BORRADOR | COMPLETO
    fecha_hora                DATETIME2(0)     NULL,                     -- momento del muestreo, en UTC
    latitud                   DECIMAL(9,6)     NULL,
    longitud                  DECIMAL(9,6)     NULL,
    precision_m               DECIMAL(6,1)     NULL,
    temperatura_c             DECIMAL(4,1)     NULL,
    tipo_cobertura_codigo     NVARCHAR(30)     NULL,                     -- PASTIZAL | CEREAL | OLIVAR_VINEDO | … (provisional)
    estado_vegetacion_codigo  NVARCHAR(30)     NULL,                     -- solo PASTIZAL (provisional)
    estado_cultivo_codigo     NVARCHAR(30)     NULL,                     -- solo CEREAL / OLIVAR_VINEDO (provisional)
    presencia_saltamontes     NCHAR(2)         NULL,                     -- SI | NO
    total_animales_20m2       INT              NOT NULL CONSTRAINT DF_muestreos_total DEFAULT 0,
    densidad_total_ind_m2     DECIMAL(8,3)     NULL,                     -- se guarda y se vuelve a comprobar al exportar
    observaciones             NVARCHAR(1000)   NULL,
    recibido_en               DATETIME2(0)     NOT NULL CONSTRAINT DF_muestreos_recibido DEFAULT SYSUTCDATETIME(),
    actualizado_en            DATETIME2(0)     NOT NULL CONSTRAINT DF_muestreos_actualizado DEFAULT SYSUTCDATETIME(),  -- hora del servidor: gana el último cambio
    eliminado_en              DATETIME2(0)     NULL,
    CONSTRAINT FK_muestreos_tecnico FOREIGN KEY (tecnico_email) REFERENCES dbo.usuarios (email),
    CONSTRAINT CK_muestreos_estado CHECK (estado_codigo IN (N'BORRADOR', N'COMPLETO')),
    CONSTRAINT CK_muestreos_latitud CHECK (latitud IS NULL OR (latitud >= -90 AND latitud <= 90)),
    CONSTRAINT CK_muestreos_longitud CHECK (longitud IS NULL OR (longitud >= -180 AND longitud <= 180)),
    CONSTRAINT CK_muestreos_temperatura CHECK (temperatura_c IS NULL OR (temperatura_c >= -10 AND temperatura_c <= 55)),
    CONSTRAINT CK_muestreos_presencia CHECK (presencia_saltamontes IS NULL OR presencia_saltamontes IN (N'SI', N'NO')),
    CONSTRAINT CK_muestreos_total CHECK (total_animales_20m2 >= 0),
    CONSTRAINT CK_muestreos_sin_presencia CHECK (presencia_saltamontes IS NULL OR presencia_saltamontes <> N'NO' OR total_animales_20m2 = 0),
    CONSTRAINT CK_muestreos_vegetacion CHECK (estado_vegetacion_codigo IS NULL OR tipo_cobertura_codigo = N'PASTIZAL'),
    CONSTRAINT CK_muestreos_cultivo CHECK (estado_cultivo_codigo IS NULL OR tipo_cobertura_codigo IN (N'CEREAL', N'OLIVAR_VINEDO')),
    CONSTRAINT CK_muestreos_completo CHECK (
        estado_codigo = N'BORRADOR'
        OR (fecha_hora IS NOT NULL AND latitud IS NOT NULL AND longitud IS NOT NULL
            AND tipo_cobertura_codigo IS NOT NULL AND presencia_saltamontes IS NOT NULL)
    )
);

-- Una fila por especie y estadio observados
IF OBJECT_ID(N'dbo.saltamontes_especies') IS NULL
CREATE TABLE dbo.saltamontes_especies (
    id_fila                UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_saltamontes_especies PRIMARY KEY,
    id_muestreo            UNIQUEIDENTIFIER NOT NULL,
    especie_codigo         NVARCHAR(60)     NOT NULL,   -- p. ej. DOCIOSTAURUS_MAROCCANUS
    estadio_codigo         NVARCHAR(10)     NOT NULL,   -- p. ej. N3
    animales_20m2          INT              NOT NULL,
    densidad_ind_m2        DECIMAL(8,3)     NULL,
    comportamiento_codigo  NVARCHAR(40)     NULL,       -- obligatorio en la app si densidad >= 15 ind/m²
    eliminado_en           DATETIME2(0)     NULL,
    CONSTRAINT FK_saltamontes_especies_muestreo FOREIGN KEY (id_muestreo) REFERENCES dbo.muestreos (id_muestreo),
    CONSTRAINT CK_saltamontes_especies_animales CHECK (animales_20m2 >= 0)
);

-- Otras especies marcadas (aves, reptiles…)
IF OBJECT_ID(N'dbo.otras_especies') IS NULL
CREATE TABLE dbo.otras_especies (
    id_fila         UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_otras_especies PRIMARY KEY,
    id_muestreo     UNIQUEIDENTIFIER NOT NULL,
    familia_codigo  NVARCHAR(60)     NOT NULL,
    especie_codigo  NVARCHAR(60)     NULL,
    eliminado_en    DATETIME2(0)     NULL,
    CONSTRAINT FK_otras_especies_muestreo FOREIGN KEY (id_muestreo) REFERENCES dbo.muestreos (id_muestreo)
);

-- Fotos: el fichero va a Storage (fotos/{id_muestreo}/{id_foto}.jpg); aquí solo su ruta
IF OBJECT_ID(N'dbo.fotos') IS NULL
CREATE TABLE dbo.fotos (
    id_foto              UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_fotos PRIMARY KEY,
    id_muestreo          UNIQUEIDENTIFIER NOT NULL,
    ruta_almacenamiento  NVARCHAR(400)    NOT NULL,
    fecha_hora           DATETIME2(0)     NULL,
    subida_en            DATETIME2(0)     NOT NULL CONSTRAINT DF_fotos_subida DEFAULT SYSUTCDATETIME(),
    eliminado_en         DATETIME2(0)     NULL,
    CONSTRAINT FK_fotos_muestreo FOREIGN KEY (id_muestreo) REFERENCES dbo.muestreos (id_muestreo)
);

-- Índices
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_muestreos_tecnico_fecha' AND object_id = OBJECT_ID(N'dbo.muestreos'))
    CREATE INDEX IX_muestreos_tecnico_fecha ON dbo.muestreos (tecnico_email, fecha_hora) WHERE eliminado_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_muestreos_nombre_punto' AND object_id = OBJECT_ID(N'dbo.muestreos'))
    CREATE INDEX IX_muestreos_nombre_punto ON dbo.muestreos (nombre_punto) WHERE nombre_punto IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_saltamontes_especies_especie_estadio' AND object_id = OBJECT_ID(N'dbo.saltamontes_especies'))
    CREATE UNIQUE INDEX UX_saltamontes_especies_especie_estadio
        ON dbo.saltamontes_especies (id_muestreo, especie_codigo, estadio_codigo) WHERE eliminado_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_otras_especies_muestreo' AND object_id = OBJECT_ID(N'dbo.otras_especies'))
    CREATE INDEX IX_otras_especies_muestreo ON dbo.otras_especies (id_muestreo) WHERE eliminado_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_fotos_muestreo' AND object_id = OBJECT_ID(N'dbo.fotos'))
    CREATE INDEX IX_fotos_muestreo ON dbo.fotos (id_muestreo) WHERE eliminado_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'004_muestreos')
    INSERT INTO dbo.esquema_version (script) VALUES (N'004_muestreos');
