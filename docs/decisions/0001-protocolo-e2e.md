# Protocolo e biblioteca de criptografia E2E para chat 1:1

## Status

Proposto

## Data

2026-12-28

## Contexto

O My Private Chat é um app mobile de chat 1:1 com criptografia ponta a ponta (E2E). O cliente é Ionic + Angular + Capacitor; a API é Node.js + NestJS + PostgreSQL + WebSocket. O servidor **nunca** lê mensagens: só armazena e entrega blobs cifrados e chaves **públicas**, e guarda o mínimo de metadados. As chaves privadas nunca saem do aparelho. No cliente, a chave privada de identidade fica protegida diretamente pelo Keychain (iOS) / Keystore (Android); o restante do material privado e o estado do protocolo serializados pela biblioteca ficam, por exceção explícita, em um banco local cifrado e excluído de backups, cuja chave de cifra é guardada no Keychain/Keystore (ver Decisão).

A lista única de decisões pendentes em `AGENTS.md` (idêntica nos dois repos) começa por **protocolo/biblioteca de criptografia**, com a regra de usar biblioteca estabelecida e auditada e de vedar cripto caseira. O modelo de pré-chaves, o schema e os contratos de API que dependem dessa escolha esperam este ADR.

Restrições consideradas:

- Chat 1:1 assíncrono (o destinatário pode estar offline), v1 sem grupos. A v1 é **somente iOS e Android**.
- Cifrar e decifrar **somente no aparelho**; nada de material privado na camada JS/WebView. O plaintext só pode existir na camada JS/WebView em memória, para digitação e exibição na UI; é proibido persisti-lo nessa camada (`localStorage`, IndexedDB, Preferences, cache do WebView). Material privado e plaintext nunca vão para logs/telemetria.
- O servidor é relay de ciphertext e diretório de chaves públicas; não implementa criptografia de mensagem.
- Nada de protocolo ou ratchet montado por nós a partir de primitivas.
- Os dois repos são públicos e estão sob licença **MIT**.

## Opções consideradas

### 1. Signal Protocol (PQXDH + Triple Ratchet) via libsignal oficial

