-- SPCam · 000 · Control de versiones del esquema
-- Cada script se registra aquí al terminar. Todos son idempotentes (se pueden repetir sin romper nada).
-- Regla: un script ya aplicado NO se edita; un cambio nuevo = script nuevo con el número siguiente.

IF OBJECT_ID(N'dbo.esquema_version') IS NULL
CREATE TABLE dbo.esquema_version (
    script       NVARCHAR(100) NOT NULL CONSTRAINT PK_esquema_version PRIMARY KEY,
    aplicado_en  DATETIME2(0)  NOT NULL CONSTRAINT DF_esquema_version_aplicado DEFAULT SYSUTCDATETIME()
);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'000_esquema_version')
    INSERT INTO dbo.esquema_version (script) VALUES (N'000_esquema_version');
