# Protocolo e biblioteca de criptografia E2E para chat 1:1

## Status

Proposto

## Data

2026-12-29

## Contexto

O My Private Chat é um app mobile de chat 1:1 com criptografia ponta a ponta (E2E). O cliente é Ionic + Angular + Capacitor; a API é Node.js + NestJS + PostgreSQL + WebSocket. O servidor **nunca** lê mensagens: só armazena e entrega blobs cifrados e chaves **públicas**, e guarda o mínimo de metadados. As chaves privadas nunca saem do aparelho. No cliente, as chaves privadas de identidade ficam protegidas pelo Keychain (iOS) / Keystore (Android); o restante do material privado e o estado do protocolo serializados pela biblioteca ficam, por exceção explícita, em um banco local cifrado e excluído de backups, cuja chave de cifra é guardada no Keychain/Keystore (ver Decisão).

A lista única de decisões pendentes em `AGENTS.md` (idêntica nos dois repos) começa por **protocolo/biblioteca de criptografia**, com a regra de usar biblioteca estabelecida e auditada e de vedar cripto caseira. O modelo de pré-chaves, o schema e os contratos de API que dependem dessa escolha esperam este ADR.

Este ADR considera as seguintes decisões do Gustavo:

- A licença **AGPL não é aceita**. Os dois repos continuam públicos, open source e sob **MIT**, e o app combinado precisa sair sob licença permissiva.
- Por ora o app não será publicado nas lojas (uso pessoal e de amigos), mas a escolha não pode impedir uma publicação futura na App Store ou no Google Play.
- É aceitável manter um plugin nativo em Swift e Kotlin.
- Em **2026-12-29**, o Gustavo decidiu que o projeto **não precisa de criptografia pós-quântica (PQ)**, nem na v1. Essa decisão substitui a orientação anterior, de exigir PQ pelo menos no handshake, e o pós-quântico deixa de ser critério de escolha. O risco decorrente está registrado em Riscos.

Outras restrições:

- Chat 1:1 assíncrono (o destinatário pode estar offline), v1 sem grupos. A v1 é **somente iOS e Android**.
- Cifrar e decifrar **somente no aparelho**; nada de material privado na camada JS/WebView. O plaintext só pode existir na camada JS/WebView em memória, para digitação e exibição na UI; é proibido persisti-lo nessa camada.
- O servidor é relay de ciphertext e diretório de chaves públicas; não implementa criptografia de mensagem.
- Nada de protocolo, handshake ou ratchet montado por nós a partir de primitivas.

## Opções consideradas

Fatos verificados em 2026-12-29.

### 1. MLS (RFC 9420) via OpenMLS, com suíte clássica

