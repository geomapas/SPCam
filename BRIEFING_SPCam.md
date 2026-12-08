# SPCam · Briefing de continuidad (v7)

Pégalo (o adjúntalo) al empezar una conversación nueva, junto con `DISENO.md`, `DATOS.md` y el ZIP del repositorio actual (GitHub: Code → Download ZIP). Pide solo el siguiente paso.
Última actualización: 8-12-2026 (modelo de formularios ya creado en Azure: `db/006`–`009` ejecutados sin errores, ficha única `LANGOSTA_2026` (v2: Kobo + recuento en 20 m² con densidad calculada, `db/012`; `SALTAMONTES_20M2` se retira con `db/011`), nuevo tipo de respuesta `GEOMETRIA`; `DATOS.md` v2.1; `DISENO.md` con borrador de formularios; antes, 6-12-2026: independencia del login, panel de medición en una fila, precisión de superficies, lección del `proyecto.ts` pisado; rediseño del gestor: barra superior, paneles flotantes sobre el mapa, medición con «añadir a capa existente»; modelo genérico de formularios en `DATOS.md` v2, borrador sin código; login con Entra en web y APK; capas del proyecto en la nube con sincronización automática; compartir capa = copia; panel de medición del gestor).

## 1. Quién soy y cómo quiero trabajar
- Técnico agrónomo en Castilla-La Mancha (inspección, SIGPAC, coordinación de técnicos). Desarrollo yo mismo herramientas GIS web. Hablo en español.
- Feedback directo (si algo no cumple, dímelo sin rodeos) y entregables completos y listos para desplegar.
- **Ahorro de créditos:** en cambios solo de interfaz, entrégame solo los archivos modificados con sus rutas, no el proyecto entero. Agrupo varios cambios por mensaje. No releas archivos grandes si te indico dónde mirar.
- **Subo a GitHub arrastrando archivos desde la web** (sin Git local ni Android Studio). Un solo commit por entrega. Si cambia `package.json`, va junto con `package-lock.json`.
  - Entrégame siempre un ZIP con las carpetas ya montadas (solo lo nuevo o modificado) y dime **cuántos archivos debo ver en la lista de GitHub** y que sus rutas empiezan por tal carpeta.
  - Se arrastra la carpeta entera, nunca su contenido suelto: soltar `package.json` o `tsconfig.json` sueltos pisaría los de la raíz y rompería el build. Los archivos de la raíz (`package.json`, `package-lock.json`, `DISENO.md`…) se arrastran a la vez que las carpetas, indicándome cuáles son.
- No subir `capacitor.config.ts` (tiene mi appId real) ni la carpeta `.github`. Si una entrega de Claude incluye `capacitor.config.ts`, ignorarlo.
- Todo lo del móvil se queda como está salvo que lo pida expresamente.
- No quiero que me cobren por funcionalidades en Azure: solo servicios gratuitos / consumo mínimo, datos de prueba.
- **Azure es nuevo para mí:** guía paso a paso, en bloques pequeños, diciéndome qué debo ver al terminar cada paso y qué hacer si falla. No me sueltes todo a la vez (me abruma): ve por partes y pídeme confirmación del resultado antes de seguir. Comandos largos en una sola línea lista para pegar. Dime siempre qué no has podido probar (tú no tienes acceso a mi Azure).
- Si algo es ambiguo en el portal (p. ej. «filtrar» vs «seleccionar» un rol), explícalo con claridad: me atasco en esos detalles.
- **Dime siempre qué es cada archivo y dónde va:** los `.sql` de `db/` hacen dos cosas distintas: se **suben a GitHub** (historial) y se **ejecutan a mano en el Query editor de Azure** (crean las tablas). Los `.json` de `db/definiciones/` son solo de consulta. La numeración de `db/` es el orden de ejecución; un script ya ejecutado no se edita. Antes de crear tablas o scripts nuevos, comprueba si ya existe algo equivalente en `db/` (pídeme el script si no lo tienes).

## 2. Qué es
SPCam: app de campo offline-first. Dos productos y una API en un repositorio (`geomapas/SPCam`):
- **App Android del técnico** (Capacitor): mapa, recorrido GPS con pantalla apagada, capas, medición, (próximo) fichas de muestreo, sin cobertura.
- **Web del gestor** (GitHub Pages, escritorio): consulta y gestión. Misma capa de datos y dominio.
- **API** (Azure Functions, carpeta `api/`): login con Entra, roles, capas del proyecto y, más adelante, muestreos, fotos, tracks y posiciones.

Perfiles: técnico, colaborador, gestor (permisos sin cerrar: todo «sí» hasta el final). El superusuario es un gestor con `es_superusuario = 1`.

## 3. Stack y despliegue
**App/web:** Vite + TypeScript + Leaflet + Dexie (IndexedDB, v3) + Capacitor 8 (`@capacitor-community/background-geolocation`, Filesystem, Share, **App, Browser**). Node ≥ 22.
- `npm run build:tecnico` / `npm run build:gestor` (Vite `--mode`; base del gestor por `BASE_PATH`). PWA solo en el gestor.
- GitHub Actions: `build-apk.yml` (APK debug en Releases; el paso 7 hace `cap add android` + `scripts/android-setup.mjs` + sync) y `publicar-web.yml` (GitHub Pages: gestor en raíz, vista previa técnico en `/tecnico/`).
- Web: https://geomapas.github.io/SPCam/ · técnico: …/SPCam/tecnico/
- `appId` debe tener formato paquete (`es.x.app`). Un appId `SPCam` rompe el build con *Invalid App ID*. Mantener mi appId real en mi repo.
- El APK de GitHub va firmado con una clave debug distinta en cada build → no se actualiza sobre una instalación previa; hay que desinstalar (y se pierden los datos locales). Para APK de producción: keystore propia, guardada fuera del repo.

**API (`api/`):** Azure Functions v4 (modelo de programación v4), Node 24 LTS, TypeScript (`module`/`moduleResolution` = Node16), **versión 0.3.2**. Dependencias: `@azure/functions` ^4, `jose` ^5 (no subir a v6: es solo ESM), `mssql` ^11, `@azure/identity` ^4, **`@azure/storage-blob` ^12**. `npm audit`: 0 vulnerabilidades. Plan Consumo (Windows).
- Despliegue manual por ahora: Claude genera `api-deploy.zip` (código compilado + `node_modules` de producción, ~22 MB) y yo lo despliego desde Cloud Shell con `az functionapp deploy` (ver anexo). La autenticación básica de la Function está desactivada y este método funciona.
- El código fuente se sube a GitHub aparte (carpeta `api/`).
- Pendiente de decidir: automatizar con GitHub Actions + OIDC (hoy no hay workflow de la API).

