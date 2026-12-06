# SPCam · Modelo de datos (v2, borrador para revisar)

Objetivo: que los datos queden **bien estructurados desde el dispositivo**, que sirvan para **cualquier formulario o campaña** sin cambiar la base de datos, y que se puedan entregar al cliente como **tablas limpias** (las consultas tipo tabla las hace Informática sobre los datos brutos).
Sustituye a la v1 (fichas fijas con una tabla por ficha, y Firestore). Referencias: el modelo de SIGINTER (formularios, preguntas, opciones, respuestas) y el prototipo `spcam_sistema_de_prospecciones…html` (ficha de saltamontes).
Marcado como **[PENDIENTE]** lo que falta decidir o confirmar con el cliente.

## 1. Principios
1. **El formulario es un dato:** cada campaña (saltamontes, langosta, mosca del olivo, fitosanitarios…) es un *formulario* con bloques, preguntas y catálogos guardados en tablas. No se escribe a mano en HTML. Sin órdenes de trabajo: el código del formulario identifica la campaña.
2. **Versionado:** un formulario publicado no se edita; un cambio crea una versión nueva. Cada registro guarda formulario y versión, así que los datos antiguos siguen siendo interpretables.
3. **Se guardan CÓDIGOS, no textos** (`PASTIZAL_DEHESA`, `N3`). Las etiquetas viven en los catálogos y se añaden al exportar.
4. **Datos brutos siempre.** Lo calculado (total, densidad) se guarda también, se recalcula al exportar y, si no coincide, se avisa.
5. **Nombres de tabla con código de longitud fija, como DEN002** (ej. `SPCMTRESPU`, sección 8); las columnas, de momento, con nombres legibles en `snake_case`. A lo largo de este documento se usan los nombres legibles para que se entienda; la equivalencia está en la sección 8.
6. **Vacío = «no aplica»** (`null`), nunca «N/A» ni cadenas vacías.
7. **Identificadores = UUID creados en el dispositivo** (registro, respuesta, foto, control): crear sin conexión y reintentar no duplica.
8. **Nada se borra de verdad:** borrar = marcar `eliminado_en`. Se exporta sin los eliminados.
9. **Las fotos no van en la base de datos:** van a Storage y el registro guarda su ruta.
10. **Condiciones simples en la definición** («si hábitat = pastizal, pregunta por la vegetación»); **cálculos propios en el código de la app** (la definición solo dice cuál usar). El técnico no puede cambiar umbrales ni condiciones.
11. **La superficie del transecto la fija el código de la app** (hoy 20 m²) y se guarda en cada muestreo junto a los animales y la densidad.

## 2. Tablas de definición (las gestiona el gestor; el técnico solo las lee)
| Tabla | Una fila por | Columnas principales |
|---|---|---|
| `formularios` | tipo de formulario / campaña | `id_formulario` (código, p. ej. `SALTAMONTES_20M2`), `nombre`, `descripcion`, `activo`, `eliminado_en` |
| `formulario_versiones` | versión publicada | `id_formulario`, `version`, `estado` (`BORRADOR`, `PUBLICADA`, `RETIRADA`), `publicada_en`, `definicion_json` (copia congelada que descarga la app para trabajar sin conexión) |
| `bloques` | agrupación de preguntas | `id_formulario`, `version`, `codigo`, `titulo`, `orden`, `repetible` (S/N), `min_filas`, `max_filas`, y la condición que lo muestra |
| `preguntas` | pregunta | `id_formulario`, `version`, `bloque`, `codigo`, `texto`, `ayuda`, `tipo_respuesta`, `catalogo`, `obligatoria`, `orden`, `unidad`, `valor_min`, `valor_max`, condición (`pregunta_padre` + `valores_padre`), `calculo` (nombre del cálculo predefinido), `nombre_columna` (para exportar) |
| `catalogos` | lista de opciones | `codigo`, `nombre` |
| `catalogo_opciones` | opción | `catalogo`, `codigo`, `etiqueta`, `orden`, `activa` |
| `formulario_usuarios` | formulario asignado a un técnico | `id_formulario`, `email` (permiso `asignar_formularios`) |

**Tipos de respuesta:** `OPCION` (una de un catálogo), `OPCION_MULTIPLE`, `NUMERO_ENTERO`, `NUMERO_DECIMAL`, `TEXTO`, `FECHA_HORA`, `SI_NO`, `FOTO`, `CALCULADO`.
**Condiciones:** de momento solo igualdad («si la pregunta padre vale X, o alguna de X, Y»). En preguntas de selección múltiple significa «contiene». Sin umbrales numéricos.
**Bloque repetible:** el técnico puede repetirlo las veces que necesite; cada repetición es una *fila* (1, 2, 3…).

