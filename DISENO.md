# SPCam · Guía de diseño

Referencia visual: `spcam_cartograf_a_y_control_de_campo.html`. Las reglas viven en **`src/ui/shared/estilos.css`** (tokens y componentes, comentados).
**Antes de añadir cualquier pantalla, lee este archivo y ese CSS.** Si un componente nuevo no encaja en lo que hay, se añade a `estilos.css` y se anota aquí.

## Principios
1. **Mapa a pantalla completa; la interfaz flota encima** como una columna centrada de 448 px (`--ancho-hud`).
2. **Móvil primero, con una mano:** todo lo pulsable mide al menos 44 px (`--tap`) o está dentro de una zona de ese tamaño.
3. **Sin conexión por defecto:** nada se carga de internet (ni fuentes, ni iconos, ni librerías por CDN). Todo va empaquetado.
4. **Nada suelto:** ningún color, medida o sombra se escribe a mano en el código; se usan los tokens (`var(--…)`) y las clases de `estilos.css`.
5. **Una sola superficie abierta a la vez** (popover u hoja). Se cierran tocando fuera, con Escape o con su X. Excepción: en el escritorio, los paneles flotantes (Capas y Filtros) no son modales y pueden estar abiertos a la vez.
6. **Sin parpadeos ni animaciones llamativas.** El estado se comunica con color, no con puntos que laten.

## Tema
**Claro por defecto** (acento esmeralda `#059669`); oscuro opcional (acento lima `#D9F99D`). Se cambia en **Ajustes → Apariencia**; solo se recuerda lo que el usuario elige
y se aplica antes de pintar. Todos los colores son tokens que cambian con la clase `dark` de `<html>`: `--fondo --texto --suave --hoja --tarjeta --vidrio --acento …`.

## Tipografía e iconos
- **Inter** para el texto y **JetBrains Mono** (`.mono`, `.dato-mono`) para cifras, coordenadas y contadores. Empaquetadas (solo latin y latin-ext).
- Tamaños: 10 px etiquetas en mayúsculas · 11 px datos · **12 px texto base** · 14 px títulos.
- **Iconos Phosphor** incrustados como SVG en `src/ui/shared/iconos.ts`. Para uno nuevo: copiar su SVG de `@phosphor-icons/core` siguiendo el patrón del archivo.

## Formas
Radios: `--r-xl` 12 px (campos, botones) · `--r-2xl` 16 px (popovers) · `--r-3xl` 24 px (hojas, ventanas, dock) · círculo/cápsula para cabecera.
Sombras: `--sombra-lg` (elementos flotantes) · `--sombra-2xl` (hojas, popovers, ventanas). Superficies de cristal: clase `.vidrio`.

## Componentes (clases de `estilos.css`)
| Qué | Clases | Cuándo |
|---|---|---|
| Cabecera | `.hud-cabecera .capsula .btn-circulo .btn-usuario` | Siempre arriba: logo + usuario, y botones redondos de recorrido y «mi ubicación» |
| Dock | `.dock .dock-barra .dock-boton .dock-base` | Acciones permanentes abajo (mapa base, capas, ajustes) |
| Popover | `crearPopover()` · `.popover-cabecera/-dock` | Menús pequeños y rápidos |
| Hoja inferior | `crearHoja()` · `.hoja` | Listados y herramientas con varias secciones (capas) |
| Ventana | `abrirModal()` · `.modal-*` | Formularios cortos y confirmaciones (editar, compartir, añadir) |
| Aviso | `mostrarAviso()` · `.aviso-flot` | Mensajes breves; `error` en coral |
| Botones | `.btn` + `.btn-acento .btn-suave .btn-coral .btn-ambar` · `.btn-mini` · `.btn-icono` | Acción principal = acento; destructiva = coral |
| Interruptor | `.interruptor` | Mostrar/ocultar |
| Campos | `.campo-texto .campo-etiqueta .rango .muestras` | Formularios |
| Pantalla de acceso | `pantallaLogin.ts` · `.login .login-caja .login-error` | Antes de montar la app si no hay sesión guardada; con sesión guardada no aparece (entra sin conexión) |
| Listas | `.lista-div .fila .fila-izq .fila-der .punto` | Capas, recorridos… una línea por elemento |

## Estados con significado de color
- **Usuario:** verde (`--ok`) con conexión · coral sin conexión.
- **Recorrido:** botón coral al grabar (sin pausa: solo Iniciar / Finalizar).
- **Acento** (lima/esmeralda): acción principal y elemento activo.
- **Coral:** peligro y errores. Acciones destructivas siempre con confirmación.
- El efecto `:hover` va **solo** dentro de `@media (hover: hover)` (en táctil se queda «pegado»).

## Cómo añadir una pantalla o función nueva
1. Elegir la superficie (popover / hoja / ventana) según la tabla.
2. Construirla con clases existentes; si falta algo, añadirlo a `estilos.css` con tokens.
3. Comprobar tema claro y oscuro, y que nada necesite internet.
   Si un panel se repinta al pulsar uno de sus botones, el cierre «al tocar fuera» ya lo tiene en cuenta (`superficies.ts`); no lo reimplementes.
4. Añadir su permiso a `src/domain/permisos.ts` (todos «sí» hasta el final).
5. Pasar `npm run typecheck` y `npm run build`.