## 4. Arquitectura (ui → domain → data) y estructura del repo
```
src/config.ts          ajustes del GPS y de las capas
src/config.nube.json   IDs de la nube (tenantId, clientId, apiUrl, redirectNativo). NO son secretos.
                       Al migrar es lo único que se cambia. Con clientId vacío = modo desarrollo sin login.
src/data/    local (Dexie v3), files (Filesystem, import/export), gps,
             auth/entra.ts (PKCE + tokens), api/http.ts · cliente.ts · nubeApi.ts
src/domain/  permisos.ts (puede('…')), sesion.ts (sesión real),
             capas/ (catálogo, proyecto + sincronización, nube = interfaz), tracks/, ubicacion.ts, medicion.ts
src/ui/      shared/ (estilos.css, superficies, paneles, iconos, mapa, pantallaLogin.ts, sincronizacion.ts…),
             tecnico/, gestor/   (cada uno: main.ts = login; app.ts = la app, cargada tras el login)
api/         host.json, package.json, tsconfig.json, README.md
             src/config.ts · auth/token.ts, auth/sesion.ts · data/sql.ts, data/blobs.ts
             domain/usuarios.ts, domain/capas.ts · functions/salud.ts, yo.ts, capas.ts
db/          000…005 (esquema), 006…009 (modelo de formularios, semillas SALTAMONTES_20M2 y LANGOSTA_2026, tipo GEOMETRIA),
             011 (retira SALTAMONTES_20M2), 012 (LANGOSTA_2026 v2), 010 (semilla superusuario), 900 (permisos de la Function: db_datareader/db_datawriter a nivel de base, cubre las tablas nuevas),
             definiciones/ (JSON de cada formulario, solo referencia), README.md
infra/       main.bicep, main.dev.bicepparam, README.md
```
`.gitignore` en la raíz (creado a mano en GitHub el 3-12-2026; ignora `node_modules/`, `dist/`, `api/node_modules/`, `api/dist/`, `android/`, `.env*`, `*.zip`, `.DS_Store`; NO ignora `capacitor.config.ts`). **No existe ni hace falta `.env.example`**: los IDs de la nube están en `src/config.nube.json` y el código no lee variables `.env`. Los archivos que empiezan por punto no se suben bien arrastrando: crearlos con *Add file → Create new file*.

Reglas: la interfaz nunca habla con la nube ni con plugins; cada función nueva pasa por `puede('…')`; esquema Dexie versionado (no editar versiones publicadas); ids = UUID generados en el dispositivo; nada se borra sin confirmación o sin poder recuperarlo. Modelo de datos en `DATOS.md` (JSON versionado, códigos no textos, snake_case, null = no aplica, borrado lógico `eliminado_en`, fotos en Storage).

**Permisos** (21, en `permisos.ts` y en la tabla `permisos` de SQL; todos «sí» por ahora): `grabar_recorridos`, `ver_recorridos_guardados`, `ver_mi_ubicacion`, `crear_controles`, `usar_herramientas`, `cambiar_mapa_base`, `ver_capas_tematicas`, `configurar_capas_precargadas`, `ver_capas_proyecto`, `anadir_capas_proyecto`, `eliminar_capas_proyecto`, `editar_capas_proyecto`, `descargar_capas_proyecto`, `sincronizar_capas_proyecto`, `compartir_capas_proyecto`, `ver_pestana_mapa`, `ver_pestana_datos`, `ver_pestana_gestion`, `gestionar_roles`, `asignar_formularios`, `editar_formularios`.
**Con login, los permisos concedidos los da el servidor** (`GET /api/yo` → `fijarPermisosServidor`). La tabla de `permisos.ts` solo vale en modo desarrollo (sin login). Con login configurado y sin sesión, no se permite nada.

**Independencia del proveedor de login (decisión 6-12-2026; geacam aún no ha decidido su sistema de cuentas):** el login actual es Microsoft Entra, pero no debe condicionar el resto del código. Reglas: (1) todo se identifica **solo por correo** (`usuarios.email`), nunca por `oid`/`tid` ni otros identificadores de Microsoft; (2) en la app solo `src/data/auth/entra.ts` (y los tres archivos que lo usan: `data/api/cliente.ts`, `data/api/nubeApi.ts`, `domain/sesion.ts`) conocen al proveedor; en la API, solo `auth/token.ts`; (3) los endpoints nuevos obtienen el usuario como los de capas (`u.email` de `protegida`). Si geacam usa Entra: basta registrar la app en su directorio y cambiar `tenantId`, `clientId` y `apiUrl` en `config.nube.json`. Otro sistema estándar (Keycloak, Google…): tocar solo `entra.ts` y `token.ts`. Cuentas propias con usuario y contraseña: es lo más costoso y no se recomienda (ENS); seguiría limitado a esos módulos y a la pantalla de acceso. Pregunta clave para Informática: **¿con qué sistema de cuentas se identifican los usuarios: Entra u otro?** (con el Gmail de pruebas, Microsoft pide verificar en cada dispositivo nuevo; con cuentas de empresa suele ser usuario y contraseña, y segundo factor según su política).

### API
Cada endpoint se protege con `protegida(permiso, manejador)` (`src/auth/sesion.ts`): valida el token de Entra, busca al usuario por correo en `dbo.usuarios` (activo y no eliminado) y, si se indica un permiso, exige que su rol lo tenga en `dbo.rol_permisos`. Errores al cliente siempre genéricos (`401 no_autorizado`, `403 prohibido`, `404 no_encontrada`, `400 peticion_no_valida`, `500 error_interno`); el detalle va al registro del servidor (en las denegaciones por usuario desconocido se registran los correos que llevaba el token).
- **Token** (`auth/token.ts`): firma RS256 con las claves del directorio, emisor de mi directorio (formato v1 `sts.windows.net` y v2), audiencia `clientId` o `api://clientId`, `tid`, caducidad (tolerancia 60 s) y scope `acceso`. El correo sale de `preferred_username` / `upn` / `unique_name` y **se normaliza**: invitado `nombre_dominio#EXT#@…` → correo real, y cuenta personal Microsoft `live.com#correo@dominio` → correo real. No se usa el claim `email`.
- **SQL** (`data/sql.ts`): identidad administrada (`DefaultAzureCredential`, sin contraseñas), pool que se recrea cada 50 min, 4 reintentos de 8 s por si la base gratuita está en pausa.
- **Storage** (`data/blobs.ts`): identidad administrada; contenedor `capas`.

| Endpoint | Qué hace | Permiso |
|---|---|---|
| `GET /api/salud` | Comprueba que la API responde (anónimo) | — |
| `GET /api/yo` | Correo, nombre, rol, `es_superusuario`, permisos | token + usuario dado de alta |
| `GET /api/capas` | Capas del proyecto PROPIAS (con `mia`, `actualizada` = hora del servidor) | `ver_capas_proyecto` |
| `GET /api/capas/{id}` | Ficha + geometrías (GeoJSON) | `ver_capas_proyecto` (solo propias) |
| `PUT /api/capas/{id}` | Crea/actualiza una capa PROPIA (`nombre`, `color`, `opacidad`, `datos`; máx. 20 MB). Devuelve `{id, actualizada}` | `sincronizar_capas_proyecto` |
| `POST /api/capas/{id}/compartir` | `{correos:[…]}` da una **COPIA** de una capa propia a cada usuario dado de alta (otro id y otro archivo: pasa a ser del destinatario y no depende de la original); devuelve `compartidas`, `ya_compartidas` y `no_encontrados` | `compartir_capas_proyecto` |

Las capas se guardan en `capas/proyecto/{id}.geojson` y su ficha en `dbo.capas`. `dbo.capas_compartidas` es ahora solo el **registro** de a quién se ha dado copia (evita duplicarla). **No existe aún** borrado de capas en la nube (decidido: llegará en Configuración).