[MLS](https://www.rfc-editor.org/rfc/rfc9420.html) é um padrão IETF (RFC 9420) para mensageria assíncrona com sigilo futuro e segurança pós-comprometimento. Os membros publicam `KeyPackage`s assinados, que permitem iniciar uma conversa enquanto o destinatário está offline. A [arquitetura do MLS](https://www.rfc-editor.org/rfc/rfc9750.html) separa o serviço de distribuição e entrega (Delivery Service), que só distribui chaves públicas e mensagens, da autenticação das identidades.

- **Licença:** [OpenMLS](https://github.com/openmls/openmls) é **MIT** ([Cargo.toml](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/openmls/Cargo.toml)); os provedores de criptografia e de armazenamento SQLite também são MIT. Mesmo com a suíte clássica, depende de `hpke-rs` e crates relacionados, que são MPL-2.0.
- **Suítes clássicas:** o OpenMLS 0.10.0 com `openmls_rust_crypto` 0.7.0 suporta quatro suítes clássicas, sem ativar features de rascunho ([provider.rs](https://docs.rs/crate/openmls_rust_crypto/0.7.0/source/src/provider.rs)): `MLS_128_DHKEMX25519_AES128GCM_SHA256_Ed25519` (`0x0001`), `MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519` (`0x0003`), `MLS_128_DHKEMP256_AES128GCM_SHA256_P256` (`0x0002`) e `MLS_256_DHKEMP384_AES256GCM_SHA384_P384` (`0x0007`). A primeira é a suíte de implementação obrigatória da [RFC 9420, seção 17.1](https://www.rfc-editor.org/rfc/rfc9420.html#section-17.1), e seria a usada caso o OpenMLS fosse escolhido.
- **Auditoria:** [avaliação independente da SRLabs](https://blog.openmls.tech/SRL-OpenMLS_security_assurance_assessment.pdf), financiada pela Sovereign Tech Agency, realizada de 2025-10-16 a 2026-03-03, sobre o código até o commit `a3402f2`. A seção 3 do relatório limita o escopo aos crates `openmls`, `traits` e `basic_credential`, que implementam o protocolo MLS sobre uma interface genérica de criptografia. No [commit auditado](https://github.com/openmls/openmls/blob/a3402f2/openmls_rust_crypto/src/provider.rs), o provedor já suportava as três suítes clássicas de 128 bits, incluindo a suíte obrigatória da RFC 9420, mas ainda não a `MLS_256_DHKEMP384_AES256GCM_SHA384_P384`. O relatório **não lista** quais suítes foram revisadas uma a uma; portanto, o núcleo do protocolo, também usado pelo caminho clássico, foi auditado, mas não se pode afirmar que cada suíte recebeu auditoria específica. Ficaram **fora do escopo** os provedores de criptografia (incluindo `openmls_rust_crypto`), os provedores de armazenamento, as provas de conceito de cliente e de Delivery Service e a autenticação de credenciais feita pela aplicação. Houve apenas um fuzzer diferencial inicial entre os provedores de criptografia, que atingiu 41,76% de cobertura no `openmls_rust_crypto`, sem que o provedor entrasse no escopo. Encontrou oito problemas, de gravidade alta a informativa; segundo o relatório, os desenvolvedores corrigiram todos os problemas de segurança.
- **Manutenção:** mantido pela Phoenix R&D e pela CE Labs. A versão publicada mais recente é a **0.10.0**, de 2026-12-22 ([crates.io](https://crates.io/crates/openmls)).
- **Bindings:** não há binding oficial para Swift ou Kotlin. A documentação oficial lista iOS e Android (aarch64-apple-ios, aarch64-linux-android etc.) entre os alvos compilados no CI, mas sem testes nesses alvos ([README](https://github.com/openmls/openmls/blob/b6ba93c45caede1161d2397e1d346b819ba53d1c/README.md)). Seria necessário criar uma ponte própria com [UniFFI](https://github.com/mozilla/uniffi-rs).
- **1:1 como grupo de dois:** o MLS permite grupos de dois clientes. Cada conversa seria um grupo MLS com exatamente dois participantes. Para multi-dispositivo futuro, cada aparelho ocupa uma folha na árvore, o que é mais eficiente que manter uma sessão por par de aparelhos.

Prós: licença permissiva; padrão aberto; auditoria pública recente do núcleo; `KeyPackage` é assinado e validado pela própria biblioteca; usa AES-128-GCM; tem provedor de armazenamento SQLite; serve de base para multi-dispositivo e grupos futuros.
Contras: mais complexo que um protocolo exclusivamente 1:1 (commits, épocas, ordenação, atualizações explícitas de chaves); o servidor precisa ordenar mudanças de época; ponte nativa própria; MLS assina as mensagens e não faz promessas de negabilidade (*deniability*) ([RFC 9750, seção 8.2.3](https://www.rfc-editor.org/rfc/rfc9750.html#section-8.2.3)).

### 2. vodozemac / Olm (Matrix)

[vodozemac](https://github.com/matrix-org/vodozemac) implementa em Rust o [Olm](https://spec.matrix.org/v1.18/olm-megolm/olm/) (Double Ratchet 1:1, com handshake 3DH em X25519) e o Megolm (grupos) do Matrix.

- **Licença:** **Apache-2.0**.
- **Auditoria:** relatório final da [Least Authority em 2022-03-30](https://matrix.org/media/Least%20Authority%20-%20Matrix%20vodozemac%20Final%20Audit%20Report.pdf); a revisão ocorreu de 2021-12-20 a 2022-01-25, sobre a revisão `7c11a50`, e a verificação das correções foi feita sobre `57d8d87`. Em 2026-12-29, a auditoria tem quase cinco anos. Cobriu a implementação de Olm e Megolm, incluindo criação, armazenamento, exclusão e verificação de chaves e as primitivas de cifragem. Ficaram **fora** o desenho criptográfico de Olm e Megolm (presumido correto), as dependências, os bindings para outras linguagens e a interação com aplicações de nível mais alto. Os problemas A a H foram resolvidos; ficaram sem solução o I (proteção de chaves em memória contra swap e canais laterais) e o J (MAC truncado). O [README da versão 0.12.0](https://github.com/matrix-org/vodozemac/blob/0.12.0/README.md) informa que o crate recebeu **uma** auditoria; não foi encontrada auditoria independente mais recente do vodozemac. A [análise do BSI em 2023](https://element.io/blog/bsi-funds-security-analysis-of-matrix/) tratou de Synapse e Element, e a [revisão da NCC Group de 2016](https://www.nccgroup.com/research/public-report-matrix-olm-cryptographic-review/) tratou da implementação anterior, libolm.
- **Manutenção:** versão **0.12.0**, de 2026-12-02 ([releases](https://github.com/matrix-org/vodozemac/releases)), com correções de segurança recentes, entre elas a limpeza de memória incompleta no ratchet do Olm ([RUSTSEC-2026-0451](https://rustsec.org/advisories/RUSTSEC-2026-0451.html)).
- **Configuração do Olm:** a versão estável e padrão é o **Olm v1**: AES-256-CBC e HMAC-SHA-256 truncado em 64 bits. O Olm v2, com MAC completo, depende da feature `experimental-session-config` ([session_config.rs](https://github.com/matrix-org/vodozemac/blob/0.12.0/src/olm/session_config.rs)). A equipe do Matrix avaliou esse risco como baixo, e a auditoria concordou, mas manteve a recomendação de aumentar o MAC: cada mensagem dá uma chance de 2^-64 de forjar o MAC.
- **Pré-chaves e fallback:** o `Account` gera chaves de uso único e chaves de fallback. A fallback é usada quando acabam as chaves de uso único; o `Account` guarda no máximo duas fallbacks privadas, a atual e a anterior, e `forget_fallback_key` apaga a anterior ([account/mod.rs](https://github.com/matrix-org/vodozemac/blob/0.12.0/src/olm/account/mod.rs)). A biblioteca só apaga uma chave de uso único depois de decifrar com sucesso a mensagem inicial. A fallback não é apagada no uso; a [especificação do Matrix](https://spec.matrix.org/v1.18/client-server-api/#one-time-and-fallback-keys) avisa que sessões iniciadas com fallback podem sofrer replay, que a aplicação precisa impedir.
- **Autenticação das chaves:** `create_outbound_session` recebe diretamente a chave de identidade Curve25519 e a chave de uso único. No Matrix, a camada acima do vodozemac verifica as assinaturas das chaves de dispositivo e das pré-chaves (`signed_curve25519`) feitas com a chave Ed25519 do aparelho e confere remetente e destinatário dentro do conteúdo cifrado. Fora do Matrix, nossa integração precisa fazer essas verificações, seguindo a mesma especificação.
- **Bindings e maturidade mobile:** o próprio crate não tem binding oficial para Swift/Kotlin, e seu CI roda em Linux, macOS e Windows, sem alvos móveis. O [matrix-rust-sdk](https://github.com/matrix-org/matrix-rust-sdk) usa vodozemac 0.12.0 e publica o [`matrix-sdk-crypto-ffi`](https://github.com/matrix-org/matrix-rust-sdk/tree/main/bindings/matrix-sdk-crypto-ffi) (Apache-2.0), baseado em UniFFI, com instruções para Android e iOS. Isso mostra que o vodozemac já é levado a apps móveis por uma ponte UniFFI. Porém, esse binding expõe o `matrix-sdk-crypto`, feito para clientes Matrix: trabalha com eventos de homeserver, salas e usuários do Matrix. O caminho no My Private Chat será uma ponte UniFFI própria sobre o vodozemac.
- **Licenças transitivas:** resolução do Cargo com vodozemac 0.12.0 (somente `precomputed-tables`), UniFFI 0.33.0 e `rusqlite` 0.41 com SQLCipher, para `aarch64-linux-android` e `aarch64-apple-ios`. O vodozemac e suas dependências declaradas usam somente licenças permissivas (MIT, Apache-2.0, BSD-3-Clause, Zlib, Unlicense, Unicode-3.0). As únicas dependências **MPL-2.0** são o UniFFI e seus crates; o `hpke-rs` não entra. Não apareceu dependência GPL ou AGPL.

Prós: projetado para 1:1 assíncrono, simples no servidor, com fallback para quando acabam as chaves de uso único; renovação de chaves pelo próprio Double Ratchet quando há troca de mensagens; mensagens autenticadas por MAC simétrico, com negabilidade ([NCC Group](https://www.nccgroup.com/research/public-report-matrix-olm-cryptographic-review/)); licença permissiva; usado em produção pelo Matrix.
Contras: auditoria de 2022; MAC de 64 bits na configuração estável; a integração precisa implementar as verificações de chaves, de identidade e de sessões que, no Matrix, ficam no SDK; multi-dispositivo exige uma sessão por par de aparelhos.

### Comparação entre as duas candidatas, sem o critério pós-quântico

| Critério | OpenMLS clássico | vodozemac / Olm |
| --- | --- | --- |
| Biblioteca estabelecida e auditada | Ativa; auditoria de 2025–2026 restrita ao núcleo | Ativa; única auditoria conhecida, de 2022 |
| Licença | MIT; MPL-2.0 em `hpke-rs` e UniFFI | Apache-2.0; MPL-2.0 somente em UniFFI |
| Adequação a 1:1 com 1 aparelho | Grupo de dois membros | Feito para 1:1 |
| Multi-dispositivo futuro | Uma folha por aparelho; mais eficiente | Uma sessão e uma cópia cifrada por par de aparelhos, como no Matrix |
| Integração no cliente | Valida `KeyPackage`s e participantes; exige gerenciar commits e épocas | API de sessão menor; exige implementar no app as verificações que o Matrix especifica |
| Servidor | Diretório de chaves, relay e ordenador de commits por conversa e época | Diretório de chaves e relay; basta o consumo atômico das chaves de uso único |
| Estado e ordem | Divergência de época pode impedir a leitura; exige coordenação em cada atualização | Tolera mensagens fora de ordem dentro de limites; o app precisa limitar sessões e impedir replay com fallback |
| Negabilidade | MLS não promete negabilidade | Olm foi projetado para ter negabilidade |
| Maturidade mobile | Sem binding oficial; CI só compila para mobile | Sem binding oficial direto; usado via UniFFI pelo matrix-rust-sdk, mas esse binding é específico do Matrix |

### 3. Wire core-crypto

[core-crypto](https://github.com/wireapp/core-crypto) é a biblioteca da Wire para MLS e Proteus, com armazenamento cifrado e bindings móveis via UniFFI. Está ativa (`v12.0.0`, 2026-12-14). O repositório é **GPL-3.0-only** ([LICENSE](https://github.com/wireapp/core-crypto/blob/main/LICENSE), [Cargo.toml](https://github.com/wireapp/core-crypto/blob/main/Cargo.toml)); só alguns componentes separados usam MPL-2.0. **Recusada** pela licença.

### 4. mls-rs (AWS Labs)

[mls-rs](https://github.com/awslabs/mls-rs) é outra implementação de MLS, **Apache-2.0 ou MIT**, ativa (crate `0.58.2` em 2026-12-19), com bindings UniFFI próprios no repositório. A [documentação oficial](https://awslabs.github.io/mls-rs/) diz que a biblioteca ainda **não recebeu auditoria de segurança completa** por terceiros. **Recusada** por não atender ao requisito de biblioteca auditada.

### 5. Implementações antigas e outras do Signal Protocol

As bibliotecas antigas da Signal são **GPL-3.0** e estão arquivadas: [libsignal-protocol-java](https://github.com/signalapp/libsignal-protocol-java), [libsignal-protocol-c](https://github.com/signalapp/libsignal-protocol-c) e [libsignal-protocol-javascript](https://github.com/signalapp/libsignal-protocol-javascript). Forks dessas bibliotecas herdam a mesma licença, salvo relicenciamento pelos detentores dos direitos. **Recusadas** por licença e abandono.

### 6. libsodium, Apple CryptoKit e Google Tink

[libsodium](https://doc.libsodium.org/) (ISC), [Apple CryptoKit HPKE](https://developer.apple.com/documentation/cryptokit/hpke) e [Google Tink](https://github.com/tink-crypto/tink-java) (Apache-2.0) oferecem primitivas de criptografia. HPKE fornece cifragem de chave pública, mas nenhuma delas fornece um protocolo completo de mensageria assíncrona com sessões, pré-chaves, ratchet e tratamento de replay. Montá-lo seria cripto caseira. **Recusadas.**

### 7. libsignal oficial

A [libsignal](https://github.com/signalapp/libsignal) implementa PQXDH e Triple Ratchet e foi a primeira recomendação técnica deste ADR. Ela é **AGPL-3.0** ([LICENSE](https://github.com/signalapp/libsignal/blob/v0.110.0/LICENSE)), o que exigiria distribuir o app combinado sob AGPL. O Gustavo decidiu não aceitar a AGPL e manter o app combinado sob licença permissiva; por isso a libsignal está **recusada**, sem relação com problema técnico de segurança.

## Decisão

**Proposta:** adotar o **Olm v1** com a biblioteca **vodozemac 0.12.0 ou posterior**, usando `SessionConfig::version_1()`, executada **no código nativo** por um **plugin Capacitor próprio**. Somente o Olm é exposto pelo plugin; o Megolm, a API `low-level-api`, a cifragem `insecure-pk-encryption` e as features experimentais não são usados.

Cada sessão Olm liga **exatamente dois aparelhos**, um de cada conta. Na v1, cada conta tem um único aparelho. No **multi-dispositivo futuro**, cada aparelho autorizado terá seu próprio `Account` Olm, e o remetente cifrará uma cópia da mensagem para cada aparelho autorizado do contato e para os outros aparelhos da própria conta, modelo usado pelo Matrix. Isso exigirá definir como autenticar os aparelhos adicionais.

A versão anterior deste ADR escolheu o OpenMLS principalmente por causa do pós-quântico. Sem esse critério, o **vodozemac** atende melhor ao caso de uso: é um protocolo feito para conversas 1:1 assíncronas, reduz o servidor a um diretório de chaves e relay, elimina a coordenação de commits e épocas, renova as chaves automaticamente quando os usuários trocam mensagens e oferece negabilidade, adequada a um app de chat privado. O OpenMLS continua sendo uma opção válida e tem vantagens reais: auditoria mais recente, padrão IETF, validações de `KeyPackage` já prontas na biblioteca, MAC de 128 bits e melhor base para multi-dispositivo e grupos. Essas vantagens não compensam, para a v1, a complexidade adicional no cliente e no servidor. Em troca, a integração com o vodozemac assume as verificações de chaves e identidades descritas abaixo, que seguem a especificação do Matrix.

Não há fallback para outra versão do Olm, outro protocolo ou envio sem criptografia.

**Condição para aceitação:** o status deste ADR só muda de **Proposto** para **Aceito** depois de um **protótipo mobile aprovado**, executado em aparelhos **reais com iOS e Android**, com testes. Essa é a única implementação relacionada a este ADR permitida antes da aceitação, em PR separado, e seus resultados devem ser registrados no PR deste ADR. O protótipo usa **exatamente as mesmas versões e features** da implementação final, em ambas as plataformas:

- `vodozemac` 0.12.0: sem as features padrão (`default-features = false`), somente `precomputed-tables`;
- `uniffi` 0.33.0, para a ponte Swift/Kotlin;
- `rusqlite` 0.41: `bundled-sqlcipher-vendored-openssl`, que inclui `bundled-sqlcipher`.

Features de depuração e de testes ficam desativadas. O protótipo deve compilar e executar pela ponte UniFFI a criação de sessão com chave de uso único e com chave de fallback, a verificação das chaves públicas assinadas, o envio cifrado nos dois sentidos entre iOS e Android, a recepção de mensagens fora de ordem, o início simultâneo de sessão pelos dois lados, a rejeição de replay e o armazenamento cifrado, incluindo a falha ao abrir com chave errada e a persistência atômica. Se o protótipo exigir mudar versões ou features, os testes são repetidos com a configuração final. Não incluir o protótipo no PR deste ADR.

### Arquitetura no cliente

- Uma crate Rust própria encapsula o vodozemac e usa **UniFFI** para gerar bindings **Swift** (iOS) e **Kotlin** (Android). O plugin Capacitor chama esses bindings. O [`matrix-sdk-crypto-ffi`](https://github.com/matrix-org/matrix-rust-sdk/tree/main/bindings/matrix-sdk-crypto-ffi), sob licença **Apache-2.0**, serve apenas como **referência** de integração mobile via UniFFI; não será usado como dependência. Não usar bindings de terceiros sem revisão. A crate Rust contém apenas integração e controle de fluxo; toda a criptografia fica no vodozemac e em suas dependências.
- Transmitir somente mensagens Olm (`PreKey` e `Normal`). O receptor rejeita qualquer outro tipo ou versão.
- A camada Angular/JS só envia ao plugin **plaintext local** (a mensagem digitada) e recebe **plaintext local** (a mensagem decifrada) e **dados públicos ou cifrados** (chaves públicas, pré-chaves, ciphertext). Chaves privadas e estado do protocolo **nunca** atravessam a ponte para o WebView. O plaintext pode existir em memória na camada JS enquanto é digitado ou exibido, mas não pode ser persistido nessa camada.
- **Plataformas:** a v1 é **somente iOS e Android**. No browser e em `ionic serve`, o plugin **falha fechado**: as operações de criptografia retornam erro, sem fallback para WebAssembly (incluindo a feature `wasm_js` do vodozemac), JavaScript ou envio sem criptografia. A UI pode ser desenvolvida no browser com dados simulados, sem gerar nem usar chaves reais.
- **Configuração idêntica em iOS e Android:** os dois builds compilam a mesma crate Rust, com o mesmo `Cargo.lock` e o mesmo conjunto de features. As duas plataformas usam somente Olm v1 e os mesmos formatos de chaves públicas e envelopes.
- O código nativo não registra em logs chaves, estado do protocolo ou conteúdo de mensagens, em nenhum build.

### Início e andamento da conversa

1. Cada aparelho gera um `Account` do vodozemac, com duas chaves de identidade: uma **Ed25519**, usada para assinar chaves públicas e como impressão digital da conta, e uma **Curve25519**, usada no handshake Olm. O aparelho publica um registro de identidade com o **identificador opaco da conta** (nunca e-mail, telefone ou nome), as duas chaves públicas e a versão do protocolo, assinado pela chave Ed25519. Publica também várias pré-chaves Curve25519 de uso único e uma chave de fallback, cada uma em um registro assinado que contém o id da conta, as chaves de identidade, o id e o valor da pré-chave, o tipo (uso único ou fallback), a versão do protocolo e a validade. As assinaturas usam `Account.sign` e `Ed25519PublicKey.verify` do vodozemac sobre JSON canônico, como na [assinatura de chaves do Matrix](https://spec.matrix.org/v1.18/appendices/#signing-json); cada tipo de registro tem um campo de tipo próprio, para que um tipo não possa ser usado como outro. Essas assinaturas não provam, por si sós, que as chaves pertencem à conta.
2. Quem inicia a conversa obtém o registro de identidade e uma pré-chave do contato. O cliente nativo valida as assinaturas, a validade, a versão e o tipo, e confere se os registros contêm o id da conta esperada e se as duas chaves de identidade correspondem ao par **fixado localmente** para essa conta. Qualquer divergência rejeita o início.
3. O iniciador cria a sessão com `create_outbound_session` e cifra a primeira mensagem, que sai como `PreKey` e já permite iniciar a sessão sem esperar o destinatário ficar online.
4. Ao receber uma mensagem `PreKey`, o destinatário primeiro procura uma sessão existente pelo `session_id`, porque o remetente continua enviando mensagens `PreKey` até receber uma resposta. Se existir, usa essa sessão somente se ela pertencer ao mesmo remetente; caso contrário, rejeita. Se não existir e o `session_id` já tiver sido registrado como usado, rejeita como replay. Caso contrário, obtém e verifica o registro de identidade do remetente, confere as chaves fixadas e cria a sessão com `create_inbound_session`, passando a chave Curve25519 desse remetente. O vodozemac só apaga a chave de uso único se a decifragem der certo.
5. **Vínculo com as contas:** todo conteúdo cifrado inclui, além da mensagem, os ids opacos de remetente e destinatário e as chaves de identidade Ed25519 dos dois, seguindo o formato interno e as validações do [Olm no Matrix](https://spec.matrix.org/v1.18/client-server-api/#molmv1curve25519-aes-sha2). Isso evita ataques de compartilhamento desconhecido de chaves (*unknown key-share*). Depois de decifrar, o receptor confere todos esses campos contra o remetente da sessão e a própria conta; se divergirem, descarta a mensagem e desfaz a transação local, sem criar sessão nem fixar uma nova identidade. As mensagens em si **não** são assinadas com Ed25519.
6. As mensagens seguintes usam `Session.encrypt` e `Session.decrypt`. O Double Ratchet do Olm renova as chaves conforme os dois lados enviam mensagens. A sessão, a conta e as identidades associadas ficam vinculadas no banco local; uma sessão nunca é reutilizada com outro contato.

### Armazenamento de chaves no cliente

- Todo o material privado e o estado do protocolo ficam no lado nativo. As chaves privadas de identidade são protegidas pelo **Keychain (iOS)** / **Keystore (Android)**, fora de backups. O `Account` do vodozemac serializa as duas chaves de identidade junto com as pré-chaves e muda quando pré-chaves são geradas ou consumidas. Por isso, ele é gravado inteiro no banco cifrado abaixo, previamente cifrado pelo próprio vodozemac com uma chave separada, guardada no Keychain/Keystore. Isso permite gravar numa única transação o consumo de pré-chaves e o estado da sessão. Nenhuma outra cópia dessas chaves é persistida.
- **Exceção explícita para o estado serializado:** o vodozemac não tem armazenamento próprio e serializa a conta e as sessões por meio de `Account.pickle` e `Session.pickle`. Esse estado e o histórico local de mensagens podem ficar em um **banco local cifrado**, acessado somente pelo código nativo. Cada registro do protocolo é gravado com a serialização cifrada da própria biblioteca (`AccountPickle.encrypt` e `SessionPickle.encrypt`, com chave separada guardada no Keychain/Keystore) dentro do banco **SQLCipher** acessado por `rusqlite`. A conexão deve usar o SQLCipher (edição comunitária, [licença BSD](https://github.com/sqlcipher/sqlcipher/blob/master/LICENSE.md)) pela feature `bundled-sqlcipher` do `rusqlite`, com a chave de cifra guardada no Keychain (iOS) / Keystore (Android). Ao abrir, o código nativo consulta [`PRAGMA cipher_version`](https://www.zetetic.net/sqlcipher/sqlcipher-api/#cipher_version) e falha se a resposta estiver vazia ou não corresponder à versão esperada; também lê o banco para confirmar a chave, antes de qualquer gravação. No Android, o SQLCipher precisa de OpenSSL: o `libsqlite3-sys` usa CommonCrypto somente em alvos Apple e, nos demais, liga à `libcrypto` ([build.rs](https://docs.rs/crate/libsqlite3-sys/0.39.1/source/build.rs)). Para ter a mesma configuração nas duas plataformas, usar `bundled-sqlcipher-vendored-openssl`, fixando a versão de OpenSSL 3; o [OpenSSL 3 é Apache-2.0](https://github.com/openssl/openssl/blob/openssl-3.0/LICENSE.txt), e seu aviso de licença entra no app. A compatibilidade de compilação do SQLCipher com o `rusqlite` em iOS e Android deve ser confirmada no protótipo. Nunca abrir o banco sem cifra; se a chave não estiver disponível, falhar.
- O banco e as chaves que o protegem ficam **excluídos de backups** do sistema e da nuvem (no iOS, excluir o banco do backup e usar acessibilidade `ThisDeviceOnly` no Keychain; no Android, usar `noBackupFilesDir` e regras de exclusão de backup e transferência). Essa é a única exceção à regra "só Keychain/Keystore" do `AGENTS.md` e das regras do app, que devem ser atualizados no repo do app antes da implementação.
- Cada operação de cifra ou decifra grava **na mesma transação** o novo estado do protocolo, o consumo de chaves e a mensagem resultante, antes de enviar o ciphertext ou mostrar o plaintext.

### Dispositivos

**Comportamento provisório da v1**, até os ADRs de dispositivos e de backup: cada conta tem **um único aparelho**. Se o usuário perder o aparelho, cria uma **nova identidade**, sem recuperar as chaves nem o histórico anteriores; os contatos veem isso como troca de identidade.

### Papel do servidor (NestJS + PostgreSQL)

A API NestJS atua só como **diretório de chaves públicas** e **relay de ciphertext**. Ela não atua como autoridade de autenticação das identidades dos contatos; essa autenticação fica no cliente (ver Verificação de contato).

- Guarda e entrega apenas material **público**: registro de identidade (chaves públicas Ed25519 e Curve25519), pré-chaves de uso único e uma chave de fallback por aparelho, todos assinados pelo próprio aparelho.
- Um usuário autenticado só publica chaves para a própria conta.
- A entrega de uma pré-chave de uso único deve ser **atômica** no PostgreSQL: ela é removida do estoque no mesmo ato em que é entregue, e nunca é entregue a dois solicitantes.
- **Esgotamento:** se não houver pré-chave de uso único válida, o servidor entrega a **chave de fallback**, sem removê-la. A conversa continua cifrada com o mesmo Olm v1, mas reutilizar essa chave reduz o sigilo futuro inicial. Se também não houver chave de fallback válida, o servidor retorna erro e nenhuma conversa é iniciada.
- **Reposição:** o aparelho consulta quantas pré-chaves restam e publica novas quando o estoque estiver baixo ou perto de expirar. O vodozemac recomenda manter no servidor até 50 chaves de uso único por aparelho. Depois que o aparelho recebe uma sessão iniciada com a chave de fallback, substitui essa chave assim que possível, como recomenda a especificação do Matrix.
- **Retenção da chave de fallback anterior:** ao substituí-la, o servidor deixa de entregar a anterior imediatamente. O aparelho mantém a chave privada anterior, no banco cifrado, por **7 dias** a partir da confirmação da substituição pelo servidor, ou até a expiração da própria chave, o que ocorrer primeiro; depois a apaga com `forget_fallback_key`. Esse prazo permite processar uma mensagem inicial criada por quem obteve a chave pouco antes da substituição e tolera alguns dias com o destinatário offline, sem manter por muito tempo uma chave reutilizável. O prazo não é estendido por novas substituições. O vodozemac guarda no máximo duas fallbacks; se uma nova rotação for necessária antes do fim do prazo, a mais antiga é apagada antes. A exclusão ocorre ao abrir o app e antes de processar novas mensagens; se o aparelho estiver desligado, ocorre na próxima abertura. Uma mensagem inicial recebida depois disso com a chave excluída é rejeitada, e o iniciador precisa criar outra sessão. O ADR de retenção deve compatibilizar o prazo de entrega das mensagens iniciais com esse limite, sem prolongar automaticamente a retenção da chave. A busca de chaves exige autenticação e tem limite de taxa. Quantidades, prazos e limites ficam para o ADR de modelo de pré-chaves.
- Recebe, armazena e entrega **ciphertext** por HTTPS/WebSocket. O servidor não instala o vodozemac e não interpreta o conteúdo das mensagens.
- **Ordenação e início simultâneo:** o envelope externo de transporte contém apenas a versão do envelope e os identificadores mínimos de entrega. O servidor não precisa ordenar mudanças de estado criptográfico. Se os dois usuários iniciarem uma sessão ao mesmo tempo, as duas sessões podem coexistir: cada lado cria ou mantém as duas, decifra as mensagens em qualquer uma delas, e para enviar usa a sessão da qual recebeu e decifrou por último uma mensagem válida, como recomenda a [especificação do Matrix](https://spec.matrix.org/v1.18/client-server-api/#molmv1curve25519-aes-sha2). Nenhuma mensagem precisa ser descartada ou recifrada por causa desse início simultâneo.
- **Limite de sessões:** o cliente limita o número de sessões por contato e a taxa de criação de novas sessões a partir de mensagens recebidas, para evitar esgotamento de recursos; os valores ficam no ADR de modelo de pré-chaves e devem permitir pelo menos quatro sessões por contato, mínimo recomendado pelo Matrix.
- **Recepção fora de ordem e replay:** o Olm decifra mensagens fora de ordem dentro dos limites do vodozemac 0.12.0: até 5 cadeias de recepção, até 40 chaves de mensagens puladas por cadeia e um salto máximo de 2.000 mensagens ([receiver_chain.rs](https://github.com/matrix-org/vodozemac/blob/0.12.0/src/olm/session/receiver_chain.rs)). O servidor entrega, em ordem de recebimento, os envelopes de cada remetente. Uma mensagem normal que chegue antes da mensagem inicial da sua sessão fica em uma fila limitada no banco cifrado até a inicial chegar. Mensagens normais são testadas apenas contra as sessões salvas do remetente indicado. O Olm descarta a chave de uma mensagem depois de usada, e mensagens duplicadas são rejeitadas. Para impedir o replay de mensagens iniciais com chave de fallback, o cliente registra no banco cifrado todo `session_id` de sessão recebida iniciado com fallback e o mantém pelo menos até a exclusão dessa fallback, mesmo que a sessão seja removida. Se uma sessão não puder ser recuperada, o cliente informa a falha e, se necessário, cria outra sessão verificando a mesma identidade.
- **Nunca** recebe, guarda ou registra chaves privadas, plaintext ou estado de sessão.
- Prazos de retenção do ciphertext e dos metadados **não** são definidos aqui (ADR de retenção).

### Verificação de contato

Sem verificação de identidade, um servidor malicioso ou comprometido pode **trocar as chaves de identidade** de um contato e fazer um ataque de intermediário (MITM): a assinatura de uma pré-chave só prova que ela foi assinada pela chave Ed25519 do registro, não que essa chave pertence ao contato. O Olm depende de uma camada de autenticação externa ao protocolo; a comparação de impressões digitais pelos usuários é uma forma de fazê-la.

A autenticação da identidade fica **no cliente**. No primeiro contato, o cliente nativo **fixa** (*pinning*) o par de chaves públicas de identidade Ed25519 e Curve25519 recebido para aquele id de conta no banco local cifrado. Nos contatos seguintes, inclusive ao iniciar uma sessão, ao receber uma sessão nova e a cada atualização do diretório, compara as chaves com o valor fixado. Uma chave diferente suspende o envio para aquele contato e gera aviso visível; ela não substitui as chaves fixadas silenciosamente. O usuário pode confirmar a identidade lendo um **QR code** que contém o id da conta e as duas chaves públicas de identidade, ou comparando uma impressão digital exibida na tela.

**Antes de liberar o app para usuários**, é obrigatório implementar a verificação de contatos por QR e o aviso visível de troca de identidade. O ADR de verificação de contatos define os detalhes de política e UX, usando um formato de impressão digital estabelecido, sem inventar novo protocolo.

### Push

Mantém-se a regra já existente: push só com identificador opaco ou sem payload; nunca conteúdo, remetente ou id de conversa. O conteúdo é buscado e decifrado pelo app depois.

## Consequências

- Código de cripto, pré-chaves e contratos de API de chaves passa a depender deste ADR. Somente o protótipo mobile definido acima pode ser feito antes da aceitação, e sua aprovação é condição para o ADR ser **Aceito**. O restante começa depois disso.
- O app ganha uma crate Rust e um plugin Capacitor nativo (Swift no iOS, Kotlin no Android). A crate, a ponte UniFFI e a ponte JS passam por revisão do MPC Security.
- Fixar as versões com `Cargo.lock` e acompanhar mudanças do vodozemac, que ainda está antes da versão 1.0.
- O código próprio e o app combinado continuam **MIT**. As licenças das dependências e seus avisos devem ser incluídos no app. Com o vodozemac, a única dependência **MPL-2.0** é o **UniFFI** e seus crates ([UniFFI](https://crates.io/crates/uniffi)); o `hpke-rs`, usado pelo OpenMLS, sai da integração. A MPL-2.0 tem copyleft apenas por arquivo: os arquivos MPL e suas modificações continuam sob MPL, mas podem ser combinados com outros códigos em uma obra maior distribuída sob outra licença ([MPL-2.0, seção 3.3](https://www.mozilla.org/en-US/MPL/2.0/)). Não modifica a licença do código próprio nem impede a publicação nas lojas. Em 2026-12-29 o Gustavo **aceitou** as dependências MPL-2.0 (`hpke-rs` e UniFFI) nessas condições; esse aceite continua valendo para o UniFFI. O `sqlcipher-src` declara `MIT AND BSD-3-Clause AND blessing AND WTFPL`, todas permissivas. Não surgiu dependência nova com licença não permissiva. Usar essas dependências sem modificação e adicionar ao CI uma verificação de licenças (por exemplo, `cargo-deny`) que bloqueie GPL e AGPL.
- Ao **aceitar** este ADR, atualizar em PR separado a documentação: `AGENTS.md` da API (linha 26), `AGENTS.md` do app (linha 37), que listam o protocolo como pendente, e `docs/decisions/README.md` do app (linha 5), além da regra de armazenamento de chaves do app. Os dois `AGENTS.md` mantêm listas idênticas.
- A API expõe endpoints de publicação e busca de chaves **públicas** e de relay de ciphertext; o MPC Backend e o MPC DBA desenham contratos e schema depois da aceitação.
- Testes de interoperabilidade entre iOS e Android, com o Olm v1 obrigatório, entram nos PRs de implementação.
- Os PRs de implementação incluem **testes negativos**: rejeição de registro de identidade, pré-chave ou chave de fallback com assinatura inválida, expirados, de outra versão do protocolo ou com tipo trocado (fallback apresentada como chave de uso único e vice-versa); detecção e bloqueio de troca de identidade não aceita, tanto da chave Ed25519 quanto da Curve25519; rejeição de mensagem cujo conteúdo cifrado indique outro remetente ou outro destinatário, incluindo mensagem própria refletida de volta; rejeição de replay (mensagem repetida, mensagem inicial repetida com chave de uso único e com chave de fallback, inclusive depois de remover a sessão); rejeição de mensagem cifrada adulterada, de mensagem em claro e de outra versão do Olm; falha de decifragem de mensagem inicial inválida sem consumir a chave de uso único; ausência de pré-chave de uso único (uso da fallback e falha quando também não houver esta); entrega concorrente de pré-chaves no servidor sem duplicidade; início simultâneo de sessão pelos dois lados; mensagens `PreKey` sucessivas antes da primeira resposta; mensagem normal recebida antes da mensagem inicial da mesma sessão; mensagens fora de ordem dentro e além dos limites do Olm; limite de sessões por contato; credencial de conta diferente da esperada; rejeição de mensagem inicial com chave de fallback excluída após 7 dias; falha ao abrir banco sem SQLCipher ou com chave errada; falha fechada no browser; e persistência atômica (falha no meio da gravação não deixa o estado do protocolo, a mensagem e o consumo de chave inconsistentes).

### Fora do escopo (ADRs futuros)

- Modelo de pré-chaves em detalhe (quantidades, validade, intervalos de reposição, chaves de fallback, formatos exatos dos registros assinados e limites de sessões) e **vínculo de dispositivos / multi-dispositivo**. Até lá, vale o comportamento provisório de um aparelho por conta. O ADR de multi-dispositivo precisa definir as sessões Olm por par de aparelhos e como autenticar as chaves dos dispositivos adicionais.
- **Backup e restauração de chaves**. Até lá, perder o aparelho significa criar uma nova identidade, sem histórico.
- **Rotação de chaves**, incluindo a substituição periódica da chave de fallback (a retenção da chave anterior fica definida neste ADR) e o descarte de pré-chaves de uso único não utilizadas.
- **Grupos** com mais de dois participantes (fora da v1).
- **Política de retenção** de ciphertext e metadados, incluindo backups.
- **Sealed sender** e outras medidas de **minimização de metadados**.
- **Autenticação e sessões**.
- **Verificação de contatos** (detalhes de política e UX). A fixação de chaves, a verificação por QR e o aviso de troca de identidade devem estar implementados antes de liberar o app para usuários; isso não bloqueia a implementação inicial do plugin.
- **LGPD**.
- Criptografia pós-quântica, por decisão do Gustavo em 2026-12-29.

### Riscos

- **Gravar agora para decifrar depois (*harvest now, decrypt later*):** o Olm v1 usa X25519. Quem gravar hoje o ciphertext e as chaves públicas trocadas poderá ler essas mensagens no futuro se tiver um computador quântico capaz de quebrar X25519. Apagar as chaves de sessão depois do uso não protege contra isso. Esse risco é aceito pela decisão do Gustavo de 2026-12-29; mensagens cuja confidencialidade precise durar muitos anos são as mais expostas. Mitigação parcial: não afirmar na documentação ou na UI que o app protege contra esse cenário.
- **Migração futura para pós-quântico:** uma eventual mudança será registrada em novo ADR e usará uma implementação estabelecida e auditada: uma versão estável do vodozemac com PQXDH, se existir, ou o OpenMLS com suíte híbrida pós-quântica. Não será montado um handshake próprio sobre a `low-level-api`. Para permitir a migração, todos os envelopes de transporte e registros de chaves públicas levam versão do protocolo desde a v1. A migração cria **novas sessões** entre apps atualizados, autenticadas pelas identidades já fixadas ou por nova verificação do contato, e preserva o histórico local. Durante a transição, um cliente que já saiba que o contato suporta o novo protocolo não volta ao anterior; ao fim da transição, o protocolo antigo deixa de ser aceito. A migração só protege mensagens enviadas depois dela.
- **Escopo e idade da auditoria:** a única auditoria independente do vodozemac é da Least Authority, de 2022. As mudanças feitas desde então não passaram por nova auditoria conhecida. Ficaram fora o desenho criptográfico, as dependências, os bindings e a integração com a aplicação. Mitigações: fixar versões, acompanhar os avisos de segurança do vodozemac e das dependências, não aceitar outra versão do Olm, revisar o plugin e o armazenamento antes de liberar o app e avaliar uma revisão independente da integração antes de publicar nas lojas.
- **MAC de 64 bits:** o Olm v1 trunca o HMAC-SHA-256 em 8 bytes (problema J da auditoria, não resolvido). A probabilidade de forjar uma mensagem é 2^-64 por tentativa. Não usar o Olm v2 enquanto for experimental; migrar quando houver versão estável, pelo mesmo caminho versionado acima.
- **Verificações na integração:** o vodozemac não verifica sozinho as assinaturas das pré-chaves, o vínculo das mensagens com as contas nem o replay de sessões iniciadas com fallback. Um erro nessa integração pode comprometer a autenticação. Mitigação: seguir as regras da especificação do Matrix, revisar essa parte com prioridade e manter os testes negativos definidos acima.
- **Negabilidade limitada:** o Olm oferece negabilidade criptográfica, mas não impede que um participante guarde ou divulgue o conteúdo recebido, nem esconde do servidor os metadados da conversa.
- **WebView:** a UI roda em WebView; XSS ou dependência comprometida poderia ler o plaintext exibido ou digitado. Mitigação: material privado nunca no JS; CSP restrita; cuidado com dependências.
- **MITM pelo servidor:** ver Verificação de contato.
- **Estado e ordem:** perda de estado local ou mensagens além dos limites de recepção fora de ordem podem tornar mensagens ilegíveis; o Olm não recupera uma sessão corrompida. Mitigação: persistência atômica, backup desativado e recriação da sessão quando não for possível recuperar, sempre verificando a mesma identidade.
- **Metadados:** o servidor continua sabendo quais contas se comunicam e quais envelopes iniciam sessões.
- **Licenças transitivas:** além do vodozemac Apache-2.0, o UniFFI é MPL-2.0; o SQLCipher é BSD e o OpenSSL 3 é Apache-2.0. Não modificar esses arquivos; conferir todas as dependências no CI.
- **Complexidade nativa:** manter build Rust para iOS e Android aumenta o custo de CI; o vodozemac não testa iOS e Android no próprio CI.

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisões sobre licença, plataformas e pós-quântico; merge)