## 3. Tablas de datos (las rellena la app)
| Tabla | Una fila por | Columnas principales |
|---|---|---|
| `registros` | formulario rellenado (un muestreo) | `id_registro` (UUID), `id_formulario`, `version`, `nombre_punto`, `id_control` (vacío si el punto es su propio control), `tecnico_email`, `fecha_hora`, `lat`, `lon`, `altitud_m`, `precision_m`, `estado` (`BORRADOR`, `COMPLETO`, `VALIDADO`), `creado_en`, `modificado_en`, `enviado_en`, `eliminado_en` |
| `respuestas` | respuesta a una pregunta | `id_respuesta` (UUID), `id_registro`, `pregunta` (código), `fila` (solo en bloques repetibles), `valor_opcion`, `valor_numero`, `valor_texto`, `valor_fecha`, `eliminado_en` |
| `fotos` | foto | `id_foto` (UUID), `id_registro`, `pregunta` (opcional), `ruta_almacenamiento`, `fecha_hora`, `lat`, `lon`, `orientacion_grados` |
| `controles` | **polígono de control** (solo existe cuando se fusionan puntos) | `id_control` (UUID), `nombre`, `geometria` (polígono), `creado_por`, `creado_en`, `eliminado_en` |

Una sola columna de valor se usa en cada respuesta, según el tipo de la pregunta. Una `OPCION_MULTIPLE` genera varias filas para la misma pregunta.
Esquema local (IndexedDB) y envío: el mismo contenido, un registro con su lista de respuestas y fotos, que la cola de sincronización envía a la API en una sola operación (todo o nada).

## 4. Ficha de saltamontes — `SALTAMONTES_20M2`, versión 1
Datos automáticos del registro (no se preguntan): coordenadas WGS84, altitud (calculada), técnico, fecha y hora. `nombre_punto`: formato `año-cuadrícula-secuencial` (ej. `2026-302-2`) **[PENDIENTE: cómo garantizar que no se repita con varios técnicos sin conexión]**.

**Bloque 1 · Identificación**
- `cuadricula` — TEXTO, obligatoria.

**Bloque 2 · Tipo de hábitat**
- `habitat` — OPCION, obligatoria. Catálogo `HABITAT`: `PASTIZAL_DEHESA` (Pastizal / Dehesa ganadera), `ERIAL_BALDIO` (Erial / Baldío, zona de cría / canuto), `CEREAL_INVIERNO` (Cultivo: cereal de invierno), `OLIVAR_VINEDO` (Cultivo: olivar / viñedo), `LINDE_CUNETA` (Linde / cuneta / vía pecuaria).
- `estado_vegetacion` — OPCION; solo si `habitat = PASTIZAL_DEHESA`. Catálogo `VEGETACION`: `VERDE_MENOR_5` (Verde < 5 cm), `VERDE_5_15`, `VERDE_MAYOR_15`, `AGOSTADO`.
- `estado_cultivo` — OPCION; solo si `habitat` es `CEREAL_INVIERNO` u `OLIVAR_VINEDO`. Catálogo `ESTADO_CULTIVO`: `CRECIMIENTO_VERDE`, `ESPIGADO_ENVERO`, `RASTROJO_COSECHADO`.

**Bloque 3 · Presencia de saltamontes**
- `presencia_saltamontes` — SI_NO, obligatoria (por defecto NO).
- **Bloque repetible `especies_saltamontes`** (solo si presencia = SÍ; mínimo 1 fila):
  - `especie` — OPCION, obligatoria. Catálogo `SALTAMONTES_ESPECIE`: `DOCIOSTAURUS_SP`, `DOCIOSTAURUS_MAROCCANUS`, `DOCIOSTAURUS_HISPANICUS`, `DOCIOSTAURUS_JAGOI_GENEI`, `GOMPHOCERIPPUS_APICALIS`, `CALLIPTAMUS_SP`, `OEDIPODA_SP`, `ANACRIDIUM_AEGYPTUM`, `LOCUSTA_MIGRATORIA`, `OTRO` (foto; detalle en observaciones).
  - `estadio` — OPCION, obligatoria. Catálogo `SALTAMONTES_ESTADIO`: `N1`, `N2`, `N3`, `N4`, `N5`, `ADULTO`, `COPULA`, `HEMBRA_GRAVIDA`, `RODAL_PUESTA`.
  - `animales_20m2` — NUMERO_ENTERO ≥ 0, obligatoria.