### Login (paso 4, hecho)
- Flujo «código de autorización + PKCE» **propio** (`data/auth/entra.ts`), sin secreto de cliente y sin librería. Ámbito `api://<clientId>/acceso offline_access openid profile`, `prompt=select_account`.
- **Web:** redirección en la misma pestaña; retorno a la propia dirección (`origin + pathname`, registrada en Entra). **Móvil:** navegador del sistema (`@capacitor/browser`) y retorno por `spcam://auth` (`@capacitor/app`, `appUrlOpen`); `scripts/android-setup.mjs` añade el `intent-filter` a `MainActivity` (idempotente).
- En el móvil, las llamadas a Entra y a la API van por `CapacitorHttp` (el WebView no puede llamar al endpoint de tokens por CORS). En web, `fetch`. Con eso, el CORS de la Function solo importa para la web.
- Tokens en Dexie (`preferencias`, clave `auth.tokens`) y copia del usuario (`sesion.usuario`: nombre, rol, permisos) para **entrar sin conexión**. Con sesión guardada, la app entra directamente y comprueba con `/api/yo` en segundo plano; si responde 403/401 cierra la sesión y muestra el motivo en la pantalla de acceso. Sin sesión: pantalla de acceso (la primera vez hace falta cobertura).
- `main.ts` de cada destino solo hace `exigirSesion().then(() => import('./app'))`.
- Que Microsoft pida un PIN es normal (Windows Hello / clave de acceso de mi cuenta Microsoft), no es de SPCam.

### Capas del proyecto en la nube (paso 5a, hecho)
- **Sincronización automática** (`GestorProyecto.sincronizarTodo`, lanzada por `ui/shared/sincronizacion.ts`): al abrir la app, al volver la conexión (`online`) y al volver a la app (`visibilitychange`, mínimo 30 s entre vueltas); además 1,5 s después de cargar o editar una capa.
  1. **Sube** lo pendiente (capa nueva o ficha editada: nombre, color, opacidad). Sin conexión queda pendiente.
  2. **Baja** las capas de la nube que no están en el dispositivo (propias de otros dispositivos y compartidas) y las muestra en el mapa, con aviso «Se ha descargado N capa(s)».
  3. (Compartir) La copia que te da otro usuario es tuya: se baja como cualquier capa propia, editable.
  4. Aplica cambios de ficha hechos en otro dispositivo (si la versión de la nube es más nueva y no hay cambios locales pendientes). **Última edición gana, por capa.**
- Campos en `CapaProyecto` (sin cambiar el esquema Dexie): `sincronizadaEn` = hora del SERVIDOR de la versión que tiene el dispositivo (no el reloj del móvil); `pendienteNube`; `modificadaEn` (contador que siempre avanza; una edición hecha durante la subida no se da por sincronizada); `propia` (campo heredado: antes false = compartida de solo lectura; ahora todas son propias).
- «Quitar del panel» no toca la nube. «Eliminar para siempre» borra solo del dispositivo y anota el id en `preferencias` → `capas.descartadas` para que no se vuelva a bajar sola (sigue en la nube y se recupera a mano desde *Añadir capa → En la nube*).
- **Compartir = dar una copia** (decisión mía, 3-12-2026): la copia es del destinatario; si el creador elimina o edita la suya, el otro la conserva. Compartir dos veces con la misma persona no duplica la copia (hoy no se puede reenviar una versión actualizada). Si la capa aún no está en la nube, se sube antes. El botón Sync manual sigue existiendo.
- **Reglas de capas decididas:** las capas **principales** (p. ej. Recintos SIGPAC) son inamovibles y solo las gestiona el administrador o gestor (se concretará más adelante). «Eliminar» una capa del proyecto deja siempre una copia de seguridad en la nube; más adelante, en Configuración, se podrá eliminar las sincronizadas.
- Errores de nube al usuario siempre en texto genérico (`nubeApi.ts`).
- **Pendiente de decidir:** criterio por tamaño (hoy se bajan todas, completas y de una en una; sin límite) y la limpieza de archivos en la nube.

## 5. Diseño
Lenguaje visual del HTML de referencia: cápsula de cabecera, dock inferior (móvil), popovers, hojas, ventanas; tema claro por defecto y oscuro opcional; Inter + JetBrains Mono; iconos Phosphor (`ph()` en `iconos.ts`). Todo empaquetado, sin CDN. Reglas: solo tokens, objetivos táctiles ≥ 44 px, offline, una sola superficie abierta, `:hover` solo en `@media (hover: hover)`, sin puntos parpadeantes. Ver `estilos.css` (sección 15: pantalla de acceso) y `DISENO.md` (incluye «Escritorio (gestor)» y el componente «Pantalla de acceso»).

