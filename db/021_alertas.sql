-- 021_alertas.sql
-- Sistema de alertas (API 0.20.0). Cuando un técnico completa una ficha y un valor numérico cumple una regla (p. ej. densidad de
-- Langosta > 20 ind/m²), se crea una alerta para cada gestor elegido en Gestión → Alertas.
--   alertas_reglas          qué se vigila: formulario + pregunta + condición (operador y umbral). Genérico: hoy números; el día que se
--                           quiera avisar por una especie concreta se añade `valor_texto` (ya está la columna) sin tocar el resto.
--   alertas_destinatarios   quién recibe las alertas y por qué canal (correo / push). El envío real llega en una fase posterior.
--   alertas                 una fila por alerta Y destinatario: cada uno puede borrar la suya (descartada_en) sin afectar a los demás
--                           ni a la ficha. Única por (regla, registro, destinatario): guardar la ficha otra vez no duplica.
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.20.0.

IF OBJECT_ID(N'dbo.alertas_reglas', N'U') IS NULL
CREATE TABLE dbo.alertas_reglas (
    id_regla       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_alertas_reglas PRIMARY KEY,
    nombre         NVARCHAR(100) NOT NULL,
    id_formulario  NVARCHAR(50)  NOT NULL,
    pregunta       NVARCHAR(100) NOT NULL,
    operador       NVARCHAR(2)   NOT NULL CONSTRAINT CK_alertas_reglas_op CHECK (operador IN (N'>', N'>=', N'<', N'<=')),
    umbral         DECIMAL(18,4) NULL,
    valor_texto    NVARCHAR(200) NULL,
    activa         BIT NOT NULL CONSTRAINT DF_alertas_reglas_activa DEFAULT 1,
    creada_en      DATETIME2 NOT NULL CONSTRAINT DF_alertas_reglas_creada DEFAULT SYSUTCDATETIME(),
    eliminada_en   DATETIME2 NULL
);

IF OBJECT_ID(N'dbo.alertas_destinatarios', N'U') IS NULL
CREATE TABLE dbo.alertas_destinatarios (
    email      NVARCHAR(320) NOT NULL CONSTRAINT PK_alertas_destinatarios PRIMARY KEY,
    activo     BIT NOT NULL CONSTRAINT DF_alertas_dest_activo DEFAULT 1,
    por_correo BIT NOT NULL CONSTRAINT DF_alertas_dest_correo DEFAULT 1,
    por_push   BIT NOT NULL CONSTRAINT DF_alertas_dest_push DEFAULT 1
);

IF OBJECT_ID(N'dbo.alertas', N'U') IS NULL
CREATE TABLE dbo.alertas (
    id_alerta      UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_alertas PRIMARY KEY CONSTRAINT DF_alertas_id DEFAULT NEWID(),
    id_regla       INT NOT NULL,
    id_registro    UNIQUEIDENTIFIER NOT NULL,
    email          NVARCHAR(320) NOT NULL,
    valor          DECIMAL(18,4) NULL,
    umbral         DECIMAL(18,4) NULL,
    creada_en      DATETIME2 NOT NULL CONSTRAINT DF_alertas_creada DEFAULT SYSUTCDATETIME(),
    descartada_en  DATETIME2 NULL,
    correo_enviado_en DATETIME2 NULL,
    push_enviado_en   DATETIME2 NULL,
    CONSTRAINT UQ_alertas_regla_registro_email UNIQUE (id_regla, id_registro, email)
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_alertas_email' AND object_id = OBJECT_ID(N'dbo.alertas'))
    CREATE INDEX IX_alertas_email ON dbo.alertas (email, descartada_en, creada_en DESC);

-- Regla inicial: densidad de Langosta por encima de 20 ind/m² (se cambia en Gestión → Alertas)
IF NOT EXISTS (SELECT 1 FROM dbo.alertas_reglas)
   AND EXISTS (SELECT 1 FROM dbo.SPCMTFORMU WHERE id_formulario = N'LANGOSTA_2026')
    INSERT INTO dbo.alertas_reglas (nombre, id_formulario, pregunta, operador, umbral)
    VALUES (N'Densidad anormal', N'LANGOSTA_2026', N'densidad_fila_ind_m2', N'>', 20);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'021_alertas')
    INSERT INTO dbo.esquema_version (script) VALUES (N'021_alertas');
