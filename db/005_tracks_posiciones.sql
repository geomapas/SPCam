-- SPCam · 005 · Tracks (metadatos)

-- Tracks: el GPX vive en Storage (tracks/{id_track}.gpx, sin datos personales en la ruta); aquí, sus metadatos
IF OBJECT_ID(N'dbo.tracks') IS NULL
CREATE TABLE dbo.tracks (
    id_track             UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_tracks PRIMARY KEY,   -- UUID del dispositivo
    tecnico_email        NVARCHAR(320)    NOT NULL,
    nombre               NVARCHAR(200)    NULL,
    ruta_almacenamiento  NVARCHAR(400)    NOT NULL,
    inicio               DATETIME2(0)     NULL,
    fin                  DATETIME2(0)     NULL,
    distancia_m          DECIMAL(10,1)    NULL,
    numero_puntos        INT              NULL,
    subido_en            DATETIME2(0)     NOT NULL CONSTRAINT DF_tracks_subido DEFAULT SYSUTCDATETIME(),
    eliminado_en         DATETIME2(0)     NULL,
    CONSTRAINT FK_tracks_tecnico FOREIGN KEY (tecnico_email) REFERENCES dbo.usuarios (email)
);

-- La última posición de cada técnico NO va en SQL: va en Azure Table Storage (tabla «posiciones» de
-- la cuenta de almacenamiento), para no mantener despierta la base de datos con un envío cada 5 min.

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_tracks_tecnico' AND object_id = OBJECT_ID(N'dbo.tracks'))
    CREATE INDEX IX_tracks_tecnico ON dbo.tracks (tecnico_email, inicio) WHERE eliminado_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'005_tracks_posiciones')
    INSERT INTO dbo.esquema_version (script) VALUES (N'005_tracks_posiciones');
