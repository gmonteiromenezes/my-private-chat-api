# Protocolo e biblioteca de criptografia E2E para chat 1:1

## Status

Proposto

## Data

2026-12-29

## Contexto

O My Private Chat é um app mobile de chat 1:1 com criptografia ponta a ponta (E2E). O cliente é Ionic + Angular + Capacitor; a API é Node.js + NestJS + PostgreSQL + WebSocket. O servidor **nunca** lê mensagens: só armazena e entrega blobs cifrados e chaves **públicas**, e guarda o mínimo de metadados. As chaves privadas nunca saem do aparelho. No cliente, a chave privada de identidade fica protegida pelo Keychain (iOS) / Keystore (Android); o restante do material privado e o estado do protocolo serializados pela biblioteca ficam, por exceção explícita, em um banco local cifrado e excluído de backups, cuja chave de cifra é guardada no Keychain/Keystore (ver Decisão).

A lista única de decisões pendentes em `AGENTS.md` (idêntica nos dois repos) começa por **protocolo/biblioteca de criptografia**, com a regra de usar biblioteca estabelecida e auditada e de vedar cripto caseira. O modelo de pré-chaves, o schema e os contratos de API que dependem dessa escolha esperam este ADR.

Esta revisão substitui a proposta anterior, baseada na libsignal, em razão das decisões do Gustavo:

- A licença **AGPL não é aceita**. Os dois repos continuam públicos, open source e sob **MIT**, e o app combinado precisa sair sob licença permissiva.
- Por ora o app não será publicado nas lojas (uso pessoal e de amigos), mas a escolha não pode impedir uma publicação futura na App Store ou no Google Play.
- É aceitável manter um plugin nativo em Swift e Kotlin.
- Proteção pós-quântica (PQ) no handshake basta para a v1. Protocolo sem PQ só é aceitável se justificado neste ADR.

Outras restrições:

- Chat 1:1 assíncrono (o destinatário pode estar offline), v1 sem grupos. A v1 é **somente iOS e Android**.
- Cifrar e decifrar **somente no aparelho**; nada de material privado na camada JS/WebView. O plaintext só pode existir na camada JS/WebView em memória, para digitação e exibição na UI; é proibido persisti-lo nessa camada.
- O servidor é relay de ciphertext e diretório de chaves públicas; não implementa criptografia de mensagem.
- Nada de protocolo, handshake ou ratchet montado por nós a partir de primitivas.

## Opções consideradas

Fatos verificados em 2026-12-29.

### 1. MLS (RFC 9420) via OpenMLS