- Calculados (se guardan): `animales_total` (suma de las filas), `superficie_m2` (la fija la app: 20) y `densidad_ind_m2` = `animales_total` / `superficie_m2`. Si `presencia_saltamontes = NO`: sin filas, `animales_total = 0` y `densidad_ind_m2 = 0`.
- *No incluidos* (aparecen en el prototipo pero no en el formulario original): comportamiento (solitaria / transición / gregaria) y nivel de daño **[PENDIENTE: confirmar que no van]**.

**Bloque 4 · Presencia de otras especies**
- `grupos_otras_especies` — OPCION_MULTIPLE. Catálogo `OTRAS_GRUPO`: `NINGUNA` (excluyente), `ENSIFEROS`, `MANTODEOS`, `ARACNIDOS`, `COLEOPTEROS`, `AVES`, `REPTILES`, `ANFIBIOS`.
- Una pregunta OPCION_MULTIPLE por grupo, visible si ese grupo está marcado. Catálogos y códigos:
  - `especies_ensiferos`: `DECTICUS_ALBIFRONS`, `TETTIGONIA_VIRIDISSIMA`, `STEROPLEURUS_SP`, `PYCNOGASTER_SP`, `PHANEROPTERA_SP`, `OTRO`.
  - `especies_mantodeos`: `MANTIS_RELIGIOSA`, `AMELES_SP`, `APTEROMANTIS_APTERA`, `OTRO`.
  - `especies_aracnidos`: `ACULEPEIRA_ARMIDA`, `ARGIOPE_LOBATA`, `LYCOSA_HISPANICA`, `SYNEMA_GLOBOSUM`, `ESCORPION_BUTHUS`, `ARANA_CAMELLO`, `OTRO`.
  - `especies_coleopteros`: `TRICHODES_SP`, `MYLABRIS_SP`, `OTRO`.
  - `especies_aves`: `ALAUDIDAE`, `CIGUENA`, `MILANO`, `CERNICALO`, `BUSARDO_RATONERO`, `OTRO`.
  - `especies_reptiles`: `LAGARTIJA_CENICIENTA`, `LAGARTO_OCELADO`, `CULEBRA_ESCALERA`, `CULEBRA_BASTARDA`, `VIBORA`, `OTRO`.
  - `especies_anfibios`: `SAPO_CORREDOR`, `GALLIPATO`, `SALAMANDRA`, `RANA_COMUN`, `OTRO`.
  - (Las etiquetas completas, con las pistas de identificación, viven en `catalogo_opciones`.)

**Bloque 5 · Cámara y meteo** (opcional)
- `fotos` — FOTO, varias.
- `temperatura_c` — NUMERO_DECIMAL, de −10 a 55.
- `viento` — OPCION. Catálogo `VIENTO`: `CALMA` (< 5 km/h), `BRISA_DEBIL` (5–15 km/h), `MODERADO` (15–30 km/h).
- `observaciones` — TEXTO.

## 5. Validación (en la app, antes de dejar guardar como «completo»)
- Obligatorios según el formulario y condiciones cumplidas. Un `BORRADOR` puede estar incompleto; solo los `COMPLETO` y `VALIDADO` se exportan por defecto.
- Coordenadas válidas; temperatura −10 a 55 °C; animales entero ≥ 0.
- Si `presencia_saltamontes = NO`: sin filas de especies y total = 0.
- Pasar de `COMPLETO` a `VALIDADO` lo hace el gestor. El técnico y el gestor pueden editar una ficha; una vez `VALIDADO`, el técnico ya no puede modificarla hasta que el gestor la reabra. El gestor siempre puede modificar.

## 6. Controles y polígonos
- **Un punto suelto es un control** (el 90 % de los casos): su `id_control` queda vacío y no tiene fila en `controles`. La unidad que se entrega es el control: el polígono si el punto pertenece a uno, o el propio punto si no.
- **Fusión:** el polígono es un **conjunto de puntos unidos**, no un área que se mide. Se crea una fila en `controles` y se anota su `id_control` en cada registro que contiene. Un punto solo puede estar en un polígono. Los datos de los puntos no se tocan, así que una fusión se puede deshacer.
- **Densidad de un polígono, por especie:** se suman los animales de esa especie en los puntos donde aparece y se divide entre la suma de la superficie de los transectos de esos puntos (especie en 2 de 4 puntos de 20 m² → suma de individuos / 40 m²). Es decir: animales totales de la especie / (nº de prospecciones donde aparece × 20 m²). Se calcula al exportar, no se guarda definitivamente. Regla confirmada; la suma de densidades por especie puede superar la densidad total del polígono (es lo esperado).
- **Otras especies:** unión. Aparece en el polígono si estuvo en algún punto.
- **Quién crea los polígonos [EN PAUSA]:** (1) el gestor a mano, (2) gestor o técnico, o (3) herramienta de escritorio con buffer que detecta vecinos y propone polígonos que se aceptan. El modelo de datos es el mismo en los tres casos.

