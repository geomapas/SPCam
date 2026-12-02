-- SPCam · 001 · Usuarios, roles y permisos
-- Los usuarios se identifican por CORREO (no por object ID de Entra).
-- Los permisos son los de src/domain/permisos.ts. Hoy todo está en «sí» para todos los perfiles;
-- al final se ajusta la tabla rol_permisos desde la web del gestor. Lo que no esté en ella = DENEGADO.

IF OBJECT_ID(N'dbo.roles') IS NULL
CREATE TABLE dbo.roles (
    rol_codigo  NVARCHAR(30)  NOT NULL CONSTRAINT PK_roles PRIMARY KEY,
    nombre      NVARCHAR(100) NOT NULL
);

IF OBJECT_ID(N'dbo.permisos') IS NULL
CREATE TABLE dbo.permisos (
    permiso_codigo  NVARCHAR(60)  NOT NULL CONSTRAINT PK_permisos PRIMARY KEY,
    descripcion     NVARCHAR(200) NULL
);

IF OBJECT_ID(N'dbo.rol_permisos') IS NULL
CREATE TABLE dbo.rol_permisos (
    rol_codigo      NVARCHAR(30) NOT NULL,
    permiso_codigo  NVARCHAR(60) NOT NULL,
    concedido       BIT          NOT NULL CONSTRAINT DF_rol_permisos_concedido DEFAULT 1,
    CONSTRAINT PK_rol_permisos PRIMARY KEY (rol_codigo, permiso_codigo),
    CONSTRAINT FK_rol_permisos_rol     FOREIGN KEY (rol_codigo)     REFERENCES dbo.roles (rol_codigo),
    CONSTRAINT FK_rol_permisos_permiso FOREIGN KEY (permiso_codigo) REFERENCES dbo.permisos (permiso_codigo)
);

IF OBJECT_ID(N'dbo.usuarios') IS NULL
CREATE TABLE dbo.usuarios (
    email            NVARCHAR(320) NOT NULL CONSTRAINT PK_usuarios PRIMARY KEY,
    nombre           NVARCHAR(150) NOT NULL,
    rol_codigo       NVARCHAR(30)  NOT NULL,
    es_superusuario  BIT           NOT NULL CONSTRAINT DF_usuarios_super DEFAULT 0,
    activo           BIT           NOT NULL CONSTRAINT DF_usuarios_activo DEFAULT 1,
    creado_en        DATETIME2(0)  NOT NULL CONSTRAINT DF_usuarios_creado DEFAULT SYSUTCDATETIME(),
    actualizado_en   DATETIME2(0)  NOT NULL CONSTRAINT DF_usuarios_actualizado DEFAULT SYSUTCDATETIME(),
    eliminado_en     DATETIME2(0)  NULL,
    CONSTRAINT FK_usuarios_rol FOREIGN KEY (rol_codigo) REFERENCES dbo.roles (rol_codigo)
);

-- Roles
INSERT INTO dbo.roles (rol_codigo, nombre)
SELECT v.rol_codigo, v.nombre
FROM (VALUES (N'tecnico', N'Técnico'), (N'colaborador', N'Colaborador'), (N'gestor', N'Gestor')) AS v (rol_codigo, nombre)
WHERE NOT EXISTS (SELECT 1 FROM dbo.roles r WHERE r.rol_codigo = v.rol_codigo);

-- Permisos (los mismos que PERMISOS en src/domain/permisos.ts)
INSERT INTO dbo.permisos (permiso_codigo)
SELECT v.permiso_codigo
FROM (VALUES
    (N'grabar_recorridos'), (N'ver_recorridos_guardados'), (N'ver_mi_ubicacion'), (N'crear_controles'),
    (N'usar_herramientas'), (N'cambiar_mapa_base'), (N'ver_capas_tematicas'), (N'configurar_capas_precargadas'),
    (N'ver_capas_proyecto'), (N'anadir_capas_proyecto'), (N'eliminar_capas_proyecto'), (N'editar_capas_proyecto'),
    (N'descargar_capas_proyecto'), (N'sincronizar_capas_proyecto'), (N'compartir_capas_proyecto'),
    (N'ver_pestana_mapa'), (N'ver_pestana_datos'), (N'ver_pestana_gestion'),
    (N'gestionar_roles'), (N'asignar_formularios'), (N'editar_formularios')
) AS v (permiso_codigo)
WHERE NOT EXISTS (SELECT 1 FROM dbo.permisos p WHERE p.permiso_codigo = v.permiso_codigo);

-- Todo «sí» para todos los perfiles (solo añade combinaciones que falten; no pisa ajustes posteriores)
INSERT INTO dbo.rol_permisos (rol_codigo, permiso_codigo, concedido)
SELECT r.rol_codigo, p.permiso_codigo, 1
FROM dbo.roles r CROSS JOIN dbo.permisos p
WHERE NOT EXISTS (
    SELECT 1 FROM dbo.rol_permisos rp
    WHERE rp.rol_codigo = r.rol_codigo AND rp.permiso_codigo = p.permiso_codigo
);

IF NOT EXISTS (SELECT 1 FROM dbo.esquema_version WHERE script = N'001_usuarios')
    INSERT INTO dbo.esquema_version (script) VALUES (N'001_usuarios');