## Escritorio (gestor)
- Estructura en `src/ui/gestor/`: `escritorio.ts` (barra superior y pestañas **Datos · Mapa · Gestión**; arranca en Mapa), `botonesBarra.ts` (botón de módulo y módulo **Capas | Filtros**), `herramientasMapa.ts` (herramientas **Medir** y **Zoom a caja**), `panelLateral.ts` (panel flotante, común a Capas y Filtros), `vistaMapa.ts` (panel de Filtros), `hudMapa.ts` (selector de mapa base), `vistaDatos.ts`, `vistaGestion.ts` y `vacio.ts` (estado vacío). Estilos: sección 13 de `estilos.css`.
- **Barra superior en tres zonas** (rejilla `1fr auto 1fr`): a la izquierda el logo y el módulo **Capas | Filtros**; en el centro las pestañas **Datos · Mapa · Gestión** (arranca en Mapa); a la derecha **un único banner** (`.segmentado.g-grupo`) con las herramientas (**Medir** y **Zoom a caja**, solo icono; el nombre va en `title` y `aria-label`), una separación sutil (`.g-sep`), los ajustes y el usuario (verde en línea · coral sin conexión). Capas | Filtros y las herramientas tienen el mismo formato que las pestañas (`.segmentado` / `.seg-opcion.g-tab`): activo = relleno de acento y texto `--acento-sobre`, con los contadores como `.hud-chip`. Capas, Filtros, herramientas y su separador solo se ven en la pestaña Mapa (`body:not(.vista-mapa) .g-modulo`); ajustes y usuario se ven siempre. Por debajo de 1180 px, Capas | Filtros quedan solo con iconos (el rótulo va en `title`). Una herramienta nueva es un botón más de `crearModuloHerramientas` (`crearBotonModulo`).
- **Paneles flotantes:** Capas (izquierda) y Filtros (derecha) son el mismo componente (`crearPanelLateral`): misma anchura (`--g-panel`, 360 px), superficie de cristal (`--vidrio` con desenfoque), radio `--r-2xl`, sombra `--sombra-2xl`, separados `--margen` del borde y de la barra, cabecera con icono y título, sin botón de cerrar (se abren y se cierran con su botón de la barra, que queda activo con `aria-pressed`) y contenido con scroll. **Flotan sobre el mapa: el mapa ocupa siempre todo el ancho y no se mueve ni cambia de tamaño al abrirlos o cerrarlos.** Alto según el contenido, con tope (`100vh` − barra − margen − 100 px) para no tapar el selector de mapa base. Aparecen con un fundido y un desplazamiento corto (se desactiva con «reducir movimiento»). Pueden estar abiertos a la vez y los dos arrancan cerrados. `--g-izq` y `--g-der` valen 0 (ya no reservan ancho); `body` sigue llevando `g-izq-abierto` / `g-der-abierto`. Sobre el mapa solo flota además el selector de mapa base (abajo a la derecha); Ajustes y mapa base usan `crearPopover({ zona: 'anclado' })`.
- **Registros de la nube en el mapa** (`ui/gestor/registrosMapa.ts`, `fichaDetalle.ts`; datos: `data/api/lecturaApi.ts`; textos: `domain/formularios/detalle.ts`): al abrir el mapa se cargan los registros (`GET /api/registros`) y se pinta una chincheta por cada uno con posición (`iconoPin`: ámbar = borrador, verde = completa, azul `--cielo` = validada). El panel derecho **Filtros** tiene dos estados: la **lista** (botón Actualizar, filtros de estado, técnico y fechas, y una fila por registro; el botón de la barra muestra cuántos filtros hay activos) y la **ficha del registro** (título «Registro», botón «‹ Registros» para volver): datos del punto, «Centrar en el mapa», las respuestas por bloques con las etiquetas del formulario (no los códigos) y las fotos. Se abre al pulsar una chincheta o una fila; al abrirla el mapa se acerca al punto y dibuja las áreas afectadas de cada especie (con su superficie al pasar el ratón) sin que el panel las tape. Las fotos se piden a la API con el token y se muestran de 3 en 3 (miniatura; clic = grande con fecha y rumbo). Clases: sección 17 de `estilos.css`.
- **Medición:** la herramienta Medir de la barra alterna la medición y se marca activa mientras dura (también al terminar con Escape, Guardar o al cambiar de pestaña). Su panel (Área | Línea, deshacer, Guardar, cerrar y, en una segunda fila, el valor medido) cuelga centrado bajo la barra (en el eje de las pestañas, `--g-centro`), para no chocar con los paneles laterales, y **no se mueve** al abrir o cerrar Capas o Filtros. **Guardar** abre la ventana de destino (`guardarMedicion.ts`): *Capa nueva* (con nombre editable) o *Añadir a capa existente* (una capa propia del panel de Capas del proyecto; se hace visible si estaba oculta). En el móvil no cambia nada: la barra flota arriba, el valor va en una píldora abajo y Guardar crea siempre una capa nueva (`montarMedicion({ valorEnBarra, alGuardar })` solo se usa en el escritorio).
- Cada pestaña y sección de gestión tiene su permiso en `permisos.ts` (`ver_pestana_*`, `gestionar_roles`, `asignar_formularios`, `editar_formularios`). Una pestaña sin permiso no se muestra; el módulo de Herramientas solo se ve con `usar_herramientas`.
- Pestaña activa en grande: relleno de acento (`.g-tab`, `.g-nav-boton`), igual que el modo activo de Medir y los botones activos de los módulos de la barra.