## 6. Hecho
**Móvil/técnico:** grabación de recorrido (pausa, tramos, recuperación, GPX) · mapa base Ortofoto/Mapa · capas precargadas (Recintos SIGPAC) · capas del proyecto (SHP/GeoJSON/KML; editar nombre/color/opacidad; descargar KML/SHP/XLSX; quitar recuperable; pinpoints a zoom < 14) · «Mi ubicación» · menú usuario (nombre, correo, rol) y ajustes (tema) · dock con «+ Control» y «Herramientas».
**Herramienta de medición** (`domain/medicion.ts`, `ui/shared/herramientaMedir.ts`): modos Área (por defecto) y Línea; modo activo resaltado con el color del tema; Guardar crea una capa de proyecto «Medición (…)» en azul `#38bdf8`, opacidad 0,35; requiere `puede('usar_herramientas')`. **Móvil: sin cambios** (barra arriba, valor en píldora abajo, Guardar siempre crea capa nueva).
**Gestor de escritorio** (`src/ui/gestor/`, rediseño en 2 fases hecho en otra conversación el 4-6-12-2026; Fase 3 pendiente). `DISENO.md` (versión actual) lo describe con detalle:
- **Barra superior (versión del 6-12-2026, paquete `SPCam-barra-nueva.zip`: `escritorio.ts`, `herramientasMapa.ts`, `estilos.css`, `DISENO.md`):** izquierda, logo + módulo **Capas | Filtros**; centro, pestañas **Datos · Mapa · Gestión** (hash `#datos|#mapa|#gestion`, cada una con su permiso; **arranca en Mapa** salvo que la dirección pida otra); derecha, **un único banner** (`.segmentado.g-grupo`) con **Medir** y **Zoom a caja** (solo icono; el nombre en `title`/`aria-label`), una separación sutil (`.g-sep`), ajustes y usuario (verde/coral según conexión). Capas, Filtros, herramientas y separador solo se ven en la pestaña Mapa; ajustes y usuario siempre. Por debajo de 1180 px, Capas | Filtros quedan solo con iconos. El HUD flotante antiguo desapareció; sobre el mapa solo queda el selector de mapa base (abajo a la derecha).
- **Paneles flotantes** (cambio del 6-12-2026, paquete `SPCam-paneles-flotantes.zip` = `estilos.css` + `DISENO.md`; antes eran laterales acoplados que estrechaban el mapa): `panelLateral.ts`, común a Capas (izquierda) y Filtros (derecha); 360 px (`--g-panel`); superficie de cristal (`--vidrio` + desenfoque), radio `--r-2xl`, sombra `--sombra-2xl`, a `--margen` del borde y de la barra; alto según contenido con tope para no tapar el selector de mapa base; aparecen con fundido y desplazamiento corto; sin botón X (se cierran con su botón de la barra); pueden estar abiertos a la vez; **ambos arrancan cerrados**. **El mapa ocupa siempre todo el ancho y no se mueve ni cambia de tamaño al abrirlos.** `--g-izq`/`--g-der` valen 0; `body` sigue llevando `g-izq-abierto`/`g-der-abierto`. Solo CSS: `panelLateral.ts` no cambió. Inspirado en un prototipo HTML que pasó el usuario.
- **Medición en el gestor:** Medir alterna (segundo clic detiene; también Escape, Guardar o cambiar de pestaña). El panel (Área | Línea, deshacer, Guardar, cerrar y, en segunda fila, el valor medido) cuelga centrado bajo la barra (eje de las pestañas, `--g-centro`; no choca con los paneles laterales), y no se mueve al abrir Capas/Filtros. **Guardar** abre `guardarMedicion.ts`: *Capa nueva* (nombre editable) o *Añadir a capa existente* (solo capas propias del proyecto, no las compartidas; desactivado si no hay ninguna; la capa pasa a pendiente de subir, se redibuja y se hace visible). Cancelar/Escape cierra solo la ventana. `montarMedicion({ valorEnBarra, alGuardar })` solo se usa en el escritorio.
- Archivos: `escritorio.ts`, `botonesBarra.ts`, `panelLateral.ts`, `herramientasMapa.ts` (ahora módulo de la barra), `hudMapa.ts` (solo selector de mapa base), `vistaMapa.ts` (panel de Filtros), `vistaDatos.ts` y `vistaGestion.ts` (vacíos), `vacio.ts`, `guardarMedicion.ts`; `superficies.ts`: `crearPopover({zona})` (`crearDesplegable` y la opción `anclajeBarra` quedan sin usar).
- **Para añadir elementos a una capa guardada se tocaron 3 archivos de datos (compartidos con la sincronización):** `src/domain/capas/proyecto.ts` (+`anadirElementos` y un contador de versión por capa), `src/data/local/capasProyecto.ts` (+`reemplazarDatos`, una sola transacción; esquema Dexie sin cambios) y `src/ui/shared/mapa.ts` (relee una capa cuando cambia su contador; inerte en móvil).
- **Límite conocido (relacionado con la sincronización):** la sincronización solo baja de la nube los cambios de **ficha** (nombre, color, opacidad) de una capa que ya existe, **no sus geometrías**. Lo que se añade a una capa ya sincronizada sube a la nube, pero otro dispositivo no lo ve hasta borrar y volver a bajar esa capa. Pendiente de resolver al cerrar la parte de capas del paso 5.
- **Cuidado con la sincronización:** esos tres archivos se modificaron partiendo del ZIP del 3-12 más entregas anteriores, no del ZIP actual. Antes de subir, comprobar que no pisan lo ya subido del paso 5 (monotonía de `modificadaEn`, `pendienteNube`, `sincronizarTodo`, `compartirCon` con copia): ver la lección sobre paquetes de conversaciones distintas. Pendiente ENS: no mostrar `e.message` al usuario en el resto de pantallas. El modal de editar capa no enfoca el campo de nombre.
- **Panel de medición, versión actual (6-12-2026):** una sola fila (Área | Línea · valor en el centro · deshacer, Guardar, cerrar), 540 px de ancho, sin el texto «Toca el mapa»; los avisos bajan 60 px bajo él mientras se mide. Paquete `SPCam-medicion-una-fila.zip` (`herramientaMedir.ts`, `estilos.css`); el móvil no cambia.
- **Recordar la vista del mapa (6-12-2026, web y APK):** `crearMapa` guarda centro y zoom en `localStorage` (`spcam.mapa.vista`) 0,4 s después de dejar de mover el mapa y los recupera al abrir o con F5; sin dato o dato roto, vista inicial (Castilla-La Mancha, zoom 8). Es por dispositivo/navegador, no por usuario. Paquete `SPCam-recordar-vista.zip` (`src/ui/shared/mapa.ts`, partiendo de la versión con `versionDatos`).
- **Precisión de la superficie:** `areaM2` usa la fórmula esférica (radio 6 378 137 m); comparada con el cálculo geodésico exacto de WGS84 a 39,5° N da **+0,13 %** en todos los tamaños (1 ha a 24 Mha). No usa Web Mercator (que a esta latitud inflaría ~70 %). Límites: polígonos que se cruzan a sí mismos y el meridiano 180°. Cambiar a radio autálico (6 371 007,2 m) lo dejaría en ≈ −0,1 %.
- **Zoom a caja (Fase 3, 6-12-2026, paquete `SPCam-zoom-caja.zip`):** `ui/shared/herramientaZoomCaja.ts` (`montarZoomCaja({ mapa, alCambiar })`, de un solo uso: se arrastra un rectángulo, se encuadra y se apaga; Escape cancela; ratón y táctil; durante su uso el arrastre y los toques no llegan al mapa, así que se puede usar en mitad de una medición sin añadir puntos ni perderlos); botón «Zoom a caja» en el módulo de Herramientas (`herramientasMapa.ts`, con su icono propio dentro del archivo, no en `iconos.ts`: recuadro discontinuo + lupa con «+»); conexión en `ui/gestor/app.ts`; estilos `.zoomcaja-rect` / `.zoomcaja-mapa` en `estilos.css`. Probado con un mapa de prueba en navegador; no probado en la app completa. Solo escritorio.
- **Decisiones abiertas del rediseño:** mover o no ajustes y usuario al módulo Herramientas; botón X en los paneles (poco código); minipanel de medición arriba o abajo en el móvil; usar «guardar en capa existente» también en el móvil (por ahora no).
**Nube:**
- Paso 1: contenedores `capas`, `fotos`, `tracks` (privados, soft delete).
- Paso 2: `infra/` (Bicep, compila; no desplegado), `db/` (scripts ejecutados).
- Paso 3: API con `/api/salud` y `/api/yo`.
- **Paso 4 (3-12-2026): login con Entra en la web y en el APK, funcionando.** Prueba positiva de `/api/yo` cerrada (mi cuenta Gmail de pruebas entra como gestor/superusuario). Quitado el cliente autorizado «Azure CLI» (la lista está vacía). CORS de la Function configurado para la web.
- **Paso 5a (3-12-2026): endpoints de capas del proyecto + sincronización automática, probados en web y APK.** Roles de Storage asignados y tabla `posiciones` confirmada.
- **Paso 6 (8-12-2026): modelo de formularios en SQL, sin errores.** `db/006` (11 tablas `SPCMT…`), `007` (ficha `SALTAMONTES_20M2` v1), `008` (tipo `GEOMETRIA` y `fotos.fila`), `009` (ficha `LANGOSTA_2026` v1, catálogos `BEAUFORT` y `DENSIDAD_CLASE`, etiquetas con pistas de Kobo). Falta todo el código (API, móvil, gestor). **Corrección del mismo día:** solo hay un formulario, `LANGOSTA_2026`; `SALTAMONTES_20M2` era la misma campaña en otro modelo y se retira con `db/011` (marca RETIRADA, no borra). `db/012` publica `LANGOSTA_2026` v2: el formulario de Kobo sin hábitat ni temperatura, pero con el **recuento de animales en 20 m² y la densidad calculada** (en vez de la clase elegida a mano) y con presencia sí/no.

