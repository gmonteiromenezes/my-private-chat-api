# Decisões de arquitetura (ADRs)

Decisões grandes (stack, protocolo, modelo de dados, autenticação, retenção, etc.) vivem aqui, cada uma em um PR **só de decisão**. Assim a documentação não bloqueia código.

## Formato

Um arquivo por decisão:

```
docs/decisions/NNNN-titulo-em-kebab-case.md
```

- `NNNN` — número sequencial com 4 dígitos (`0001`, `0002`, …).
- `titulo-em-kebab-case` — curto e descritivo, em português.

Modelo:

```markdown
# NNNN. Título

- Status: proposta | aceita | substituída | rejeitada
- Data: AAAA-MM-DD
- Autores: papéis ou nomes

## Contexto

Por que a decisão é necessária.

## Decisão

O que foi escolhido — e o que foi explicitamente recusado.

## Consequências

Efeitos positivos, negativos e trabalho que passa a ser necessário.
```

Não misture implementação no mesmo PR do ADR. Código que depende da decisão vem depois, referenciando o arquivo.