## Formularios de campaña (fichas de muestreo)
Las fichas se pintan a partir de la definición descargada del formulario (bloques, preguntas, condiciones), sin pantallas escritas una por una. Código: `ui/tecnico/panelFichas.ts` (lista), `editorFicha.ts` (ficha abierta), `camposFicha.ts` (un componente por tipo); clases en la sección 16 de `estilos.css`.
- **Superficies:** botón `+ Control` del dock → hoja «Fichas de muestreo» (`crearHoja()`: «Actualizar formularios», un botón acento por formulario asignado, lista de fichas del dispositivo con chip de estado `.chip-estado` y papelera). Abrir una ficha (app) usa una hoja deslizable no modal (`crearPanelDeslizable` con `gestosCuerpo`, clase `.ficha-desliz`): tiene la misma presentación que la hoja de Capas (ancho de columna, pegada abajo, esquinas superiores redondeadas; solo cambia que no oscurece el mapa); se abre a media altura con el punto visible en el mapa (una ficha NUEVA se abre ya desplegada del todo); desplegada ocupa toda la pantalla y cubre la cabecera; deslizar hacia arriba en cualquier parte la despliega; desplegada, deslizar hacia abajo desde arriba del todo la devuelve a media altura (no la cierra); se cierra del todo con el tirador hacia abajo, la X o Escape. Pie fijo `.ficha-pie` (texto de guardado + **Completar**). En la web de escritorio se sigue usando la hoja modal (`.hoja-alta`, 94 vh). En la lista de fichas cada ficha ocupa 2 líneas (nombre y subtítulo en una línea, con puntos suspensivos) y los chips van apilados (`.fila-chips`). Una superficie a la vez: al cerrar la ficha se vuelve a abrir la lista.
- **Estructura:** bloque = `.ficha-bloque` con título `.etiqueta-sec`; los bloques y preguntas con condición aparecen y desaparecen sin animación. Primero «Datos de inicio» (`.ficha-inicio`, informativo y compacto: id del control automático, fecha y hora, coordenadas con botón Obtener/Actualizar —obligatorias— y técnico controlador). Los bloques que solo contienen cálculos (p. ej. el resumen) no se muestran. Una pregunta de opción múltiple de la que cuelgan otras del mismo bloque (p. ej. «Otras especies») se pinta como una lista de interruptores (`.ficha-grupo`); al activar uno se despliega justo debajo, sombreado (`.ficha-fila`), lo suyo: especies, foto y observaciones.
- **Bloque repetible:** cada fila es una tarjeta `.ficha-fila` (campos con fondo `--hoja`); «Añadir fila» con `.btn-suave`; quitar una fila es coral y **siempre con confirmación** (`abrirModal`).
- **Tipos → componente:** `TEXTO` (`.campo-texto`; `textarea` para `observaciones*`) · `NUMERO_*` (texto con teclado numérico, coma → punto) · `FECHA_HORA` (`datetime-local`) · `OPCION` ≤ 5 opciones → cápsulas `.opcion-cap` (`aria-pressed`), > 5 → `.selector-btn` que abre ventana con lista (opcional: «Quitar la respuesta») · `OPCION_MULTIPLE` → `.casilla-fila` (respeta `excluyente`) · `SI_NO` → `.interruptor` · `CALCULADO` → `.ficha-calc` solo lectura en `.dato-mono` · `FOTO` → `.fotos`: rejilla de 3 miniaturas `.foto-celda` (tocar = verla grande en ventana; papelera `.foto-quitar` con confirmación) y los botones «Hacer foto» (cámara de la app, con sello) y «Galería» (sin sello); se comprimen a JPEG (lado mayor ≤ 2560 px, calidad 85 % y, si pasa de 1,5 MB, se baja calidad y luego píxeles; normalmente 1–1,5 MB; `FOTOS` en `config.ts`) y se guardan en el dispositivo; máximo 30 por ficha y 28 MB en total por ficha · `GEOMETRIA` → `.area`: sin dibujar, un botón «Dibujar el área en el mapa»; dibujada, el resumen `.area-resumen` (superficie y nº de puntos) con «Editar» y «Quitar» (con confirmación). Ver «Dibujo del área».
- **Cajón de fotos:** las fotos van en un único bloque `FOTOS` («Fotos», antes de las observaciones generales), no en preguntas sueltas. Se pinta como una cajetilla (`.ficha-bloque > .ficha-campo > .fotos`: fondo `--tarjeta`, borde, radio `--r-2xl`), sin repetir la etiqueta de la pregunta (`sinEtiqueta`). Los botones «Hacer foto» y «Galería» (`.btn-verde`) se reparten todo el ancho de la cajetilla, 52 px de alto, en verde suave (`--acento` al 16 % con borde al 35 %; en oscuro, el lima equivalente).
- **Dibujo del área (`GEOMETRIA`):** `ui/tecnico/dibujarArea.ts`. Al pulsar «Dibujar» la ficha se **oculta sin cerrarse** (`body.dibujando-area`: lo escrito sigue en memoria y no se dispara el cierre) y el mapa se acerca al punto de la ficha, o al polígono si se edita. Reutiliza el aspecto de Medir (`.medir-barra`, `.medir-pildora`): barra arriba con el título («Especie 1»), deshacer, **Guardar** y cancelar, y píldora abajo con la superficie en directo. Cada toque añade un vértice. Mientras se dibuja no se pueden tocar chinchetas ni geometrías (`suspenderConsulta`). Guardar exige un polígono simple (≥ 3 puntos, sin lados que se crucen, ≥ 1 m²); si no, avisa y sigue abierto. Escape o la X cancelan sin cambiar nada; si otra superficie cierra la ficha, el dibujo se descarta. Se guarda como texto GeoJSON `Polygon` ([lon, lat], anillo cerrado, 7 decimales) en la respuesta de la fila: `domain/formularios/geometria.ts`. «Completar» vuelve a validarlo.
- **Pinpoints:** cada ficha con posición se ve en el mapa como chincheta (`iconoPin`: ámbar = borrador, verde = completa); al pulsarla se abre la ficha. Al abrir una ficha desde la lista o la chincheta, el mapa se acerca a su punto (zoom mínimo `FORMULARIOS.zoomAlAbrir`). Al **completar** se cierran la ficha y la lista para ver el mapa; al cerrar con la X se vuelve a la lista.
- **Grupos con interruptor:** al apagar un grupo se borran las observaciones compartidas si ya no queda activo ninguno de sus grupos. Un grupo activado exige marcar al menos una especie.
- **Filas de especies:** en el bloque de especies de saltamontes las filas se llaman «Especie 1, 2…» y el botón es «Añadir especie» (`ROTULOS_FILA` en `editorFicha.ts`).
- **Cámara de la app y sello:** «Hacer foto» abre `.camara` (pantalla completa, z-index 58, fondo negro): vista previa, botón X, rumbo en vivo (`Rumbo 120° ESE`, brújula del móvil) y disparador grande. Se hace una foto y se cierra. El rumbo se lee en el instante del disparo y se guarda como `azimut` (se envía como `orientacion_grados`). Si no hay cámara/permiso, ofrece «Usar la cámara del sistema» (sin rumbo, sin flecha). Al hacer la foto se imprime una banda inferior (negro 50 %, alto 16 % del lado menor): **a la derecha** texto alineado a la derecha (id del control, cuadrícula, fecha y hora, coordenadas) y **a la izquierda** un minimapa de ortofoto (250 m) con el punto de la foto (verde), una flecha roja con el rumbo y una «N». La posición actual y el fondo del minimapa se piden **mientras la cámara está abierta** (no después del disparo); sin conexión o sin respuesta en 3 s el minimapa sale sobre fondo liso. Al disparar, la foto aparece enseguida en el cajón como celda «Procesando…» (`.foto-procesando`, también en las fotos de galería) y se sustituye por la miniatura al terminar. El procesado dibuja la imagen y el sello una vez por tamaño y solo recodifica para bajar la calidad. Las fotos de galería no llevan sello. Qué se imprime se define en `FOTOS.sello` (`config.ts`: `activo`, `campos` = `id`, `cuadricula`, `fechaHora`, `coordenadas`, `minimapa`, `minimapaMetros`); más adelante se podrá elegir en Ajustes.
- **Envío a la nube:** solo las fichas **Completas** se envían (los borradores se quedan en el dispositivo), con sus fotos, todo o nada. Se envían nada más completar, al volver la red o la app (mínimo 30 s entre rondas) y con «Enviar ahora» (`.fichas-envio`, aparece si hay fichas sin enviar). Chip de estado `.chip-estado` con los mismos nombres y estilos que la web: **Borrador** (ámbar) · **Completa** (acento tenue) · **Validada** (acento lleno). Si una ficha Completa aún no está en la nube se añade un segundo chip: **Sin enviar** (contorno ámbar) o **No aceptada** (coral; el servidor la rechazó: no se reintenta sola hasta que se edite o se pulse «Enviar ahora»). Cada fila de la lista lleva a la izquierda un icono para abrir la ficha (tocar el resto de la fila lleva al punto en el mapa); las fichas Validadas no tienen papelera. Chinchetas del mapa: ámbar = Borrador, verde claro = Completa, verde oscuro = Validada. Para completar una ficha hace falta ubicación con precisión de ±20 m o mejor (`FICHA_PRECISION_MAXIMA_M` en `config.ts`). Editar una ficha enviada la devuelve a Borrador; al completarla de nuevo se reenvía (mismos ids, el servidor actualiza).
- **Alturas:** campos y filas pulsables ≥ `--tap`; `:hover` solo en `@media (hover: hover)`.
- **Guardado:** autoguardado en el dispositivo (400 ms tras teclear, al cerrar y al salir de la app); cerrar nunca pierde lo escrito.
- **Estados:** `BORRADOR` (ámbar) / `COMPLETO` (acento). **Completar** valida ubicación, obligatorias, rangos y filas mínimas y marca en coral (`.con-error` + `.ficha-error`) lo que falta. Editar una ficha completa la devuelve a borrador. `VALIDADO` lo pone el gestor y bloquea la edición del técnico.
- **Sin conexión por defecto:** el formulario y sus catálogos viajan en la definición descargada (Dexie v4); la descarga es automática al arrancar, al recuperar red y al volver a la app, y manual con «Actualizar formularios».
- **Permisos:** `rellenar_formularios` (además de `crear_controles`, que muestra el botón del dock).

