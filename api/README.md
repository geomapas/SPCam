# api/ · API de SPCam (Azure Functions, Node + TypeScript)

Modelo de programación v4. Cada fichero de `src/functions/` registra un endpoint con `app.http(...)`.

| Endpoint | Qué hace | Acceso |
|---|---|---|
| `GET /api/salud` | Comprueba que la API responde | Anónimo (temporal, hasta añadir el login con Entra) |

## Compilar
    npm install
    npm run build

La carpeta `dist/` y `node_modules/` no se suben al repositorio (están en `.gitignore`).
