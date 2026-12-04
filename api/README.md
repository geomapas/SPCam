# api/ · API de SPCam (Azure Functions, Node + TypeScript)

Modelo de programación v4. Cada fichero de `src/functions/` registra un endpoint con `app.http(...)`.

| Endpoint | Qué hace | Acceso |
|---|---|---|
| `GET /api/salud` | Comprueba que la API responde | Anónimo |
| `GET /api/yo` | Devuelve correo, rol y permisos del usuario que llama | Token de Entra + usuario dado de alta |
| `GET /api/capas` | Capas del proyecto del usuario (propias y compartidas con él) | permiso `ver_capas_proyecto` |
| `GET /api/capas/{id}` | Ficha y geometrías (GeoJSON) de una capa | `ver_capas_proyecto` (solo propias) |
| `PUT /api/capas/{id}` | Crea o actualiza una capa propia (`nombre`, `color`, `opacidad`, `datos`; máx. 20 MB) | `sincronizar_capas_proyecto` |
| `POST /api/capas/{id}/compartir` | Da una COPIA de una capa propia a cada usuario dado de alta: `{ "correos": [...] }`. La copia es del destinatario y no depende de la original | `compartir_capas_proyecto` |

## Cómo se protege un endpoint
Se envuelve el manejador con `protegida(permiso, manejador)` (`src/auth/sesion.ts`): valida el token de Entra
(firma, inquilino, audiencia, caducidad y permiso `acceso`), busca al usuario por correo en `dbo.usuarios`
y, si se indica un permiso, exige que su rol lo tenga concedido en `dbo.rol_permisos`. Los errores al cliente
son genéricos (401 / 403 / 500); el detalle queda en el registro del servidor.

## Variables de entorno (ajustes de la Function App)
`ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `SQL_SERVER`, `SQL_DATABASE` (y `ENTORNO`, `STORAGE_ACCOUNT_NAME`).
El acceso a SQL usa la identidad administrada de la Function: no hay contraseñas.

## Compilar
    npm install
    npm run build

`dist/` y `node_modules/` no se suben al repositorio (están en `.gitignore`).