## Web del gestor: ficha del registro y visor de fotos
- La ficha de un registro es una **ventana flotante propia** (derecha, mismo ancho que Filtros y encima de él), con X y «‹ Registros». Filtros conserva filtros y lista. No muestra el bloque RESUMEN.
- Paneles laterales casi opacos (`--vidrio-panel`, 97 %).
- Visor de fotos: ventana pequeña con flechas (y ← →); al pulsar la foto, pantalla completa con las mismas flechas. Esc cierra primero la pantalla completa.
- Capas del proyecto (mediciones incluidas): botón «Ver en el mapa» (mira) que enciende la capa, encuadra y marca un marco discontinuo 2,5 s.
- Borrar una ficha enviada en la app anota un borrado pendiente (tabla local `borrados`) y se comunica a la nube con `DELETE /api/registros/{id}`.
- Ficha web: sin «Centrar en el mapa»; cada área afectada lleva un botón «Ver» que la resalta en el mapa (pulsar otra vez la suelta). Se ocultan los bloques RESUMEN y PRESENCIA; «Otras especies» sale como un bloque por grupo (cajetín gris) y las observaciones en su cajetín, sin etiqueta repetida.
- App del técnico: abrir una ficha y cerrarla sin tocar nada no la guarda (una ficha completa no vuelve a borrador).

## Web del gestor: pestaña Datos
- Tabla con una fila por control (punto, fecha, técnico, estado, grupos observados con flecha que despliega la minitabla de especies, individuos, densidad, fotos, enviada), ordenable por columna, con búsqueda, filtros de estado, técnico y fechas.
- Acciones por fila: abrir en el mapa, validar / reabrir y borrar (con confirmación). Sobre lo filtrado: «Validar los N filtrados» (solo pasan las Completas) y «Exportar CSV» (separador «;», coma decimal y BOM para Excel).
- Se comunica con el mapa por eventos de ventana: `spcam:abrir-registro` y `spcam:registros-cambiados`.
- Pendiente (fase 2): editar valores desde la web.

## Edición de fichas en la web
El gestor puede editar una ficha completa desde el detalle del mapa o desde la pestaña Datos (lápiz). Se reutiliza el editor del técnico en "modo web" (sin cámara ni GPS; solo se pueden quitar fotos) y se guarda con el mismo `PUT /api/registros/{id}` (el gestor puede sobrescribir cualquier registro). El estado se conserva (VALIDADO sigue VALIDADO). Las fotos ya en la nube se envían sin `datos_base64`. Cerrar el editor sin pulsar «Guardar cambios» descarta los cambios. La API no cambia.

## Histórico de cambios (API 0.9.0, db/016)
Tabla `SPCMTHISTO`: una fila por edición desde la web (el PUT lleva `origen: 'web'` y lo hace un gestor), borrado por un gestor, validación, reapertura o restauración (quién, cuándo, qué). Las ediciones y borrados hechos desde la app de campo NO cuentan como modificaciones y no se anotan. En edición, borrado y restauración guarda una instantánea JSON de cómo estaba el registro ANTES del cambio; si un reenvío no cambia nada, no deja rastro. `GET /api/registros/{id}/historial` (solo gestor) y `POST /api/registros/{id}/restaurar {n}` (solo gestor; es un guardado normal con la instantánea y queda anotado como RESTAURADO, así que se puede deshacer). Las fotos quitadas siguen en Storage y el gestor puede verlas desde el historial. Un registro borrado no se puede restaurar desde la web (se puede ver su última versión en la base de datos).

## Filtros del mapa por lo observado (API 0.10.0)
El panel Filtros suma a estado, técnico y fechas: **especies detectadas** (casillas por grupo, solo las que existen en los datos), **estadio** y **densidad** mínima/máxima por especie (ind/m²). Especie, estadio y densidad se aplican a **la misma fila observada** (`domain/formularios/filtroEspecies.ts`). `GET /api/registros` devuelve por registro `filas: [{clave, estadio, densidad}]` (`clave` = «pregunta:código») y, aparte, `opciones` con las etiquetas leídas de las definiciones.

