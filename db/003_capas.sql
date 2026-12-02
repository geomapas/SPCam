-- SPCam · 003 · Capas (metadatos). El fichero vive en Storage, contenedor «capas».
--   capas/tematicas/{id_capa}...   capas fijas (solo las sube el gestor)
--   capas/proyecto/{id_capa}.geojson   capas del proyecto (las suben los técnicos)

IF OBJECT_ID(N'dbo.capas') IS NULL
CREATE TABLE dbo.capas (
    id_capa              UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_capas PRIMARY KEY,   -- UUID generado en el dispositivo (o por el gestor)
    tipo_codigo          NVARCHAR(12)     NOT NULL,
    nombre               NVARCHAR(200)    NOT NULL,
    formato_codigo       NVARCHAR(12)     NOT NULL,
    ruta_almacenamiento  NVARCHAR(400)    NOT NULL,   -- ruta dentro del contenedor «capas»
    propietario_email    NVARCHAR(320)    NULL,       -- NULL en las temáticas
    color                NVARCHAR(7)      NULL,       -- #rrggbb (único: borde y relleno)
    opacidad             DECIMAL(3,2)     NULL,
    numero_elementos     INT              NULL,
    tamano_bytes         BIGINT           NULL,
    creado_en            DATETIME2(0)     NOT NULL CONSTRAINT DF_capas_creado DEFAULT SYSUTCDATETIME(),
    actualizado_en       DATETIME2(0)     NOT NULL CONSTRAINT DF_capas_actualizado DEFAULT SYSUTCDATETIME(),
    eliminado_en         DATETIME2(0)     NULL,       -- «quitar» = recuperable
    CONSTRAINT FK_capas_propietario FOREIGN KEY (propietario_email) REFERENCES dbo.usuarios (email),
    CONSTRAINT CK_capas_tipo    CHECK (tipo_codigo IN (N'TEMATICA', N'PROYECTO')),
    CONSTRAINT CK_capas_formato CHECK (formato_codigo IN (N'GEOJSON', N'SHP_ZIP', N'KML', N'GEOTIFF')),
    CONSTRAINT CK_capas_opacidad CHECK (opacidad IS NULL OR (opacidad >= 0 AND opacidad <= 1)),
    CONSTRAINT CK_capas_propietario CHECK (tipo_codigo = N'TEMATICA' OR propietario_email IS NOT NULL)
);

-- Capas del proyecto compartidas con otros usuarios
IF OBJECT_ID(N'dbo.capas_compartidas') IS NULL
CREATE TABLE dbo.capas_compartidas (
    id_capa        UNIQUEIDENTIFIER NOT NULL,
    email          NVARCHAR(320)    NOT NULL,
    compartido_en  DATETIME2(0)     NOT NULL CONSTRAINT DF_capas_compartidas_en DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_capas_compartidas PRIMARY KEY (id_capa, email),
    CONSTRAINT FK_capas_compartidas_capa    FOREIGN KEY (id_capa) REFERENCES dbo.capas (id_capa),
    CONSTRAINT FK_capas_compartidas_usuario FOREIGN KEY (email)   REFERENCES dbo.usuarios (email)
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_capas_propietario' AND object_id = OBJECT_ID(N'dbo.capas'))
    CREATE INDEX IX_capas_propietario ON dbo.capas (propietario_email) WHERE eliminado_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'003_capas')
    INSERT INTO dbo.esquema_version (script) VALUES (N'003_capas');
