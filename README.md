# plataforma

Plataforma de capacitación en prevención de lavado de dinero (PLD) por tipo de sujeto obligado, sobre Cloudflare Workers y D1.

## Para empezar

```
npm install
npm run db:migrate:local
npm run dev
```

Abre http://localhost:8787. Las instrucciones completas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Publicar en Cloudflare

El repositorio está conectado a Workers Builds en la cuenta del instituto: cada cambio en `main` aplica las migraciones pendientes de D1 y publica el Worker (`npm run deploy`).