### Filtros compartidos mapa ↔ Datos (barra de desplegables)
`ui/gestor/filtrosRegistros.ts`: una sola fila de botones con desplegable multiselección, en este orden: [buscador, solo Datos] · Estado · Técnico · Fecha (desde/hasta con atajos Hoy, 7 y 30 días) · Especies (con buscador y grupos) · Estadio · Densidad (mínima/máxima). El botón muestra lo elegido («Técnico: 2») y se pinta de acento si filtra. El desplegable es un panel `fixed` (z 58) que se cierra con Listo, Escape, clic fuera, scroll o redimensionar; elegir opciones repinta solo los resultados, no la barra, para que no se cierre. Especie, estadio y densidad se aplican a la misma especie observada. «Ver estos N en la pestaña Datos» (mapa) lanza `spcam:ver-en-datos` con una copia de los filtros. El estado «Borrador» no se ofrece en la web: un control sin completar en el móvil no llega a la nube.

## Seguimiento de técnicos (capas del mapa del gestor)
- Las dos filas (Recorridos y Posición de técnicos) viven en el bloque **«Capas temáticas»**, junto a Recintos SIGPAC, y se ofrecen/ocultan desde su ruletita (`CapaExtra` en `panelCapas.ts`, clave `mapa.capasExtraEnPanel`). Se montan en web **y en el móvil** (`crearCapasSeguimiento`; quién ve posiciones se decidirá por roles). Posición: icono **verde = en línea** (grabando y aviso ≤ 15 min), **gris = sin conexión**. Los técnicos se muestran siempre por su NOMBRE (el correo solo identifica).
- **Recorridos**: el móvil sube solo cada recorrido al cerrarlo (queda pendiente si no hay cobertura y se reintenta al abrir la app, al volver la conexión o al volver a la app). En el mapa, interruptor + icono de filtro (fecha y técnicos, varios a la vez; por defecto, últimos 7 días). Se dibujan como máximo los 100 más recientes. Cada técnico tiene siempre el mismo color.
- **Posición de técnicos**: el móvil envía su posición al empezar a grabar y luego cada 5 min mientras graba (también con la pantalla apagada); al parar avisa. En el mapa se actualiza sola cada 5 min mientras la capa está activa, y con el botón de actualizar. Pin de color = en recorrido; gris = recorrido terminado o sin noticias hace más de 15 min.

## Controles: unir puntos en un polígono de control
Una herramienta más, como Medir: en el móvil, en Herramientas → **Unir puntos**; en la web, botón **Control** de la barra (icono de contorno con tres puntos, entre Medir y Zoom a caja). Código: `ui/shared/herramientaControl.ts` (dibujo), `confirmarControl.ts` (ventana de nombre y casillas), `capaControles.ts` (polígonos en el mapa), `ui/tecnico/controlesMovil.ts`, `ui/gestor/controlesWeb.ts` y `resumenControl.ts`; lógica en `domain/controles/`.
- **Dibujo:** reutiliza la barra de Medir (`.medir-*`): cada toque añade un vértice; los puntos libres de dentro se rodean en directo y la píldora cuenta «Puntos dentro: N» (y cuántos están ya en otro control o sin completar). **Unir** abre la ventana «Unir puntos en un control» (`abrirModal`): nombre (sugerido con fecha y hora) y la lista de puntos con casilla (hacen falta ≥ 2). Mientras se dibuja, las chinchetas no se pueden tocar (`body.uniendo-control`). Una herramienta de dibujo a la vez (Medir y Control se cancelan entre sí).
- **En el mapa:** contorno discontinuo ámbar vivo (más tenue si aún no se ha enviado). Pulsarlo abre una ventana con el resumen (densidad por especie) y «Deshacer unión» (web) o el estado y «Deshacer unión» (móvil).
- **Móvil sin conexión:** el control se guarda en el dispositivo (tabla `controles`, Dexie v7) y sube solo cuando todas sus fichas ya están en la nube; si una ficha se borra del dispositivo, el control sigue con las que quedan (con menos de 2 se deshace). Deshacer uno ya enviado también se comunica al volver la red.
- **Pestaña Datos:** columna «Control» en la tabla y, debajo, la sección «Polígonos de control» (una fila por control con flecha que despliega la densidad por especie, ver en el mapa, deshacer unión y «Exportar controles CSV»: una fila por control y especie más una de totales).
- Permiso `fusionar_controles` (todos «sí» de momento).


## Herramientas e iconos
- Iconos de herramientas más grandes y de trazo grueso: 24 px en la barra web, 32 px en el panel móvil (cuadrícula de botones en columna, mín. 92 px).
- En el móvil solo se ofrecen **Medir** y **Unir puntos** (`VISIBLES` en `panelHerramientas.ts`; para reactivar otras, añadir su id).

## Gestión · Formularios y técnicos
- Tabla técnicos (filas) × formularios (columnas) con `.casilla`; cada casilla se guarda al momento y vuelve atrás con aviso de error si falla. Reutiliza `.datos-tarjeta` / `.datos-tabla`.

## Herramienta «Ir con Google Maps» (solo Android)
- Misma barra superior que Medir (`.medir-barra`, título «Navegar», solo botón cerrar). Al tocar el mapa: marca lima + popup (`.popup-navegar`: coordenadas en mono y botón de acento de 44 px «Ir a Google Maps»). Al pulsarlo se abre Google Maps y la herramienta se cierra (barra, marca, popup). Icono `iconoNavegar` (flecha sólida gruesa). Solo se ofrece con `hayNavegacion()`.

## Escritorio: panel «Técnicos», paneles a pantalla completa y mapa base en Ajustes (15-12-2026)
- Módulo de la barra: **Capas | Técnicos | Filtros**. «Técnicos» abre un panel a la IZQUIERDA con Recorridos y Posición de técnicos (filtros, descarga y refresco incluidos); comparte lado con Capas, así que abrir uno cierra el otro. Solo en escritorio: en el móvil esas dos capas siguen en «Capas temáticas».
- Los paneles laterales llegan hasta el borde inferior (`bottom: var(--margen)`), sin tope de alto.
- El selector Ortofoto | Mapa ya no flota sobre el mapa en escritorio: es una fila «Mapa base» en Ajustes (la ruletita; `crearFilaMapaBase`). `hudMapa.ts` queda sin usar (se puede borrar). En el móvil no cambia.

