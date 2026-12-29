# my-private-chat-api

Backend do My Private Chat em NestJS, PostgreSQL e WebSocket. Faz a entrega de mensagens cifradas ponta a ponta sem nunca ter acesso ao conteúdo.

O servidor é um **relay de ciphertext**: aceita, armazena e entrega blobs cifrados e chaves públicas. Chaves privadas nunca saem do aparelho.

## Requisitos

- Node.js `^22.12 || ^24 || >=26` (requisito do Vitest neste scaffold)

## Como rodar

```bash
cp .env.example .env
npm install
npm run start:dev
```

Health: `GET http://localhost:3000/health`

## Scripts

| Script | Descrição |
| --- | --- |
| `npm run lint` | ESLint + Prettier |
| `npm run build` | Compila TypeScript |
| `npm test` | Testes unitários |
| `npm run test:e2e` | Testes e2e |

## Fora deste scaffold

Schema/banco, autenticação, WebSocket de mensagens e push dependem de ADRs ainda não feitos (`AGENTS.md`).