O Signal Protocol combina um acordo de chaves inicial assíncrono — [X3DH](https://signal.org/docs/specifications/x3dh/), hoje substituído pelo [PQXDH](https://signal.org/docs/specifications/pqxdh/), que acrescenta um encapsulamento pós-quântico (KEM) — com o [Double Ratchet](https://signal.org/docs/specifications/doubleratchet/), que dá sigilo futuro (*forward secrecy*) e segurança pós-comprometimento. Na libsignal v0.110.0, toda sessão nova inicializa também o [SPQR](https://signal.org/blog/spqr/), combinando-o com o Double Ratchet no Triple Ratchet. A [libsignal](https://github.com/signalapp/libsignal) é a implementação de referência, escrita em Rust e usada pelos clientes oficiais do Signal.

Fatos verificados em 2026-12-28:

- **Manutenção ativa:** última release `v0.110.0`, publicada em 2026-12-18 ([releases](https://github.com/signalapp/libsignal/releases)).
- **Bindings oficiais:** o README diz que os produtos do repositório são as bibliotecas **Java, Swift e TypeScript** que encapsulam o Rust ([README](https://github.com/signalapp/libsignal#overview)).
- **TypeScript = Node, não WebView:** o pacote npm [`@signalapp/libsignal-client`](https://www.npmjs.com/package/@signalapp/libsignal-client) traz binários nativos (`.node`) só para Windows, macOS e Linux desktop (x64 e arm64). Não há build oficial para browser/WebView nem para iOS/Android via JavaScript.
- **Android e iOS nativos:** a Signal publica `org.signal:libsignal-android` (armeabi-v7a, arm64-v8a, x86, x86_64) no Maven `https://build-artifacts.signal.org/libraries/maven/`; o Swift usa SwiftPM com o XCFramework `LibSignalFfi` ([README](https://github.com/signalapp/libsignal#building), [Package.swift](https://github.com/signalapp/libsignal/blob/main/Package.swift)).
- **PQXDH presente:** a libsignal tem tipos de pré-chave KEM (`KyberPreKeyStore`, `KemKeys`) usados pelo PQXDH ([DataStoreProtocols.swift](https://github.com/signalapp/libsignal/blob/main/swift/Sources/LibSignalClient/DataStoreProtocols.swift)).
- **SPQR obrigatório em sessões novas:** na v0.110.0, a inicialização de sessão dos dois lados cria o estado SPQR com `min_version: spqr::Version::V1` e o comentário "Require that all clients speak SPQR" ([`ratchet.rs`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/ratchet.rs)). O envio e o recebimento de mensagens 1:1 usam o Triple Ratchet ([`session_management.rs`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/session_management.rs), [`triple_ratchet.rs`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/triple_ratchet.rs)).
- **Impressões digitais prontas:** há `NumericFingerprintGenerator`, com impressão exibível e escaneável (QR), em Swift e Java ([Fingerprint.swift](https://github.com/signalapp/libsignal/blob/main/swift/Sources/LibSignalClient/Fingerprint.swift)).
- **Análise e verificação:** o protocolo tem análise formal acadêmica (por exemplo, [Cohn-Gordon et al.](https://eprint.iacr.org/2016/1013) e a análise do handshake, incluindo PQXDH, na [USENIX Security 2025](https://www.usenix.org/conference/usenixsecurity25/presentation/hashimoto-key-exchange)). Em 2026-11-10, o Google DeepMind publicou provas verificadas em Lean, no nível de código de máquina AArch64, cobrindo o handshake PQXDH e o Triple Ratchet da libsignal ([AlphaProof Code](https://google-deepmind.github.io/code-verification)). A Signal mantém um programa de divulgação de vulnerabilidades ([signal.org/security](https://signal.org/security/)). Não encontramos um relatório público de auditoria tradicional de terceiros específico da libsignal; o nível de escrutínio vem do uso em produção pelo Signal, das análises formais e da verificação acima.
- **Suporte externo:** o README diz que o uso fora do Signal **não é suportado** e que APIs e camadas de ponte podem mudar sem aviso.
- **Licença:** **AGPL-3.0**, sem exceção para a App Store no texto da licença ([LICENSE](https://github.com/signalapp/libsignal/blob/main/LICENSE); npm declara `AGPL-3.0-only`).

Prós: protocolo de mensageria assíncrona mais estudado e implantado; implementação de referência mantida; proteção pós-quântica no handshake (PQXDH) e ao longo da sessão (SPQR); impressões digitais para verificação de contato já implementadas; bindings nativos oficiais para as duas plataformas móveis.
Contras: licença AGPL-3.0 (ver Riscos e Perguntas abertas); sem suporte oficial para terceiros e API sujeita a mudanças; exige um plugin Capacitor nativo (Swift + Kotlin/Java), porque não roda no WebView; build depende da cadeia Rust/artefatos da Signal.

### 2. libsodium (primitivas)

[libsodium](https://doc.libsodium.org/) é uma biblioteca de **primitivas** (licença ISC, versão 1.0.23 de 2026-12-21), com builds para iOS, Android e WebAssembly. Ela não implementa um protocolo de mensageria: não há sessões, pré-chaves nem ratchet.

Prós: madura, permissiva, multiplataforma.
Contras: usar libsodium para E2E exigiria **montar nós mesmos** o acordo de chaves, o ratchet, a gestão de pré-chaves e o formato das mensagens. Isso é exatamente cripto caseira, vedada pelo projeto. **Recusada.**

### 3. vodozemac / Olm (Matrix)

[vodozemac](https://github.com/matrix-org/vodozemac) é a implementação em Rust de Olm e Megolm do Matrix, licença **Apache-2.0**, mantida (release `0.12.0` em 2026-12-02). Teve [auditoria independente pública pela Least Authority em 2022](https://matrix.org/blog/2022/05/16/independent-public-audit-of-vodozemac-a-native-rust-reference-implementation-of-matrix-end-to-end-encryption/).

Prós: protocolo com ratchet duplo, auditado, licença permissiva.
Contras: pensado para o ecossistema Matrix (Olm para 1:1 entre dispositivos, Megolm para grupos); é crate Rust, sem binding oficial para Swift, Kotlin ou JS, então precisaríamos escrever e manter nossa própria ponte nativa; sem proteção pós-quântica no handshake equivalente ao PQXDH; correções de segurança recentes (0.11.2, 2026-11-05) mostram manutenção, mas também superfície a acompanhar.

### 4. MLS (RFC 9420) via OpenMLS

[MLS](https://www.rfc-editor.org/info/rfc9420) é um padrão IETF de mensageria segura, desenhado para **grupos** com entrada e saída eficientes de membros. [OpenMLS](https://github.com/openmls/openmls) é uma implementação em Rust sob licença **MIT**, com [avaliação de segurança pela SRLabs publicada em março de 2026](https://blog.openmls.tech/SRL-OpenMLS_security_assurance_assessment.pdf).

Prós: padrão aberto, licença permissiva, avaliação recente.
Contras: complexidade de grupos desnecessária para a v1, que é só 1:1; modelo de entrega (KeyPackages, mensagens de handshake, ordem) diferente do relay simples; crate Rust sem binding oficial para Swift/Kotlin/JS, exigindo ponte própria.

## Decisão

**Proposta:** adotar o **Signal Protocol (PQXDH + Triple Ratchet, isto é, Double Ratchet + SPQR)** usando a **libsignal oficial**, executada **no código nativo** por meio de um **plugin Capacitor próprio**: libsignal Swift no iOS e libsignal Java/Kotlin (`libsignal-android`) no Android. O SPQR não é opcional na v0.110.0: sessões novas o exigem ([`ratchet.rs`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/ratchet.rs)). Não implementar fallback para sessões sem PQXDH ou sem SPQR.

- A camada Angular/JS só chama o plugin com **plaintext local** (a mensagem digitada) e recebe de volta **plaintext local** (a mensagem decifrada) e **dados públicos ou cifrados** (chaves públicas, pré-chaves públicas, ciphertext). Chaves privadas, estado de sessão e registros de ratchet **nunca** atravessam a ponte para o WebView. O plaintext pode existir em memória na camada JS enquanto é digitado ou exibido, mas não pode ser persistido nessa camada.
- Todo o material privado e o estado do protocolo ficam no lado nativo. A chave privada de identidade fica no **Keychain (iOS)** e, no **Android**, é protegida pelo **Keystore**; em ambos os casos, fica fora de backups.
- **Exceção explícita para o estado serializado:** a libsignal entrega os registros de sessão, pré-chaves e demais estados como bytes serializados, que a aplicação precisa guardar ([`SessionRecord.swift`](https://github.com/signalapp/libsignal/blob/v0.110.0/swift/Sources/LibSignalClient/state/SessionRecord.swift), [`PreKeyRecord.swift`](https://github.com/signalapp/libsignal/blob/v0.110.0/swift/Sources/LibSignalClient/state/PreKeyRecord.swift)). Esses registros, que contêm material privado, e o histórico local de mensagens podem ficar em um **banco local cifrado**, acessado somente pelo código nativo. O banco usa uma solução de armazenamento cifrado estabelecida e auditada, com a chave de cifra guardada no Keychain (iOS) / Keystore (Android). O banco e as chaves que o protegem ficam **excluídos de backups** do sistema e da nuvem (no iOS, excluir o banco do backup e usar acessibilidade `ThisDeviceOnly` no Keychain; no Android, usar `noBackupFilesDir` e regras de exclusão de backup e transferência). Essa é a única exceção à regra "só Keychain/Keystore" do `AGENTS.md` e das regras do app, que devem ser atualizados no repo do app antes da implementação. A escolha concreta do banco passa por revisão do MPC Security.
- **Plataformas:** a v1 é **somente iOS e Android**. No browser e em `ionic serve`, o plugin **falha fechado**: as operações de criptografia retornam erro, sem fallback para WebAssembly, JavaScript ou envio sem criptografia. A UI pode ser desenvolvida no browser com dados simulados, sem gerar nem usar chaves reais.
- O pacote `@signalapp/libsignal-client` é **somente para Node** (desktop). Não é usado no app, e o relay NestJS **não precisa dele**.
- Recusadas: libsodium como base (levaria a cripto caseira); vodozemac e OpenMLS (exigem ponte nativa própria, sem binding oficial para as plataformas do app; OpenMLS é voltado a grupos).
- A aceitação desta proposta depende da resposta do Gustavo sobre a licença AGPL-3.0. Como o iOS faz parte da v1, **é condição de aceitação** resolver a distribuição na App Store, porque a libsignal não traz permissão adicional para isso (ver Riscos e Perguntas abertas).
- **Comportamento provisório da v1**, até os ADRs de dispositivos e de backup: cada conta tem **um único aparelho**. Se o usuário perder o aparelho, cria uma **nova identidade**, sem recuperar as chaves nem o histórico anteriores; os contatos veem isso como troca de identidade.

### Papel do servidor (NestJS + PostgreSQL)

O servidor atua só como **diretório de chaves públicas** e **relay de ciphertext**:

- Guarda e entrega apenas material **público**: chave pública de identidade, pré-chave curva assinada (pública, com assinatura), pré-chaves curvas públicas de uso único, pré-chaves pós-quânticas (KEM) públicas de uso único e pré-chave KEM pública de último recurso, conforme o [PQXDH](https://signal.org/docs/specifications/pqxdh/).
- **Todas** as pré-chaves KEM, tanto as de uso único quanto a de último recurso, são **assinadas** pela chave de identidade ([`kyber_prekey.rs`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/state/kyber_prekey.rs)). Antes de iniciar a sessão, o cliente nativo usa a libsignal para verificar as assinaturas da pré-chave curva assinada e da pré-chave KEM; se qualquer uma falhar, aborta ([`session.rs`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/session.rs)).
- Entrega de pré-chave de uso único deve ser **atômica** (uma pré-chave nunca é entregue a dois solicitantes), tanto para as curvas quanto para as KEM, aproveitando as transações do PostgreSQL. O schema e a atomicidade só serão modelados depois deste ADR, como diz a regra do DBA.
- **Esgotamento das pré-chaves de uso único:** cada tipo é tratado de forma independente. Se acabarem as pré-chaves curvas de uso único, o servidor entrega o bundle **sem** pré-chave curva de uso único. Se acabarem as KEM de uso único, entrega a **pré-chave KEM de último recurso**, também assinada. Nunca se inicia sessão sem pré-chave KEM. Esse fallback reduz o sigilo futuro inicial do handshake, mas a sessão continua cifrada.
- **Reposição:** o servidor permite que o próprio aparelho consulte quantas pré-chaves de uso único restam; quando o estoque estiver baixo, o aparelho gera e publica novas. A busca de bundles tem limite de taxa para dificultar o esgotamento deliberado. Quantidades e limites ficam para o ADR de modelo de pré-chaves.
- No recebimento, o cliente apaga as pré-chaves privadas de uso único utilizadas. Para a pré-chave KEM de último recurso, registra as combinações já usadas e rejeita repetições, como exige a interface [`KyberPreKeyStore`](https://github.com/signalapp/libsignal/blob/v0.110.0/rust/protocol/src/storage/traits.rs).
- Recebe, armazena temporariamente e entrega **ciphertext** por HTTPS/WebSocket, sem interpretar o conteúdo.
- **Nunca** recebe, guarda ou registra chaves privadas, plaintext ou estado de sessão.
- Não implementa criptografia de mensagem.
- Prazos de retenção do ciphertext e dos metadados **não** são definidos aqui (ADR de retenção).

### Verificação de contato

Sem verificação de identidade, um servidor malicioso ou comprometido pode **trocar a chave de identidade** de um contato e fazer um ataque de intermediário (MITM): a verificação das assinaturas das pré-chaves só prova que elas foram assinadas pela chave de identidade recebida, não que essa chave pertence ao contato ([PQXDH, seção 4.1](https://signal.org/docs/specifications/pqxdh/)). **Antes de liberar o app para usuários**, é obrigatório decidir e implementar a verificação de contatos ou, no mínimo, um aviso visível de troca de identidade, sem aceitar silenciosamente uma chave nova.

O ADR de verificação de contatos continua pendente. Este ADR registra que a libsignal já oferece impressões digitais numéricas e escaneáveis (`NumericFingerprintGenerator`), que podem servir de base para safety numbers / QR nesse ADR futuro.

### Push

Mantém-se a regra já existente: push só com identificador opaco ou sem payload; nunca conteúdo, remetente ou id de conversa. O conteúdo é buscado e decifrado pelo app depois.

## Consequências

- Código de cripto, pré-chaves e contratos de API de chaves passa a depender deste ADR; só começa depois de ele ser **Aceito**.
- O app ganha um plugin Capacitor nativo (Swift no iOS, Kotlin/Java no Android) que encapsula a libsignal. A ponte JS é uma superfície sensível e passa por revisão do MPC Security.
- Fixar versões da libsignal e acompanhar mudanças, já que o uso fora do Signal não é suportado e a API pode mudar.
- Chaves privadas e estado de sessão ficam no nativo, protegidos por Keychain/Keystore ou, pela exceção definida acima, em banco local cifrado, excluído de backups, com chave de cifra no Keychain/Keystore; proibido persistir esse material no WebView, `localStorage`, Preferences ou logs, analytics, telemetria e crash reports.
- A API expõe endpoints de publicação e busca de chaves **públicas** e de relay de ciphertext; o MPC Backend e o MPC DBA desenham contratos e schema depois da aceitação.
- **Licença do app:** a licença MIT atual do código próprio do app **não conflita** com a AGPL-3.0: a MIT é uma licença permissiva, [compatível com a GPL](https://www.gnu.org/licenses/license-list.html#Expat). O código próprio pode continuar MIT, mas o app combinado com a libsignal é distribuído sob AGPL-3.0. Ao distribuir pela App Store ou pelo Google Play, é preciso oferecer a quem recebe o app o **código-fonte correspondente** sob AGPL-3.0, incluindo os scripts necessários para gerar e compilar o binário (seções 1 e 6 da [LICENSE](https://github.com/signalapp/libsignal/blob/v0.110.0/LICENSE)). Isso abrange o plugin nativo e permite obter a versão exata da libsignal usada.
- **Licença na API:** a API atual não incorpora a libsignal. A seção 13 da AGPL-3.0 exige oferecer o código-fonte a usuários que interagem remotamente com uma versão modificada do programa; ela só afetaria a API se esta incorporasse a libsignal como versão modificada.
- Testes de interoperabilidade entre iOS e Android e com vetores conhecidos entram nos PRs de implementação.
- Os PRs de implementação incluem **testes negativos**: rejeição de pré-chave (curva ou KEM) com assinatura inválida; detecção e bloqueio de troca de identidade não aceita; rejeição de replay (mensagem repetida e mensagem inicial repetida, com pré-chave de uso único e com pré-chave KEM de último recurso); tratamento da ausência de pré-chave de uso único (sessão continua cifrada sem pré-chave curva de uso único, usa a KEM de último recurso quando acabarem as KEM de uso único e falha quando não houver pré-chave KEM); e persistência atômica (falha no meio da gravação não deixa o estado de sessão, a mensagem e o consumo de pré-chave inconsistentes).

### Fora do escopo (ADRs futuros)

- Modelo de pré-chaves em detalhe (quantidades, intervalos de reposição, pré-chaves de último recurso) e **vínculo de dispositivos / multi-dispositivo**. Até lá, vale o comportamento provisório de um aparelho por conta.
- **Backup e restauração de chaves**. Até lá, perder o aparelho significa criar uma nova identidade, sem histórico.
- **Rotação de chaves**.
- **Grupos** (fora da v1).
- **Política de retenção** de ciphertext e metadados, incluindo backups.
- **Sealed sender** e outras medidas de **minimização de metadados**.
- **Autenticação e sessões**.
- **Verificação de contatos** (política e UX). Deve ser decidida, ao menos quanto ao aviso de troca de identidade, antes de liberar o app para usuários; não bloqueia a implementação inicial do plugin.
- **LGPD**.

### Riscos

- **WebView:** a UI roda em WebView; XSS ou dependência comprometida poderia ler o plaintext exibido ou digitado. Mitigação: material privado nunca no JS; CSP restrita; cuidado com dependências. O plaintext inevitavelmente existe na UI, então a proteção do WebView continua relevante.
- **Licença AGPL-3.0 e App Store:** a [LICENSE](https://github.com/signalapp/libsignal/blob/v0.110.0/LICENSE) da libsignal v0.110.0 é a AGPL-3.0 sem permissão adicional para a App Store. A permissão que a Signal adicionou em 2016 era para a antiga libsignal-protocol-c ([blog da Signal](https://signal.org/blog/license-update/)). O pedido de uma permissão equivalente para a libsignal atual, [signalapp/libsignal#677](https://github.com/signalapp/libsignal/issues/677), estava **aberto** em 2026-12-28, sem resposta da Signal; a issue aponta tensão entre as seções 6, 10 e 12 da AGPL e os termos da App Store. Como o iOS faz parte da v1, resolver essa questão (por permissão da Signal, outra forma de distribuição no iOS compatível com a licença, ou parecer jurídico) é **condição de aceitação** deste ADR. Publicar o código-fonte correspondente, por si só, não resolve essa tensão.
- **MITM pelo servidor:** ver Verificação de contato. A decisão sobre verificação ou aviso de troca de identidade é pré-requisito para liberar o app para usuários.
- **Pós-quântico:** na libsignal v0.110.0, sessões novas usam obrigatoriamente o PQXDH, que protege o handshake, e o [SPQR / Triple Ratchet](https://signal.org/blog/spqr/) (especificação [ML-KEM Braid](https://signal.org/docs/specifications/mlkembraid/)), que acrescenta proteção pós-quântica contínua. O SPQR é aplicado pelas APIs públicas de envio e recebimento, sem código criptográfico próprio. Riscos restantes: a autenticação das chaves de identidade no PQXDH ainda depende de curvas elípticas e não protege contra um adversário quântico **ativo** ([PQXDH, seção 4.8](https://signal.org/docs/specifications/pqxdh/)); o SPQR aumenta o estado persistido e pode aumentar o tamanho das mensagens, o que deve ser medido para definir os limites da API; e atualizações da libsignal podem mudar o formato. Os testes de interoperabilidade iOS/Android devem confirmar que as duas plataformas estabelecem sessões com SPQR.
- **Suporte e mudanças de API:** uso externo não suportado; atualizações podem quebrar a ponte nativa.
- **Complexidade nativa:** manter plugin em duas plataformas aumenta o custo de build e CI.

## Perguntas abertas para o Gustavo

1. A licença **AGPL-3.0** da libsignal é aceitável para o app, considerando que o app combinado, distribuído na App Store e no Google Play, terá de oferecer o código-fonte correspondente sob AGPL-3.0, incluindo os scripts de build?
2. O app continuará **open source**? Hoje os dois repos são públicos sob MIT. O código próprio pode continuar MIT, com o app combinado distribuído sob AGPL-3.0. Se um dia o app for fechado, a AGPL ainda exigiria oferecer o código-fonte correspondente a quem recebe o binário.
3. **Condição de aceitação:** a v1 inclui iOS, e a libsignal não concede permissão adicional para a App Store ([issue #677](https://github.com/signalapp/libsignal/issues/677)). Como distribuir o iOS: aguardar ou solicitar uma permissão da Signal, consultar parecer jurídico e decidir se aceita o risco, começar a v1 só no Android, ou adotar outra biblioteca?
4. Aceita o custo de um **plugin Capacitor nativo** (Swift + Kotlin/Java) e de acompanhar uma biblioteca cujo uso externo não é suportado?

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisão e merge)