## Ronda de ajustes (15-12-2026)
- Panel «Técnicos»: cada filtro de Recorridos ocupa una línea completa (`.seg-barra` en columna); al activar Posición se despliega la lista de técnicos (`.seg-lista`/`.seg-tec`, punto verde/gris + «hace X min»); al pulsar uno el mapa va a su posición. El panel se ajusta a su contenido (`.g-panel-auto`); Capas y Filtros siguen a pantalla completa.
- Ajustes (escritorio): popover centrado bajo la barra en el eje de las pestañas (`centrado: true`, `--g-centro`), separado 14 px de la barra.

## Ortofoto sin conexión (solo APK, 16-12-2026)
- **Dónde:** Ajustes (ruletita) → «Ortofoto sin conexión · Zonas» (solo `Capacitor.isNativePlatform()`; ni PWA ni escritorio). Abre una lista de zonas guardadas (nombre, superficie, peso, fecha, «Incompleta · n %») con Ver / Reanudar / Borrar y el botón «Descargar zona nueva».
- **Elegir zona (revisado 16-12-2026):** al pulsar «Descargar zona nueva» aparece ya un recuadro apaisado con 4 asas en las esquinas (44 px de toque, la opuesta queda fija); el mapa se mueve y se hace zoom con normalidad (el recuadro está anclado al terreno) y «Centrar» lo devuelve al centro de la vista. Antes se arrastraba un recuadro con el dedo, pero en el móvil eso solo movía el mapa. Barra superior `.medir-*` y panel inferior `.zona-panel`: nombre, calidad (Alta 0,8 / Media 0,6 / Baja 0,45 en JPEG), casilla «vistas más alejadas» (zoom 14–18, ≈ +33 %), resumen «N teselas · peso» y Cancelar / Dibujar otra / Descargar.
- **Peso:** antes de descargar se bajan y recomprimen 8 teselas reales de la zona (`medirMuestra`) y se multiplica; sin red, valores por defecto con «≈». Se avisa si no hay espacio o si pasa de 150 000 teselas.
- **Almacén:** Dexie v8, tablas `teselas` (clave `ortofoto/z/x/y`, JPEG como ArrayBuffer) y `zonasOffline`. La capa de ortofoto (`capaWmsOffline.ts`) mira primero lo guardado y, si falta, pide a la red. Borrar una zona conserva las teselas compartidas con otra zona solapada.
- **Descarga:** 6 peticiones a la vez con `CapacitorHttp` (sin CORS), reintentos, comprobación de que la respuesta es imagen, pantalla encendida (wake lock), reanudable (se saltan las teselas ya guardadas); 15 fallos seguidos → «Se perdió la conexión».

## Logotipo e iconos (17-12-2026)
- **Con letras** (`src/assets/logo-spcam.png`, 512 px): pantalla de acceso (móvil y escritorio) y barra del escritorio. Login: fondo degradado verde del logotipo, logo grande con «Servicio de Prospecciones / de Castilla-La Mancha» debajo y la caja blanca de acceso sin logo ni nota de cobertura. Barra del escritorio: icono de 40 px + el nombre en dos líneas; el texto solo se muestra con ≥ 1440 px (con menos invadiría las pestañas centrales; queda el icono con el nombre en el tooltip).
- **Redondo sin letras** (`src/assets/logo-redondo.png`): cabecera de la app móvil (se mantiene el texto «SPCam»).
- **Icono de la app Android:** `assets/android-res/` (iconos clásicos, redondos y adaptativo con fondo en degradado), que `scripts/android-setup.mjs` copia sobre `android/app/src/main/res/` al construir el APK. Favicon y PWA: `public/icon-192.png` y `icon-512.png`.
- El símbolo sin fondo se extrajo del original de 1024 px (el fondo es un degradado vertical, de `#509D6F` a `#1A5A4D`); si se rediseña el logotipo hay que regenerar estos ficheros.

## Ortofoto PNOA (17-12-2026)
- La ortofoto de la app (ver, descargar sin conexión y minimapa del sello) es **solo el PNOA Máxima Actualidad** del IGN/CNIG; sustituye por completo a la de la Junta. El diseño no cambia: selector Ortofoto · Mapa y panel de zona sin elegir fuente.
- Mapa y descarga: teselas WMTS (`GoogleMapsCompatible`, niveles nativos hasta 19, 16 peticiones a la vez). Sello: WMS `wms-inspire/pnoa-ma`.
- Ajustes no muestra créditos de cartografía (decisión del usuario). La licencia CC BY 4.0 del PNOA pide citar «PNOA cedido por © Instituto Geográfico Nacional».
- Las zonas descargadas de la Junta ya no se muestran en el mapa: quedan en la lista como «Orto antigua» para borrarlas.

## Ortofoto sin conexión como respaldo (17-12-2026)
- Se descarga hasta el nivel 18 (`OFFLINE.zoomMaxDescarga`), unas 4 veces menos teselas que el 19.
- En el APK el mapa lleva dos capas: abajo lo guardado (estirado por encima de 18) y encima el PNOA online hasta 19. Antes tenía prioridad lo guardado. Sustituye a lo descrito en «Almacén».
- Las zonas antiguas a medias con nivel 19 no se pueden reanudar: borrar y volver a descargar.

## Acceso y autoría (17-12-2026)
- APK: pide acceso en cada apertura (contraseña o huella). Sin conexión se compara con un hash PBKDF2 guardado. Huella: un usuario por dispositivo. La web mantiene la sesión.
- Fichas, recorridos, controles y borrados guardan `propietario`; cada usuario solo ve y envía lo suyo. Lo anterior sin autor se asigna al primero que entra.
- Tokens por usuario. «Cerrar sesión» borra también el acceso sin conexión y la huella.
- APK firmado siempre con la misma clave (secreto `DEBUG_KEYSTORE_B64`).

