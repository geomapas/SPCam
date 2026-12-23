-- 029_rodales_tecnico.sql
-- Rodales (polígonos) hechos por los técnicos en campo:
--   · el técnico recibe el permiso «fusionar_controles» (crear, ver y deshacer sus polígonos)
--   · SPCMTCONTR.observaciones: texto libre que escribe quien crea el polígono (el nombre pasa a ser automático)
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.25.0.

IF COL_LENGTH(N'dbo.SPCMTCONTR', N'observaciones') IS NULL
    ALTER TABLE dbo.SPCMTCONTR ADD observaciones NVARCHAR(1000) NULL;

IF EXISTS (SELECT 1 FROM dbo.rol_permisos WHERE rol_codigo = N'tecnico' AND permiso_codigo = N'fusionar_controles')
    UPDATE dbo.rol_permisos SET concedido = 1 WHERE rol_codigo = N'tecnico' AND permiso_codigo = N'fusionar_controles';
ELSE
    INSERT INTO dbo.rol_permisos (rol_codigo, permiso_codigo, concedido) VALUES (N'tecnico', N'fusionar_controles', 1);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'029_rodales_tecnico')
    INSERT INTO dbo.esquema_version (script) VALUES (N'029_rodales_tecnico');

-- Comprobaciones:
-- SELECT rol_codigo, concedido FROM dbo.rol_permisos WHERE permiso_codigo = N'fusionar_controles';  -- tecnico 1, gestor 1
-- SELECT COL_LENGTH(N'dbo.SPCMTCONTR', N'observaciones');  -- no NULL
