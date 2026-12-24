-- 031_alertas_condiciones.sql
-- Alertas con varias condiciones por regla, unidas por «Y» (todas) u «O» (alguna):
--   · dbo.alertas_condiciones: campo (densidad de la fila | especie), operador (> >= < <= =) y valor (número o código de especie).
--   · alertas_reglas.combinador: 'Y' (todas) | 'O' (alguna). Las condiciones se evalúan sobre CADA FILA de especie de la ficha.
--   · alertas.detalle: texto de lo que disparó la alerta (p. ej. «Locusta migratoria · densidad 32,5 ind/m²»).
--   · Las columnas antiguas de la regla (pregunta, operador, umbral) dejan de usarse: pasan a admitir NULL.
--   · Las reglas existentes sobre la densidad de la fila se convierten en una condición; las demás se desactivan.
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.26.0.

IF COL_LENGTH(N'dbo.alertas_reglas', N'combinador') IS NULL
    ALTER TABLE dbo.alertas_reglas ADD combinador NCHAR(1) NOT NULL CONSTRAINT DF_alertas_reglas_comb DEFAULT N'Y';

-- (EXEC: la columna acaba de crearse en este mismo lote y SQL Server no la vería al compilar)
IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_alertas_reglas_comb')
    EXEC (N'ALTER TABLE dbo.alertas_reglas ADD CONSTRAINT CK_alertas_reglas_comb CHECK (combinador IN (N''Y'', N''O''))');

-- Las columnas antiguas admiten NULL (y el operador antiguo ya no restringe)
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.alertas_reglas') AND name = N'pregunta' AND is_nullable = 0)
    ALTER TABLE dbo.alertas_reglas ALTER COLUMN pregunta NVARCHAR(100) NULL;
IF EXISTS (SELECT 1 FROM sys.check_constraints WHERE name = N'CK_alertas_reglas_op')
    ALTER TABLE dbo.alertas_reglas DROP CONSTRAINT CK_alertas_reglas_op;
IF EXISTS (SELECT 1 FROM sys.columns WHERE object_id = OBJECT_ID(N'dbo.alertas_reglas') AND name = N'operador' AND is_nullable = 0)
    ALTER TABLE dbo.alertas_reglas ALTER COLUMN operador NVARCHAR(2) NULL;

IF OBJECT_ID(N'dbo.alertas_condiciones', N'U') IS NULL
CREATE TABLE dbo.alertas_condiciones (
    id_condicion  INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_alertas_condiciones PRIMARY KEY,
    id_regla      INT NOT NULL CONSTRAINT FK_alertas_condiciones_regla REFERENCES dbo.alertas_reglas (id_regla),
    orden         INT NOT NULL CONSTRAINT DF_alertas_condiciones_orden DEFAULT 1,
    campo         NVARCHAR(20) NOT NULL CONSTRAINT CK_alertas_condiciones_campo CHECK (campo IN (N'densidad', N'especie')),
    operador      NVARCHAR(2)  NOT NULL CONSTRAINT CK_alertas_condiciones_op CHECK (operador IN (N'>', N'>=', N'<', N'<=', N'=')),
    valor_numero  DECIMAL(18,4) NULL,
    valor_texto   NVARCHAR(100) NULL
);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_alertas_condiciones_regla' AND object_id = OBJECT_ID(N'dbo.alertas_condiciones'))
    CREATE INDEX IX_alertas_condiciones_regla ON dbo.alertas_condiciones (id_regla, orden);

IF COL_LENGTH(N'dbo.alertas', N'detalle') IS NULL
    ALTER TABLE dbo.alertas ADD detalle NVARCHAR(400) NULL;

-- Migración de las reglas que ya había (solo si todavía no tienen condiciones)
INSERT INTO dbo.alertas_condiciones (id_regla, orden, campo, operador, valor_numero)
SELECT r.id_regla, 1, N'densidad', r.operador, r.umbral
  FROM dbo.alertas_reglas r
 WHERE r.eliminada_en IS NULL AND r.pregunta = N'densidad_fila_ind_m2' AND r.operador IN (N'>', N'>=', N'<', N'<=') AND r.umbral IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM dbo.alertas_condiciones c WHERE c.id_regla = r.id_regla);

UPDATE r SET activa = 0
  FROM dbo.alertas_reglas r
 WHERE r.eliminada_en IS NULL AND r.activa = 1 AND NOT EXISTS (SELECT 1 FROM dbo.alertas_condiciones c WHERE c.id_regla = r.id_regla);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'031_alertas_condiciones')
    INSERT INTO dbo.esquema_version (script) VALUES (N'031_alertas_condiciones');

-- Comprobaciones:
-- SELECT r.id_regla, r.nombre, r.combinador, r.activa, c.campo, c.operador, c.valor_numero, c.valor_texto
--   FROM dbo.alertas_reglas r LEFT JOIN dbo.alertas_condiciones c ON c.id_regla = r.id_regla WHERE r.eliminada_en IS NULL;