## Cuántos controles se pintan: ventana de fechas y capa «Controles / Prospecciones» (17-12-2026)
Para que el mapa no se resienta cuando haya miles de puntos de todos los técnicos. Estado común (web, APK y PWA) en `domain/ventanaControles.ts`; UI en `ui/shared/ajusteControles.ts`. Se guarda en el dispositivo (`localStorage`; la app ya pide al navegador que no lo borre, pero es por navegador/dispositivo y no viaja con el usuario) y cualquier cambio avisa con `spcam:ventana-controles`.
- **Ajustes (ruletita) → «Controles al abrir»:** últimos 1, 3, **7 (por defecto)**, 15, 30, 60, 90 o 180 días, o toda la campaña. Cambiarlo se aplica al momento (fecha de partida del filtro del mapa y de la pestaña Datos). «Últimos N días» = desde hoy menos N, como los atajos de fecha de los filtros.
- **Capa «Controles / Prospecciones»** (Capas → Capas temáticas, junto a Recintos SIGPAC; se ofrece o quita con la ruletita como las demás extra): apagada, no se descarga ni se pinta nada (puntos y polígonos) y el panel de Filtros lo explica con «Encender la capa». Se recuerda. Completar una ficha en el móvil la enciende.
- **Web:** el filtro «Fecha» del mapa y de Datos arranca en «desde» = la ventana; «Quitar filtros» (o quitar la fecha) lo abre todo. La web **solo descarga lo pedido**: `GET /api/registros?desde=<ISO>` (API; sin el parámetro, todos) y, si el usuario amplía la fecha hacia atrás de lo descargado, vuelve a pedir (`cargadoBasta` en `filtrosRegistros.ts`). Las opciones de especie y estadio del filtro salen de lo descargado.
- **Polígonos de control = un punto más:** se pintan si la capa está encendida y algún punto suyo pasa los filtros y la ventana. «Ver en el mapa» un control desde Datos lo pinta aunque caiga fuera de la ventana.
- **Móvil (APK y PWA):** sin herramienta de filtro; solo el ajuste y la capa. Se pintan las fichas de la ventana y, **siempre**, las que requieren atención (borradores, sin enviar, no aceptadas). La lista «Fichas de muestreo» no cambia. «Unir puntos» solo ofrece los puntos que se ven.
- **Capas extra nuevas:** `panelCapas.ts` recuerda qué capas extra ya se habían ofrecido (`mapa.capasExtraConocidas`) para que una capa nueva aparezca encendida aunque el usuario tuviera guardada una lista anterior.

## Capas del proyecto en la nube (sincronización)
- La nube es la fuente de verdad (`dbo.capas`: `en_panel`, `visible`, `orden`, `version_datos`; migración `db/020_capas_estado.sql`, ejecutar ANTES de desplegar la API 0.18.0). Visibilidad, orden y capas cargadas se sincronizan por usuario entre web y móvil.
- **Quitar del panel** = `en_panel=0` en la nube y se borra la copia local en cuanto está a salvo; sin conexión o con cambios sin subir, se queda en el dispositivo hasta subirse.
- **Recuperar** en «Añadir capa → Guardadas en la nube» (arriba del panel, visible). **Eliminar definitivamente** (papelera con confirmación en esa misma ventana) = `DELETE /api/capas/{id}` (borra ficha y blob; un PUT posterior devuelve 410).
- API: `POST /api/capas/{id}/ficha` (estado/ficha sin geometrías), `PUT` sube todo y aumenta `version_datos`.
- **Orden:** el de la lista = el del mapa (arriba = encima). Asa `.agarre` a la izquierda de cada fila (barra vertical fina, ≥44 px de alto, `touch-action:none`); arrastre con pointer events y teclado ↑/↓ sobre el asa.

## Recorridos, fechas rápidas y Exportar SHP (18-12-2026)
- **Eliminar recorrido (web del gestor):** al pulsar un recorrido en el mapa se abre un popup con técnico, fecha y km y el botón «Eliminar recorrido», con confirmación en el mismo popup. `DELETE /api/tracks/{id}` (API 0.19.0): borrado lógico (`eliminado_en`; el GPX se conserva); el gestor borra cualquiera, otro usuario solo los suyos. Se recupera con `UPDATE dbo.tracks SET eliminado_en = NULL WHERE id_track = '…'`.
- **Fechas rápidas (Hoy · Últimos 7 · Últimos 30):** el botón cuyo rango coincide con las fechas actuales se ve «Seleccionado» (`aria-pressed`, relleno de acento); cambia al elegir otro, al tocar las fechas a mano y al «Quitar».
- **Datos → Exportar SHP**, junto a Exportar CSV: ZIP con puntos (WGS84) y los mismos campos que el CSV (nombres ≤ 10 letras: PUNTO, FECHA_HORA, TECNICO, ESTADO, CONTROL, GRUPOS, FORMULARIO, VERSION, LATITUD, LONGITUD, FOTOS, ENVIADA, ID). Respeta los filtros; los controles sin coordenadas se omiten y se avisa.

## App: dock y hoja de fichas (18-12-2026)
- **Dock (izq → dcha):** Capas · Herramientas · **+ Control** · **Fichas** · Ajustes (cinco botones, como antes). El mapa base (Ortofoto | Mapa) ya no está en el dock: es una fila «Mapa base» en Ajustes, igual que en la web (`crearFilaMapaBase`).
- **+ Control** ya no abre una hoja: despliega un popover (`.fichas-nueva`) con un botón por formulario asignado («+ Langosta»…) y «Actualizar formularios».
- **Fichas** (`crearPanelDeslizable`, `superficies.ts`; CSS `.desliz*`): hoja NO modal que se apoya sobre el dock (no sube ni tapa nada). Se abre al 45 % de la pantalla; el tirador, arrastrado hacia arriba, la amplía (casi toda la pantalla); hacia abajo vuelve a media y, si se baja más, se cierra. Cabecera: título · filtro por fechas (`defFecha`, mismo que la web; el botón se tiñe de acento si hay filtro) · cerrar. Debajo, la lista (máx. 200 filas; el filtro afina). El filtro afecta solo a la lista, no a las chinchetas del mapa (esas siguen la ventana de «Controles al abrir»).
- **Tocar una ficha** NO la abre: pliega la hoja a media pantalla, lleva el mapa a su punto (centrado en la parte visible por encima de la hoja) y lo resalta 3 s con un aro. La ficha se abre tocando su chincheta. Excepción: una ficha sin posición GPS (no tiene chincheta) se abre al tocarla en la lista.
- Si la hoja estaba abierta al abrir una ficha, se vuelve a abrir al cerrarla.

