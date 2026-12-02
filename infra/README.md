# infra/ · Infraestructura de SPCam (Bicep)

`main.bicep` define todo el entorno en un grupo de recursos; `main.dev.bicepparam` fija los valores de dev.

## Qué crea
Log Analytics + Application Insights · Storage de datos (contenedores `capas`, `fotos`, `tracks`, privados, con soft delete; tabla `posiciones` para la última posición de cada técnico) ·
Storage del host de la Function · Function App (Consumo, Node 24, identidad administrada, CORS, auth básica desactivada) ·
roles *Storage Blob Data Contributor* y *Storage Table Data Contributor* para la Function · SQL Server (solo Entra ID) + base de datos (oferta gratuita).

## Qué NO crea (a mano)
- El **registro de app de Entra** (Client ID / Tenant ID). Su Client ID entra por `SPCAM_ENTRA_CLIENT_ID`.
- Las **tablas SQL**: van en `db/`.
- El **usuario SQL de la Function**: `db/900_permisos_funcion.sql`.

## Región como parámetro
`location` (todo menos SQL) y `sqlLocation`. Hoy: Spain Central y France Central. Al migrar basta cambiar el `.bicepparam`;
si Informática exige una sola región, se pone la misma en ambos.

## Versión institucional
Pasar `permitirClaveCompartida = false` (el Storage de datos solo con Entra ID), `usarOfertaGratuitaSql = false` y
`permitirServiciosAzureEnSql = false` (sustituir por red privada). El Storage del host de la Function conserva la clave
compartida: el plan Consumo (Windows) la necesita.

## Validar sin tocar nada (what-if)
En el portal, icono **Cloud Shell** (Bash) → subir `main.bicep` y `main.dev.bicepparam` → ejecutar:

    export SPCAM_SQL_ADMIN_LOGIN="tu_correo"
    export SPCAM_SQL_ADMIN_OBJECT_ID="$(az ad signed-in-user show --query id -o tsv)"
    export SPCAM_ENTRA_CLIENT_ID="client-id-de-la-app-entra"
    az deployment group what-if --resource-group rg-spcam-dev --parameters main.dev.bicepparam

`what-if` solo muestra qué cambiaría; no crea ni modifica nada.

## Desplegar de verdad
Solo en un grupo de recursos nuevo (migración o preprod), cambiando `what-if` por `create`. **No lo ejecutes sobre `rg-spcam-dev`**:
esos recursos se crearon a mano y el despliegue intentaría reconfigurarlos.
Hace falta rol Owner (o User Access Administrator) en el grupo, por la asignación de rol de la Function.
