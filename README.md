# QA Release Tracker — CI/CD Learning Lab

Aplicación **Full-Stack** (Frontend Vite + API REST Node 22 + TypeScript sin dependencias externas en runtime) construida para aprender, entender y demostrar un **pipeline CI/CD real de 5 etapas con Quality Gates** en GitHub Actions.

## Arquitectura del Pipeline CI/CD

```mermaid
flowchart LR
  P["Push / Pull Request"] --> S1["Stage 1: Typecheck + Lint + Unit Tests (85%+)"]
  S1 --> S2["Stage 2: API Integration Tests"]
  S2 --> S3["Stage 3: Full-Stack Build + Playwright E2E"]
  S3 --> S4["Stage 4: Docker Build + /api/health"]
  S4 -->|"Solo si main + push + TODO PASS"| S5["Stage 5: Deploy a GitHub Pages (CD)"]
```

Cada etapa usa `needs:` en [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml): **si un solo test falla, el pipeline se detiene y bloquea el despliegue automáticamente**.

## Funcionalidades de la app
- **Release Gate en vivo (`GO` / `NO-GO`):** bloquea la release si hay algún bug `P0` abierto o `3+` bugs `P1` abiertos.
- **API REST real:** `GET /api/health`, `GET /api/release-gate`, `POST /api/bugs`, `PATCH /api/bugs/:id`, `DELETE /api/bugs/:id`, `POST /api/reset`.
- **Fallback automático `STATIC DEMO`:** si se despliega solo el frontend (por ejemplo en GitHub Pages sin backend), usa `localStorage` + la misma lógica compartida de `src/shared/gatekeeper.ts`.

## Comandos locales

```bash
npm install

# Ejecutar cada etapa por separado
npm run typecheck    # TypeScript strict
npm run lint         # ESLint con 0 warnings
npm run test:unit    # Vitest + reporte de cobertura (umbral 85%)
npm run test:api     # Pruebas de integración contra la API HTTP real
npm run build        # Compila frontend (dist/client) y backend (dist/server)
npm run test:e2e     # Playwright E2E con servidor real y capturas

# Ejecutar TODO el pipeline local de una vez
npm run test:all
```

### Modo desarrollo
```bash
npm run dev:server   # API en http://127.0.0.1:3001
npm run dev:client   # UI en http://127.0.0.1:5173 (proxy hacia /api)
```

### Docker
```bash
docker build -t qa-release-tracker .
docker run -p 3001:3001 qa-release-tracker
```

## Cómo practicar un Quality Gate real en GitHub
1. Crea una rama nueva: `git checkout -b feat/break-gate`
2. Rompe a propósito una regla en `src/shared/gatekeeper.ts` (por ejemplo, cambia `openBlockers > 0` por `openBlockers > 99`).
3. Haz `push` y abre un **Pull Request** hacia `main`.
4. Verás cómo **Stage 1** falla y bloquea automáticamente los stages siguientes (y el deploy).
5. Corrige la línea, haz `push` a tu rama y observa cómo el pipeline pasa completo a verde.
6. Haz merge a `main` para disparar **Stage 5 (CD)**.
