# Monorepo pronto para ser separado

Um repositório com pnpm workspaces (`apps/web`, `apps/api`, `services/*`), organizado para que qualquer app vire um repositório próprio no curto prazo sem reescrita. Regras: apps só conversam por HTTP; nenhum import entre pastas de apps; código compartilhado só em `packages/` e gerado a partir de contratos OpenAPI; cada app tem Dockerfile, `.env.example` e `tsconfig` próprios e compila sozinho. Sem Turborepo, para não ter mais uma ferramenta a desmontar.

O frontend é uma SPA em React + Vite, por decisão explícita de não usar Next.js.
