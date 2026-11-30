# SPCam · Modelo de datos

Objetivo: que los datos queden **bien estructurados desde el dispositivo** y que se puedan entregar al cliente como **tablas limpias**.
Ejemplo visual de las tablas: `ejemplo_tablas_cliente.xlsx`. Las reglas de abajo valen para toda ficha nueva, no solo para la de saltamontes.

## Principios
1. **La ficha es un dato:** cada formulario se define en un JSON versionado (campos, tipos, catálogos, reglas). No se escribe a mano en HTML.
2. **Cada registro guarda la versión de la ficha** con la que se rellenó (`version_ficha`, p. ej. `muestreo-saltamontes@1`). Si la ficha cambia, los datos antiguos siguen siendo interpretables.
3. **Se guardan CÓDIGOS, no textos:** `PASTIZAL`, `N3`, `DOCIOSTAURUS_MAROCCANUS`. Las etiquetas legibles viven en los catálogos y se añaden al exportar. Así un cambio de redacción no rompe nada.
4. **Los nombres de campo de Firestore son los mismos que las columnas de la tabla del cliente** (`snake_case`). Exportar es aplanar, sin traducciones intermedias.
5. **Vacío = «no aplica»** (`null`), nunca «N/A» ni cadenas vacías. Un campo condicional que no corresponde queda `null`.
6. **Los cálculos se guardan y se vuelven a comprobar al exportar** (totales y densidades). Si no coinciden, se avisa antes de entregar.
7. **Identificadores = UUID generados en el dispositivo** (registro y cada fila hija): crear sin conexión y reintentar no duplica.
8. **Nada se borra de verdad:** borrar = marcar `eliminado_en`. Se exporta sin los eliminados.
9. **Las fotos no van en la base de datos:** van a Storage y el registro guarda su ruta.

## Tablas (ficha de muestreo de saltamontes, 20 m²)
| Tabla | Una fila por | Se enlaza por |
|---|---|---|
| `muestreos` | punto de muestreo | `id_muestreo` (clave) |
| `saltamontes_especies` | especie y estadio observados | `id_muestreo` → muestreos |
| `otras_especies` | otra especie marcada (aves, reptiles…) | `id_muestreo` → muestreos |
| `fotos` | foto | `id_muestreo` → muestreos |
Más una hoja `catalogos` (todos los códigos con su etiqueta) y un `diccionario` (qué significa cada columna, tipo, obligatoriedad y reglas). Ver el Excel de ejemplo.

## Cómo se guarda en Firestore
```
muestreos/{id_muestreo}          documento principal; las filas hijas van como arrays dentro del mismo documento:
  ...campos de la tabla muestreos
  saltamontes_especies: [ {id_fila, especie_codigo, estadio_codigo, animales_20m2, densidad_ind_m2, comportamiento_codigo}, … ]
  otras_especies:       [ {id_fila, familia_codigo, especie_codigo}, … ]
  fotos:                [ {id_foto, ruta_almacenamiento, fecha_hora}, … ]
formularios/{id}/versiones/{n}   definición de la ficha (JSON)
usuarios/{uid}                   rol, nombre
Storage: fotos/{id_muestreo}/{id_foto}.jpg · tracks/{uid}/{id_track}.gpx · capas/{id_capa}.geojson
```
Por qué un solo documento con arrays: se guarda **de una vez y sin conexión** (todo o nada), y una ficha nunca queda a medias. Una ficha pesa muy por debajo del límite de 1 MB por documento.
Al exportar, los arrays pasan a ser las tablas hijas, con `id_muestreo` como clave foránea.

## Reglas de validación (en la app, antes de dejar guardar como «completo»)
- Obligatorios según la ficha; condicionales (`estado_vegetacion` solo en PASTIZAL; `estado_cultivo` solo en CEREAL/OLIVAR_VINEDO; `comportamiento` si densidad ≥ 15 ind/m²).
- Coordenadas válidas; temperatura −10 a 55 °C; animales entero ≥ 0.
- Si `presencia_saltamontes = NO`: sin filas de especies y total = 0.
- Un `borrador` puede estar incompleto; solo los `completo` se exportan por defecto.

## Sincronización (sin conexión primero)
Local (IndexedDB) → cola de envío → Firestore. Fotos en cola aparte hacia Storage; al subir, se actualiza la ruta en el documento.
Regla de conflictos propuesta: gana el último cambio por documento, con la hora del servidor al llegar.

## Entregables al cliente
Excel con una hoja por tabla + `catalogos` + `diccionario`; CSV equivalente; y los puntos como capa GIS (GeoJSON/SHP) con los campos planos de `muestreos`.

## Por decidir
- **Nombre del punto** (`año-cuadrícula-secuencial`): ¿se genera solo y quién garantiza que no se repita con varios técnicos sin conexión?
- ¿Puede un técnico **editar una ficha ya enviada**? ¿Quién la valida?
- ¿Vincular cada punto con el **recinto SIGPAC** donde cae?