## 7. Entorno Azure (cuenta gratuita personal, para pruebas) — inventario 3-12-2026
Cuenta personal Microsoft (no geacam.com; el directorio es personal, por eso el superusuario de pruebas es una cuenta Gmail) · suscripción «Azure subscription 1» (id `7af4f2d9-7512-4ba4-ab54-d0ff85bafa6f`) · prueba gratuita = 200 $ durante 30 días, sin cobro salvo que se pase a pago por uso · alerta de presupuesto de 1 € · para parar todo: borrar el grupo de recursos.

| Recurso | Nombre | Detalles |
|---|---|---|
| Grupo de recursos | `rg-spcam-dev` | tags `proyecto=spcam`, `entorno=dev` (también en la Function App) |
| Storage | `stspcamdev` | StorageV2, LRS, Hot, Spain Central, HNS desactivado, acceso anónimo desactivado, TLS 1.2, clave compartida aún activa. Contenedores privados: `capas` (prefijos `tematicas/` y `proyecto/`), `fotos`, `tracks`. Soft delete de blobs y contenedores activo. **Tabla `posiciones` creada.** |
| SQL Server + BD | `sql-spcam-dev` / `spcam-dev` | France Central (la oferta gratuita no estaba en Spain Central: `ProvisioningDisabled`). Oferta gratuita serverless con autopausa. Acceso público en «Redes seleccionadas»: regla con mi IP + «Permitir servicios de Azure». 26 tablas (15 + las 11 `SPCMT…` del modelo de formularios), `esquema_version` con 000–009 y 900, `rol_permisos` con 63 filas (21 permisos × 3 perfiles). Usuario `func-spcam-dev` (identidad de la Function) con `db_datareader` + `db_datawriter`. En `usuarios`: mi cuenta de pruebas como gestor y superusuario. |
| Application Insights | `func-spcam-dev` | Spain Central, vinculado a la Function App |
| Log Analytics | `DefaultWorkspace7af4f2d9-7512-4ba4-ab54-d0ff85bafa6f-ESC` | Spain Central, en `DefaultResourceGroup-ESC` (fuera de `rg-spcam-dev`: borrar el grupo de SPCam no lo elimina) |
| Entra ID app | «SPCam» | Client ID `d483b825-476b-430f-84ad-db79fc29561a` · Tenant ID `1ec464fd-b456-4137-9f14-4738412e3b27` (no son secretos; viven en `src/config.nube.json`). Un solo inquilino; SPA redirect: `https://geomapas.github.io/SPCam/`, `https://geomapas.github.io/SPCam/tecnico/`, `http://localhost:5173/`; móvil/escritorio: `spcam://auth`; sin client secret. API expuesta: URI `api://d483b825-…`, ámbito `acceso` (administradores y usuarios). Aplicaciones cliente autorizadas: vacío. |
| Function App | `func-spcam-dev` | Consumo (Windows), Spain Central, Node.js 24 LTS, plan `ASP-rgspcamdev-b9c2`, almacenamiento de host `rgspcamdevabc7`, autenticación básica desactivada. Identidad asignada por el sistema: activada. Dirección: `https://func-spcam-dev-a2bzdrc9a2dsa9gn.spaincentral-01.azurewebsites.net` (las Functions nuevas llevan sufijo: copiar el Default domain del portal, no adivinarlo). Ajustes: `ENTORNO=dev`, `ENTRA_TENANT_ID`, `ENTRA_CLIENT_ID`, `SQL_SERVER=sql-spcam-dev.database.windows.net`, `SQL_DATABASE=spcam-dev`, `STORAGE_ACCOUNT_NAME=stspcamdev`. CORS: orígenes de la web (`https://geomapas.github.io`, `http://localhost:5173`). |

**Roles de Storage de la Function (asignados 3-12-2026, a mano en dev; el Bicep los define para la institucional):** *Storage Blob Data Contributor* y *Storage Table Data Contributor* sobre `stspcamdev` para la identidad de `func-spcam-dev`.

Servicios previstos (solo datos de prueba): capa SHP temática permanente · repositorio de capas de proyecto compartidas (**hecho**) · BD de resultados de controles · BD de usuarios y roles (hecho) · almacenamiento de fotos · última posición GPS por técnico en Azure Table Storage (tabla `posiciones`: `PartitionKey='tecnicos'`, `RowKey`=correo; una fila por técnico, upsert cada 5 min: lat, lon, precisión, marca de tiempo, batería opcional; sin histórico, por privacidad). Va en Table Storage y no en SQL porque un envío cada 5 min mantendría la base gratuita despierta: el límite gratuito (~100 000 vCore-segundos/mes ≈ 55 h de base activa) se agotaría en una semana de uso.

**Superusuario:** en pruebas, mi cuenta Gmail de test (gestor + superusuario, insertada a mano con SQL equivalente a `db/010`); en la migración, `sgonzalez@geacam.com` ejecutando `db/010` editado (el script exige cambiar `@email`; no se guarda ningún correo real en el repo).

## 8. Plan de migración a la cuenta institucional
Principios para no tener problemas al mover:
1. Nada de IDs fijos en el código: están en `src/config.nube.json` (Client ID, Tenant ID, URL de la API) y en los ajustes de la Function (SQL, Storage).
2. Infraestructura como código: Bicep en `infra/` ya escrito (región como parámetro: `location` y `sqlLocation`; versión institucional: `permitirClaveCompartida=false`, `usarOfertaGratuitaSql=false`, `permitirServiciosAzureEnSql=false` y red privada; el Storage del host de la Function conserva clave compartida porque el plan Consumo (Windows) la necesita). Crea Log Analytics dentro del grupo, Storage con contenedores y tabla `posiciones`, Function con identidad y roles de Storage, SQL solo con Entra y base de datos. No crea el registro de app de Entra ni las tablas.
3. Scripts SQL versionados en `db/` (idempotentes, sin `GO`, registrados en `esquema_version`; un script aplicado no se edita, un cambio = script nuevo). Incluye semilla del superusuario (010) y permisos de la Function (900).
4. Sin secretos en el repo; contrato de la API independiente del lenguaje (Informática podría exigir Python + MariaDB).
5. Solo servicios estándar (GA); inventario de recursos (sección 7) siempre al día.
6. Identificar usuarios por correo electrónico, no por object ID de Entra.
7. Repo limpio (sin datos personales) antes de moverlo al repositorio de la empresa.
8. Hoy solo hay datos de prueba: lo normal es **empezar limpio** en la institucional. Si hubiera datos reales, las capas son archivos en Storage (copia con herramienta de Azure) y las tablas SQL se exportan con script.

