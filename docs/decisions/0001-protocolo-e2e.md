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
- **Auditoria:** [avaliação independente da SRLabs](https://blog.openmls.tech/SRL-OpenMLS_security_assurance_assessment.pdf), financiada pela Sovereign Tech Agency, realizada de 2025-10-16 a 2026-03-03, sobre o código até o commit `a3402f2`. A seção 3 do relatório limita o escopo aos crates `openmls`, `traits` e `basic_credential` e **exclui** os provedores de criptografia e de armazenamento. Encontrou oito problemas, de gravidade alta a informativa; segundo o relatório, os desenvolvedores corrigiram todos os problemas de segurança. A auditoria **não cobre** a suíte PQ escolhida: no [commit auditado](https://github.com/openmls/openmls/blob/a3402f2/traits/src/types.rs), a única suíte não clássica era a X-Wing antiga (`MLS_256_XWING_CHACHA20POLY1305_SHA256_Ed25519`).
- **Manutenção:** mantido pela Phoenix R&D e pela CE Labs. A versão publicada mais recente é a **0.10.0**, de 2026-12-22 ([crates.io](https://crates.io/crates/openmls)).
- **Bindings:** não há binding oficial para Swift ou Kotlin. A documentação oficial lista iOS e Android (aarch64-apple-ios, aarch64-linux-android etc.) entre os alvos compilados no CI, mas sem testes nesses alvos ([README](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/README.md)). É possível criar uma ponte com [UniFFI](https://github.com/mozilla/uniffi-rs), que gera bindings Swift e Kotlin a partir de Rust.
- **Pós-quântico:** há suítes puras e híbridas com ML-KEM, do rascunho IETF [draft-ietf-mls-pq-ciphersuites](https://datatracker.ietf.org/doc/draft-ietf-mls-pq-ciphersuites/), atrás da feature `draft-ietf-mls-pq-ciphersuites`, desativada por padrão ([types.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/traits/src/types.rs), [provider.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls_rust_crypto/src/provider.rs)). Entre elas está `MLS_128_MLKEM768X25519_AES128GCM_SHA256_Ed25519`, que combina ML-KEM-768 e X25519. No OpenMLS 0.10.0, essa suíte usa o identificador `0x0010`, proposto pelo draft-ietf-mls-pq-ciphersuites-09; esse identificador **ainda não está registrado** no [registro de suítes MLS da IANA](https://www.iana.org/assignments/mls), consultado em 2026-12-29. O rascunho ainda não é RFC (revisão 09, de 2026-12-23, em avaliação na IESG). Os identificadores dessas suítes mudaram recentemente, e o [changelog](https://github.com/openmls/openmls/blob/main/CHANGELOG.md) avisa que ainda podem mudar. O `openmls_rust_crypto` 0.7.0, ao ativar essa feature, ativa a opção `experimental` do `hpke-rs-rust-crypto` ([Cargo.toml](https://docs.rs/crate/openmls_rust_crypto/0.7.0/source/Cargo.toml)).
- **1:1 como grupo de dois:** o MLS é definido para um grupo de membros e permite criar um grupo, adicionar um único participante e conversar. A introdução da RFC 9420 cita o Double Ratchet como solução comum para duas partes, mas não impõe um tamanho mínimo de grupo maior que dois. É razoável para a v1, desde que o cliente garanta exatamente dois participantes.

Prós: licença permissiva; padrão aberto; auditoria pública recente do núcleo; única opção permissiva com núcleo auditado encontrada com handshake PQ integrado; `KeyPackage` é assinado e validado pela própria biblioteca; serve de base para grupos futuros.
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

Cada conversa 1:1 é um grupo MLS interno com **exatamente dois participantes**. Isso não cria a funcionalidade de grupos na v1: o plugin não expõe operação para adicionar um terceiro participante. O cliente confere, ao entrar na conversa e a cada mudança de época, que os participantes são somente ele e o contato esperado, com a suíte definida; caso contrário, rejeita. No MLS, cada dispositivo de um usuário ocupa uma folha própria na árvore; por isso, adotar **multi-dispositivo exigirá rever** esse limite de duas folhas, permitindo uma folha por dispositivo autorizado de cada uma das duas contas.

A escolha do OpenMLS em vez do vodozemac se deve principalmente ao pós-quântico: ele atende desde a v1 ao requisito de PQ no handshake, sem construir handshake próprio. Sua auditoria pública é mais recente, mas cobriu apenas o núcleo do protocolo, sem os provedores de criptografia e armazenamento e sem a suíte PQ escolhida, que ainda é experimental. Aceitamos esse risco residual com as mitigações descritas em Riscos. Outro custo é uma integração mais trabalhosa.

Não há fallback para suíte clássica, para outra suíte ou para envio sem criptografia.

**Condição para aceitação:** o status deste ADR só muda de **Proposto** para **Aceito** depois de um **protótipo mobile aprovado**, executado em aparelhos **reais com iOS e Android**, com testes. Essa é a única implementação relacionada a este ADR permitida antes da aceitação, em PR separado, e seus resultados devem ser registrados no PR deste ADR. O protótipo usa **exatamente as mesmas versões e features** da implementação final, em ambas as plataformas:

- `openmls` 0.10.0: `draft-ietf-mls-pq-ciphersuites`, `extensions-draft`, `openmls_rust_crypto` e `sqlite-provider` (a `BasicCredential` faz parte do próprio crate `openmls`);
- `openmls_rust_crypto` 0.7.0 e `openmls_sqlite_storage` 0.4.0: `draft-ietf-mls-pq-ciphersuites` e `extensions-draft`;
- `rusqlite` 0.41, compatível com o provedor SQLite: `bundled-sqlcipher-vendored-openssl`, que inclui `bundled-sqlcipher`.

Features de depuração e de testes ficam desativadas. O protótipo deve compilar e executar pela ponte UniFFI a criação de conversa de dois participantes com `KeyPackage` de uso único e de último recurso, o envio cifrado nos dois sentidos entre iOS e Android, a ordenação de `Welcome`, commits e mensagens, e o armazenamento cifrado, incluindo a falha ao abrir com chave errada e a persistência atômica. Se o protótipo exigir mudar versões ou features, os testes são repetidos com a configuração final. Não incluir o protótipo no PR deste ADR.

### Arquitetura no cliente

- Uma crate Rust própria encapsula o OpenMLS e usa **UniFFI** para gerar bindings **Swift** (iOS) e **Kotlin** (Android). O plugin Capacitor chama esses bindings. O projeto de terceiros [WheraApp/mls-uniffi](https://github.com/WheraApp/mls-uniffi), sob licença **MIT ou Apache-2.0**, encapsula o OpenMLS para Kotlin e Swift via UniFFI e serve apenas como **referência** de integração; não será usado como dependência. Não usar bindings de terceiros sem revisão. A crate Rust contém apenas integração e controle de fluxo; toda a criptografia fica no OpenMLS e em seus provedores.
- Usar o provedor `openmls_rust_crypto`, salvo se o protótipo mostrar problema, caso em que outro provedor oficial do OpenMLS pode ser escolhido com revisão do MPC Security.
- Configurar explicitamente `PURE_CIPHERTEXT_WIRE_FORMAT_POLICY`, para enviar e aceitar somente mensagens MLS cifradas, além do `Welcome` inicial, que já protege suas chaves ([config.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/group/mls_group/config.rs)). Ativar a extensão `ratchet_tree` para que o `Welcome` leve o necessário para entrar na conversa.
- A camada Angular/JS só envia ao plugin **plaintext local** (a mensagem digitada) e recebe **plaintext local** (a mensagem decifrada) e **dados públicos ou cifrados** (chaves públicas, `KeyPackage`s, ciphertext). Chaves privadas e estado do protocolo **nunca** atravessam a ponte para o WebView. O plaintext pode existir em memória na camada JS enquanto é digitado ou exibido, mas não pode ser persistido nessa camada.
- **Plataformas:** a v1 é **somente iOS e Android**. No browser e em `ionic serve`, o plugin **falha fechado**: as operações de criptografia retornam erro, sem fallback para WebAssembly (incluindo `openmls-wasm`), JavaScript ou envio sem criptografia. A UI pode ser desenvolvida no browser com dados simulados, sem gerar nem usar chaves reais.
- **Configuração idêntica em iOS e Android:** os dois builds compilam a mesma crate Rust, com o mesmo `Cargo.lock` e o mesmo conjunto de features. Ativar `extensions-draft` nas duas plataformas: com ela, o OpenMLS marca o `KeyPackage` de último recurso pelo componente `last_resort_key_package`; sem ela, usa a extensão antiga `last_resort` ([`key_packages/mod.rs`](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/key_packages/mod.rs)). As duas plataformas anunciam as mesmas capacidades MLS e usam as mesmas extensões e o mesmo conjunto de suítes. Outras features de rascunho ficam desativadas.
- Desativar em todos os builds as features de depuração do OpenMLS que registram chaves ou conteúdo (`crypto-debug`, `content-debug`).

### Início e andamento da conversa

1. Cada aparelho gera sua chave de assinatura de identidade e publica essa chave pública e vários `KeyPackage`s públicos, assinados por ela. A credencial MLS é uma [`BasicCredential`](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/credentials/mod.rs) contendo o **identificador opaco da conta**, nunca e-mail, telefone ou nome. A `BasicCredential` não prova, por si só, que a chave pertence à conta.
2. Quem inicia a conversa obtém um `KeyPackage` do contato. O cliente nativo valida assinatura, validade e suíte com o OpenMLS e confere se a `BasicCredential` contém o id da conta esperada e se a chave de assinatura corresponde à chave **fixada localmente** para essa conta. Qualquer outro tipo de credencial é rejeitado.
3. O iniciador cria o grupo MLS e adiciona o contato com `add_members`, que deixa o commit **pendente**. Persiste o estado pendente e envia ao servidor, em uma única requisição atômica, o registro da conversa e o `Welcome`. **Só depois que o servidor aceitar** a criação da conversa o iniciador chama `merge_pending_commit` ([`processing.rs`](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/group/mls_group/processing.rs)), persiste o resultado e passa a cifrar e enviar mensagens. Se o servidor rejeitar, descarta a conversa criada. Se a resposta se perder, o iniciador consulta o estado do registro, que deve ser idempotente, antes de mesclar ou descartar.
4. O destinatário entra na conversa com o `Welcome` ([criação](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/src/group/mls_group/creation.rs)) e confere os participantes. O OpenMLS apaga o material privado de um `KeyPackage` de uso único ao processar o `Welcome`.
5. As mensagens seguintes usam `create_message` e `process_message`. Renovações periódicas de chaves usam `self_update`, com frequência definida no ADR de rotação.

### Armazenamento de chaves no cliente

- Todo o material privado e o estado do protocolo ficam no lado nativo. A chave privada de identidade fica no **Keychain (iOS)** e, no **Android**, é protegida pelo **Keystore**; em ambos os casos, fica fora de backups. Se a integração exigir que o provedor do OpenMLS também grave a chave de assinatura, essa cópia só pode existir no banco cifrado abaixo.
- **Exceção explícita para o estado serializado:** o OpenMLS persiste grupos, épocas e `KeyPackage`s privados por meio da interface `StorageProvider`. Esse estado e o histórico local de mensagens podem ficar em um **banco local cifrado**, acessado somente pelo código nativo. A proposta é usar o `openmls_sqlite_storage`, que recebe uma conexão `rusqlite` ([storage_provider.rs](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/sqlite_storage/src/storage_provider.rs)); esse provedor não cifra os dados por conta própria. A conexão deve usar **SQLCipher** (edição comunitária, [licença BSD](https://github.com/sqlcipher/sqlcipher/blob/master/LICENSE.md)) pela feature `bundled-sqlcipher` do `rusqlite`, com a chave de cifra guardada no Keychain (iOS) / Keystore (Android). Ao abrir, o código nativo consulta [`PRAGMA cipher_version`](https://www.zetetic.net/sqlcipher/sqlcipher-api/#cipher_version) e falha se a resposta estiver vazia ou não corresponder à versão esperada; também lê o banco para confirmar a chave, antes de qualquer gravação. No Android, o SQLCipher precisa de OpenSSL: o `libsqlite3-sys` usa CommonCrypto somente em alvos Apple e, nos demais, liga à `libcrypto` ([build.rs](https://docs.rs/crate/libsqlite3-sys/0.39.1/source/build.rs)). Para ter a mesma configuração nas duas plataformas, usar `bundled-sqlcipher-vendored-openssl`, fixando a versão de OpenSSL 3; o [OpenSSL 3 é Apache-2.0](https://github.com/openssl/openssl/blob/openssl-3.0/LICENSE.txt), e seu aviso de licença entra no app. A compatibilidade de compilação do SQLCipher com esse provedor em iOS e Android deve ser confirmada no protótipo. Nunca abrir o banco sem cifra; se a chave não estiver disponível, falhar.
- O banco e as chaves que o protegem ficam **excluídos de backups** do sistema e da nuvem (no iOS, excluir o banco do backup e usar acessibilidade `ThisDeviceOnly` no Keychain; no Android, usar `noBackupFilesDir` e regras de exclusão de backup e transferência). Essa é a única exceção à regra "só Keychain/Keystore" do `AGENTS.md` e das regras do app, que devem ser atualizados no repo do app antes da implementação.
- Cada operação de cifra ou decifra grava **na mesma transação** o novo estado do protocolo, o consumo de chaves e a mensagem resultante, antes de enviar o ciphertext ou mostrar o plaintext.

### Dispositivos

**Comportamento provisório da v1**, até os ADRs de dispositivos e de backup: cada conta tem **um único aparelho**. Se o usuário perder o aparelho, cria uma **nova identidade**, sem recuperar as chaves nem o histórico anteriores; os contatos veem isso como troca de identidade.

### Papel do servidor (NestJS + PostgreSQL)

A API NestJS é o **Delivery Service** do MLS, conforme a [RFC 9750](https://www.rfc-editor.org/rfc/rfc9750.html): atua só como **diretório de chaves públicas**, **relay de ciphertext** e ordenador das mudanças de época. Ela não atua como autoridade de autenticação das identidades dos contatos; essa autenticação fica no cliente (ver Verificação de contato).

- Guarda e entrega apenas material **público**: chave pública de identidade (chave de assinatura), `KeyPackage`s de uso único e um `KeyPackage` de último recurso por aparelho, todos assinados pelo próprio aparelho.
- Um usuário autenticado só publica chaves para a própria conta.
- A entrega de um `KeyPackage` de uso único deve ser **atômica** no PostgreSQL: ele é removido do estoque no mesmo ato em que é entregue, e nunca é entregue a dois solicitantes.
- **Esgotamento:** se não houver `KeyPackage` de uso único válido, o servidor entrega o **`KeyPackage` de último recurso**, previsto na [RFC 9420, seção 16.8](https://www.rfc-editor.org/rfc/rfc9420.html#section-16.8). A conversa continua cifrada com a mesma suíte PQ, mas reutilizar esse `KeyPackage` reduz o sigilo futuro inicial. Se também não houver `KeyPackage` de último recurso válido, o servidor retorna erro e nenhuma conversa é iniciada.
- **Reposição:** o aparelho consulta quantos `KeyPackage`s restam e publica novos quando o estoque estiver baixo ou perto de expirar. Depois de usar o `KeyPackage` de último recurso, o aparelho o substitui e faz uma atualização de chaves na conversa assim que possível, como recomenda a [RFC 9750](https://www.rfc-editor.org/rfc/rfc9750.html#section-5.1).
- **Retenção do `KeyPackage` de último recurso anterior:** ao substituí-lo, o servidor deixa de entregar o anterior imediatamente. O aparelho mantém a chave privada anterior, no banco cifrado, por **7 dias** a partir da confirmação da substituição pelo servidor, ou até a expiração do próprio `KeyPackage`, o que ocorrer primeiro. Esse prazo permite processar um `Welcome` criado por quem obteve o `KeyPackage` pouco antes da substituição e tolera alguns dias com o destinatário offline, sem manter por muito tempo uma chave reutilizável. O prazo não é estendido por novas substituições. A exclusão ocorre ao abrir o app e antes de processar novas mensagens; se o aparelho estiver desligado, ocorre na próxima abertura. Um `Welcome` recebido depois disso é rejeitado, e o iniciador precisa criar outra conversa. O ADR de retenção deve compatibilizar o prazo de entrega dos `Welcome`s com esse limite, sem prolongar automaticamente a retenção da chave. A busca de `KeyPackage`s exige autenticação e tem limite de taxa. Quantidades, prazos e limites ficam para o ADR de modelo de pré-chaves.
- Recebe, armazena e entrega **`Welcome` e ciphertext** por HTTPS/WebSocket. O servidor não instala o OpenMLS e não interpreta o conteúdo das mensagens.
- **Ordenação e início simultâneo:** o envelope externo de transporte contém apenas os identificadores mínimos de entrega. Para mudanças de época, inclui também um identificador opaco da conversa e o número da época. O servidor aceita atomicamente **uma única conversa ativa por par de contas**: se os dois usuários iniciarem a conversa ao mesmo tempo, o que perder descarta localmente a conversa que criou, entra na conversa do outro e cifra nela, novamente, as mensagens pendentes. Para atualizações, o servidor aceita atomicamente **um único commit por conversa e época**; o commit rejeitado não é mesclado pelo cliente, que descarta o estado pendente e processa o commit aceito. O cliente processa as mensagens de atualização na ordem definida pelo servidor.
- **Ordem de entrega por conversa:** o servidor mantém uma sequência única por conversa e entrega primeiro o `Welcome`, depois os commits e as mensagens na ordem em que foram aceitos. O iniciador só envia mensagens depois de mesclar o commit inicial. Cada atualização posterior segue a mesma regra: o cliente envia o commit, espera a aceitação do servidor, mescla o commit e só então cifra novas mensagens na nova época.
- **Recepção fora de ordem:** o receptor mantém, no banco cifrado, uma fila limitada de envelopes. Nada de uma conversa nova é processado antes do seu `Welcome`. Os commits são aplicados em sequência, um por época. Uma mensagem de aplicação da época anterior é decifrada com a época anterior retida; uma mensagem da época atual é processada normalmente; uma mensagem ou commit de época futura fica na fila até chegar o commit que falta, que o cliente busca novamente no servidor. As duas plataformas configuram `max_past_epochs` com o **mesmo valor, 1**, suficiente para mensagens da época imediatamente anterior; o histórico já decifrado continua no banco local. Mensagens duplicadas são descartadas. Se a fila exceder seu limite ou a época necessária já tiver sido apagada, o cliente informa a falha e, se necessário, recria a conversa verificando a mesma identidade.
- **Nunca** recebe, guarda ou registra chaves privadas, plaintext ou estado de sessão.
- Prazos de retenção do ciphertext e dos metadados **não** são definidos aqui (ADR de retenção).

### Verificação de contato

Sem verificação de identidade, um servidor malicioso ou comprometido pode **trocar a chave de identidade** de um contato e fazer um ataque de intermediário (MITM): a assinatura de um `KeyPackage` só prova que ele foi assinado pela chave de identidade contida nele, não que essa chave pertence ao contato. O MLS depende de uma camada de autenticação externa ao protocolo, e a RFC 9750 cita a comparação de impressões digitais pelos usuários como uma forma de fazê-la ([RFC 9750, seção 4](https://www.rfc-editor.org/rfc/rfc9750.html#section-4)).

A autenticação da identidade fica **no cliente**. No primeiro contato, o cliente nativo **fixa** (*pinning*) a chave pública de assinatura recebida para aquele id de conta no banco local cifrado. Nos contatos seguintes, inclusive ao entrar em uma conversa e a cada commit, compara a credencial e a chave com o valor fixado. Uma chave diferente suspende o envio para aquele contato e gera aviso visível; ela não substitui a chave fixada silenciosamente. O usuário pode confirmar a identidade lendo um **QR code** que contém o id da conta e a chave pública de assinatura, ou comparando uma impressão digital exibida na tela.

**Antes de liberar o app para usuários**, é obrigatório implementar a verificação de contatos por QR e o aviso visível de troca de identidade. O ADR de verificação de contatos define os detalhes de política e UX, usando um formato de impressão digital estabelecido, sem inventar novo protocolo.

### Push

Mantém-se a regra já existente: push só com identificador opaco ou sem payload; nunca conteúdo, remetente ou id de conversa. O conteúdo é buscado e decifrado pelo app depois.

## Consequências

- Código de cripto, pré-chaves e contratos de API de chaves passa a depender deste ADR. Somente o protótipo mobile definido acima pode ser feito antes da aceitação, e sua aprovação é condição para o ADR ser **Aceito**. O restante começa depois disso.
- O app ganha uma crate Rust e um plugin Capacitor nativo (Swift no iOS, Kotlin no Android). A crate, a ponte UniFFI e a ponte JS passam por revisão do MPC Security.
- Fixar as versões com `Cargo.lock` e acompanhar mudanças do OpenMLS, que ainda está antes da versão 1.0.
- O código próprio e o app combinado continuam **MIT**. As licenças das dependências e seus avisos devem ser incluídos no app. O OpenMLS usa `hpke-rs`, e a ponte usa UniFFI; ambos são **MPL-2.0** ([hpke-rs](https://crates.io/crates/hpke-rs), [UniFFI](https://crates.io/crates/uniffi)). A MPL-2.0 tem copyleft apenas por arquivo: os arquivos MPL e suas modificações continuam sob MPL, mas podem ser combinados com outros códigos em uma obra maior distribuída sob outra licença ([MPL-2.0, seção 3.3](https://www.mozilla.org/en-US/MPL/2.0/)). Não modifica a licença do código próprio nem impede a publicação nas lojas. Em 2026-12-29 o Gustavo **aceitou** as dependências MPL-2.0 (`hpke-rs` e UniFFI) nessas condições. Usar essas dependências sem modificação e adicionar ao CI uma verificação de licenças (por exemplo, `cargo-deny`) que bloqueie GPL e AGPL.
- Ao **aceitar** este ADR, atualizar em PR separado a documentação: `AGENTS.md` da API (linha 26), `AGENTS.md` do app (linha 37), que listam o protocolo como pendente, e `docs/decisions/README.md` do app (linha 5), além da regra de armazenamento de chaves do app. Os dois `AGENTS.md` mantêm listas idênticas.
- A API expõe endpoints de publicação e busca de chaves **públicas** e de relay de ciphertext; o MPC Backend e o MPC DBA desenham contratos e schema depois da aceitação.
- Testes de interoperabilidade entre iOS e Android, com a suíte PQ obrigatória, entram nos PRs de implementação.
- Os PRs de implementação incluem **testes negativos**: rejeição de `KeyPackage` com assinatura inválida, expirado ou de outra suíte; detecção e bloqueio de troca de identidade não aceita; rejeição de `Welcome` ou commit que inclua um terceiro participante; rejeição de replay (mensagem repetida e `Welcome` repetido, com `KeyPackage` de uso único e de último recurso); rejeição de mensagem cifrada adulterada; ausência de `KeyPackage` de uso único (uso do de último recurso e falha quando também não houver este); entrega concorrente de `KeyPackage`s no servidor sem duplicidade; início simultâneo de conversa e commits concorrentes; `Welcome` recebido depois de mensagens da mesma conversa; mensagem de época anterior e de época futura; credencial de conta diferente da esperada; rejeição de `Welcome` com `KeyPackage` de último recurso excluído após 7 dias; falha ao abrir banco sem SQLCipher ou com chave errada; falha fechada no browser; e persistência atômica (falha no meio da gravação não deixa o estado do protocolo, a mensagem e o consumo de chave inconsistentes).

### Fora do escopo (ADRs futuros)

- Modelo de pré-chaves em detalhe (quantidades, validade, intervalos de reposição, `KeyPackage`s de último recurso) e **vínculo de dispositivos / multi-dispositivo**. Até lá, vale o comportamento provisório de um aparelho por conta. O ADR de multi-dispositivo precisa **rever o limite de duas folhas** por conversa e definir como autenticar as folhas dos dispositivos adicionais.
- **Backup e restauração de chaves**. Até lá, perder o aparelho significa criar uma nova identidade, sem histórico.
- **Rotação de chaves**, incluindo a frequência de `self_update` e a substituição periódica do `KeyPackage` de último recurso (a retenção da chave anterior fica definida neste ADR).
- **Grupos** com mais de dois participantes (fora da v1).
- **Política de retenção** de ciphertext e metadados, incluindo backups.
- **Sealed sender** e outras medidas de **minimização de metadados**.
- **Autenticação e sessões**.
- **Verificação de contatos** (detalhes de política e UX). A fixação de chaves, a verificação por QR e o aviso de troca de identidade devem estar implementados antes de liberar o app para usuários; isso não bloqueia a implementação inicial do plugin.
- **LGPD**.
- Assinaturas pós-quânticas.

### Riscos

- **Suíte PQ em rascunho:** a suíte escolhida depende de features opcionais do OpenMLS e de um rascunho IETF; os identificadores já mudaram e podem mudar de novo, quebrando a compatibilidade. Se isso ocorrer, a migração usa os mecanismos do próprio MLS, como `ReInit`, ou a criação de uma nova conversa com nova criptografia, preservando o histórico local. Todas as mensagens de transporte levam uma versão do envelope para permitir atualização coordenada dos apps. Não migrar para suíte clássica.
- **Escopo da auditoria:** a auditoria da SRLabs (2025-10-16 a 2026-03-03, até `a3402f2`) cobriu só `openmls`, `traits` e `basic_credential`. Ficaram fora os provedores de criptografia, o armazenamento e a suíte PQ escolhida, que usa código experimental do `hpke-rs-rust-crypto`. Mitigações: fixar versões, acompanhar os avisos de segurança do OpenMLS e das dependências, não aceitar outra suíte, revisar o plugin e o armazenamento antes de liberar o app e avaliar uma revisão independente da integração antes de publicar nas lojas.
- **WebView:** a UI roda em WebView; XSS ou dependência comprometida poderia ler o plaintext exibido ou digitado. Mitigação: material privado nunca no JS; CSP restrita; cuidado com dependências.
- **MITM pelo servidor:** ver Verificação de contato.
- **Pós-quântico restante:** a suíte híbrida protege a confidencialidade contra quem grava agora para decifrar depois, mas a autenticação usa Ed25519 e não protege contra um adversário quântico ativo.
- **Complexidade e sincronização:** MLS exige mais controle de estado que o Olm; perda de ordem ou divergência de época pode impedir a leitura de mensagens. Mitigação: ordenação atômica no servidor e recriação da conversa quando não for possível recuperar, sempre verificando a mesma identidade.
- **Metadados:** o servidor continua sabendo quais contas se comunicam e quais envelopes iniciam ou atualizam conversas.
- **Licenças transitivas:** além do OpenMLS MIT, dependências como `hpke-rs` e UniFFI são MPL-2.0; o SQLCipher é BSD e o OpenSSL 3 é Apache-2.0. Não modificar esses arquivos; conferir todas as dependências no CI.
- **Complexidade nativa:** manter build Rust para iOS e Android aumenta o custo de CI; o OpenMLS compila para esses alvos, mas não os testa no próprio CI.

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisões sobre licença, plataformas e pós-quântico; merge)