## 7. Dónde se guarda
Dispositivo (IndexedDB) → cola de envío → API → **Azure SQL** (tablas anteriores) y **Blob Storage** (fotos `fotos/{id_registro}/{id_foto}.jpg`, tracks `tracks/{id_track}.gpx`, capas `capas/…`). Fotos en cola aparte; al subir, se actualiza la ruta. Conflictos: gana la última edición con la hora del servidor. Las tablas definitivas se crean con scripts nuevos en `db/` (las de `004_muestreos.sql`, provisionales, se sustituyen).

## 8. Entregables al cliente y mapeo
- **Excel** con una hoja por tabla plana + `catalogos` + `diccionario`; CSV equivalente; y los puntos o polígonos como capa GIS (GeoJSON/SHP). Las tablas planas se **generan a partir de la definición** (un nombre de columna por pregunta): `muestreos` (una fila por control), `saltamontes_especies` (una fila por especie y estadio), `otras_especies`, `fotos`.
- Informática puede consultar directamente `registros` y `respuestas`, con los códigos de pregunta y de opción.
- **Códigos de tabla (DEN002, propuesta).** La norma fija las tablas como `AA XX T CCCCC` (10 caracteres): sistema (2) + aplicación (2) + `T` de tabla + 5 caracteres libres (ejemplo SIGINTER: `ST IN T FORM`). Para SPCam: `SP` (sistema) + `CM` (aplicación: **C**a**M**po, y a la vez Castilla-La **M**ancha) + `T` + 5 letras. **`SPCM` es provisional: Informática asigna el código real al migrar** y bastará cambiar el prefijo.
  | Nombre legible | Código |
  |---|---|
  | `formularios` | `SPCMTFORMU` |
  | `formulario_versiones` | `SPCMTVERSI` |
  | `bloques` | `SPCMTBLOQU` |
  | `preguntas` | `SPCMTPREGU` |
  | `catalogos` | `SPCMTCATAL` |
  | `catalogo_opciones` | `SPCMTOPCIO` |
  | `formulario_usuarios` | `SPCMTFOUSU` |
  | `registros` | `SPCMTREGIS` |
  | `respuestas` | `SPCMTRESPU` |
  | `fotos` | `SPCMTFOTOS` |
  | `controles` | `SPCMTCONTR` |
  Las columnas siguen la norma `T + 5 caracteres` (tipo de dato: `C` código, `D` descripción, `F` fecha, `N` número…); de momento se dejan legibles y el mapeo columna a columna se hará al migrar. Las tablas de usuarios, roles y capas (`db/`) se revisarán aparte.
- **Mapeo conceptual con SIGINTER:**
  | SPCam | SIGINTER |
  |---|---|
  | `formularios` | `STINTTFORM` |
  | `formulario_versiones` | versión (`NVERSI`) |
  | `bloques` | `STINTBLOQU` |
  | `preguntas` | `STINTPREGU` |
  | `catalogo_opciones` | `STINTOPCIO` |
  | `registros` | `STINTFORMU` |
  | `respuestas` | `STINTRESPU` |
  | `fotos` | `STINTDOCUM` + `STINTOBDOC` |
  | `formulario_usuarios` | (asignación de formularios a usuarios) |
  | `controles` | sin equivalente (polígono de control) |
  | `registros.id_control` | sin equivalente |

## 9. Por decidir
- Nombre del punto único (`año-cuadrícula-secuencial`) con varios técnicos sin conexión.
- Forma de crear polígonos (sección 6; en pausa).
- Decidido: sin vínculo con SIGPAC (la capa de Recintos es solo carga de prueba).
- Comportamiento y nivel de daño: fuera de la ficha salvo que se indique lo contrario.
- Datos meteorológicos de días anteriores (temperaturas máx/mín): se obtendrán más adelante desde una API, probablemente al construir modelos de predicción; no se añade ninguna columna por ahora (`registros` y `respuestas` ya admiten datos nuevos sin cambiar la base de datos).
- Política de formularios para otras campañas (langosta, mosca del olivo, fitosanitarios): cuándo se definen y quién los redacta.