Checklist de migración: crear grupo de recursos + recursos con Bicep (`what-if` primero; nunca desplegar sobre `rg-spcam-dev`, que se creó a mano) → ejecutar `db/000…009` en orden (006–009 = modelo de formularios y fichas) → editar y ejecutar `010` → copiar contenedores (si procede) → nuevo registro de app en Entra (nuevos Client/Tenant ID, mismas redirect URIs de la web institucional y `spcam://auth`, API expuesta con ámbito `acceso`) → actualizar `src/config.nube.json` y los ajustes de la Function → ejecutar `900` con el nombre de la nueva Function → configurar CORS → desactivar clave compartida del Storage de datos → desplegar API, web y firmar APK. Se escribirá una guía paso a paso (bloques pequeños, con `what-if` de ensayo) cuando toque.

## 9. Notas ENS (documentos de Informática: IN-ENS-04 Python/MariaDB + checklist)
Aplican los principios aunque la app sea TypeScript: revisión de código independiente por una persona, auditoría de dependencias (`npm audit`), análisis estático (CodeQL/Semgrep), separación dev/preprod/prod con datos ficticios, control de acceso en servidor en cada petición, errores genéricos, registro de accesos, copias y rollback, petición de cambio antes de producción, APK de producción firmado y repartido por canal controlado, código en el repositorio de la empresa. Excepciones necesitan aprobación del Responsable de Seguridad.
- **Ya cubierto en la API:** control de acceso en servidor en cada petición (`protegida`), errores genéricos, registro de accesos y rechazos (`context.log/warn`), `npm audit` limpio, sin secretos (identidad administrada), validación de entrada en la subida de capas (tamaño, tipos, UUID, color, correos).
- **Ya cubierto en la app:** mensajes de nube y de cierre de sesión genéricos.
- **Pendiente:** mensajes genéricos en el resto de la app móvil (quedan `e.message` en otras pantallas), análisis estático, revisión de código, separación de entornos, copias/rollback. **Tokens de Entra guardados en el almacenamiento local del dispositivo** (IndexedDB), como hace MSAL: anotarlo para la revisión de seguridad (en el móvil se podría pasar a almacén seguro del sistema). Compartir capas revela si un correo está dado de alta (`no_encontrados` en la API): decidir si es aceptable.

Preguntas abiertas para Informática: ¿sistema de cuentas/login (Entra u otro)?; ¿alcance ENS para esta app?; ¿región Azure (hoy SQL en France Central y el resto en Spain Central)?; ¿API en Python obligatoria?; ¿MariaDB o Azure SQL?; ¿quién firma y reparte el APK?; ¿dominio/web institucional?; ¿red privada para SQL y Storage (hoy: IP + servicios de Azure)?; ¿cómo se despliega la API (hoy a mano)?

## 10. Pendiente (orden sugerido)
Hecho: 1. contenedores · 2. `infra/`, `db/` · 3. API esqueleto + `/api/yo` · **4. login Entra en web y APK** · **5a. capas del proyecto: endpoints + cliente de nube + sincronización automática** · **5c. compartir = copia (API 0.3.2, desplegada; la prueba con un segundo usuario nuevo se hará más adelante).** · **6. modelo de formularios en SQL (`db/006`–`009`, 8-12-2026).**
1. **Capas, lo que queda del paso 5:** capas principales/temáticas (inamovibles; las gestiona administrador o gestor: subida del SHP desde la web, descarga en el técnico; `capas/tematicas/`), **borrar capas sincronizadas desde Configuración** (borrado lógico `eliminado_en`), y decidir la política por tamaño; **y que la sincronización baje también las geometrías de las capas ya existentes** (hoy solo baja los cambios de ficha).
2. Endpoints de **muestreos, tracks, fotos y última posición** (Table Storage). Los roles de Storage y la tabla `posiciones` ya están.
3. **Fichas de muestreo: base de datos hecha (8-12-2026); falta el código.** Por este orden: (a) **API:** entregar al móvil los formularios asignados (`definicion_json`) y recibir un registro con sus respuestas y fotos en una sola operación (todo o nada); migrar el código que aún lea `dbo.formularios` / `formulario_versiones` / `formulario_asignaciones` (de `002`) al modelo `SPCMT…` y, después, retirar esas tablas y las de `004` con un script nuevo; (b) **formulario en el móvil:** pintar bloques, preguntas y condiciones desde la definición, bloques repetibles, cálculos en el código (animales totales, superficie de 20 m², densidad por fila y total; la clase de densidad de Kobo se calcula al exportar), esquema Dexie y cola de envío; (c) tipo **`GEOMETRIA`** en el móvil reutilizando la herramienta de medición (un polígono por especie en LANGOSTA); (d) **gestor:** asignar formularios a técnicos, exportación (Excel/CSV/GIS). Decidido el 4-12-2026: regla de densidad del polígono, edición/validación de fichas, sin vínculo con SIGPAC (ver sección 11). Cerrado el 6-12-2026: nivel de daño y comportamiento fuera de la ficha de saltamontes; `DATOS.md` v2 aprobado por mí. En standby: nombre del punto único con varios técnicos sin conexión (lo resuelvo yo) y quién crea los polígonos. **Pendientes menores:** recortar la escala Beaufort (hoy 0–12) o pasar las opciones exactas de Kobo; la ficha es única (`LANGOSTA_2026` v2: Kobo + recuento en 20 m² con densidad calculada; sin hábitat ni temperatura) y no es definitiva: cada cambio será una versión nueva.
4. **Cola de sincronización** de registros, fotos y tracks (GPX en Storage), y envío de posición cada 5 min.
5. **Gestor:** filtros del mapa, columnas de la tabla, gestión de usuarios/roles/formularios; cerrar permisos por rol (tabla `rol_permisos`).
6. Mapas offline (ortofotos por zonas; revisar condiciones de uso; nunca teselas de Google). Reparto del APK firmado. Cliente final: tablas relacionales para Access (límite 2 GB).
7. ENS: mensajes de error genéricos en toda la app, análisis estático, revisión de código.
8. Decidir si se automatiza el despliegue de la API (GitHub Actions + OIDC).

