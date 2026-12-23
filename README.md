# plataforma

Plataforma de capacitación en prevención de lavado de dinero (PLD) por tipo de sujeto obligado, sobre Cloudflare Workers y D1.

## Para empezar

```
npm install
npm run db:migrate:local
npm run db:seed:local
npm run dev
```

Abre http://localhost:8787. Las instrucciones completas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Publicar en Cloudflare (pendiente)

1. Crear la base: `npx wrangler d1 create plataforma-instituto` y poner el `database_id` en `wrangler.jsonc`.
2. Aplicar migraciones: `npm run db:migrate:remote`.
3. Conectar este repositorio en Workers & Pages → Workers Builds para publicar cada cambio de forma automática.
