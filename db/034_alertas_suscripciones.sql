-- 034_alertas_suscripciones.sql
-- Cada gestor puede elegir a qué reglas de alerta está suscrito. Se guardan las EXCLUSIONES (reglas que ese gestor NO quiere):
-- así, por defecto todos reciben todas las reglas, y una regla nueva llega a todos hasta que alguien la desmarque.
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.33.0.
IF OBJECT_ID(N'dbo.alertas_destinatarios_excluidas', N'U') IS NULL
CREATE TABLE dbo.alertas_destinatarios_excluidas (
    email    NVARCHAR(320) NOT NULL,
    id_regla INT NOT NULL CONSTRAINT FK_alertas_excl_regla REFERENCES dbo.alertas_reglas (id_regla),
    CONSTRAINT PK_alertas_destinatarios_excluidas PRIMARY KEY (email, id_regla)
);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'034_alertas_suscripciones')
    INSERT INTO dbo.esquema_version (script) VALUES (N'034_alertas_suscripciones');

-- Comprobación: SELECT * FROM dbo.alertas_destinatarios_excluidas;
