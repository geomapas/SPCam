-- 011_retirar_saltamontes.sql
-- La campaña tiene un único formulario, LANGOSTA_2026 (respeta el de Kobo). La ficha SALTAMONTES_20M2 (007)
-- se retira: no se borra nada, queda marcada como RETIRADA y el formulario como inactivo.
-- Idempotente, sin GO. Solo es seguro si aún no hay registros reales de SALTAMONTES_20M2 (hoy no los hay);
-- aunque los hubiera, siguen en la base de datos y se pueden exportar.

UPDATE dbo.SPCMTVERSI SET estado = N'RETIRADA'
 WHERE id_formulario = N'SALTAMONTES_20M2' AND estado <> N'RETIRADA';

UPDATE dbo.SPCMTFORMU SET activo = 0
 WHERE id_formulario = N'SALTAMONTES_20M2' AND activo <> 0;

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'011_retirar_saltamontes')
    INSERT INTO dbo.esquema_version (script) VALUES (N'011_retirar_saltamontes');

-- Comprobación:
-- SELECT v.id_formulario, v.version, v.estado, f.activo FROM dbo.SPCMTVERSI v JOIN dbo.SPCMTFORMU f ON f.id_formulario = v.id_formulario;
-- Debe salir LANGOSTA_2026 v1 PUBLICADA (activo 1) y SALTAMONTES_20M2 v1 RETIRADA (activo 0).
