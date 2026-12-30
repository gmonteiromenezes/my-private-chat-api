# Autenticação e sessões

## Status

Proposto

## Data

2026-12-29

## Contexto

O My Private Chat é um chat 1:1 com criptografia ponta a ponta (E2E), com cliente Ionic + Angular + Capacitor (somente iOS e Android na v1) e API NestJS + PostgreSQL + WebSocket. Os dois repositórios são públicos e MIT. O uso inicial é pessoal e de amigos, sem publicação nas lojas por enquanto, mas a escolha não pode impedir uma publicação futura.

Este ADR define o cadastro, o identificador da conta, a autenticação do aparelho na API e no WebSocket, as sessões, a revogação e os dados pessoais envolvidos. Ele depende do [ADR 0001](0001-protocolo-e2e.md): Olm com vodozemac, identidade Ed25519/Curve25519 no aparelho, fixação de chaves e verificação por QR, um aparelho por conta, banco local cifrado e falha fechada no browser. O ADR 0001 continua Proposto até o protótipo; este ADR só pode ser aceito depois dele.

Autenticar-se na API permite publicar chaves públicas e enviar e receber ciphertext. Isso não autentica um contato: a identidade do contato continua sendo verificada no cliente, conforme o ADR 0001. O servidor nunca lê mensagens nem recebe chaves privadas. Não será montada criptografia caseira; todas as dependências precisam ser compatíveis com distribuição sob licença permissiva.

## Opções consideradas

### Identificador e cadastro

| Opção | Privacidade | Abuso | Recuperação | Custo |
| --- | --- | --- | --- | --- |
| Telefone | Liga a conta a um identificador civil; facilita descoberta por agenda e correlação | Reduz cadastros em massa, mas sofre com SIM swap e reciclagem de números | Permite recuperar o acesso ao servidor, não as chaves nem o histórico | SMS com custo recorrente e risco de fraude de envio massivo; depende de provedor externo |
| E-mail | Dado pessoal direto e estável; depende de provedor de e-mail | Reduz pouco o abuso, pois e-mails são fáceis de criar | Permite recuperar o acesso ao servidor, não as chaves nem o histórico | Baixo, com necessidade de serviço de envio e mais um operador |
| Nenhum: id aleatório + convite/QR | Melhor opção; o servidor não recebe identificador pessoal direto | Sem controle, facilita contas em massa; convite de uso único controla o cadastro | Não há recuperação da conta na perda do aparelho | Zero; não exige fornecedor externo |

| Username mutável e removível ligado a um id interno aleatório | Não exige dado de contato, mas o username é dado pessoal e permite que outros usuários encontrem a conta | Exige busca exata, limites de taxa e proteção contra nomes parecidos e reutilização | Não permite recuperar a conta | Zero |

Foram consideradas também o login com Google ou Apple e o uso de senha. Login social cria dependência de terceiros e vínculo com outra identidade; senha exige cadastro recuperável e adiciona um segredo que a API precisaria proteger. As duas opções foram recusadas para a v1.

### Chave de autenticação do aparelho

1. **Usar a própria Ed25519 de identidade do Olm.** A mesma chave seria usada para autenticar o aparelho no servidor e para autenticar chaves do protocolo E2E. Reduz também a negabilidade, porque a chave que identifica a pessoa no E2E passaria a assinar cada acesso ao servidor. Recusado.
2. **Derivar a chave de autenticação da identidade Olm**, por exemplo com HKDF. Separa os valores das chaves, mas compromete as duas se a origem for comprometida, exige exportar material da identidade e impede que a chave de autenticação nasça e permaneça no hardware. Recusado.
3. **Gerar uma chave independente no Keychain/Keystore.** Escolhido. Permite revogar o acesso à API sem depender das chaves E2E e mantém a chave privada não exportável.

