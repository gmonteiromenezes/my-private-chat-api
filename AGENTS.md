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
- PostgreSQL em vez de MongoDB: consistência e auditabilidade. (Necessidades prováveis — não decididas — incluem consumo atômico de pré-chaves de uso único e vínculo usuário-dispositivo, **se** o protocolo escolhido as exigir.)
- Repos públicos; sem segredos no git.

## Decisões pendentes

- **Protocolo e biblioteca de criptografia** — ainda não definidos. Serão escolhidos em um PR de decisão separado, com o MPC Security. Não assumir Signal, MLS, libsodium nem qualquer outra opção até esse ADR existir. Não modelar pré-chaves nem vínculo usuário-dispositivo até o ADR dizer que o protocolo usa isso.
- **Política de retenção** das mensagens no servidor (quando apagar ciphertext, se apagar após entrega, etc.). Princípio já válido: guardar o mínimo de metadados. A política em si espera ADR com o MPC Security.

## Dono de quê

| Papel | Responsabilidade |
| --- | --- |
| MPC Team Lead | Planeja e atribui. **Não escreve código.** |
| MPC Backend Developer | Dono deste repo: API NestJS, HTTPS, WebSocket, relay de ciphertext. |
| MPC DBA | Schema PostgreSQL e migrations. |
| MPC Frontend Developer | App (`my-private-chat-app`). Neste repo, só contratos de API. |
| MPC Designer | UX/UI do app. Neste repo, só se um contrato de API exigir. |
| MPC Security | Qualquer design que toque criptografia, chaves, autenticação ou metadados. |
| MPC DevOps | CI, deploy, secrets, observabilidade (sem conteúdo em logs, analytics, telemetria ou error tracking). |
| MPC Reviewer | Revisa cada PR **uma vez**, quando estiver pronto. |
| Gustavo Menezes | **Único** a aprovar e fazer merge. |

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
- **Nunca** enviar texto puro de mensagens, material de chave nem segredos em logs, analytics, telemetria ou error tracking — nem metadados além do mínimo operacional.
