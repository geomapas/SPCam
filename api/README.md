# api/ · API de SPCam (Azure Functions, Node + TypeScript)

Modelo de programación v4. Cada fichero de `src/functions/` registra un endpoint con `app.http(...)`.

| Endpoint | Qué hace | Acceso |
|---|---|---|
| `GET /api/salud` | Comprueba que la API responde | Anónimo |
| `GET /api/yo` | Devuelve correo, rol y permisos del usuario que llama | Token de Entra + usuario dado de alta |
| `GET /api/capas` | Capas del proyecto del usuario (propias y compartidas con él) | permiso `ver_capas_proyecto` |
| `GET /api/capas/{id}` | Ficha y geometrías (GeoJSON) de una capa | `ver_capas_proyecto` (solo propias) |
| `PUT /api/capas/{id}` | Crea o actualiza una capa propia (`nombre`, `color`, `opacidad`, `datos`; máx. 20 MB) | `sincronizar_capas_proyecto` |
| `GET /api/formularios` | Formularios asignados al usuario (`SPCMTFOUSU`) con la definición de su última versión PUBLICADA: `{ formularios: [{ id_formulario, nombre, descripcion, version, publicada_en, definicion }] }` | permiso `rellenar_formularios` + formulario asignado |
| `GET /api/registros` | Lista de registros (sin respuestas ni fotos): `{ registros: [{ id, id_formulario, version, nombre_punto, tecnico_email, fecha_hora, lat, lon, estado, enviado_en, fotos, animales_total, densidad_ind_m2 }], truncado }`. Los más recientes primero, hasta 5000. **El gestor y el superusuario ven todos; cualquier otro usuario solo los suyos** | permiso `ver_pestana_mapa` |
| `GET /api/registros/{id}` | Un registro con `respuestas` (una columna de valor por respuesta), `fotos` (metadatos) y la `definicion` de su versión. Si no existe o no es visible para el usuario: 404 | `ver_pestana_mapa` |
| `GET /api/registros/{id}/fotos/{idFoto}` | El JPEG de una foto (por la API, no por enlace directo a Storage; la ruta sale de la base de datos). 404 si la foto no es de ese registro o no se puede ver | `ver_pestana_mapa` |
| `PUT /api/registros/{id}` | Crea o actualiza un registro COMPLETO (respuestas y fotos) **en una sola operación, todo o nada**; idempotente por UUID. Ver «Contrato de `PUT /api/registros/{id}`» | permiso `rellenar_formularios` + formulario asignado (o registro propio) |
| `DELETE /api/registros/{id}` | Borra un registro (borrado lógico: `eliminado_en` en registro, respuestas y fotos; los archivos de Storage se conservan). Idempotente: ya borrado → 204; no existe o es de otro → 404 | permiso `rellenar_formularios`; gestor, o el técnico dueño (un técnico no borra uno VALIDADO) |
| `POST /api/registros/estado` | Valida (COMPLETO → VALIDADO) o reabre (VALIDADO → COMPLETO) varios registros. Cuerpo `{ ids: [uuid…] (máx. 5000), estado }` → `{ actualizados }`. Se ignoran los que no están en el estado de partida | permiso `ver_pestana_datos` y rol gestor |
| `POST /api/capas/{id}/compartir` | Da una COPIA de una capa propia a cada usuario dado de alta: `{ "correos": [...] }`. La copia es del destinatario y no depende de la original | `compartir_capas_proyecto` |

## Contrato de `PUT /api/registros/{id}`
`{id}` = UUID del registro creado en el dispositivo. Cuerpo JSON (máx. 40 MB):

    {
      "id_formulario": "LANGOSTA_2026", "version": 2,
      "nombre_punto": "2026-302-2",
      "fecha_hora": "2026-12-08T10:15:00Z",
      "lat": 39.45, "lon": -3.05, "altitud_m": 640, "precision_m": 4.5,
      "estado": "COMPLETO",                       // BORRADOR | COMPLETO (VALIDADO solo lo envía un gestor)
      "respuestas": [ { "id": "<uuid>", "pregunta": "animales_20m2", "fila": 1, "valor": 12 } ],
      "fotos": [ { "id": "<uuid>", "pregunta": "foto_pasto", "fila": null, "datos_base64": "<JPEG>",
                   "fecha_hora": "...", "lat": 39.45, "lon": -3.05, "orientacion_grados": 90 } ]
    }

