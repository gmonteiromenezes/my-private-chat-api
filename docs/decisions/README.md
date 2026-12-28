# Decisões de arquitetura (ADRs)

Decisões grandes (protocolo, retenção, autenticação, modelo de dados, etc.) entram em **PRs próprios e pequenos**, um ADR por PR. Sem implementação no mesmo PR.

Código que **depende** de uma decisão pendente espera o ADR com status **Aceito**. O restante do trabalho segue.

Ainda não há ADRs de conteúdo. Pendentes conhecidos: protocolo/biblioteca de criptografia; política de retenção no servidor. Ambos exigem o MPC Security.

## Nome do arquivo

`NNNN-titulo-em-kebab.md` — número sequencial com 4 dígitos e slug em kebab-case.

Exemplo: `0001-protocolo-e2e.md`

## Seções (obrigatórias)

```markdown
# NNNN. Título

## Status

Proposto | Aceito | Substituído por NNNN

## Data

AAAA-MM-DD

## Contexto

O problema e as restrições.

## Decisão

O que foi escolhido (e o que foi rejeitado, se útil).

## Consequências

O que passa a valer no código e nos PRs seguintes.

## Envolvidos

Papéis (e nomes, se fizer sentido).
MPC Security é obrigatório se a decisão tocar criptografia, chaves, autenticação ou metadados.
```