## 11. Decisiones de datos (DATOS.md v2 las recoge; sustituye a la v1 de Firestore)
**Modelo genérico de formularios** (inspirado en SIGINTER, ver DATOS.md §8 para el mapeo con DEN002):
- Definición: `formularios`, `formulario_versiones` (`definicion_json` congelado), `bloques` (repetibles), `preguntas`, `catalogos`, `catalogo_opciones`, `formulario_usuarios`. Datos: `registros`, `respuestas` (columnas de valor tipadas + `fila`), `fotos`, `controles`.
- Sin órdenes de trabajo: el código del formulario es la campaña. Se guardan códigos, no textos. Formularios versionados (uno publicado no se edita).
- Condiciones simples de igualdad en la definición; **cálculos y umbrales en el código de la app** (el técnico no los cambia). La **superficie del transecto (20 m²) la fija el código** y se guarda por muestreo con animales y densidad.
- **Nombres de tabla con código de longitud fija estilo DEN002/SIGINTER** (decidido 6-12-2026): `AA XX T CCCCC`, p. ej. `SPCMTRESPU`; el prefijo `SPCM` (SP = sistema; CM = CaMpo / Castilla-La Mancha, elegido el 6-12-2026) es provisional y lo asignará Informática. Tabla de equivalencias en `DATOS.md` §8. Las columnas siguen legibles de momento. Informática consulta `registros`/`respuestas` directamente.
- `registros` solo guarda lo básico y automático; cualquier dato nuevo entra como pregunta nueva en una versión del formulario, sin cambiar la base de datos. **Meteo de días anteriores:** más adelante desde una API (quizá al hacer modelos de predicción); sin columna extra por ahora.
- **Controles y polígonos:** un punto suelto es su propio control (`registros.id_control` vacío; ~90 %). Polígono = **conjunto de puntos**, no un área; un punto solo en un polígono; fusión reversible. Densidad por especie en un polígono = suma de animales de la especie / suma de superficies de los transectos donde aparece (p. ej. 2 de 4 puntos → /40 m²), calculada al exportar. **Regla confirmada:** animales totales de la especie / (nº de prospecciones donde aparece la especie × 20 m²). Las densidades por especie pueden sumar más que la total (es lo esperado). Otras especies = unión. Quién crea polígonos: **en pausa** (opciones: gestor a mano / gestor o técnico / herramienta con buffer); el modelo de datos vale para cualquiera.
- **Edición de fichas:** las pueden editar el técnico y el gestor. Cuando el gestor la **valida** (`VALIDADO`), el técnico ya no puede modificarla hasta que el gestor la reabra; el gestor siempre puede modificar.
- **SIGPAC:** sin vínculo de cada punto con su recinto. La capa de Recintos es solo carga de prueba y probablemente no estará en la versión final.
- Ficha `SALTAMONTES_20M2` v1: identificación, hábitat (con estado de vegetación o cultivo condicionado), presencia + bloque repetible de especie/estadio/animales, otras especies por grupos, cámara/meteo. Sin comportamiento.
**Estado a 8-12-2026 (tablas creadas con `db/006`–`009`):**
- 11 tablas con nombre DEN002 provisional (`SPCMTFORMU`, `VERSI`, `BLOQU`, `PREGU`, `CATAL`, `OPCIO`, `FOUSU`, `REGIS`, `RESPU`, `FOTOS`, `CONTR`; equivalencias en `DATOS.md` §8). Con clave externa a `dbo.usuarios(email)`: `registros.tecnico_email`, `formulario_usuarios.email` y `controles.creado_por`. Ajustes sobre la v2: `catalogo_opciones.excluyente` (p. ej. «Ninguna»), condición de bloque como `condicion_pregunta` + `condicion_valores`, `fotos.fila` y `fotos.eliminado_en`, `controles.geometria` como GeoJSON en texto, `SI_NO` guardado como `'SI'`/`'NO'` en `valor_opcion`.
- **Conviven dos modelos:** `002_formularios.sql` (`formularios`, `formulario_versiones`, `formulario_asignaciones`, un JSON por versión) y `004_muestreos.sql` quedan **sin usar**; se retirarán con un script nuevo cuando el código deje de leerlos. No se editan.
- **Nuevo tipo `GEOMETRIA`** (008): polígono dibujado por el técnico en el mapa, guardado como GeoJSON en `valor_texto`; en el móvil reutilizará la herramienta de medición.
- **`LANGOSTA_2026` v2** (012; **única ficha desde el 8-12-2026**; la v1 de `009` reproducía Kobo tal cual y queda retirada), basada en el formulario de KoboToolbox: un solo registro con bloque repetible `ESPECIES_LANGOSTA` (especie, foto si OTRO, estado, **animales en 20 m²**, densidad por fila calculada, **área afectada = una por especie** (decidido 8-12), observaciones), presencia sí/no, bloque `RESUMEN` calculado (animales totales, superficie 20 m², densidad) y la **clase de densidad de Kobo calculada al exportar** (`DENSIDAD_CLASE`); viento en Beaufort (`B0`…`B12`), nubosidad entera 0–8, estado del pasto (catálogo `VEGETACION`), foto del pasto; otras especies con los mismos catálogos que la ficha retirada (+ foto de mantodeos y observaciones). Sin hábitat ni temperatura (no están en Kobo). Obligatorias: cuadrícula, especie, estado y animales.
- Los catálogos de especies, estadios y vegetación son **compartidos** entre fichas. `009` actualizó sus etiquetas con las pistas de identificación de Kobo; `SALTAMONTES_20M2` (ficha retirada con `011`) conserva las antiguas en su definición congelada.
- **Una sola ficha:** `SALTAMONTES_20M2` se retira (`011`); su presencia, recuento en 20 m² y densidad calculada pasaron a `LANGOSTA_2026` v2, y su hábitat y temperatura se quitaron por no estar en Kobo. Las reglas de superficie de 20 m² y densidad de polígono siguen vigentes.
- `db/definiciones/*.json` guarda la definición de cada formulario como referencia; la fuente de verdad es SQL.

**Otras (siguen vigentes):**
- Rutas de Storage: `capas/tematicas/…`, `capas/proyecto/{id_capa}.geojson`, `fotos/{id_registro}/{id_foto}.jpg`, `tracks/{id_track}.gpx` (sin correo ni uid en la ruta; el dueño va en la base de datos).
- Las capas temáticas guardan el `.zip` original del SHP (y, más adelante, un GeoJSON derivado); ráster futuro: GeoTIFF/COG en `tematicas/`.
- Usuarios identificados por correo (`usuarios.email`), no por `uid`.
- Estados `BORRADOR | COMPLETO | VALIDADO`; un borrador puede estar incompleto.
- Tabla `capas_compartidas` = registro histórico. Conflictos de capas: última edición gana, por capa, con hora del servidor. Compartir una capa = copia independiente para el destinatario.
- La lógica de «todo o nada sin conexión» (registro + respuestas + fotos) pasa a la API y a la cola de sincronización.

