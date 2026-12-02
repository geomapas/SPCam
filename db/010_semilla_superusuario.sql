-- SPCam · 010 · Semilla del primer superusuario
-- EDITA @email antes de ejecutar. No se guarda ningún correo real en el repositorio:
--   · en pruebas: una cuenta de test
--   · en la migración: la cuenta definitiva
-- El superusuario es un gestor con es_superusuario = 1.

DECLARE @email  NVARCHAR(320) = N'CAMBIAR@ejemplo.com';
DECLARE @nombre NVARCHAR(150) = N'Superusuario';

IF @email = N'CAMBIAR@ejemplo.com'
    THROW 50000, 'Edita @email en este script antes de ejecutarlo.', 1;

IF NOT EXISTS (SELECT 1 FROM dbo.usuarios WHERE email = @email)
    INSERT INTO dbo.usuarios (email, nombre, rol_codigo, es_superusuario)
    VALUES (@email, @nombre, N'gestor', 1);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'010_semilla_superusuario')
    INSERT INTO dbo.esquema_version (script) VALUES (N'010_semilla_superusuario');