**Algoritmo:** ECDSA P-256 com SHA-256 (**ES256**), porque é o algoritmo de assinatura suportado pelo Secure Enclave do iOS e pelo Android Keystore, incluindo StrongBox e TEE. Ed25519 ([RFC 8032](https://www.rfc-editor.org/rfc/rfc8032.html)) no hardware é menos uniforme entre as duas plataformas. Passkeys/WebAuthn foram recusadas como mecanismo principal porque normalmente sincronizam credenciais entre aparelhos e dependem de interação do usuário, o que não combina com a regra de um aparelho e com a renovação automática.

### Tokens

- **JWT autocontido:** dispensa consulta ao banco, mas exige lista de revogação para invalidar o acesso imediatamente e uma chave de assinatura no servidor. Recusado.
- **Tokens opacos aleatórios, com hash no PostgreSQL:** escolhido. A revogação vale na requisição seguinte, e não há chave de assinatura de tokens no servidor.
- **Assinar cada requisição (DPoP, [RFC 9449](https://www.rfc-editor.org/rfc/rfc9449.html), ou mTLS):** protege melhor em caso de vazamento do token de acesso. Aumenta a complexidade da integração nativa e do WebSocket. Fica como endurecimento futuro; na v1, a chave do aparelho assina cadastro, login, renovação, logout e exclusão.

### WebSocket

- O WebSocket padrão do browser não permite enviar cabeçalho `Authorization`, o que costuma levar ao uso de token na URL. Token na URL foi recusado ([RFC 6750](https://www.rfc-editor.org/rfc/rfc6750.html), seção 2.3).
- Autenticar na primeira mensagem depois de abrir a conexão deixa uma conexão não autenticada aberta. Recusado.
- Socket.IO envia credenciais no pacote de conexão, depois do handshake HTTP. Por isso, será usado **WebSocket nativo** ([RFC 6455](https://www.rfc-editor.org/rfc/rfc6455.html)), com o adaptador `ws` do NestJS.

## Decisão

Em **2026-12-30**, o Gustavo decidiu:

1. **Identificador:** username que pode ser trocado ou apagado e que aponta para um id interno aleatório e imutável, com proteção contra enumeração e limite de taxa nas buscas. O QR continua sendo a verificação de identidade.
2. **Cadastro:** somente por convite emitido pelo próprio Gustavo.
3. **Perda do aparelho:** não há recuperação; a pessoa cria uma conta nova.

Não restam perguntas de produto abertas neste ADR.

### Cadastro e identificador

- A conta não tem telefone, e-mail nem senha. O identificador interno é um **id opaco, aleatório e imutável de 128 bits**, gerado pelo CSPRNG do aparelho e codificado em base64url, que também é o identificador do registro de identidade do ADR 0001. O servidor recusa colisão por restrição de unicidade. Cada conta pode ter **um username**, opcional, que pode ser criado, trocado ou apagado pelo titular e aponta para esse id (ver Username).
- Nomes de exibição e apelidos ficam **somente no aparelho** de cada usuário, no banco local cifrado. Não há perfil no servidor, agenda enviada nem listagem de contas. A única busca por nome é a busca exata por username.
- **Cadastro somente por convite**, conforme decisão de 2026-12-30. Somente o Gustavo, como operador, emite convites, por comando administrativo local no servidor; não há endpoint administrativo público, e os usuários não podem emitir convites. Cada convite é um segredo de 256 bits, de uso único, válido por **7 dias**, entregue pessoalmente ou por canal privado, em texto ou QR code. O servidor guarda apenas o hash SHA-256 do convite e sua validade. O operador pode revogar convites ainda não usados e desligar o cadastro por completo com uma configuração do servidor.
- O QR de convite e o QR de contato são distintos e têm tipos diferentes no app. O QR de contato segue o ADR 0001 (id da conta e as duas chaves públicas de identidade). Ler um convite não fixa a identidade de ninguém.
- Não serão exigidos App Attest, Play Integrity nem CAPTCHA na v1, para não adicionar terceiros nem dados de dispositivo. A exigência de hardware é aplicada pelo app oficial; o servidor não consegue comprovar onde a chave foi gerada (ver Riscos).

**Fluxo:**

1. Antes do cadastro, o app mostra o aviso de privacidade. O plugin nativo gera a conta Olm, a chave de autenticação independente, o id da conta e um **código de exclusão** aleatório de 256 bits, e persiste tudo no armazenamento nativo como cadastro pendente. O código de exclusão fica guardado com a mesma proteção nativa dos tokens, fora de backups.
2. O aparelho pede um desafio para a finalidade `register`.
3. O aparelho envia uma prova assinada pela chave de autenticação contendo o desafio, o convite, o id da conta, sua chave pública de autenticação, o registro de identidade Olm, as pré-chaves iniciais, a chave de fallback, o hash SHA-256 do código de exclusão e, se o usuário escolher um, o username inicial normalizado. A chave Ed25519 do Olm também assina, no JSON canônico do ADR 0001, um registro de tipo próprio `mpc-auth-binding-v1`, com o id da conta, as duas chaves públicas Olm e a impressão digital da chave de autenticação ([RFC 7638](https://www.rfc-editor.org/rfc/rfc7638.html)). Isso prova a posse das duas chaves.
4. O servidor valida a prova, o registro de identidade e a assinatura de vínculo. Antes disso, consome o desafio em uma transação separada (ver Desafio e resposta assinada). Depois, em **uma transação** no PostgreSQL, consome o convite, cria a conta com seu único aparelho e o username, se houver, grava as chaves públicas e a primeira sessão e apaga o convite usado, sem guardar relação entre convite e conta. Se qualquer parte dessa segunda transação falhar, ela é desfeita por completo e o convite continua disponível; somente o desafio permanece consumido.
5. O app mostra o código de exclusão, apenas em memória, e pede que o usuário o guarde fora do aparelho, em um gerenciador de senhas ou em papel. O código só é apagado do aparelho depois que o usuário confirmar explicitamente **"Salvei o código"**. Até essa confirmação, o app não libera o envio nem a leitura de mensagens. Se o app fechar antes ou durante a exibição, ou se o usuário não confirmar, a próxima abertura mostra novamente o mesmo código. Esse código **só exclui** a conta; não permite entrar nela nem recuperar mensagens.

O servidor não guarda informação sobre a confirmação. Se o usuário declarar que salvou o código sem tê-lo salvo, ou perdê-lo depois, poderá gerar um novo código nas configurações enquanto ainda tiver acesso ao aparelho. O novo código fica no armazenamento nativo até o usuário confirmar que o salvou e o servidor substituir o anterior; o antigo continua válido até essa substituição, feita por uma prova assinada com finalidade `delete-code`. Se a resposta se perder, o aparelho mantém o novo código e repete a substituição com um novo desafio. Se o usuário perder ao mesmo tempo o aparelho e o código, a conta fica órfã. Nesse caso, vale a exclusão por inatividade definida em Metadados mínimos.

Se a resposta do cadastro se perder, o aparelho tenta fazer login com as mesmas chaves. Se a conta existir, conclui localmente o cadastro; se não existir, repete o cadastro com o mesmo convite, se ainda válido. Um id de conta, uma chave de autenticação ou uma chave de identidade Olm já cadastrados não podem ser cadastrados de novo. As chaves de identidade e de autenticação de uma conta são **imutáveis**.

### Username

O username serve apenas para encontrar uma conta. Ele não é usado para login, não recupera a conta e não prova a identidade de ninguém. O usuário pode usar o app sem username, adicionando contatos por QR.

**Formato e normalização.** Cliente e servidor aplicam a mesma regra; o servidor é a autoridade:

1. Rejeita entrada com mais de **64 bytes** em UTF-8.
2. Aplica a normalização **NFKC** do Unicode e converte somente as letras ASCII `A`–`Z` em `a`–`z`, sem depender do idioma do aparelho.
3. Exige a expressão `^[a-z][a-z0-9_]{2,23}$`: de **3 a 24 caracteres**, começando por letra e contendo apenas letras minúsculas ASCII, números e `_`. Também rejeita `_` no final e dois ou mais `_` consecutivos.

O app mostra a forma normalizada ao usuário antes de salvar. A interface pode exibir `@` antes do username e remover um único `@` inicial digitado pelo usuário; a API recebe somente o username, sem `@`. Não são removidos espaços automaticamente. Essa é uma regra ASCII restrita, mais simples que os perfis internacionalizados do [RFC 8265](https://www.rfc-editor.org/rfc/rfc8265.html); usernames com acentos, outros alfabetos ou emojis foram recusados.

**Unicidade e proteção contra homógrafos.** O PostgreSQL impõe unicidade do username normalizado e também de uma **chave de similaridade**, usada somente para impedir nomes parecidos. A chave é calculada a partir do username, nesta ordem: remover `_`; trocar `0` por `o`; trocar `1` e `i` por `l`; trocar `rn` por `m`; trocar `vv` por `w`. Por exemplo, `maria`, `mar1a` e `ma_ria` ficam impedidos de pertencer a contas diferentes. Algumas transformações ainda podem deixar nomes parecidos; por isso, o QR continua obrigatório para verificar a identidade. O uso de um único alfabeto segue a orientação do [Unicode UTS #39](https://www.unicode.org/reports/tr39/).

**Reservados:** são recusados, comparando também pela chave de similaridade, `admin`, `administrator`, `administrador`, `root`, `system`, `sistema`, `support`, `suporte`, `help`, `ajuda`, `security`, `seguranca`, `privacy`, `privacidade`, `abuse`, `api`, `official`, `oficial`, `mod`, `moderator`, `moderador`, `mpc`, `myprivatechat`, `null`, `undefined`, `deleted`, `anonymous`, `anonimo`, `login`, `logout`, `register`, `settings`, `invite` e `convite`. Também são recusados nomes cuja chave de similaridade comece com `mpc` ou `myprivatechat`. O operador pode acrescentar nomes à lista, sem retirar automaticamente um username já atribuído.

**Busca.** A busca usa `POST /usernames/lookup`, com o username no corpo, e exige autenticação. O servidor normaliza a entrada e procura **somente o username completo por igualdade**. Não há busca por prefixo, trecho, aproximação, sugestão, autocomplete, envio em lote nem listagem, e não existe endpoint separado de disponibilidade. A chave de similaridade não é usada na busca.

- Em caso de sucesso, a resposta traz somente o id interno, o username atual e o registro público de identidade Olm. A busca não consome pré-chaves.
- Se o username não existir, estiver em quarentena ou pertencer a uma conta que bloqueou quem fez a busca, a resposta é **sempre o mesmo 404**, com o mesmo corpo e os mesmos cabeçalhos, sem nenhum dado da conta.
- Todas as buscas válidas executam a mesma consulta parametrizada ao PostgreSQL, que já exclui contas que bloquearam o solicitante. A resposta de toda busca válida, com sucesso ou não, só é enviada depois de um tempo mínimo de **300 ms** desde o recebimento, para reduzir diferenças de tempo. Isso não garante tempo absolutamente constante.
- Todas as tentativas autenticadas contam para os limites, inclusive buscas sem resultado e entradas inválidas. Não são registrados os usernames pesquisados nem quem pesquisou.

**Troca, exclusão e quarentena.** O titular cria, troca ou apaga o próprio username por requisição autenticada; a conta vem sempre do token. A troca ou exclusão **não altera** o id interno, a chave de autenticação, as chaves Olm, as pré-chaves, as sessões nem os bloqueios.

- Na mesma transação, o servidor remove o username anterior, coloca sua chave de similaridade em **quarentena por 90 dias** e, se houver novo username, atribui o novo. Se o novo estiver indisponível, nada muda. A exclusão da conta, inclusive automática, também coloca o username atual em quarentena.
- A atribuição, a remoção e a exclusão da conta usam uma tabela única de ocupação de usernames, com chave primária na chave de similaridade, tanto para nomes ativos quanto para nomes em quarentena. Isso impede que duas contas obtenham o mesmo nome em operações concorrentes. Todas essas operações seguem uma ordem fixa: primeiro bloqueiam a conta e depois as linhas de username.
- Durante a quarentena, **ninguém** pode usar o nome nem uma variante com a mesma chave de similaridade, inclusive a conta anterior. Depois de 90 dias, o nome fica disponível para qualquer conta, e o registro de quarentena é apagado. A tentativa de reutilização apaga a quarentena expirada na mesma transação; uma rotina diária apaga as demais. Essa remoção não depende de outro prazo.
- Ao criar ou trocar um username, **inclusive no cadastro inicial**, a resposta para nome ocupado, em quarentena, reservado, variante parecida ou username de uma conta que bloqueou o solicitante é sempre o mesmo **409**, com corpo genérico `{"error":"username_unavailable"}` e os mesmos cabeçalhos. Manter o mesmo username atual não altera nada.
- As tentativas de atribuir username usam **os mesmos contadores compartilhados da busca** por username, por conta, por IP e globais, além dos limites próprios de alteração. No cadastro, ainda não existe conta: usam-se os mesmos limites por IP e globais e, no lugar do limite por conta, um contador em memória indexado pelo HMAC do convite, com os mesmos valores. O servidor só verifica a disponibilidade do username no cadastro depois de validar a prova assinada e a validade do convite, e antes de qualquer verificação de disponibilidade consome os limites compartilhados. Se o limite for excedido, retorna 429 sem consumir o convite. Apagar o próprio username não consome os contadores de busca.
- Toda tentativa de atribuição, no cadastro ou depois dele, com sucesso ou com 409, só responde depois do mesmo tempo mínimo de **300 ms** usado na busca. Nomes reservados também passam pela mesma consulta ao banco antes de retornar o 409 genérico.

**Fixação no cliente.** O cliente fixa cada contato pelo **id interno + par de chaves de identidade Olm Ed25519/Curve25519**, nunca pelo username. O username é apenas um rótulo local, guardado no banco cifrado e atualizado pela mensagem de controle E2E do próprio contato ou por uma busca explícita. O diretório consultado pelo id interno não devolve usernames.

- Um contato encontrado por username começa como **não verificado**. A verificação continua sendo pelo QR do ADR 0001, que contém o id interno e as duas chaves públicas, ou pela comparação da impressão digital.
- Se um username antes associado a um contato passar a apontar para **outro id interno**, inclusive depois da quarentena, o app avisa que o nome agora pertence a outra conta, não associa a nova conta ao contato existente, não transfere verificação nem histórico e não envia mensagens para ela automaticamente. Adicioná-la exige ação explícita e cria um contato separado, não verificado.
- Se o mesmo id interno apresentar **outra identidade Olm**, o cliente aplica o aviso e o bloqueio de troca de identidade do ADR 0001.
- Se um contato trocar ou apagar o próprio username, a conversa e a verificação continuam ligadas ao mesmo id interno. Uma busca pelo nome antigo não redireciona para a conta.

**Notificação aos contatos sobre mudança de username.** Depois que o servidor confirma a criação, a troca ou a remoção do username, o aparelho envia uma **mensagem de controle cifrada ponta a ponta com Olm** a cada contato guardado localmente, exceto os que o usuário bloqueou. A mensagem contém o novo username normalizado ou a indicação de remoção. O app informa ao usuário, antes de confirmar a alteração, que seus contatos receberão esse aviso.

- A mensagem de controle é um tipo próprio do conteúdo interno cifrado, `username-update-v1`, com um número de sequência crescente mantido no banco local cifrado. Ela usa os mesmos envelopes e mensagens Olm (`PreKey` e `Normal`) do ADR 0001, com os mesmos campos cifrados de remetente, destinatário e identidades. O envelope externo não identifica esse tipo, e o push continua sem conteúdo. O servidor apenas entrega ciphertext: **não guarda, não interpreta nem difunde** histórico de usernames em claro e não recebe a lista de contatos.
- Antes de pedir a alteração ao servidor, o aparelho grava a operação pendente no banco local cifrado. Se a resposta se perder ou o app fechar, ele consulta o próprio username atual pela consulta autenticada dos dados da conta e envia a notificação correspondente. A fila de notificações também fica no banco local cifrado e é retomada ao abrir o app, respeitando o limite de envio de mensagens. Uma alteração mais recente substitui na fila a notificação ainda não enviada ao mesmo contato; se já tiver sido cifrada, a nova é enviada depois dela.
- Para contatos salvos sem sessão Olm, o aparelho não consome pré-chaves automaticamente: envia o username atual em mensagem de controle quando a primeira conversa for iniciada. O aparelho também envia seu username atual, se houver, ao iniciar uma conversa com um novo contato.
- O receptor só aceita a mensagem depois de decifrá-la e validar a sessão, o remetente, o destinatário e as identidades fixadas, conforme o ADR 0001, e depois de validar o formato do username. Em uma única transação local, atualiza o rótulo **somente do contato remetente** e mostra um aviso discreto na conversa, informando o novo username ou que o contato removeu o seu. O apelido local definido pelo usuário é preservado. A mensagem **nunca** altera o pin (id interno + identidade Olm), o estado de verificação nem as sessões.
- Notificações repetidas ou com sequência menor ou igual à última recebida daquele contato são ignoradas. Um rótulo recebido do servidor fora da resposta de uma busca explícita, em texto claro, em push ou em mensagem não autenticada é ignorado e **nunca** muda o pin. Se o novo username informado já estiver associado localmente a outro contato, o app mostra aviso de conflito e não une os contatos.
- Se o contato tiver bloqueado o remetente, a notificação segue a regra normal de bloqueio e é descartada pelo servidor, sem revelar isso ao remetente.

### Chave de autenticação e armazenamento no aparelho

- Cada aparelho gera uma chave **P-256 independente**, exclusiva para autenticação na API, nunca derivada da identidade Olm. A chave só pode ser usada para assinar as provas definidas neste ADR.

- **Construção nativa do conteúdo assinado:** a WebView só chama métodos específicos do plugin (cadastrar, entrar, sair, excluir a conta e gerar novo código de exclusão). O próprio código nativo pede o desafio e monta todo o conteúdo assinado a partir da operação, com finalidade, audiência e conta definidas pelo código nativo, e envia a prova diretamente à API. O plugin **não expõe** à WebView nenhuma função que assine bytes, hashes, JSON ou JWS arbitrários, nem com a chave de autenticação nem com a chave Ed25519 do Olm; esta também só assina registros dos tipos definidos, montados pelo código nativo. A prova assinada nunca retorna à WebView. A exclusão da conta exige confirmação explícita do usuário em uma interface nativa antes da assinatura.
- **iOS:** chave gerada no **Secure Enclave**, com acessibilidade `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, sem sincronização com o iCloud. **Android:** chave não exportável no **Android Keystore**, preferindo StrongBox e, na falta dele, TEE. Se não houver suporte em hardware, o cadastro **falha**, sem fallback para chave em software. No Android, o app confere o nível de proteção informado por `KeyInfo`. A chave não exige biometria a cada assinatura; o app recomenda o bloqueio de tela do sistema.
- **Testes em simulador e emulador:** somente builds de desenvolvimento podem habilitar a flag de compilação `MPC_DEV_SOFTWARE_KEYS`, desligada por padrão. Com ela, o iOS Simulator e o Android Emulator usam uma chave P-256 de teste em software, no mesmo formato. No iOS, essa implementação só é compilada com `DEBUG` e `targetEnvironment(simulator)`; no Android, fica em um source set separado, incluído apenas na variante de testes `debug`, nunca em `release`. A flag não pode ser ativada por variável de ambiente, configuração remota ou pela WebView. O build de desenvolvimento com essa flag só se comunica com uma API local ou de desenvolvimento, com audiência própria, e se recusa a conectar à API de produção. A API de produção não tem modo nem flag que aceite exceções. O CI verifica que os builds de distribuição não contêm essa implementação. O browser e `ionic serve` continuam falhando fechados. A exigência de hardware continua sendo testada em aparelhos reais.
- **Tokens** ficam somente no lado nativo. No iOS, no Keychain com `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, sem sincronização. No Android, o Keystore guarda uma chave AES-256 separada, que cifra os tokens com AES-GCM; o resultado fica em `noBackupFilesDir`, excluído de backup e de transferência entre aparelhos. O acesso após o primeiro desbloqueio permite receber mensagens com o app em segundo plano.
- Chaves privadas e tokens **nunca** atravessam a ponte para Angular/WebView. O plugin nativo faz as requisições autenticadas de HTTPS e WebSocket e expõe à UI apenas o estado da sessão. É proibido guardar tokens em `localStorage`, `sessionStorage`, IndexedDB, Capacitor Preferences, cookies ou clipboard.
- Na primeira execução após instalar o app, sem marcador local de instalação, o app apaga credenciais remanescentes no Keychain de uma instalação anterior. Se a chave de autenticação ou o banco local não existirem ou não abrirem, o app falha fechado e não cria outra conta automaticamente.
- No browser e em `ionic serve`, o plugin falha fechado, como no ADR 0001.

### Desafio e resposta assinada

A gestão de sessões segue, no que se aplica a apps mobile, o [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Todo o tráfego usa **HTTPS** e **WSS**, com TLS 1.2 ou 1.3 e validação normal de certificados. O cliente nativo não segue redirecionamentos em requisições com credenciais.

1. O aparelho solicita um desafio informando a finalidade (`register`, `login`, `logout`, `delete` ou `delete-code`) e, exceto no cadastro, o id da conta. O servidor gera 256 bits aleatórios, grava o hash no PostgreSQL junto com a finalidade, o id da conta quando houver e a validade, e devolve o desafio. O servidor responde da mesma forma para contas existentes e inexistentes.
2. O desafio vale **60 segundos** e é de **uso único**. A requisição que usa o desafio envia `{"challenge": "...", "proof": "<JWS>"}`. Antes de verificar a assinatura, o servidor remove o desafio indicado em `challenge` com `DELETE ... RETURNING`, em uma **transação separada e confirmada**. Se o desafio não existir ou tiver expirado, rejeita a requisição. Depois verifica a prova e confere se o desafio, a finalidade e a conta do conteúdo assinado correspondem aos do desafio consumido. Assim, o desafio fica consumido mesmo se a prova ou a operação falhar e houver rollback da transação da operação. Se o consumo não puder ser confirmado, nada é executado.
3. O aparelho responde com um **JWS compacto** ([RFC 7515](https://www.rfc-editor.org/rfc/rfc7515.html)), `alg` = `ES256` e `typ` = `mpc-proof+jws`. O conteúdo assinado traz a versão, a finalidade, a audiência (a origem HTTPS configurada da API), o desafio, o id da conta e todos os dados da operação. Isso une num único objeto assinado a prova de posse e a autorização da operação, separando finalidades e impedindo reuso em outro ambiente.
4. O servidor aceita somente ES256 e o `typ` esperado, com a biblioteca [`jose`](https://github.com/panva/jose) (MIT). Rejeita `none`, qualquer outro algoritmo, campos desconhecidos e cabeçalhos que indiquem chave própria (`jwk`, `jku`, `x5u`, `x5c`, `crit`). No cadastro, verifica com a chave pública apresentada, aceitando somente P-256; nas demais operações, verifica com a chave pública gravada para a conta. Falhas de autenticação retornam **401** genérico e não emitem tokens.

**Codificação da assinatura.** No iOS, `SecKeyCreateSignature` com `.ecdsaSignatureMessageX962SHA256` produz uma assinatura DER ([Apple](https://developer.apple.com/documentation/security/seckeyalgorithm/ecdsasignaturemessagex962sha256)); no Android, `Signature` com `SHA256withECDSA` também produz DER. O DER é uma `SEQUENCE` ASN.1 com dois `INTEGER`, R e S ([RFC 3279](https://www.rfc-editor.org/rfc/rfc3279.html), seção 2.2.3). O ES256 exige os **64 bytes R || S**, com 32 bytes para cada valor em big-endian ([RFC 7518](https://www.rfc-editor.org/rfc/rfc7518.html), seção 3.4). As duas plataformas convertem a assinatura **no código nativo**, antes de montar o JWS:

- leem o DER com um parser estrito existente e rejeitam estrutura inválida, bytes extras, valores fora do intervalo de 1 a n − 1 (n é a ordem da curva P-256);
- removem somente o byte inicial `0x00` usado no DER para indicar inteiro positivo e completam cada valor com zeros **à esquerda** até 32 bytes;
- concatenam R e S e codificam os 64 bytes em base64url, sem preenchimento `=`.

O formato ASN.1 das assinaturas padrão também está descrito nos [nomes de algoritmos Java](https://docs.oracle.com/en/java/javase/11/docs/specs/security/standard-names.html). No iOS, essa conversão usa `P256.Signing.ECDSASignature(derRepresentation:)` e `rawRepresentation` do CryptoKit. No Android, usa um parser ASN.1 de biblioteca estabelecida e de licença permissiva, ou a mesma conversão implementada na crate Rust do plugin com uma biblioteca ASN.1 existente. O servidor aceita **somente** a assinatura ES256 de 64 bytes, em cadastro, login, renovação, logout, exclusão e troca do código de exclusão, e rejeita DER ou qualquer outro tamanho. As plataformas assinam os bytes ASCII `BASE64URL(cabeçalho) + "." + BASE64URL(conteúdo)` com o algoritmo que calcula SHA-256 sobre a mensagem, sem aplicar hash previamente.

**Codificação da chave pública.** As duas plataformas enviam e o servidor grava somente uma **JWK pública** ([RFC 7517](https://www.rfc-editor.org/rfc/rfc7517.html)), dentro do conteúdo assinado do cadastro: `{"crv":"P-256","kty":"EC","x":"...","y":"..."}`. `x` e `y` são as coordenadas de 32 bytes em big-endian, em base64url sem preenchimento. No iOS, são extraídas da representação X9.63 `04 || X || Y` de 65 bytes da chave **pública**. No Android, são extraídas de `ECPublicKey.getW()`, normalizando cada coordenada para 32 bytes. O servidor rejeita campos ausentes ou extras (incluindo `d`), outras curvas, codificações não canônicas, coordenadas com outro tamanho e pontos fora da curva. Não aceita SPKI nem outro formato alternativo. A impressão digital do registro `mpc-auth-binding-v1` é a da RFC 7638 sobre essa JWK, com SHA-256.

O cadastro já emite a primeira sessão. O login com desafio é usado depois de logout, quando a sessão expira, quando ela é revogada por reuso ou para confirmar um cadastro cuja resposta se perdeu. O cadastro e o login também devolvem um id aleatório da sessão, usado para identificar o alvo do logout. Cada conta tem **no máximo uma sessão**: um novo login revoga a sessão anterior na mesma transação.

### Tokens e expiração

Tokens de acesso e de renovação são valores aleatórios de **256 bits**, gerados por `crypto.randomBytes` do Node.js, com prefixos distintos (`mpc_at_` e `mpc_rt_`). O PostgreSQL guarda somente o **SHA-256** de cada token. SHA-256 sem derivação lenta é suficiente para segredos aleatórios de 256 bits; o mesmo vale para convites e código de exclusão. Cada tipo de token só é aceito no seu próprio uso.

| Item | Prazo |
| --- | --- |
| Desafio | 60 segundos, uso único |
| Convite | 7 dias, uso único |
| Token de acesso | **15 minutos** |
| Token de renovação | **30 dias** sem renovação; cada uso gera outro |
| Sessão completa | **90 dias** a partir do login; depois, novo login por desafio |
| Código de exclusão | Até a exclusão da conta ou a substituição por novo código |
| Quarentena de username | **90 dias** após troca, remoção ou exclusão da conta |

Os prazos usam o relógio do servidor, sem tolerância de expiração. Nenhum token ultrapassa o fim absoluto da sessão. A resposta ao cliente informa quantos segundos faltam para cada expiração. Ao chegar aos 90 dias, o aparelho faz novo login silencioso com a chave do aparelho; isso não exige que o usuário crie outra conta.

- As requisições HTTPS enviam `Authorization: Bearer <token de acesso>` ([RFC 6750](https://www.rfc-editor.org/rfc/rfc6750.html)). Cada requisição consulta o PostgreSQL e confere token, sessão e conta, sem cache de autorização. A conta remetente e a conta autorizada vêm sempre do token; um id enviado no corpo nunca substitui essa informação. Não há cookies de autenticação.
- **Renovação:** antes de o token de acesso expirar, quando faltarem até 60 segundos, ou na próxima requisição se ele já tiver expirado, o aparelho envia um JWS assinado com finalidade `refresh`, audiência, id da conta e o token de renovação atual. Como cada token de renovação só pode ser usado uma vez, a própria rotação impede replay, sem exigir um desafio adicional. Um token de renovação isolado não renova nada.
- Em uma transação, o servidor marca o token de renovação como usado e emite um novo par. O token de acesso anterior continua válido até sua própria expiração, salvo revogação da sessão; o cliente passa a usar imediatamente o novo. O cliente nativo faz **uma única renovação por vez** e grava o novo par de forma atômica antes de usá-lo.
- **Detecção de reuso** ([RFC 9700](https://www.rfc-editor.org/rfc/rfc9700.html), seções 2.2.2 e 4.14.2): o servidor mantém os hashes dos tokens de renovação usados enquanto a sessão existir. Se receber uma renovação corretamente assinada com um token já usado, revoga a sessão inteira, confirma essa transação antes de retornar o erro e fecha seu WebSocket. **Não há janela de tolerância.** Se a resposta de uma renovação legítima se perder, a repetição encerra apenas aquela sessão, e o aparelho faz novo login por desafio, sem apagar dados locais. Uma renovação com assinatura inválida é rejeitada sem revogar a sessão.
- Todas as operações que alteram conta, sessão ou tokens, inclusive a publicação de chaves e o envio de mensagens, bloqueiam ou verificam primeiro a **linha da conta** na mesma transação. Logout e exclusão fazem bloqueio exclusivo dessa linha, de modo que nenhuma dessas operações cria dados ou tokens depois de uma revogação ou exclusão já confirmada.

### WebSocket

- A conexão é aberta pelo **plugin nativo**. No handshake HTTP de upgrade, ele envia o token de acesso no cabeçalho `Authorization: Bearer`. O servidor valida o token **antes** de aceitar o upgrade; se for inválido, recusa com 401.
- O endpoint de WebSocket rejeita qualquer query string. Tokens também não são aceitos em `Sec-WebSocket-Protocol`, cookies ou subprotocolos. O proxy reverso, a API e o app não registram cabeçalhos de autorização nem corpos de autenticação.
- Cada conexão fica associada à conta e à sessão do token. Cada conta tem **uma conexão ativa**: uma nova conexão autenticada substitui a anterior. Antes de processar qualquer quadro recebido e antes de enviar qualquer dado, o servidor confere se a sessão e o token continuam válidos e no prazo. O remetente de cada mensagem é o da conexão; mensagens que declarem outro remetente são rejeitadas.
- **Expiração:** a conexão termina, no máximo, quando expira o token de acesso usado no handshake. Um temporizador do servidor fecha a conexão nesse instante, com código 4001 (faixa privada da RFC 6455). O cliente renova o token e abre outra conexão antes disso; ao voltar do segundo plano, verifica a validade e reconecta se necessário. Não há reautenticação dentro de uma conexão existente.
- **Revogação imediata:** após confirmar a transação de logout, reuso, novo login ou exclusão, o servidor fecha as conexões da sessão revogada com código 4003. Na v1, a API roda em **uma única instância**. Antes de escalar para mais instâncias, será obrigatório propagar revogações entre elas, por exemplo com PostgreSQL `LISTEN/NOTIFY`, e compartilhar os limites de taxa; se a propagação falhar, as instâncias fecham as conexões.
- Se o PostgreSQL estiver indisponível, a autenticação falha fechada.

### Logout, revogação e perda ou troca do aparelho

- **Logout:** o aparelho informa ao usuário que suas conversas continuam guardadas localmente e que ele poderá entrar de novo no mesmo aparelho. O logout envia uma prova assinada por desafio, específica da sessão, e não depende de o token de acesso estar válido. O servidor revoga a sessão, todos os seus tokens e o registro de push, e fecha o WebSocket. O aparelho apaga os tokens locais e preserva a identidade Olm, os contatos e o histórico no banco cifrado. Enquanto estiver desconectado por logout, o app não mostra conversas nem renova a sessão automaticamente; voltar exige ação explícita do usuário.
- **Logout sem conexão:** o app bloqueia imediatamente o uso local da sessão e guarda no armazenamento nativo apenas a pendência de revogação daquela sessão. Ao reconectar, envia o logout antes de qualquer outra operação. Um logout pendente de uma sessão antiga não afeta uma sessão nova. Enquanto a pendência existir, o app informa que a revogação no servidor ainda não foi confirmada.
- **Revogação pelo operador:** o operador pode excluir uma conta por comando local para conter abuso. Não existe ação administrativa que substitua chaves, emita sessão ou acesse mensagens.
- **Perda ou roubo do aparelho:** conforme decisão de 2026-12-30, **não há recuperação** da conta. Conhecer o username não permite recuperar nem excluir a conta. O usuário exclui a conta antiga com o **código de exclusão**, enviado pelo corpo de uma requisição HTTPS. A requisição contém somente o código, e o servidor localiza a conta pelo hash. Sem o código, o usuário pode fazer um pedido pelo canal de privacidade, mas o operador não consegue comprovar a titularidade apenas pelo id da conta e não exclui a conta com base só nessa alegação. O usuário cria a nova conta e avisa os contatos por outro canal para que parem de usar a antiga.
- **Troca planejada:** no aparelho antigo, o usuário avisa os contatos e exclui a conta antiga, ou faz isso depois com o código de exclusão. A exclusão apaga as chaves e os dados locais.
- Nos dois casos, o aparelho novo cria **uma conta nova, com novo convite do Gustavo e nova identidade Olm**, sem recuperar chaves, contatos ou histórico, conforme o ADR 0001. O username anterior só pode ser escolhido novamente depois da quarentena e, mesmo assim, continua sendo outra conta para os contatos. Não há transferência de conta nem substituição do aparelho na mesma conta.
- **Aviso aos contatos:** o servidor não mantém lista de contatos e não envia notificação que ligue a conta antiga à nova. O usuário envia aos contatos o novo QR por outro canal. O contato lê o QR e indica que aquela é a nova conta da mesma pessoa; o app mostra **aviso visível de troca de identidade**. Ao aceitar explicitamente, o cliente fixa a nova identidade, apaga as sessões anteriores com a conta antiga e descarta as mensagens pendentes referentes a elas, numa única transação, como no ADR 0001; a conversa segue somente em **sessão nova**. Se o diretório informar que a conta antiga não existe, o cliente suspende os envios para ela e mostra que a conta está indisponível. O servidor nunca altera silenciosamente a identidade fixada em um cliente.

### Bloqueio de usuários

Um usuário autenticado pode bloquear e desbloquear outra conta. O bloqueio é unidirecional e idempotente. O servidor guarda somente o par (conta que bloqueou, conta bloqueada), sem motivo nem histórico, com limite de 500 bloqueios por conta.

- Enquanto A bloqueia B, o servidor **não armazena nem entrega** mensagens de B para A, por HTTPS ou WebSocket, e não envia push por causa delas. Na mesma transação em que grava o bloqueio, apaga os envelopes ainda pendentes de B para A. A também deixa de enviar mensagens para B até desbloquear; o app de A suspende o envio localmente, e o servidor recusa envios de A para B.
- B **não recebe** pré-chaves de uso único nem a chave de fallback de A, e nenhuma pré-chave é consumida.
- **Discrição:** B não recebe aviso de bloqueio. A busca de B pelo username de A responde como se o username não existisse. O envio de mensagem descartada retorna a B a mesma resposta de aceitação de um envio normal, com um identificador aleatório no mesmo formato. O pedido de pré-chave retorna o mesmo erro genérico usado quando a conta não tem pré-chave válida. A consulta ao registro público de identidade continua respondendo normalmente, para não criar outra diferença. Somente A pode listar os próprios bloqueios.
- O bloqueio não pode ser totalmente ocultado: B pode desconfiar se as mensagens nunca forem respondidas ou se não conseguir iniciar uma conversa. A regra evita apenas revelar o bloqueio diretamente.
- Desbloquear volta a permitir novas mensagens e a entrega de pré-chaves; mensagens descartadas não são recuperadas. O histórico local não é apagado automaticamente.
- Bloqueio, envio e entrega de pré-chaves são serializados bloqueando as linhas das duas contas em ordem fixa, para que nenhuma mensagem ou pré-chave seja entregue depois da confirmação do bloqueio.
- O bloqueio acrescenta ao servidor um metadado sobre a relação entre duas contas. Isso é informado no aviso de privacidade. Quem foi bloqueado pode criar outra conta se obtiver um convite.

### Limites de taxa e anti-abuso

Valores iniciais da v1, configuráveis por ambiente e testados:

| Operação | Limite |
| --- | --- |
| Emissão de desafios | 30 por minuto por IP; até 10 desafios ativos por IP; no máximo **10.000 desafios gravados no servidor inteiro**, sendo até 2.000 para cadastro e até 8.000 para as demais finalidades |
| Cadastro (tentativas) | 5 por hora por IP; máximo de 50 contas criadas por dia no servidor inteiro |
| Login, renovação, logout e uso do código de exclusão | 30 por minuto por IP; 10 falhas em 15 minutos por conta informada e IP |
| Consulta de identidade no diretório | 60 por hora por conta |
| Busca por username **e** tentativas de criar ou trocar username, inclusive no cadastro (contadores compartilhados) | 5 por minuto, 20 por hora e 60 por dia por conta; 60 por hora por IP; **global: 120 por hora e 600 por dia** |
| Criar, trocar ou apagar username | 3 criações ou trocas bem-sucedidas em 30 dias por conta e 10 tentativas por dia por conta; no cadastro, a escolha inicial segue os limites de cadastro e os contadores compartilhados de busca |
| Obtenção de pré-chaves | 10 por hora por par solicitante/contato e 30 por hora por conta solicitante |
| Requisições autenticadas em geral | 120 por minuto por conta |
| Bloquear ou desbloquear usuário | 30 por hora por conta |
| Envio de mensagens por HTTPS ou WebSocket | 30 por minuto por conta, em um contador comum aos dois transportes |

- A emissão de desafios verifica os limites e insere o novo desafio de forma atômica, serializada no PostgreSQL, para que requisições concorrentes não ultrapassem o teto. Antes de inserir, o servidor apaga os desafios expirados; uma rotina faz a mesma limpeza a cada 60 segundos. Desafios consumidos são apagados no consumo. Essa remoção imediata de desafios é parte do mecanismo de autenticação e não depende dos prazos dos demais metadados. O limite de desafios ativos por IP é controlado somente na memória, com o mesmo HMAC usado pelos demais limites; o banco não associa desafios a IPs. Ao atingir qualquer teto de desafios ativos, o servidor recusa novos desafios com **503** e `Retry-After`, sem descartar desafios válidos. A renovação de tokens não usa desafios gravados e continua funcionando.
- Exceder o limite retorna **429** com `Retry-After`; no WebSocket, fecha a conexão com código 4029. Não há bloqueio permanente de conta, para impedir que terceiros neguem o acesso ao dono.
- Os limites compartilhados de busca e de atribuição de username são consumidos atomicamente antes da consulta ou da verificação de disponibilidade. Uma busca recusada pelo limite da conta ou do IP não consome o limite global. Se o limite da conta for excedido, a resposta é a mesma para qualquer username pesquisado. Novos logins ou renovação de tokens não zeram os contadores da conta. Os contadores de alteração de username ficam somente na memória, indexados pelo id da conta, e não registram quais nomes foram usados. Apagar o próprio username conta apenas no limite de tentativas diárias, para que o titular sempre possa remover esse dado.
- O limite global de cadastros é adicional ao convite e só conta cadastros bem-sucedidos. Ao atingi-lo, novos cadastros aguardam o dia seguinte; o operador pode ajustar o valor.
- Corpos de autenticação têm limite de **8 KiB**, exceto o cadastro, com **64 KiB** para acomodar as pré-chaves iniciais. Quadros de WebSocket têm limite de **64 KiB**. Entradas são validadas com Zod, rejeitando campos desconhecidos.
- O endereço IP vem da conexão. Cabeçalhos `X-Forwarded-For` só são aceitos de proxies explicitamente configurados. Para IPv6, o limite agrupa por prefixo /64.
- Abrir o cadastro sem convite exigirá revisar este ADR e adicionar outra proteção anti-abuso.

### Metadados mínimos

O servidor guarda somente:

| Dado | Finalidade |
| --- | --- |
| Id aleatório da conta | Identificar a conta e entregar mensagens |
| Username atual normalizado e sua chave de similaridade, se houver | Permitir que outros usuários encontrem a conta por busca exata |
| Chave de similaridade de username em quarentena e data de liberação, **sem vínculo com a conta** | Impedir reutilização imediata do nome |
| Chave pública de autenticação do aparelho | Verificar as provas de autenticação |
| Registro de identidade e pré-chaves **públicas** do Olm | Diretório do ADR 0001 |
| Hash do código de exclusão | Permitir excluir a conta sem o aparelho |
| Hashes de desafios, convites, tokens de acesso e tokens de renovação, com finalidade, estado de uso e datas de expiração | Sessões e prevenção de replay |
| Pares de contas com bloqueio ativo | Aplicar o bloqueio de usuários |
| Token de push, se o usuário ativar notificações | Enviar push sem conteúdo |
| Semana da última atividade autenticada da conta | Identificar contas inativas para exclusão |
| Ciphertext e os identificadores mínimos de entrega | Relay do ADR 0001 |

- Não são guardados telefone, e-mail, nome, lista de contatos, agenda, modelo do aparelho, identificador de publicidade, localização ou presença. A única informação de atividade é a semana da última atividade autenticada, atualizada no máximo uma vez por semana, que não é mostrada a outros usuários e serve apenas para a exclusão por inatividade. Identificadores pseudônimos e usernames são dados pessoais. Não há histórico de usernames: ao trocar ou apagar, o nome anterior deixa de estar ligado à conta, e somente a chave de similaridade permanece até o fim da quarentena. Durante cada alteração, a conta e os nomes envolvidos existem apenas dentro da transação; o limite de alterações fica somente na memória.
- **IPs** não são gravados no banco nem em logs. O limitador mantém apenas na memória contadores indexados por HMAC-SHA256 do IP, com chave aleatória gerada na inicialização e trocada a cada 24 horas. Os contadores desaparecem ao fim de cada janela.
- **Logs:** somente eventos operacionais agregados e tipos de erro, sem ids de conta, usernames, IPs, tokens, convites, desafios, chaves, corpos ou relações entre remetente e destinatário. O mesmo vale para proxy, analytics, métricas, tracing, telemetria e crash reports. Não há SDK de analytics. O registro de auditoria de autenticação não cria histórico de acessos por usuário.
- Respostas autenticadas usam `Cache-Control: no-store`. O banco e os backups são cifrados em repouso, e os backups **não** contêm plaintext nem chaves privadas; conforme as regras do repositório, seguem a mesma minimização.
- Os prazos de armazenamento e a rotina de limpeza de todos esses dados, dos logs e dos backups ficam para o **ADR de política de retenção**. As validades deste ADR definem quando uma credencial deixa de ser aceita; uma credencial expirada é recusada imediatamente, mesmo que o registro ainda não tenha sido limpo. A detecção de reuso exige manter os hashes de tokens de renovação usados até o fim da sessão correspondente. O ADR de retenção deve respeitar essa necessidade e a quarentena de 90 dias dos usernames.
- **Contas inativas ou órfãs:** todas as contas, inclusive aquelas cujo titular perdeu o aparelho e o código de exclusão, são excluídas automaticamente após um período sem atividade autenticada. O prazo será definido no **ADR de política de retenção**, antes de liberar o app para usuários. A exclusão automática apaga os mesmos dados da exclusão solicitada pelo titular. Como o servidor não sabe se o usuário guardou o código, a mesma regra vale para todas as contas.
- O art. 15 do [Marco Civil da Internet](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm) exige guarda de registros de acesso a aplicações por seis meses de provedores constituídos como pessoa jurídica que exerçam atividade econômica. O serviço atual é de uso pessoal. Antes de publicar nas lojas ou operar de forma comercial, o ADR de LGPD deve reavaliar essa obrigação.

### LGPD

Base: [Lei nº 13.709/2018 (LGPD)](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm). Embora o uso inicial seja pessoal e entre amigos, o serviço aplica estas medidas desde a v1.

- **Controlador:** Gustavo Menezes, responsável por operar o serviço. Hospedagem, banco e serviços de push atuam como **operadores** ou controladores independentes, conforme o caso, e devem ser listados no aviso de privacidade. Antes de liberar para usuários, o app e o aviso publicam um canal privado para pedidos de privacidade. Enquanto o serviço se enquadrar como agente de tratamento de pequeno porte, aplica-se a [Resolução CD/ANPD nº 2/2022](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022), que dispensa a indicação de encarregado nessas condições, mantendo o canal de comunicação.
- **Base legal:** execução de contrato e procedimentos preliminares a pedido do titular (**art. 7º, V**) para cadastro, uso do username para encontrar contatos, autenticação e entrega de mensagens. Limites de taxa, quarentena de usernames, prevenção de fraude e segurança usam legítimo interesse (**art. 7º, IX**), com os limites de minimização acima. Nem o tratamento principal nem a exclusão dependem de consentimento. A apresentação do aviso de privacidade não é registrada como aceite vinculado à conta.
- **Transparência:** antes do cadastro, o app informa dados tratados, finalidades, compartilhamento, controlador, direitos e a ausência de recuperação de histórico (arts. 6º e 9º). O aviso informa que o username é dado pessoal opcional, que outros usuários autenticados que souberem o nome exato podem encontrar a conta e que a chave de similaridade fica em quarentena por 90 dias após a remoção. Transferência internacional, se a hospedagem ou o push estiverem fora do Brasil, deve observar o art. 33 e constar do aviso.
- **Direitos do titular (art. 18):** o app permite consultar e exportar, em formato legível, todos os dados da própria conta mantidos no servidor, exceto hashes de segredos. A consulta não retorna dados de outros usuários além dos identificadores necessários à entrega. Ela inclui os bloqueios feitos pelo titular, mas não informa quem o bloqueou. A consulta e a exportação incluem o **username atual** e sua chave de similaridade. A correção é exercida trocando ou apagando o username no app. Os nomes em quarentena não ficam ligados à conta no servidor; o titular que informar um username anterior pelo canal de privacidade pode saber se ele está em quarentena e até quando, sem encerrar a quarentena antes do prazo, porque ela protege os demais usuários. Pedidos externos são atendidos pelo canal de privacidade, nos prazos do art. 19.
- **Exclusão de conta:** disponível dentro do próprio app, com confirmação, e mediante prova assinada com finalidade `delete`. Também pode ser feita com o código de exclusão. Em uma única transação, o servidor apaga a conta e seu username atual, mantendo somente a chave de similaridade sem vínculo com a conta pelo período de quarentena, e apaga a chave pública de autenticação, o registro de identidade, as **pré-chaves de uso único e de fallback**, o hash do código de exclusão, desafios, sessões, tokens de acesso e de renovação, token de push, bloqueios em que a conta aparece em qualquer posição e **todas as filas e envelopes** enviados pela conta ou destinados a ela. Depois do commit, fecha o WebSocket. O aparelho apaga suas chaves privadas, tokens, banco local e demais dados. Se a exclusão for feita por outro meio, o aparelho perdido não pode ser apagado remotamente.
- A exclusão no servidor é imediata para os dados ativos. Cópias em backups desaparecem conforme o ADR de retenção, e dados mantidos por obrigação legal seguem o art. 16, I. Ao restaurar um backup, o serviço só volta a operar depois de invalidar todas as sessões restauradas e reaplicar as exclusões, incluindo a remoção de usernames apagados e a preservação das quarentenas; o mecanismo fica no ADR de retenção e deve preservar o mínimo de dados. Mensagens já recebidas e decifradas em aparelhos de contatos não podem ser apagadas pelo servidor, e o app informa isso antes da exclusão.
- **Registro:** o controlador mantém um **registro das operações de tratamento** (art. 37), como documento que descreve categorias de dados, finalidades, bases legais, compartilhamentos e retenção, sem registrar a atividade individual dos usuários. Pedidos externos de titulares são registrados pelo canal de privacidade apenas com o necessário.
- **Incidentes:** seguem os arts. 46 e 48 e o regulamento da ANPD. Um incidente que exponha tokens leva à revogação das sessões afetadas.

## Decisões de produto

As três perguntas anteriores foram **decididas pelo Gustavo em 2026-12-30**: username mutável e removível ligado a um id interno aleatório e imutável; cadastro somente por convite dele; nenhuma recuperação na perda do aparelho, com criação de uma conta nova. Ver início da seção Decisão.

## Consequências

- A API passa a exigir autenticação em todas as rotas e no WebSocket, exceto verificação de saúde, emissão de desafios, cadastro, login, renovação e exclusão com código, cada uma com suas próprias verificações. Logout autentica pela prova assinada.
- O plugin nativo do ADR 0001 passa a gerar e usar também a chave de autenticação e a executar as requisições autenticadas. O app, em browser, continua sem autenticação.
- O MPC DBA desenha o schema com o MPC Security. A implementação começa somente depois da aceitação deste ADR e do ADR 0001.
- Ao aceitar este ADR, atualizar em PR separado, **nos dois repositórios**, as listas de decisões pendentes de `AGENTS.md` e o índice `docs/decisions/README.md`: marcar o ADR 0002 como **Aceito** e remover **autenticação e sessões** das pendências. Atualizar também o `README.md` da API (linha 31), que lista autenticação entre os itens dependentes de ADRs ainda não feitos, registrando que a autenticação segue este ADR.

### Testes negativos

Os PRs de implementação incluem testes de:

- assinaturas geradas pelo código nativo **no iOS e no Android**, a partir de DER, convertidas para R || S e aceitas pela API, incluindo R ou S com bit mais significativo ligado e com zeros iniciais; igualdade entre a impressão digital calculada no aparelho e no servidor para a JWK de cada plataforma; rejeição de assinatura DER, de assinatura com 63 ou 65 bytes, de chave pública em SPKI, de JWK com `d` e de JWK sem campos obrigatórios;
- ausência, na interface exposta à WebView, de função de assinatura arbitrária; impossibilidade de a WebView alterar finalidade, audiência ou conta do conteúdo assinado; exclusão sem confirmação nativa recusada;
- desafio reutilizado depois de prova inválida, finalidade divergente, convite inválido ou rollback da operação, sempre rejeitado; duas requisições concorrentes com o mesmo desafio; teto global de desafios, divisão entre finalidades, limite por IP e limpeza de desafios expirados;
- builds de distribuição sem a implementação de chaves de teste em software; build de desenvolvimento com chaves de teste recusando a API de produção;
- fechamento do app antes de mostrar o código de exclusão e antes da confirmação, com reexibição do mesmo código; código antigo invalidado após substituição; exclusão automática de conta inativa;
- bloqueio: mensagens do bloqueado por HTTPS e WebSocket descartadas sem push, com resposta igual à normal; remoção de mensagens pendentes; recusa de pré-chaves de uso único e de fallback ao bloqueado sem consumi-las; corrida entre bloqueio e envio; impossibilidade de alterar bloqueios de outra conta; desbloqueio restaurando somente novas entregas;
- username: aceitação da mesma forma normalizada para maiúsculas e minúsculas; rejeição de nomes com 2 e 25 caracteres, nome reservado, caracteres de outros alfabetos parecidos com letras ASCII, caracteres invisíveis ou de controle, espaço, `_` inicial, final ou duplicado; duas contas concorrentes tentando registrar o mesmo nome ou variantes parecidas, das quais somente uma consegue; tentativa de alterar ou apagar o username de outra conta;
- enumeração de usernames: busca sem autenticação recusada; busca por prefixo, trecho, curinga ou lote sem resultado; ausência de listagem e de endpoint de disponibilidade; username inexistente, em quarentena ou de conta que bloqueou o solicitante com respostas idênticas e tempo mínimo respeitado; limite da busca por conta, por IP e global, inclusive com várias contas e após renovar tokens; limite de tentativas de troca; ausência de usernames em logs;
- troca e remoção de username preservando id interno, chaves, sessões e bloqueios; reutilização do nome antigo ou de variante recusada durante a quarentena, inclusive após exclusão da conta; reutilização permitida após 90 dias, sem alteração automática do contato existente e com aviso no cliente; troca de identidade Olm no mesmo id detectada após busca por username; contato encontrado por username exibido como não verificado até a leitura do QR;
- notificação de username: trocar e apagar o username e verificar que o contato recebe, por mensagem de controle E2E Olm, a atualização e a remoção, atualiza o rótulo e mantém o pin; um rótulo sem mensagem autenticada, enviado em claro pelo servidor ou por push, não altera o rótulo nem o pin, e nenhuma atualização de username altera o pin (id + identidade Olm); rejeição de notificação de outra identidade, repetida, fora de ordem ou com username inválido; retomada da fila após perda de resposta ou fechamento do app; ausência de username em claro nos envelopes, no banco do servidor e no push;
- enumeração pela atribuição de username: no cadastro, na criação e na troca, nome ocupado, em quarentena, reservado, variante parecida e username de quem bloqueou o solicitante retornam 409 com o mesmo corpo e cabeçalhos e respeitam o tempo mínimo de 300 ms; alternar buscas e tentativas de atribuição consome os mesmos limites por conta, por IP e globais; cadastro sem convite válido não revela disponibilidade; limite excedido no cadastro não consome o convite;
- exportação contendo o username atual; exclusão da conta removendo o username atual e deixando somente a quarentena sem vínculo com a conta; ausência de histórico de usernames;
- cadastro sem convite, com convite inválido, expirado, revogado ou já usado; dois cadastros concorrentes com o mesmo convite, dos quais somente um cria conta; cadastro com o serviço de cadastro desligado; registro duplicado de id ou de chave; falha no meio do cadastro, sem deixar convite consumido nem conta parcial;
- assinatura inválida, chave malformada, chave fora da curva P-256, algoritmos `none` e HS256, `typ` incorreto, cabeçalhos com chave externa, desafio expirado ou repetido, desafio de outra finalidade ou de outra conta, audiência de outro ambiente e vínculo com a identidade Olm inválido;
- token ausente, expirado ou revogado; uso de token de acesso como renovação e vice-versa; renovação sem assinatura ou assinada por outra chave; reuso de token de renovação, inclusive concorrente, revogando a sessão; expiração por inatividade de 30 dias e expiração absoluta de 90 dias;
- conta A tentando publicar chaves, ler mensagens, fazer logout ou excluir a conta B; mensagem enviada declarando outro remetente;
- WebSocket sem token, com token na query string, no subprotocolo ou em cookie; fechamento da conexão na expiração, no logout, no reuso e na exclusão; recusa de quadros enviados ou recebidos depois da revogação;
- logout repetido e logout pendente de sessão antiga, sem afetar sessão nova; corrida entre renovação e logout ou exclusão, sem emitir token válido depois da revogação;
- código de exclusão incorreto e tentativa de usá-lo para autenticar; exclusão conferindo a remoção de todos os dados listados, sem apagar dados de outras contas além dos envelopes trocados com a conta excluída;
- nova conta apresentada como contato anterior: aviso visível, nenhuma substituição silenciosa e descarte das sessões antigas após aceitação;
- limites de taxa e falsificação de `X-Forwarded-For`; corpos acima do limite;
- ausência de tokens, convites, desafios, ids e IPs em logs e demais saídas; ausência de tokens e chaves privadas no WebView, em armazenamento inseguro e em backups; falha fechada no browser e em aparelho sem hardware de chaves; falha fechada com o PostgreSQL indisponível.

### Fora do escopo

- Multi-dispositivo e vínculo de novos aparelhos.
- Backup e restauração de chaves e histórico.
- Rotação planejada das chaves de autenticação e de identidade (ADR de rotação). Na v1, trocar essas chaves significa criar outra conta.
- Detalhes de UX da verificação de contatos.
- Prazos de retenção de dados, logs e backups.
- Documento completo de LGPD, incluindo contratos com operadores e transferência internacional.
- Grupos, cliente web e passkeys.

### Riscos

- O token de acesso é um bearer token. Se vazar, pode ser usado por até 15 minutos ou até a revogação. A mitigação é mantê-lo somente no código nativo e verificar a revogação em cada uso.
- **Sem atestação:** um cliente modificado pode cadastrar uma chave P-256 gerada em software ou copiada. O servidor verifica apenas a posse da chave. O convite limita o cadastro, mas não prova a proteção da chave. Se for necessário comprovar o hardware no futuro, será preciso um novo ADR para avaliar Android Key Attestation e App Attest, considerando os metadados envolvidos.
- **Esgotamento de desafios:** origens distribuídas podem atingir o teto global e impedir temporariamente novos cadastros e logins. Os limites por IP, a validade de 60 segundos e a separação entre cadastro e outras finalidades reduzem esse risco.
- Quem controla o aparelho desbloqueado pode usar a conta. O bloqueio do app é uma proteção adicional fora deste ADR.
- Sem dado de contato, perder ao mesmo tempo o aparelho e o código de exclusão dificulta apagar a conta antiga. Os contatos ainda precisam verificar qualquer nova identidade.
- **Enumeração e imitação por username:** qualquer busca exata revela se aquele username existe. A atribuição de username é outro canal de enumeração: um 409 informa que o nome está indisponível e, combinado com um 404 na busca, poderia indicar que a pessoa bloqueou o solicitante. Para reduzir esse risco, busca e atribuição, inclusive no cadastro, compartilham os mesmos limites de taxa e o mesmo tempo mínimo de resposta, e o 409 não diferencia nome ocupado, em quarentena, reservado ou de quem bloqueou o solicitante. Os limites reduzem a enumeração em massa, mas não a eliminam, e a diferença entre 404 e 409 ainda permite alguma inferência residual. Um usuário pode esgotar o limite global e impedir buscas temporariamente. Nomes parecidos que escapem da chave de similaridade ainda podem enganar usuários; a verificação por QR é a proteção contra isso.
- Convites podem ser repassados por quem os recebe. O uso único e a validade de 7 dias limitam esse risco.
- O servidor continua sabendo quais contas trocam mensagens, como registrado no ADR 0001.

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisões de produto em 2026-12-30; merge)
