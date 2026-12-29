# My Private Chat — API

App mobile de chat com criptografia ponta a ponta (E2E). O servidor **nunca** lê mensagens: só armazena e entrega blobs cifrados e chaves **públicas**. Guardar o mínimo de metadados.

v1: apenas chat 1:1 (sem grupos). Público inicial: uso pessoal e de amigos.

## Arquitetura (alto nível)

- **App** (`my-private-chat-app`, Ionic + Angular + Capacitor) ↔ **API** (este repo, Node.js + NestJS + PostgreSQL + WebSocket) via HTTPS e WebSocket.
- O servidor é um **relay de ciphertext**. Chaves privadas **nunca** saem do aparelho.
- Dois repositórios públicos (portfólio): `my-private-chat-api` (este) e `my-private-chat-app`.

## Decisões já tomadas

- E2E: servidor não acessa conteúdo; só ciphertext e chaves públicas.
- Guardar o mínimo de metadados.
- v1 só 1:1; sem grupos.
- Stack da API: Node.js, NestJS, PostgreSQL, WebSocket.
- PostgreSQL em vez de MongoDB: consistência transacional e auditabilidade.
- Repos públicos; sem segredos no git.

## Decisões pendentes

Lista **única**, idêntica à do app. Ainda sem ADR. Cada item entra em PR próprio, com o MPC Security — **não escolher** nestes docs:

- **Protocolo/biblioteca de criptografia** — a escolha recairá sobre biblioteca estabelecida e auditada; cripto caseira é vedada.
- **Modelo de pré-chaves e vínculo de dispositivos**
- **Política de retenção** — inclui o que conta como “entregue” com vários dispositivos e o prazo de backups.
- **Autenticação e sessões**
- **Verificação de contatos**
- **Rotação de chaves**
- **Backup de chaves**
- **LGPD**

## Dono de quê

| Papel | Responsabilidade |
| --- | --- |
| MPC Team Lead | Planeja e atribui. **Não escreve código de feature.** |
| MPC Backend Developer | Dono deste repo: API NestJS, HTTPS, WebSocket, relay de ciphertext. |
| MPC DBA | Schema PostgreSQL e migrations. |
| MPC Frontend Developer | App (`my-private-chat-app`). Neste repo, só contratos de API. |
| MPC Designer | UX/UI do app. Neste repo, só se um contrato de API exigir. |
| MPC Security | Qualquer design que toque criptografia, chaves, autenticação ou metadados. |
| MPC DevOps | CI, deploy, secrets, observabilidade e backups (sem conteúdo em logs, métricas, tracing, analytics, crash reports, push ou backups). |
| MPC Reviewer | Revisa cada PR **uma vez**, quando estiver pronto. |
| Gustavo Menezes | **Único** a aprovar e fazer merge. |

## Agentes (Grok e Cursor)

Como alternar entre Grok Bot e o editor Cursor, tabela papel / agente / rule / doc, e o fluxo de trabalho: `docs/agents/README.md`. Um arquivo por papel em `docs/agents/`.

## Convenções

- PRs **pequenos e focados**. Um assunto por PR.
- PRs que alteram código, schema ou comportamento **incluem testes**. PRs só de docs ou ADR não precisam.
- Decisões grandes em PRs próprios, como ADRs em `docs/decisions/NNNN-titulo-em-kebab.md`. Código que **depende** de uma decisão pendente espera o ADR aceito; o resto segue. O PR do ADR não mistura implementação.
- Conventional Commits (`feat:`, `fix:`, `docs:`, `chore:`, …).
- Branches a partir de `master`.
- Ninguém faz merge além do Gustavo.
- MPC Reviewer revisa cada PR uma vez quando o autor marcar como pronto.
- MPC Security participa de qualquer design que toque criptografia, chaves, autenticação ou metadados.
- Repo público: **nunca** commitar segredos, chaves, tokens ou `.env`. Usar `.env.example`.
- Conteúdo, plaintext, chaves e metadados desnecessários nunca em logs, métricas, tracing, analytics, crash reports, payloads de push ou backups. Push: só identificador opaco ou sem payload; nunca conteúdo, remetente ou id de conversa.