- `valor` según el tipo de la pregunta: opción → código; `OPCION_MULTIPLE` → **una respuesta por opción**; `SI_NO` → `"SI"`/`"NO"`; números → número; `TEXTO` → texto; `FECHA_HORA` → ISO; `GEOMETRIA` → polígono GeoJSON (Polygon/MultiPolygon, o un Feature con él; se guarda solo la geometría). Un `valor` vacío (`null`, `""`) se ignora (= no aplica). Las preguntas `FOTO` no llevan respuesta: sus fotos van en `fotos`.
- `fila`: obligatoria (≥ 1) en preguntas de un bloque repetible; debe faltar en las demás.
- Fotos: JPEG en base64, ≤ 6 MB y ≤ 30 por registro (la app debe comprimirlas). Sin `datos_base64`, la foto debe estar ya en la nube (sirve para editar un registro sin reenviar fotos).
- Se valida todo contra la definición congelada de esa versión (tipos, catálogos, rangos, filas, opciones excluyentes, geometría). No se comprueba que estén todas las obligatorias: eso lo hace la app antes de pasar a COMPLETO.
- Reenviar el mismo `{id}` actualiza el registro; lo que ya no viene se marca con `eliminado_en` (no se borra). Un técnico no puede tocar registros ajenos ni `VALIDADO`; el gestor sí.
- Respuesta 200: `{ id, modificado, respuestas, fotos }` (`modificado` = hora del servidor). Errores genéricos: 400 `peticion_no_valida`, 403 `prohibido`, 404 `no_encontrada`, 500 `error_interno`; el motivo concreto queda en el registro del servidor.
- Orden interno: validar → permisos → subir fotos (`fotos/{id_registro}/{id_foto}.jpg`) → una transacción SQL. Si algo falla antes del SQL no queda nada en la base de datos.

## Cómo se protege un endpoint
Se envuelve el manejador con `protegida(permiso, manejador)` (`src/auth/sesion.ts`): valida el token de Entra
(firma, inquilino, audiencia, caducidad y permiso `acceso`), busca al usuario por correo en `dbo.usuarios`
y, si se indica un permiso, exige que su rol lo tenga concedido en `dbo.rol_permisos`. Los errores al cliente
son genéricos (401 / 403 / 500); el detalle queda en el registro del servidor.

## Variables de entorno (ajustes de la Function App)
`JWT_SECRET` (mínimo 32 caracteres aleatorios; firma los tokens de acceso), `SQL_SERVER`, `SQL_DATABASE` (y `ENTORNO`, `STORAGE_ACCOUNT_NAME`). Las `ENTRA_*` ya no se usan. OJO: `JWT_SECRET` se añade a mano (`az functionapp config appsettings set`); si se vuelve a desplegar `infra/main.bicep` hay que volver a ponerlo.
El acceso a SQL usa la identidad administrada de la Function: no hay contraseñas.

## Compilar
    npm install
    npm run build

`dist/` y `node_modules/` no se suben al repositorio (están en `.gitignore`).

### Histórico (0.9.0)
- `GET /api/registros/{id}/historial` — cambios del registro con su instantánea previa (solo gestor).
- `POST /api/registros/{id}/restaurar` `{ "n": id_historial }` — vuelve a como estaba antes de ese cambio (solo gestor).
Requiere ejecutar antes `db/016_historico.sql`.

### 0.10.0
`GET /api/registros` añade `filas` (especies detectadas con estadio y densidad) por registro y `opciones` (etiquetas de especies y estadios) para los filtros del mapa.

### 0.11.0 — Seguimiento de técnicos
- `PUT /api/tracks/{id}` `{nombre, inicio, fin, distancia_m, gpx}` — sube un track cerrado (GPX a Blob `tracks/`, metadatos a `dbo.tracks`). Idempotente.
- `GET /api/tracks` — tracks (el gestor, todos; el resto, los suyos). `GET /api/tracks/{id}/gpx` — el GPX.
- `PUT /api/posicion` `{lat, lon, t, precision_m?, grabando?}` — última posición del propio técnico (Table Storage `posiciones`, una fila por técnico).
- `GET /api/posiciones` — última posición de cada técnico (solo gestor).
Requiere `db/005_tracks_posiciones.sql` ejecutado y el rol «Storage Table Data Contributor» de la Function sobre la cuenta de Storage.

### 0.12.0 — Login propio (sustituye a Microsoft Entra)
- `POST /api/auth/login` `{email, password}` → `{access_token (1 h), refresh_token (90 días), expires_in}`. Siempre el mismo error 401 (no distingue «no existe», «contraseña mala» ni «bloqueado»). 5 fallos seguidos bloquean la cuenta 15 minutos.
- `POST /api/auth/refresh` `{refresh_token}` → acceso nuevo. `POST /api/auth/logout` `{refresh_token}` → revoca la sesión de ese dispositivo.
- `GET/POST /api/usuarios`, `PUT /api/usuarios/{correo}` `{nombre?, rol?, activo?, password?}` — solo el superusuario. «Gestor superusuario» = rol gestor + `es_superusuario` (se manda `es_superusuario:true` con `rol:'gestor'`). Nadie puede cambiar su propio rol, superusuario ni activo (siempre queda un superusuario); cambiar la contraseña o desactivar cierra sus sesiones.
- Contraseñas: solo se guarda su huella scrypt (`api/src/auth/password.ts`). Mínimo 10 caracteres.
- Primer acceso: `node api/tools/poner-password.mjs correo` genera el `UPDATE` SQL que pone la contraseña al superusuario sembrado.
Requiere `db/017_login_propio.sql`.
