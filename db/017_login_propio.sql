-- SPCam · 017 · Login propio (correo + contraseña), sustituye a Microsoft Entra
-- Ejecutar conectado como ADMINISTRADOR del servidor. Es repetible: no pisa nada que ya exista.
--  · dbo.usuarios gana la contraseña (SOLO su huella scrypt, nunca la contraseña) y el bloqueo por intentos fallidos.
--  · dbo.sesiones guarda los «refresh tokens» (solo su huella SHA-256): permiten renovar el acceso sin volver a pedir la
--    contraseña y se pueden revocar (al cambiar la contraseña o desactivar al usuario).

IF COL_LENGTH(N'dbo.usuarios', N'password_hash') IS NULL
    ALTER TABLE dbo.usuarios ADD password_hash NVARCHAR(200) NULL;

IF COL_LENGTH(N'dbo.usuarios', N'intentos_fallidos') IS NULL
    ALTER TABLE dbo.usuarios ADD intentos_fallidos INT NOT NULL CONSTRAINT DF_usuarios_intentos DEFAULT 0;

IF COL_LENGTH(N'dbo.usuarios', N'bloqueado_hasta') IS NULL
    ALTER TABLE dbo.usuarios ADD bloqueado_hasta DATETIME2(0) NULL;

IF OBJECT_ID(N'dbo.sesiones') IS NULL
CREATE TABLE dbo.sesiones (
    id_sesion    UNIQUEIDENTIFIER NOT NULL CONSTRAINT PK_sesiones PRIMARY KEY CONSTRAINT DF_sesiones_id DEFAULT NEWID(),
    email        NVARCHAR(320)    NOT NULL,
    token_hash   CHAR(64)         NOT NULL,
    creada_en    DATETIME2(0)     NOT NULL CONSTRAINT DF_sesiones_creada DEFAULT SYSUTCDATETIME(),
    caduca_en    DATETIME2(0)     NOT NULL,
    revocada_en  DATETIME2(0)     NULL,
    CONSTRAINT FK_sesiones_usuario FOREIGN KEY (email) REFERENCES dbo.usuarios (email)
);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_sesiones_token' AND object_id = OBJECT_ID(N'dbo.sesiones'))
CREATE UNIQUE INDEX UX_sesiones_token ON dbo.sesiones (token_hash);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_sesiones_email' AND object_id = OBJECT_ID(N'dbo.sesiones'))
CREATE INDEX IX_sesiones_email ON dbo.sesiones (email);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'017_login_propio')
    INSERT INTO dbo.esquema_version (script) VALUES (N'017_login_propio');
