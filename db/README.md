# db/ · Scripts SQL de SPCam (Azure SQL Database)

Orden de ejecución: `000` → `001` → `002` → `003` → `004` → `005` → `006`–`009` → `010` → `011` → `012` → `013` → `014` → `015` → `900`.

- Todos son **idempotentes**: se pueden repetir sin romper nada. Cada uno se registra en `esquema_version`.
- **Un script ya aplicado no se edita.** Un cambio nuevo = script nuevo con el número siguiente (igual que el esquema Dexie).
- No usan `GO`: se pueden pegar tal cual en el *Query editor* del portal de Azure (o en SSMS / Azure Data Studio).
- `010` y `900` llevan una variable al principio que hay que editar antes de ejecutar. No se guarda ningún correo real en el repo.
- `900` crea el usuario de la Function (identidad administrada) con `db_datareader` + `db_datawriter`. Hay que ejecutarlo conectado con una cuenta **Entra** que sea administradora del servidor.

Cómo ejecutar en el portal: SQL databases → tu base de datos → **Query editor (preview)** → iniciar sesión con Entra ID → pegar el script → **Run**. Si pide permitir tu IP, acepta.

## pruebas/
Scripts de **comprobación**, no de esquema: no se numeran, no se registran en `esquema_version` y terminan en `ROLLBACK` (no dejan datos).
- `probar_guardado_registro.sql`: ejecuta dos veces el lote SQL de `PUT /api/registros/{id}` con un registro de prueba de `LANGOSTA_2026` v2. Se regenera si cambia `LOTE_GUARDAR_REGISTRO` (`api/src/domain/registros.ts`).
