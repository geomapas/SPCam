-- 022_alertas_por_fila.sql
-- La densidad de Langosta que dispara la alerta es la de CADA FILA (especie y estado), no el total del transecto.
-- Cambia la regla inicial «Densidad anormal» (que apuntaba a densidad_ind_m2) para que mire densidad_fila_ind_m2.
-- Idempotente, sin GO. Ejecutar ANTES de desplegar la API 0.22.0.
UPDATE dbo.alertas_reglas
   SET pregunta = N'densidad_fila_ind_m2'
 WHERE id_formulario = N'LANGOSTA_2026' AND pregunta = N'densidad_ind_m2' AND eliminada_en IS NULL;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'022_alertas_por_fila')
    INSERT INTO dbo.esquema_version (script) VALUES (N'022_alertas_por_fila');