## 12. Lecciones que no repetir
Variables globales y orden de scripts · archivos pegados en otro al desplegar · Service Worker «caché primero» con versiones viejas · copias desfasadas entre conversaciones · acciones destructivas sin deshacer · subir `capacitor.config.ts` con appId inválido · IDs de Azure incrustados en el código · región elegida sin comprobar disponibilidad del servicio gratuito.
Nuevas (nube):
- Arrastrar el contenido de una carpeta en vez de la carpeta pisa el `package.json` / `tsconfig.json` de la raíz.
- Con la base gratuita, no mantenerla despierta con envíos frecuentes (límite mensual de ~55 h de actividad).
- El SQL Server tiene el acceso público desactivado por defecto: para usar el Query editor hay que permitir mi IP en el servidor (Seguridad → Redes). Si cambia mi IP, repetirlo.
- El Query editor del portal no admite `GO`: los scripts de `db/` están escritos sin él.
- Las Functions nuevas tienen dirección con sufijo: copiar el Default domain del portal.
- En Cloud Shell, elegir «No storage account required» para no crear (ni pagar) almacenamiento.
- La autenticación básica de la Function está desactivada: desplegar con `az functionapp deploy`, no con Kudu/FTP.
- Bicep: no desplegar sobre recursos creados a mano; usar `what-if`.
- **Las cuentas personales de Microsoft traen el correo como `live.com#correo@dominio` en el token**: la API lo normaliza (si vuelve a salir «no está dada de alta», mirar en el log «Acceso denegado … correos del token»).
- Para asignar un rol en IAM hay que **hacer clic en la fila del rol** (no basta con filtrar) y elegir exactamente *Contributor* (no *Owner* ni *Reader*).
- Si una marca de «modificado» usa solo `Date.now()`, dos ediciones en el mismo milisegundo se confunden: usar un contador que siempre avance.
- **Paquetes de conversaciones distintas pueden pisarse:** si dos conversaciones parten de ZIP distintos y tocan los mismos archivos (p. ej. `src/ui/gestor/app.ts`, `estilos.css`, `DISENO.md`; ya pasó cerca con el panel de medición, que esta vez no pisó nada porque se hizo sobre la versión actual), subir el segundo borra en silencio lo del primero (por ejemplo, la sincronización automática del gestor o los estilos del login). Antes de subir un paquete, comprobar qué archivos comparte con lo ya subido y, si coinciden, pedir que se fusione desde el ZIP actual del repositorio. Conviene trabajar siempre desde el ZIP más reciente.
- **Ya ocurrió (6-12-2026):** subir el `proyecto.ts` de otra conversación borró el cambio «compartir = copia» (`compartirCon` pasó a devolver `void`) y el build falló en `modalesCapa.ts` con «Property 'compartidas' does not exist on type 'void'». Solución: fusionar a mano (`SPCam-arreglo-proyecto.zip`). Regla: los archivos de dominio y de datos (`domain/capas/proyecto.ts`, `data/local/capasProyecto.ts`, `nube.ts`) solo se tocan partiendo del ZIP actual del repo; si el build falla tras subir, mirar primero si un archivo viejo pisó uno nuevo.
- Las pruebas automáticas (simulación de dos dispositivos y nube falsa, flujo de login con Entra simulado en Playwright) no se guardan en el repo: si hacen falta, se recrean.
- **Dos modelos de formularios en paralelo (8-12-2026):** `002_formularios.sql` ya existía cuando se diseñó el modelo `SPCMT…` y no se miró antes; no chocan por nombre, pero hay que migrar el código que lea el 002 y retirarlo después. Antes de crear tablas, revisar los scripts existentes.
- **Un formulario de Kobo es la campaña, no una ficha nueva:** antes de duplicar fichas, confirmar con el usuario si dos formularios son la misma campaña (ocurrió con `SALTAMONTES_20M2` y `LANGOSTA_2026`).
- **Subir a GitHub no es ejecutar en Azure:** los scripts de `db/` hay que ejecutarlos en el Query editor, **en orden** (el 009 depende del 006, 007 y 008; subir solo algunos de ellos a GitHub no rompe nada, ejecutarlos sin sus anteriores sí).

## 13. Para trabajar con Claude en una conversación nueva
Adjunta: este briefing, `DISENO.md`, `DATOS.md` (v2.1) y el ZIP actual del repo (que ya incluye `api/`, `db/` e `infra/`). Indica qué paso del punto 10 toca (el siguiente es el 3(a): API de formularios y registros). Entrega solo archivos modificados con rutas en un ZIP con las carpetas montadas y dime cuántos archivos debo ver en GitHub; si toca Azure, guía paso a paso (primera vez que lo uso); si toca la base de datos, scripts nuevos en `db/` (no editar los aplicados); si toca la API, además `api-deploy.zip` listo para desplegar y dime la versión que debe mostrar `/api/salud`.

## Anexo · Procedimientos que ya funcionan
**Subir a GitHub:** descomprimir el ZIP de Claude → Add file → Upload files en github.com/geomapas/SPCam → arrastrar las carpetas (no su contenido) y, a la vez, los archivos de raíz que se indiquen → comprobar que las rutas de la lista empiezan por la carpeta (`api/…`, `src/…`, `db/…`, `infra/…`) y que el número de archivos coincide → un solo commit.

**Ejecutar SQL:** portal → SQL databases → `spcam-dev` → Query editor (preview) → «Continuar como …» (Entra) → pegar el script → Run. Si da «el acceso público está desactivado»: servidor `sql-spcam-dev` → Seguridad → Redes → Redes seleccionadas → Agregar la dirección IPv4 del cliente → marcar «Permitir servicios de Azure» → Guardar. Si la base está en pausa, esperar 1 minuto y reintentar. Comprobaciones útiles:
```sql
SELECT name FROM sys.tables ORDER BY name;          -- 26 tablas
SELECT * FROM dbo.esquema_version;                  -- 000…009 y 900
SELECT id_formulario, version, estado FROM dbo.SPCMTVERSI;   -- LANGOSTA_2026 v2 PUBLICADA y v1 RETIRADA; SALTAMONTES_20M2 v1 RETIRADA (tras 011 y 012)
SELECT COUNT(*) FROM dbo.rol_permisos;              -- 63
SELECT email, rol_codigo, es_superusuario, activo, eliminado_en FROM dbo.usuarios;
```

**Desplegar la API:** Cloud Shell (Bash, «No storage account required») → Manage files → Upload `api-deploy.zip` →
```
az functionapp deploy --resource-group rg-spcam-dev --name func-spcam-dev --src-path api-deploy.zip --type zip
```
Comprobar: `https://func-spcam-dev-a2bzdrc9a2dsa9gn.spaincentral-01.azurewebsites.net/api/salud` → `{"estado":"ok",…,"version":"0.3.2"}`.

**Ajustes de la Function (una línea):**
```
az functionapp config appsettings set --resource-group rg-spcam-dev --name func-spcam-dev --settings ENTORNO=dev ENTRA_TENANT_ID=1ec464fd-b456-4137-9f14-4738412e3b27 ENTRA_CLIENT_ID=d483b825-476b-430f-84ad-db79fc29561a SQL_SERVER=sql-spcam-dev.database.windows.net SQL_DATABASE=spcam-dev STORAGE_ACCOUNT_NAME=stspcamdev
```

**Validar el Bicep sin tocar nada:** Cloud Shell → subir `main.bicep` y `main.dev.bicepparam` → exportar `SPCAM_SQL_ADMIN_LOGIN`, `SPCAM_SQL_ADMIN_OBJECT_ID` (`az ad signed-in-user show --query id -o tsv`) y `SPCAM_ENTRA_CLIENT_ID` → `az deployment group what-if --resource-group rg-spcam-dev --parameters main.dev.bicepparam`.

**Dar roles de Storage a la Function (hecho en dev):** `stspcamdev` → Control de acceso (IAM) → Agregar → Agregar asignación de roles → pestaña «Funciones de trabajo» → **clic en la fila** del rol (*Storage Blob Data Contributor*, luego *Storage Table Data Contributor*) → Siguiente → Miembros: Identidad administrada → Seleccionar miembros → tipo Function App → `func-spcam-dev` → Revisar y asignar. Deben verse dos filas nuevas en «Asignaciones de roles».

**Probar compartir (copia):** hace falta un segundo usuario dado de alta (SQL: `INSERT` en `dbo.usuarios` con su correo y rol). Compartir una capa a su correo → en su dispositivo aparece sola al sincronizar, como suya; borrar o editar la original no cambia la copia.

**Probar la sincronización de capas:** cargar una capa en la web → comprobar que llega sola al APK (al abrirlo o al volver a la app) y al revés; editar nombre/color en uno y ver el cambio en el otro; con el móvil sin cobertura, la capa queda pendiente y se sube al volver la conexión.