## App: paneles centrados, Ajustes y cámara (18-12-2026)
- **Ajustes (móvil)** ocupa todo el ancho del dock. Cada ajuste es una sección separada de la siguiente por una línea fina, con el título (13 px, 600) siempre a la izquierda: `.aj-fila` = título + control en la misma línea (Apariencia, Ortofoto sin conexión); `.aj-bloque` = título y debajo el control a todo el ancho con su nota alineada a la izquierda (Controles al abrir, Mapa base). Los nuevos ajustes deben usar una de las dos clases. Contenedor: `.aj-lista`.
- **Usuario** y **Registro de track** (móvil) salen centrados bajo la cabecera (en escritorio siguen alineados a la derecha). El registro de track ya no lista «Recorridos guardados»: para eso está la capa «Recorridos de técnicos».
- **Cámara:** la foto es el fotograma de la vista previa (que ya se pide a 2560×1920, el máximo que se guarda) en vez de `ImageCapture.takePhoto()`, que en el WebView tardaba 2-6 s. En apaisado el disparador va centrado en el lado derecho (`@media (orientation: landscape)`).

## Alertas

- **Campana (web)**: botón de la barra a la izquierda del engranaje (`.g-campana`), con contador coral (`.campana-cuenta`). Despliega `.campana-panel` (hoja con `--sombra-lg`): cada fila tiene borde izquierdo coral, texto «Ir al control» (verde) y una X que borra solo la alerta. Cabecera con «Borrar todas».
- **Móvil**: sección `.alertas-seccion` al principio de la hoja de Fichas, solo si hay alertas (tinte coral suave); contador `.dock-cuenta` sobre el botón Fichas. Tocar una alerta lleva al punto (aro de 3 s); la X no borra la ficha.
- **Campo en rojo**: un campo calculado que cumple una regla usa `.ficha-calc.en-alerta` (borde y texto coral) y `.ficha-alerta-aviso` debajo. Solo tokens (`--coral`, `--acento-sobre`).
- **Gestión → Alertas**: filas de regla `.regla-fila` (nombre, formulario, campo, condición, umbral, activa) y tabla de destinatarios con casillas (`.casilla`), como «Formularios y técnicos».

## Datos: resumen e informe (web)
- Barra de acciones de la pestaña Datos: botón «Ver resumen / Ocultar resumen» (`.btn-suave .btn-mini`, con `aria-expanded`) y, solo con el permiso `descargar_informes`, «Informe Excel» e «Informe PDF».
- El resumen (`.resumen-panel`) se recalcula con los mismos filtros que la tabla: fichas (`.resumen-chip`: número grande + rótulo `--suave`), tabla «Por técnico» y «Por formulario» (`.datos-tabla`, en rejilla de 2 columnas que pasa a 1 bajo 900 px) y «Controles por día» (barras finas `.resumen-dia` en `--acento`, sin animación). Solo tokens.
- Excel (`informeXlsx.ts`, hecho a mano con `fflate`): hojas Resumen · Por técnico · Por formulario · Por día · Listado. PDF: se maqueta un documento aparte y se abre el cuadro de imprimir («Guardar como PDF»); su CSS es propio porque es un documento, no pantalla de la app.

## Permisos por rol (Gestión → Permisos por rol)
- Solo la ve el superusuario. Tabla `.datos-tabla` dentro de `.datos-tabla-marco`: una fila por función (nombre + descripción en `.nota`), una columna por rol (Técnico · Colaborador · Gestor) con casillas `.casilla` centradas.
- Las funciones van agrupadas por sección (fila con botón `.btn-suave .btn-mini` que pliega/despliega). Buscador `.campo-texto` arriba. Los permisos «solo superusuario» muestran ese texto en vez de casilla.
- Cada casilla se guarda al marcarla (se bloquea mientras guarda y se revierte con un aviso si falla). Solo tokens, sin animaciones.


## Ficha: presentación de preguntas de opciones
- La definición puede indicar `presentacion`: `DESPLEGABLE` (botón que abre la lista) o `CAPSULAS` (cápsulas en una línea; en selección múltiple se marcan varias). Sin indicar: cápsulas hasta 5 opciones, desplegable si hay más.
- Un bloque de una sola pregunta con el mismo texto que su título no repite la etiqueta; si es SI/NO, el interruptor va a la derecha de la cabecera.

## Filtro «Mostrar» (Total / Puntos / Áreas)
- Primer botón de la barra de filtros; desplegable de tres opciones excluyentes (radio). «Total» es el valor por defecto y no cuenta como filtro puesto.
- En Datos, las áreas van en su propia tabla debajo de los puntos, con sus botones de exportación.

## Desplegable de casillas (suscripción a alertas)
- Botón `btn-suave` de 44 px con resumen («Todas las alertas (3)», «2 de 3 alertas»); el panel es `position: fixed` (no lo recorta la tabla), 44 px por opción, se cierra al tocar fuera, al desplazar o con Escape. Guarda en cada cambio.

## Aviso de fichas sin enviar y nubes (app, Fichas)
- El aviso vive en la cabecera de la hoja, a la izquierda del filtro: píldora ámbar `btn-pendientes` («3 sin enviar»), 36 px como el resto de acciones; sin línea extra. Se oculta sin cobertura.
- Nube junto al nombre: verde (`--acento-tinta`) = subida, roja tachada (`--coral`) = sin subir; los borradores no llevan.

## Nombres de puntos, fotos y recorridos
- Punto `AAAAMMDDHHMM`+técnico(3)+código(3); foto = punto + `_n`; recorrido `AAAAMMDD`+técnico+código. El nombre del punto sustituye al antiguo código provisional en listas, pines y sello de las fotos. El código de 3 letras de cada formulario se puede fijar con `codigo_corto` en su definición.

## Botón «Descargar» (Datos)
- Un solo botón suave `btn-mini` con menú desplegable (`menu-desc`) a la derecha; opciones de 36 px de alto; se cierra al pulsar fuera o con Escape. Las opciones sin permiso no se muestran, y si no hay ninguna el botón no aparece. Mientras se arma el zip de fotos, el botón se bloquea y muestra el avance.
