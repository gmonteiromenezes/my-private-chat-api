# Agentes — Grok Bot e Cursor

A mesma instrução de cada papel vale no **Grok Bot** e no **Cursor**. Não duplique regras: a fonte da verdade é o repo.

- Projeto, decisões, donos e convenções: `AGENTS.md`
- ADRs: `docs/decisions/README.md`
- Rules do Cursor: `.cursor/rules/` (`project.mdc` sempre ativo; um `.mdc` por papel)
- Papel completo (missão, o que é/não é, checklist, prompt): `docs/agents/<papel>.md`

## Papel / Grok / Cursor / doc

| Papel | Agente no Grok Bot | Rule no Cursor | Doc |
| --- | --- | --- | --- |
| Team Lead | MPC Team Lead | `.cursor/rules/team-lead.mdc` | [team-lead.md](team-lead.md) |
| Frontend | MPC Frontend Developer | `.cursor/rules/frontend.mdc` | [frontend.md](frontend.md) |
| Backend | MPC Backend Developer | `.cursor/rules/backend.mdc` | [backend.md](backend.md) |
| DBA | MPC DBA | `.cursor/rules/dba.mdc` | [dba.md](dba.md) |
| Designer | MPC Designer | `.cursor/rules/designer.mdc` | [designer.md](designer.md) |
| Security | MPC Security | `.cursor/rules/security.mdc` | [security.md](security.md) |
| DevOps | MPC DevOps | `.cursor/rules/devops.mdc` | [devops.md](devops.md) |
| Reviewer | MPC Reviewer | `.cursor/rules/reviewer.mdc` | [reviewer.md](reviewer.md) |

## Como alternar entre Grok e Cursor

A fonte da verdade é o **repo**: `AGENTS.md`, ADRs, `.cursor/rules/` e estes docs. O estado do trabalho fica em **PRs, branches, issues e ADRs** — nunca só no chat.

Ao trocar de ferramenta (Grok Bot ↔ Cursor, ou um papel pelo outro):

1. Deixe uma **nota de passagem** na descrição do PR ou numa issue: o que foi feito, o que falta, decisões pendentes. A nota **nunca** pode ter segredos, chaves, plaintext de mensagens nem dados pessoais: o repo é público.
2. No Cursor, acione o papel com `@` na rule correspondente (por exemplo `@team-lead`) **ou** cole o prompt curto no final de `docs/agents/<papel>.md`.
3. No Grok Bot, use o agente com o nome da tabela acima. Ele deve seguir o mesmo `docs/agents/<papel>.md`.

Quem pega o trabalho lê a nota, o PR/issue e os docs do papel — não o histórico do chat.

## Fluxo de trabalho

1. **MPC Team Lead** planeja, quebra em tarefas pequenas e atribui.
2. O **dono** abre um PR pequeno e focado (branches a partir de `master`; Conventional Commits). Marca como pronto **uma vez**.
3. **MPC Reviewer** revisa **uma vez**, quando estiver pronto. O que tocar criptografia, chaves, autenticação ou metadados vai também ao **MPC Security**.
4. **Gustavo Menezes** é o único que aprova e faz merge.

Designer só entra em marcos de UI (o Team Lead chama). Ninguém além do Gustavo faz merge. Mensagens curtas; sem status que ninguém pediu; só acionar um colega quando houver trabalho real. Trabalho em português.
