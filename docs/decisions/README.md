# Decisões de arquitetura (ADRs)

Decisões grandes entram em **PRs próprios e pequenos**, um arquivo neste diretório. O formato é o **mesmo** nos dois repos (`my-private-chat-app` e `my-private-chat-api`).

ADRs existentes: [0001 — Protocolo e biblioteca de criptografia E2E para chat 1:1](0001-protocolo-e2e.md) (Proposto); [0002 — Autenticação e sessões](0002-autenticacao-e-sessoes.md) (Proposto). Pendentes (lista única em `AGENTS.md`): protocolo/biblioteca de cripto (biblioteca estabelecida e auditada; cripto caseira vedada); modelo de pré-chaves e vínculo de dispositivos; política de retenção (inclui o que conta como “entregue” com vários dispositivos e o prazo de backups); autenticação e sessões; verificação de contatos; rotação de chaves; backup de chaves; LGPD.

## Nome do arquivo

`NNNN-titulo-em-kebab.md` — número sequencial com 4 dígitos e slug em kebab-case.

Exemplo: `0001-protocolo-e2e.md`

## Seções obrigatórias

```markdown
# Título

## Status

Proposto | Aceito | Substituído por NNNN

## Data

AAAA-MM-DD

## Contexto

O problema e as restrições.

## Decisão

O que foi escolhido (e o que foi recusado, se útil).

## Consequências

O que passa a valer no código e nos PRs seguintes.

## Envolvidos

Papéis que participaram. MPC Security é obrigatório se a decisão tocar criptografia, chaves, autenticação ou metadados.
```

`Status`: `Proposto`, `Aceito` ou `Substituído por NNNN` (número do ADR que substitui).

## Regras

- Cada ADR em PR próprio e pequeno. Sem implementação no mesmo PR.
- Um ADR pendente **não** bloqueia código que não depende dele.
- Código que depende da decisão espera o ADR correspondente.
