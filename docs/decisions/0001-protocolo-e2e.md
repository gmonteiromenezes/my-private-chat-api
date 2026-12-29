# Protocolo e biblioteca de criptografia E2E para chat 1:1

## Status

Proposto

## Data

2026-12-28

## Contexto

O My Private Chat é um app mobile de chat 1:1 com criptografia ponta a ponta (E2E). O cliente é Ionic + Angular + Capacitor; a API é Node.js + NestJS + PostgreSQL + WebSocket. O servidor **nunca** lê mensagens: só armazena e entrega blobs cifrados e chaves **públicas**, e guarda o mínimo de metadados. As chaves privadas nunca saem do aparelho e, no cliente, ficam só no Keychain (iOS) / Keystore (Android).

A lista única de decisões pendentes em `AGENTS.md` (idêntica nos dois repos) começa por **protocolo/biblioteca de criptografia**, com a regra de usar biblioteca estabelecida e auditada e de vedar cripto caseira. O modelo de pré-chaves, o schema e os contratos de API que dependem dessa escolha esperam este ADR.

Restrições consideradas:

- Chat 1:1 assíncrono (o destinatário pode estar offline), v1 sem grupos.
- Cifrar e decifrar **somente no aparelho**; nada de material privado ou plaintext na camada JS/WebView, em `localStorage`, Preferences, cache do WebView ou logs/telemetria.
- O servidor é relay de ciphertext e diretório de chaves públicas; não implementa criptografia de mensagem.
- Nada de protocolo ou ratchet montado por nós a partir de primitivas.
- Os dois repos são públicos e estão sob licença **MIT**.

## Opções consideradas

### 1. Signal Protocol (PQXDH + Double Ratchet) via libsignal oficial