[MLS](https://www.rfc-editor.org/rfc/rfc9420.html) é um padrão IETF (RFC 9420) para mensageria assíncrona com sigilo futuro e segurança pós-comprometimento. Os membros publicam `KeyPackage`s assinados, que permitem iniciar uma conversa enquanto o destinatário está offline. A [arquitetura do MLS](https://www.rfc-editor.org/rfc/rfc9750.html) separa o serviço de distribuição e entrega (Delivery Service), que só distribui chaves públicas e mensagens, da autenticação das identidades.

- **Licença:** [OpenMLS](https://github.com/openmls/openmls) é **MIT** ([Cargo.toml](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/Cargo.toml)); os provedores de criptografia e de armazenamento SQLite também são MIT.
- **Auditoria:** [avaliação independente da SRLabs](https://blog.openmls.tech/SRL-OpenMLS_security_assurance_assessment.pdf), financiada pela Sovereign Tech Agency, relatório final de março de 2026. Encontrou oito problemas, de gravidade alta a informativa; segundo o relatório, os desenvolvedores corrigiram todos os problemas de segurança. O relatório não menciona as suítes pós-quânticas, portanto não confirma que elas foram auditadas.
- **Manutenção:** mantido pela Phoenix R&D e pela CE Labs. A versão publicada mais recente é a **0.10.0**, de 2026-12-22 ([crates.io](https://crates.io/crates/openmls)).
- **Bindings:** não há binding oficial para Swift ou Kotlin. A documentação oficial lista iOS e Android (aarch64-apple-ios, aarch64-linux-android etc.) entre os alvos compilados no CI, mas sem testes nesses alvos ([README](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/README.md)). É possível criar uma ponte com [UniFFI](https://github.com/mozilla/uniffi-rs), que gera bindings Swift e Kotlin a partir de Rust.
- **Pós-quântico:** há suítes puras e híbridas com ML-KEM, do rascunho IETF [draft-ietf-mls-pq-ciphersuites](https://datatracker.ietf.org/doc/draft-ietf-mls-pq-ciphersuites/), atrás da feature `draft-ietf-mls-pq-ciphersuites`, desativada por padrão ([types.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/traits/src/types.rs), [provider.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls_rust_crypto/src/provider.rs)). Entre elas está `MLS_128_MLKEM768X25519_AES128GCM_SHA256_Ed25519`, que combina ML-KEM-768 e X25519. O rascunho ainda não é RFC (revisão 09, de 2026-12-23, em avaliação na IESG). Os identificadores dessas suítes mudaram recentemente, e o [changelog](https://github.com/openmls/openmls/blob/main/CHANGELOG.md) avisa que ainda podem mudar. No provedor RustCrypto, a feature ativa a opção `experimental` do `hpke-rs-rust-crypto`.
- **1:1 como grupo de dois:** o MLS é definido para um grupo de membros e permite criar um grupo, adicionar um único participante e conversar. A introdução da RFC 9420 cita o Double Ratchet como solução comum para duas partes, mas não impõe um tamanho mínimo de grupo maior que dois. É razoável para a v1, desde que o cliente garanta exatamente dois participantes.

Prós: licença permissiva; padrão aberto; auditoria pública recente; única opção permissiva e auditada encontrada com handshake PQ integrado; `KeyPackage` é assinado e validado pela própria biblioteca; serve de base para grupos futuros.
Contras: mais complexo que um protocolo exclusivamente 1:1 (commits, épocas, ordenação); suítes PQ ainda em rascunho; ponte nativa própria; MLS assina as mensagens e não promete o mesmo nível de negabilidade (*deniability*) do Signal ([RFC 9750, seção 8.2.3](https://www.rfc-editor.org/rfc/rfc9750.html#section-8.2.3)).

### 2. vodozemac / Olm (Matrix)

[vodozemac](https://github.com/matrix-org/vodozemac) implementa em Rust o Olm (Double Ratchet 1:1) e o Megolm (grupos) do Matrix.

- **Licença:** **Apache-2.0**.
- **Auditoria:** [auditoria pública da Least Authority em 2022](https://matrix.org/media/Least%20Authority%20-%20Matrix%20vodozemac%20Final%20Audit%20Report.pdf); o README informa que não houve achados significativos.
- **Manutenção:** versão **0.12.0**, de 2026-12-02 ([releases](https://github.com/matrix-org/vodozemac/releases)), com correções de segurança recentes.
- **Bindings:** o próprio crate não tem binding oficial para Swift/Kotlin. O [matrix-rust-sdk](https://github.com/matrix-org/matrix-rust-sdk) usa vodozemac e publica o [`matrix-sdk-crypto-ffi`](https://github.com/matrix-org/matrix-rust-sdk/tree/main/bindings/matrix-sdk-crypto-ffi) (Apache-2.0), baseado em UniFFI, para Android/Kotlin e iOS. Esse binding expõe o `matrix-sdk-crypto`, que segue o modelo de eventos do Matrix; usá-lo fora do Matrix traria dependência desse modelo. O caminho mais direto seria uma ponte UniFFI própria sobre o vodozemac.
- **Pós-quântico:** a versão publicada **não** tem PQ no handshake. O Olm usa 3DH com X25519. O [PR #120](https://github.com/matrix-org/vodozemac/pull/120), que adiciona PQXDH, continua aberto como rascunho e incompleto. Em 2026-12-04, a issue [matrix-spec#2492](https://github.com/matrix-org/matrix-spec/issues/2492) registrou a proposta de mudar para PQXDH, ainda dependente de limpeza do código e de especificação; ver também o [panorama pós-quântico do Matrix](https://github.com/matrix-org/matrix-spec/issues/2491). Não há data para uma versão estável. A API de baixo nível `low-level-api`, que permite iniciar uma sessão a partir de material externo, existe, mas montar um handshake PQ em cima dela seria criar um protocolo próprio.

Prós: projetado para 1:1, simples, assíncrono, com fallback para quando acabam as chaves de uso único; licença permissiva; usado em produção pelo Matrix.
Contras: sem PQ; auditoria de 2022; fora do Matrix, a autenticação das chaves de uso único dependeria da integração feita por nós, porque `create_outbound_session` recebe diretamente a chave de identidade e a chave de uso único ([account/mod.rs](https://github.com/matrix-org/vodozemac/blob/0.12.0/src/olm/account/mod.rs)).

### 3. Wire core-crypto

[core-crypto](https://github.com/wireapp/core-crypto) é a biblioteca da Wire para MLS e Proteus, com armazenamento cifrado e bindings móveis via UniFFI. Está ativa (`v12.0.0`, 2026-12-14). O repositório é **GPL-3.0-only** ([LICENSE](https://github.com/wireapp/core-crypto/blob/main/LICENSE), [Cargo.toml](https://github.com/wireapp/core-crypto/blob/main/Cargo.toml)); só alguns componentes separados usam MPL-2.0. **Recusada** pela licença.

### 4. mls-rs (AWS Labs)

[mls-rs](https://github.com/awslabs/mls-rs) é outra implementação de MLS, **Apache-2.0 ou MIT**, ativa (crate `0.58.2` em 2026-12-19), com bindings UniFFI próprios no repositório. A [documentação oficial](https://awslabs.github.io/mls-rs/) diz que a biblioteca ainda **não recebeu auditoria de segurança completa** por terceiros, e a tabela de provedores lista apenas as suítes clássicas. **Recusada** por não atender ao requisito de biblioteca auditada.

### 5. Implementações antigas e outras do Signal Protocol

As bibliotecas antigas da Signal são **GPL-3.0** e estão arquivadas: [libsignal-protocol-java](https://github.com/signalapp/libsignal-protocol-java), [libsignal-protocol-c](https://github.com/signalapp/libsignal-protocol-c) e [libsignal-protocol-javascript](https://github.com/signalapp/libsignal-protocol-javascript). Forks dessas bibliotecas herdam a mesma licença, salvo relicenciamento pelos detentores dos direitos. **Recusadas** por licença, abandono e ausência de PQ.

### 6. libsodium, Apple CryptoKit e Google Tink

[libsodium](https://doc.libsodium.org/) (ISC), [Apple CryptoKit HPKE](https://developer.apple.com/documentation/cryptokit/hpke) e [Google Tink](https://github.com/tink-crypto/tink-java) (Apache-2.0) oferecem primitivas de criptografia. HPKE fornece cifragem de chave pública, mas nenhuma delas fornece um protocolo completo de mensageria assíncrona com sessões, pré-chaves, ratchet e tratamento de replay. Montá-lo seria cripto caseira. **Recusadas.**

### 7. libsignal oficial

A [libsignal](https://github.com/signalapp/libsignal) implementa PQXDH e Triple Ratchet e foi a recomendação técnica da versão anterior deste ADR. Ela é **AGPL-3.0** ([LICENSE](https://github.com/signalapp/libsignal/blob/v0.110.0/LICENSE)), o que exigiria distribuir o app combinado sob AGPL. O Gustavo decidiu não aceitar a AGPL e manter o app combinado sob licença permissiva; por isso a libsignal está **recusada**, sem relação com problema técnico de segurança.

## Decisão

**Proposta:** adotar o **MLS (RFC 9420)** com a biblioteca **OpenMLS 0.10.0 ou posterior**, usando obrigatoriamente a suíte híbrida pós-quântica `MLS_128_MLKEM768X25519_AES128GCM_SHA256_Ed25519`, executada **no código nativo** por um **plugin Capacitor próprio**.

Cada conversa 1:1 é um grupo MLS interno com **exatamente dois participantes**. Isso não cria a funcionalidade de grupos na v1: o plugin não expõe operação para adicionar um terceiro participante. O cliente confere, ao entrar na conversa e a cada mudança de época, que os participantes são somente ele e o contato esperado, com a suíte definida; caso contrário, rejeita.

A escolha do OpenMLS em vez do vodozemac se deve principalmente ao pós-quântico: ele atende desde a v1 ao requisito de PQ no handshake, sem construir handshake próprio, e tem auditoria mais recente. O custo é uma integração mais trabalhosa.

Não há fallback para suíte clássica, para outra suíte ou para envio sem criptografia.

Antes de implementar o restante, um protótipo nativo em iOS e Android deve confirmar: compilação do OpenMLS com a feature PQ, criação de conversa de dois participantes com `KeyPackage` de uso único e de último recurso, armazenamento cifrado e envio nos dois sentidos. Esse protótipo não é feito neste PR.

### Arquitetura no cliente

- Uma crate Rust própria encapsula o OpenMLS e usa **UniFFI** para gerar bindings **Swift** (iOS) e **Kotlin** (Android). O plugin Capacitor chama esses bindings. Não usar bindings de terceiros sem revisão. A crate Rust contém apenas integração e controle de fluxo; toda a criptografia fica no OpenMLS e em seus provedores.
- Usar o provedor `openmls_rust_crypto`, salvo se o protótipo mostrar problema, caso em que outro provedor oficial do OpenMLS pode ser escolhido com revisão do MPC Security.
- Configurar explicitamente `PURE_CIPHERTEXT_WIRE_FORMAT_POLICY`, para enviar e aceitar somente mensagens MLS cifradas, além do `Welcome` inicial, que já protege suas chaves ([config.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/group/mls_group/config.rs)). Ativar a extensão `ratchet_tree` para que o `Welcome` leve o necessário para entrar na conversa.
- A camada Angular/JS só envia ao plugin **plaintext local** (a mensagem digitada) e recebe **plaintext local** (a mensagem decifrada) e **dados públicos ou cifrados** (chaves públicas, `KeyPackage`s, ciphertext). Chaves privadas e estado do protocolo **nunca** atravessam a ponte para o WebView. O plaintext pode existir em memória na camada JS enquanto é digitado ou exibido, mas não pode ser persistido nessa camada.
- **Plataformas:** a v1 é **somente iOS e Android**. No browser e em `ionic serve`, o plugin **falha fechado**: as operações de criptografia retornam erro, sem fallback para WebAssembly (incluindo `openmls-wasm`), JavaScript ou envio sem criptografia. A UI pode ser desenvolvida no browser com dados simulados, sem gerar nem usar chaves reais.
- Desativar em todos os builds as features de depuração do OpenMLS que registram chaves ou conteúdo (`crypto-debug`, `content-debug`).

### Início e andamento da conversa

1. Cada aparelho gera sua chave de assinatura de identidade e publica essa chave pública e vários `KeyPackage`s públicos, assinados por ela.
2. Quem inicia a conversa obtém um `KeyPackage` do contato. O cliente nativo valida assinatura, validade e suíte com o OpenMLS e confere se a chave de assinatura corresponde à identidade esperada do contato.
3. O iniciador cria o grupo MLS e adiciona o contato. Envia o `Welcome` e, em seguida, as mensagens cifradas.
4. O destinatário entra na conversa com o `Welcome` ([criação](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/group/mls_group/creation.rs)) e confere os participantes. O OpenMLS apaga o material privado de um `KeyPackage` de uso único ao processar o `Welcome`.
5. As mensagens seguintes usam `create_message` e `process_message`. Renovações periódicas de chaves usam `self_update`, com frequência definida no ADR de rotação.

### Armazenamento de chaves no cliente

- Todo o material privado e o estado do protocolo ficam no lado nativo. A chave privada de identidade fica no **Keychain (iOS)** e, no **Android**, é protegida pelo **Keystore**; em ambos os casos, fica fora de backups. Se a integração exigir que o provedor do OpenMLS também grave a chave de assinatura, essa cópia só pode existir no banco cifrado abaixo.
- **Exceção explícita para o estado serializado:** o OpenMLS persiste grupos, épocas e `KeyPackage`s privados por meio da interface `StorageProvider`. Esse estado e o histórico local de mensagens podem ficar em um **banco local cifrado**, acessado somente pelo código nativo. A proposta é usar o `openmls_sqlite_storage`, que recebe uma conexão `rusqlite` ([storage_provider.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/sqlite_storage/src/storage_provider.rs)); esse provedor não cifra os dados por conta própria. A conexão deve usar **SQLCipher** (edição comunitária, [licença BSD](https://github.com/sqlcipher/sqlcipher/blob/master/LICENSE.md)), com a chave de cifra guardada no Keychain (iOS) / Keystore (Android). A compatibilidade de compilação do SQLCipher com esse provedor em iOS e Android deve ser confirmada no protótipo. Nunca abrir o banco sem cifra; se a chave não estiver disponível, falhar.
- O banco e as chaves que o protegem ficam **excluídos de backups** do sistema e da nuvem (no iOS, excluir o banco do backup e usar acessibilidade `ThisDeviceOnly` no Keychain; no Android, usar `noBackupFilesDir` e regras de exclusão de backup e transferência). Essa é a única exceção à regra "só Keychain/Keystore" do `AGENTS.md` e das regras do app, que devem ser atualizados no repo do app antes da implementação.
- Cada operação de cifra ou decifra grava **na mesma transação** o novo estado do protocolo, o consumo de chaves e a mensagem resultante, antes de enviar o ciphertext ou mostrar o plaintext.

### Dispositivos

**Comportamento provisório da v1**, até os ADRs de dispositivos e de backup: cada conta tem **um único aparelho**. Se o usuário perder o aparelho, cria uma **nova identidade**, sem recuperar as chaves nem o histórico anteriores; os contatos veem isso como troca de identidade.

### Papel do servidor (NestJS + PostgreSQL)

O servidor atua só como **diretório de chaves públicas** e **relay de ciphertext**:

- Guarda e entrega apenas material **público**: chave pública de identidade (chave de assinatura), `KeyPackage`s de uso único e um `KeyPackage` de último recurso por aparelho, todos assinados pelo próprio aparelho.
- Um usuário autenticado só publica chaves para a própria conta.
- A entrega de um `KeyPackage` de uso único deve ser **atômica** no PostgreSQL: ele é removido do estoque no mesmo ato em que é entregue, e nunca é entregue a dois solicitantes.
- **Esgotamento:** se não houver `KeyPackage` de uso único válido, o servidor entrega o **`KeyPackage` de último recurso**, previsto na [RFC 9420, seção 16.8](https://www.rfc-editor.org/rfc/rfc9420.html#section-16.8). A conversa continua cifrada com a mesma suíte PQ, mas reutilizar esse `KeyPackage` reduz o sigilo futuro inicial. Se também não houver `KeyPackage` de último recurso válido, o servidor retorna erro e nenhuma conversa é iniciada.
- **Reposição:** o aparelho consulta quantos `KeyPackage`s restam e publica novos quando o estoque estiver baixo ou perto de expirar. Depois de usar o `KeyPackage` de último recurso, o aparelho o substitui e faz uma atualização de chaves na conversa assim que possível, como recomenda a [RFC 9750](https://www.rfc-editor.org/rfc/rfc9750.html#section-5.1). A busca de `KeyPackage`s exige autenticação e tem limite de taxa. Quantidades, prazos e limites ficam para o ADR de modelo de pré-chaves.
- Recebe, armazena e entrega **`Welcome` e ciphertext** por HTTPS/WebSocket. O servidor não instala o OpenMLS e não interpreta o conteúdo das mensagens.
- **Ordenação e início simultâneo:** o envelope externo de transporte contém apenas os identificadores mínimos de entrega. Para mudanças de época, inclui também um identificador opaco da conversa e o número da época. O servidor aceita atomicamente **uma única conversa ativa por par de contas**: se os dois usuários iniciarem a conversa ao mesmo tempo, o que perder descarta localmente a conversa que criou, entra na conversa do outro e cifra nela, novamente, as mensagens pendentes. Para atualizações, o servidor aceita atomicamente **um único commit por conversa e época**; o commit rejeitado não é mesclado pelo cliente, que descarta o estado pendente e processa o commit aceito. O cliente processa as mensagens de atualização na ordem definida pelo servidor.
- **Nunca** recebe, guarda ou registra chaves privadas, plaintext ou estado de sessão.
- Prazos de retenção do ciphertext e dos metadados **não** são definidos aqui (ADR de retenção).

### Verificação de contato

Sem verificação de identidade, um servidor malicioso ou comprometido pode **trocar a chave de identidade** de um contato e fazer um ataque de intermediário (MITM): a assinatura de um `KeyPackage` só prova que ele foi assinado pela chave de identidade contida nele, não que essa chave pertence ao contato. O MLS depende de uma camada de autenticação externa ao protocolo, e a RFC 9750 cita a comparação de impressões digitais pelos usuários como uma forma de fazê-la ([RFC 9750, seção 4](https://www.rfc-editor.org/rfc/rfc9750.html#section-4)).

**Antes de liberar o app para usuários**, é obrigatório decidir e implementar a verificação de contatos ou, no mínimo, um aviso visível de troca de identidade, sem aceitar silenciosamente uma chave nova. O ADR de verificação de contatos define a política e a UX; a base será a comparação fora de banda, por código numérico ou QR, das chaves públicas de assinatura dos dois participantes, usando um formato e uma implementação estabelecidos, sem inventar novo protocolo.

### Push

Mantém-se a regra já existente: push só com identificador opaco ou sem payload; nunca conteúdo, remetente ou id de conversa. O conteúdo é buscado e decifrado pelo app depois.

## Consequências

- Código de cripto, pré-chaves e contratos de API de chaves passa a depender deste ADR; só começa depois de ele ser **Aceito**.
- O app ganha uma crate Rust e um plugin Capacitor nativo (Swift no iOS, Kotlin no Android). A crate, a ponte UniFFI e a ponte JS passam por revisão do MPC Security.
- Fixar as versões com `Cargo.lock` e acompanhar mudanças do OpenMLS, que ainda está antes da versão 1.0.
- O código próprio e o app combinado continuam **MIT**. As licenças das dependências e seus avisos devem ser incluídos no app. O OpenMLS usa `hpke-rs`, e a ponte usa UniFFI; ambos são **MPL-2.0** ([hpke-rs](https://crates.io/crates/hpke-rs), [UniFFI](https://crates.io/crates/uniffi)). A MPL-2.0 tem copyleft apenas por arquivo: os arquivos MPL e suas modificações continuam sob MPL, mas podem ser combinados com outros códigos em uma obra maior distribuída sob outra licença ([MPL-2.0, seção 3.3](https://www.mozilla.org/en-US/MPL/2.0/)). Não modifica a licença do código próprio nem impede a publicação nas lojas. Usar essas dependências sem modificação e adicionar ao CI uma verificação de licenças (por exemplo, `cargo-deny`) que bloqueie GPL e AGPL.
- A API expõe endpoints de publicação e busca de chaves **públicas** e de relay de ciphertext; o MPC Backend e o MPC DBA desenham contratos e schema depois da aceitação.
- Testes de interoperabilidade entre iOS e Android, com a suíte PQ obrigatória, entram nos PRs de implementação.
- Os PRs de implementação incluem **testes negativos**: rejeição de `KeyPackage` com assinatura inválida, expirado ou de outra suíte; detecção e bloqueio de troca de identidade não aceita; rejeição de `Welcome` ou commit que inclua um terceiro participante; rejeição de replay (mensagem repetida e `Welcome` repetido, com `KeyPackage` de uso único e de último recurso); rejeição de mensagem cifrada adulterada; ausência de `KeyPackage` de uso único (uso do de último recurso e falha quando também não houver este); entrega concorrente de `KeyPackage`s no servidor sem duplicidade; início simultâneo de conversa e commits concorrentes; falha fechada no browser; e persistência atômica (falha no meio da gravação não deixa o estado do protocolo, a mensagem e o consumo de chave inconsistentes).

### Fora do escopo (ADRs futuros)

- Modelo de pré-chaves em detalhe (quantidades, validade, intervalos de reposição, `KeyPackage`s de último recurso) e **vínculo de dispositivos / multi-dispositivo**. Até lá, vale o comportamento provisório de um aparelho por conta.
- **Backup e restauração de chaves**. Até lá, perder o aparelho significa criar uma nova identidade, sem histórico.
- **Rotação de chaves**, incluindo a frequência de `self_update`.
- **Grupos** com mais de dois participantes (fora da v1).
- **Política de retenção** de ciphertext e metadados, incluindo backups.
- **Sealed sender** e outras medidas de **minimização de metadados**.
- **Autenticação e sessões**.
- **Verificação de contatos** (política e UX). Deve ser decidida, ao menos quanto ao aviso de troca de identidade, antes de liberar o app para usuários; não bloqueia a implementação inicial do plugin.
- **LGPD**.
- Assinaturas pós-quânticas.

### Riscos

- **Suíte PQ em rascunho:** a suíte escolhida depende de features opcionais do OpenMLS e de um rascunho IETF; os identificadores já mudaram e podem mudar de novo, quebrando a compatibilidade. Se isso ocorrer, a migração usa os mecanismos do próprio MLS, como `ReInit`, ou a criação de uma nova conversa com nova criptografia, preservando o histórico local. Todas as mensagens de transporte levam uma versão do envelope para permitir atualização coordenada dos apps. Não migrar para suíte clássica.
- **Escopo da auditoria:** a auditoria da SRLabs é de 2025–2026 e não indica cobertura das suítes PQ. Revisar o plugin e as dependências antes de liberar o app.
- **WebView:** a UI roda em WebView; XSS ou dependência comprometida poderia ler o plaintext exibido ou digitado. Mitigação: material privado nunca no JS; CSP restrita; cuidado com dependências.
- **MITM pelo servidor:** ver Verificação de contato.
- **Pós-quântico restante:** a suíte híbrida protege a confidencialidade contra quem grava agora para decifrar depois, mas a autenticação usa Ed25519 e não protege contra um adversário quântico ativo.
- **Complexidade e sincronização:** MLS exige mais controle de estado que o Olm; perda de ordem ou divergência de época pode impedir a leitura de mensagens. Mitigação: ordenação atômica no servidor e recriação da conversa quando não for possível recuperar, sempre verificando a mesma identidade.
- **Metadados:** o servidor continua sabendo quais contas se comunicam e quais envelopes iniciam ou atualizam conversas.
- **Licenças transitivas:** além do OpenMLS MIT, dependências como `hpke-rs` e UniFFI são MPL-2.0. Não modificar esses arquivos; conferir todas as dependências no CI.
- **Complexidade nativa:** manter build Rust para iOS e Android aumenta o custo de CI; o OpenMLS compila para esses alvos, mas não os testa no próprio CI.

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisões sobre licença, plataformas e pós-quântico; merge)
