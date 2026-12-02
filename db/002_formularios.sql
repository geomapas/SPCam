-- SPCam · 002 · Fichas (formularios) definidas como datos
-- Cada ficha es un JSON versionado (DATOS.md). Una versión publicada no se modifica: se crea otra.

IF OBJECT_ID(N'dbo.formularios') IS NULL
CREATE TABLE dbo.formularios (
    formulario_codigo  NVARCHAR(60)  NOT NULL CONSTRAINT PK_formularios PRIMARY KEY,  -- p. ej. muestreo-saltamontes
    nombre             NVARCHAR(150) NOT NULL,
    creado_en          DATETIME2(0)  NOT NULL CONSTRAINT DF_formularios_creado DEFAULT SYSUTCDATETIME(),
    eliminado_en       DATETIME2(0)  NULL
);

IF OBJECT_ID(N'dbo.formulario_versiones') IS NULL
CREATE TABLE dbo.formulario_versiones (
    formulario_codigo  NVARCHAR(60)  NOT NULL,
    version            INT           NOT NULL,   -- version_ficha en los registros = '<codigo>@<version>'
    definicion         NVARCHAR(MAX) NOT NULL,
    publicada          BIT           NOT NULL CONSTRAINT DF_formulario_versiones_publicada DEFAULT 0,
    creado_por         NVARCHAR(320) NULL,
    creado_en          DATETIME2(0)  NOT NULL CONSTRAINT DF_formulario_versiones_creado DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_formulario_versiones PRIMARY KEY (formulario_codigo, version),
    CONSTRAINT FK_formulario_versiones_formulario FOREIGN KEY (formulario_codigo) REFERENCES dbo.formularios (formulario_codigo),
    CONSTRAINT FK_formulario_versiones_usuario FOREIGN KEY (creado_por) REFERENCES dbo.usuarios (email),
    CONSTRAINT CK_formulario_versiones_json CHECK (ISJSON(definicion) = 1),
    CONSTRAINT CK_formulario_versiones_version CHECK (version >= 1)
);

-- Qué fichas tiene asignadas cada usuario (permiso asignar_formularios)
IF OBJECT_ID(N'dbo.formulario_asignaciones') IS NULL
CREATE TABLE dbo.formulario_asignaciones (
    formulario_codigo  NVARCHAR(60)  NOT NULL,
    email              NVARCHAR(320) NOT NULL,
    asignado_en        DATETIME2(0)  NOT NULL CONSTRAINT DF_formulario_asignaciones_en DEFAULT SYSUTCDATETIME(),
    CONSTRAINT PK_formulario_asignaciones PRIMARY KEY (formulario_codigo, email),
    CONSTRAINT FK_formulario_asignaciones_formulario FOREIGN KEY (formulario_codigo) REFERENCES dbo.formularios (formulario_codigo),
    CONSTRAINT FK_formulario_asignaciones_usuario FOREIGN KEY (email) REFERENCES dbo.usuarios (email)
);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'002_formularios')
    INSERT INTO dbo.esquema_version (script) VALUES (N'002_formularios');