O Signal Protocol combina um acordo de chaves inicial assíncrono — [X3DH](https://signal.org/docs/specifications/x3dh/), hoje substituído pelo [PQXDH](https://signal.org/docs/specifications/pqxdh/), que acrescenta um encapsulamento pós-quântico (KEM) — com o [Double Ratchet](https://signal.org/docs/specifications/doubleratchet/), que dá sigilo futuro (*forward secrecy*) e segurança pós-comprometimento. A [libsignal](https://github.com/signalapp/libsignal) é a implementação de referência, escrita em Rust e usada pelos clientes oficiais do Signal.

Fatos verificados em 2026-12-28:

- **Manutenção ativa:** última release `v0.110.0`, publicada em 2026-12-18 ([releases](https://github.com/signalapp/libsignal/releases)).
- **Bindings oficiais:** o README diz que os produtos do repositório são as bibliotecas **Java, Swift e TypeScript** que encapsulam o Rust ([README](https://github.com/signalapp/libsignal#overview)).
- **TypeScript = Node, não WebView:** o pacote npm [`@signalapp/libsignal-client`](https://www.npmjs.com/package/@signalapp/libsignal-client) traz binários nativos (`.node`) só para Windows, macOS e Linux desktop (x64 e arm64). Não há build oficial para browser/WebView nem para iOS/Android via JavaScript.
- **Android e iOS nativos:** a Signal publica `org.signal:libsignal-android` (armeabi-v7a, arm64-v8a, x86, x86_64) no Maven `https://build-artifacts.signal.org/libraries/maven/`; o Swift usa SwiftPM com o XCFramework `LibSignalFfi` ([README](https://github.com/signalapp/libsignal#building), [Package.swift](https://github.com/signalapp/libsignal/blob/main/Package.swift)).
- **PQXDH presente:** a libsignal tem tipos de pré-chave KEM (`KyberPreKeyStore`, `KemKeys`) usados pelo PQXDH ([DataStoreProtocols.swift](https://github.com/signalapp/libsignal/blob/main/swift/Sources/LibSignalClient/DataStoreProtocols.swift)).
- **Impressões digitais prontas:** há `NumericFingerprintGenerator`, com impressão exibível e escaneável (QR), em Swift e Java ([Fingerprint.swift](https://github.com/signalapp/libsignal/blob/main/swift/Sources/LibSignalClient/Fingerprint.swift)).
- **Análise e verificação:** o protocolo tem análise formal acadêmica (por exemplo, [Cohn-Gordon et al.](https://eprint.iacr.org/2016/1013) e a análise do handshake, incluindo PQXDH, na [USENIX Security 2025](https://www.usenix.org/conference/usenixsecurity25/presentation/hashimoto-key-exchange)). Em 2026-11-10, o Google DeepMind publicou provas verificadas em Lean, no nível de código de máquina AArch64, cobrindo o handshake PQXDH e o Triple Ratchet da libsignal ([AlphaProof Code](https://google-deepmind.github.io/code-verification)). A Signal mantém um programa de divulgação de vulnerabilidades ([signal.org/security](https://signal.org/security/)). Não encontramos um relatório público de auditoria tradicional de terceiros específico da libsignal; o nível de escrutínio vem do uso em produção pelo Signal, das análises formais e da verificação acima.
- **Suporte externo:** o README diz que o uso fora do Signal **não é suportado** e que APIs e camadas de ponte podem mudar sem aviso.
- **Licença:** **AGPL-3.0** ([LICENSE](https://github.com/signalapp/libsignal/blob/main/LICENSE); npm declara `AGPL-3.0-only`).

Prós: protocolo de mensageria assíncrona mais estudado e implantado; implementação de referência mantida; proteção pós-quântica no handshake (PQXDH); impressões digitais para verificação de contato já implementadas; bindings nativos oficiais para as duas plataformas móveis.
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

**Proposta:** adotar o **Signal Protocol (PQXDH + Double Ratchet)** usando a **libsignal oficial**, executada **no código nativo** por meio de um **plugin Capacitor próprio**: libsignal Swift no iOS e libsignal Java/Kotlin (`libsignal-android`) no Android.

- A camada Angular/JS só chama o plugin com **plaintext local** (a mensagem digitada) e recebe de volta **plaintext local** (a mensagem decifrada) e **dados públicos ou cifrados** (chaves públicas, pré-chaves públicas, ciphertext). Chaves privadas, estado de sessão e registros de ratchet **nunca** atravessam a ponte para o WebView.
- Todo o material privado e o estado do protocolo ficam no lado nativo, protegidos pelo **Keychain (iOS) / Keystore (Android)**, conforme já exigem o `AGENTS.md` e as regras do app. O desenho concreto de armazenamento (por exemplo, banco local cifrado com chave guardada no Keychain/Keystore) será detalhado na implementação, com revisão do MPC Security.
- Recusadas: libsodium como base (levaria a cripto caseira); vodozemac e OpenMLS (exigem ponte nativa própria, sem binding oficial para as plataformas do app; OpenMLS é voltado a grupos).
- A aceitação desta proposta depende da resposta do Gustavo sobre a licença AGPL-3.0 (ver Perguntas abertas).

### Papel do servidor (NestJS + PostgreSQL)

O servidor atua só como **diretório de chaves públicas** e **relay de ciphertext**:

- Guarda e entrega apenas material **público**: chave pública de identidade, pré-chave assinada (pública, com assinatura), pré-chaves pós-quânticas (KEM) públicas, assinadas ou de último recurso, e pré-chaves públicas de uso único, conforme o PQXDH.
- Entrega de pré-chave de uso único deve ser **atômica** (uma pré-chave nunca é entregue a dois solicitantes), aproveitando as transações do PostgreSQL. O schema e a atomicidade só serão modelados depois deste ADR, como diz a regra do DBA.
- Recebe, armazena temporariamente e entrega **ciphertext** por HTTPS/WebSocket, sem interpretar o conteúdo.
- **Nunca** recebe, guarda ou registra chaves privadas, plaintext ou estado de sessão.
- Não implementa criptografia de mensagem.
- Prazos de retenção do ciphertext e dos metadados **não** são definidos aqui (ADR de retenção).

### Verificação de contato

O ADR de verificação de contatos continua pendente. Este ADR apenas registra que a libsignal já oferece impressões digitais numéricas e escaneáveis (`NumericFingerprintGenerator`), que podem servir de base para safety numbers / QR nesse ADR futuro.

### Push

Mantém-se a regra já existente: push só com identificador opaco ou sem payload; nunca conteúdo, remetente ou id de conversa. O conteúdo é buscado e decifrado pelo app depois.

## Consequências

- Código de cripto, pré-chaves e contratos de API de chaves passa a depender deste ADR; só começa depois de ele ser **Aceito**.
- O app ganha um plugin Capacitor nativo (Swift no iOS, Kotlin/Java no Android) que encapsula a libsignal. A ponte JS é uma superfície sensível e passa por revisão do MPC Security.
- Fixar versões da libsignal e acompanhar mudanças, já que o uso fora do Signal não é suportado e a API pode mudar.
- Chaves privadas e estado de sessão ficam no nativo, protegidos por Keychain/Keystore; proibido persistir esse material no WebView, `localStorage`, Preferences ou logs, analytics, telemetria e crash reports.
- A API expõe endpoints de publicação e busca de chaves **públicas** e de relay de ciphertext; o MPC Backend e o MPC DBA desenham contratos e schema depois da aceitação.
- Se a AGPL-3.0 for aceita, a distribuição do app precisa cumprir a AGPL (disponibilizar o código-fonte correspondente sob AGPL), o que conflita com a licença MIT atual do app. A API não incorpora a libsignal e não é afetada diretamente.
- Testes de interoperabilidade entre iOS e Android e com vetores conhecidos entram nos PRs de implementação.

### Fora do escopo (ADRs futuros)

- Modelo de pré-chaves em detalhe (quantidades, reposição, pré-chaves de último recurso) e **vínculo de dispositivos / multi-dispositivo**.
- **Backup e restauração de chaves**.
- **Rotação de chaves**.
- **Grupos** (fora da v1).
- **Política de retenção** de ciphertext e metadados, incluindo backups.
- **Sealed sender** e outras medidas de **minimização de metadados**.
- **Autenticação e sessões**.
- **Verificação de contatos** (política e UX).
- **LGPD**.

### Riscos

- **WebView:** a UI roda em WebView; XSS ou dependência comprometida poderia ler o plaintext exibido ou digitado. Mitigação: material privado nunca no JS; CSP restrita; cuidado com dependências. O plaintext inevitavelmente existe na UI, então a proteção do WebView continua relevante.
- **Licença AGPL-3.0:** obriga a disponibilizar o código-fonte correspondente sob AGPL a quem recebe o app distribuído. Há histórico de atrito entre GPL e os termos da App Store da Apple; em 2016 a Signal adicionou uma permissão específica para a App Store na antiga libsignal-protocol-c ([blog da Signal](https://signal.org/blog/license-update/)), mas não verificamos se essa permissão vale para a libsignal atual em AGPL. Precisa de decisão do Gustavo.
- **Pós-quântico:** o PQXDH protege o handshake contra adversário que grava agora para decifrar depois, mas o Double Ratchet clássico continua baseado em curva elíptica. A Signal anunciou o [SPQR / Triple Ratchet](https://signal.org/blog/spqr/) (especificação [ML-KEM Braid](https://signal.org/docs/specifications/mlkembraid/)); o código existe na libsignal (`rust/protocol/src/triple_ratchet.rs`), mas não avaliamos se está exposto de forma estável nos bindings. Reavaliar em ADR futuro se necessário.
- **Suporte e mudanças de API:** uso externo não suportado; atualizações podem quebrar a ponte nativa.
- **Complexidade nativa:** manter plugin em duas plataformas aumenta o custo de build e CI.

## Perguntas abertas para o Gustavo

1. A licença **AGPL-3.0** da libsignal é aceitável para o app?
2. O app continuará **open source**? Hoje os dois repos são públicos sob MIT. Se sim, cumprir a AGPL é simples (mudar a licença do app para AGPL-3.0); se um dia for fechado, a AGPL ainda exigiria oferecer o código-fonte a quem recebe o binário.
3. Há planos de publicar na **App Store** da Apple? Se sim, vale confirmar a compatibilidade da AGPL-3.0 atual da libsignal com os termos da loja antes de aceitar.
4. Aceita o custo de um **plugin Capacitor nativo** (Swift + Kotlin/Java) e de acompanhar uma biblioteca cujo uso externo não é suportado?
5. A proteção pós-quântica só no handshake (PQXDH) é suficiente para a v1, deixando o Triple Ratchet/SPQR para avaliação futura?

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisão e merge)
