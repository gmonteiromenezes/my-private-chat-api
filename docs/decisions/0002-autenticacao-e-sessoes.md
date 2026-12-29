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

As escolhas de produto abaixo são **recomendadas** e dependem das respostas em **Perguntas abertas para o Gustavo**. As demais decisões técnicas estão definidas.

### Cadastro e identificador

- A conta não tem telefone, e-mail, nome de usuário nem senha. O identificador é um **id opaco de 128 bits**, gerado pelo CSPRNG do aparelho e codificado em base64url, que também é o identificador do registro de identidade do ADR 0001. O servidor recusa colisão por restrição de unicidade.
- Nomes de exibição e apelidos ficam **somente no aparelho** de cada usuário, no banco local cifrado. Não há perfil no servidor, agenda enviada, busca por nome nem listagem de contas.
- **Cadastro somente por convite.** Somente o operador emite convites, por comando administrativo local no servidor; não há endpoint administrativo público. Cada convite é um segredo de 256 bits, de uso único, válido por **7 dias**, entregue pessoalmente ou por canal privado, em texto ou QR code. O servidor guarda apenas o hash SHA-256 do convite e sua validade. O operador pode revogar convites ainda não usados e desligar o cadastro por completo com uma configuração do servidor.
- O QR de convite e o QR de contato são distintos e têm tipos diferentes no app. O QR de contato segue o ADR 0001 (id da conta e as duas chaves públicas de identidade). Ler um convite não fixa a identidade de ninguém.
- Não serão exigidos App Attest, Play Integrity nem CAPTCHA na v1, para não adicionar terceiros nem dados de dispositivo.

**Fluxo:**

1. Antes do cadastro, o app mostra o aviso de privacidade. O plugin nativo gera a conta Olm, a chave de autenticação independente, o id da conta e um **código de exclusão** aleatório de 256 bits, e persiste tudo no armazenamento nativo como cadastro pendente.
2. O aparelho pede um desafio para a finalidade `register`.
3. O aparelho envia uma prova assinada pela chave de autenticação contendo o desafio, o convite, o id da conta, sua chave pública de autenticação, o registro de identidade Olm, as pré-chaves iniciais, a chave de fallback e o hash SHA-256 do código de exclusão. A chave Ed25519 do Olm também assina, no JSON canônico do ADR 0001, um registro de tipo próprio `mpc-auth-binding-v1`, com o id da conta, as duas chaves públicas Olm e a impressão digital da chave de autenticação ([RFC 7638](https://www.rfc-editor.org/rfc/rfc7638.html)). Isso prova a posse das duas chaves.
4. O servidor valida a prova, o registro de identidade e a assinatura de vínculo. Em **uma transação** no PostgreSQL, consome o desafio e o convite, cria a conta com seu único aparelho, grava as chaves públicas e a primeira sessão e apaga o convite usado, sem guardar relação entre convite e conta. Se qualquer parte falhar, nada é gravado.
5. O app mostra o código de exclusão uma vez, apenas em memória, e pede que o usuário o guarde fora do aparelho, em um gerenciador de senhas ou em papel. Depois disso, o app apaga a cópia local do código. Esse código **só exclui** a conta; não permite entrar nela nem recuperar mensagens.

Se a resposta do cadastro se perder, o aparelho tenta fazer login com as mesmas chaves. Se a conta existir, conclui localmente o cadastro; se não existir, repete o cadastro com o mesmo convite, se ainda válido. Um id de conta, uma chave de autenticação ou uma chave de identidade Olm já cadastrados não podem ser cadastrados de novo. As chaves de identidade e de autenticação de uma conta são **imutáveis**.

### Chave de autenticação e armazenamento no aparelho

- Cada aparelho gera uma chave **P-256 independente**, exclusiva para autenticação na API, nunca derivada da identidade Olm. A chave só pode ser usada para assinar as provas definidas neste ADR.
- **iOS:** chave gerada no **Secure Enclave**, com acessibilidade `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, sem sincronização com o iCloud. **Android:** chave não exportável no **Android Keystore**, preferindo StrongBox e, na falta dele, TEE. Se não houver suporte em hardware, o cadastro **falha**, sem fallback para chave em software. A chave não exige biometria a cada assinatura; o app recomenda o bloqueio de tela do sistema.
- **Tokens** ficam somente no lado nativo. No iOS, no Keychain com `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly`, sem sincronização. No Android, o Keystore guarda uma chave AES-256 separada, que cifra os tokens com AES-GCM; o resultado fica em `noBackupFilesDir`, excluído de backup e de transferência entre aparelhos. O acesso após o primeiro desbloqueio permite receber mensagens com o app em segundo plano.
- Chaves privadas e tokens **nunca** atravessam a ponte para Angular/WebView. O plugin nativo faz as requisições autenticadas de HTTPS e WebSocket e expõe à UI apenas o estado da sessão. É proibido guardar tokens em `localStorage`, `sessionStorage`, IndexedDB, Capacitor Preferences, cookies ou clipboard.
- Na primeira execução após instalar o app, sem marcador local de instalação, o app apaga credenciais remanescentes no Keychain de uma instalação anterior. Se a chave de autenticação ou o banco local não existirem ou não abrirem, o app falha fechado e não cria outra conta automaticamente.
- No browser e em `ionic serve`, o plugin falha fechado, como no ADR 0001.

### Desafio e resposta assinada

A gestão de sessões segue, no que se aplica a apps mobile, o [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html). Todo o tráfego usa **HTTPS** e **WSS**, com TLS 1.2 ou 1.3 e validação normal de certificados. O cliente nativo não segue redirecionamentos em requisições com credenciais.

1. O aparelho solicita um desafio informando a finalidade (`register`, `login`, `logout` ou `delete`) e, exceto no cadastro, o id da conta. O servidor gera 256 bits aleatórios, grava o hash no PostgreSQL junto com a finalidade, o id da conta quando houver e a validade, e devolve o desafio. O servidor responde da mesma forma para contas existentes e inexistentes.
2. O desafio vale **60 segundos** e é de **uso único**. É consumido atomicamente na transação da operação.
3. O aparelho responde com um **JWS compacto** ([RFC 7515](https://www.rfc-editor.org/rfc/rfc7515.html)), `alg` = `ES256` e `typ` = `mpc-proof+jws`. O conteúdo assinado traz a versão, a finalidade, a audiência (a origem HTTPS configurada da API), o desafio, o id da conta e todos os dados da operação. Isso une num único objeto assinado a prova de posse e a autorização da operação, separando finalidades e impedindo reuso em outro ambiente.
4. O servidor aceita somente ES256 e o `typ` esperado, com a biblioteca [`jose`](https://github.com/panva/jose) (MIT). Rejeita `none`, qualquer outro algoritmo, campos desconhecidos e cabeçalhos que indiquem chave própria (`jwk`, `jku`, `x5u`, `x5c`, `crit`). No cadastro, verifica com a chave pública apresentada, aceitando somente P-256; nas demais operações, verifica com a chave pública gravada para a conta. Falhas de autenticação retornam **401** genérico e não emitem tokens.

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
| Código de exclusão | Até a exclusão da conta |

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
- **Perda ou roubo do aparelho:** o usuário exclui a conta antiga com o **código de exclusão**, enviado pelo corpo de uma requisição HTTPS, A requisição contém somente o código, e o servidor localiza a conta pelo hash. Sem o código, o usuário pode fazer um pedido pelo canal de privacidade, mas o operador não consegue comprovar a titularidade apenas pelo id da conta e não exclui a conta com base só nessa alegação. O usuário cria a nova conta e avisa os contatos por outro canal para que parem de usar a antiga.
- **Troca planejada:** no aparelho antigo, o usuário avisa os contatos e exclui a conta antiga, ou faz isso depois com o código de exclusão. A exclusão apaga as chaves e os dados locais.
- Nos dois casos, o aparelho novo cria **uma conta nova, com novo convite e nova identidade Olm**, sem recuperar chaves, contatos ou histórico, conforme o ADR 0001. Não há transferência de conta nem substituição do aparelho na mesma conta.
- **Aviso aos contatos:** o servidor não mantém lista de contatos e não envia notificação que ligue a conta antiga à nova. O usuário envia aos contatos o novo QR por outro canal. O contato lê o QR e indica que aquela é a nova conta da mesma pessoa; o app mostra **aviso visível de troca de identidade**. Ao aceitar explicitamente, o cliente fixa a nova identidade, apaga as sessões anteriores com a conta antiga e descarta as mensagens pendentes referentes a elas, numa única transação, como no ADR 0001; a conversa segue somente em **sessão nova**. Se o diretório informar que a conta antiga não existe, o cliente suspende os envios para ela e mostra que a conta está indisponível. O servidor nunca altera silenciosamente a identidade fixada em um cliente.

### Limites de taxa e anti-abuso

Valores iniciais da v1, configuráveis por ambiente e testados:

| Operação | Limite |
| --- | --- |
| Emissão de desafios | 30 por minuto por IP |
| Cadastro (tentativas) | 5 por hora por IP; máximo de 50 contas criadas por dia no servidor inteiro |
| Login, renovação, logout e uso do código de exclusão | 30 por minuto por IP; 10 falhas em 15 minutos por conta informada e IP |
| Consulta de identidade no diretório | 60 por hora por conta |
| Obtenção de pré-chaves | 10 por hora por par solicitante/contato e 30 por hora por conta solicitante |
| Requisições autenticadas em geral | 120 por minuto por conta |
| Envio de mensagens por HTTPS ou WebSocket | 30 por minuto por conta, em um contador comum aos dois transportes |

- Exceder o limite retorna **429** com `Retry-After`; no WebSocket, fecha a conexão com código 4029. Não há bloqueio permanente de conta, para impedir que terceiros neguem o acesso ao dono.
- O limite global de cadastros é adicional ao convite e só conta cadastros bem-sucedidos. Ao atingi-lo, novos cadastros aguardam o dia seguinte; o operador pode ajustar o valor.
- Corpos de autenticação têm limite de **8 KiB**, exceto o cadastro, com **64 KiB** para acomodar as pré-chaves iniciais. Quadros de WebSocket têm limite de **64 KiB**. Entradas são validadas com Zod, rejeitando campos desconhecidos.
- O endereço IP vem da conexão. Cabeçalhos `X-Forwarded-For` só são aceitos de proxies explicitamente configurados. Para IPv6, o limite agrupa por prefixo /64.
- Abrir o cadastro sem convite exigirá revisar este ADR e adicionar outra proteção anti-abuso.

### Metadados mínimos

O servidor guarda somente:

| Dado | Finalidade |
| --- | --- |
| Id aleatório da conta | Identificar a conta e entregar mensagens |
| Chave pública de autenticação do aparelho | Verificar as provas de autenticação |
| Registro de identidade e pré-chaves **públicas** do Olm | Diretório do ADR 0001 |
| Hash do código de exclusão | Permitir excluir a conta sem o aparelho |
| Hashes de desafios, convites, tokens de acesso e tokens de renovação, com finalidade, estado de uso e datas de expiração | Sessões e prevenção de replay |
| Token de push, se o usuário ativar notificações | Enviar push sem conteúdo |
| Ciphertext e os identificadores mínimos de entrega | Relay do ADR 0001 |

- Não são guardados telefone, e-mail, nome, lista de contatos, agenda, modelo do aparelho, identificador de publicidade, localização, presença ou horário de último acesso. Identificadores pseudônimos continuam sendo dados pessoais.
- **IPs** não são gravados no banco nem em logs. O limitador mantém apenas na memória contadores indexados por HMAC-SHA256 do IP, com chave aleatória gerada na inicialização e trocada a cada 24 horas. Os contadores desaparecem ao fim de cada janela.
- **Logs:** somente eventos operacionais agregados e tipos de erro, sem ids de conta, IPs, tokens, convites, desafios, chaves, corpos ou relações entre remetente e destinatário. O mesmo vale para proxy, analytics, métricas, tracing, telemetria e crash reports. Não há SDK de analytics. O registro de auditoria de autenticação não cria histórico de acessos por usuário.
- Respostas autenticadas usam `Cache-Control: no-store`. O banco e os backups são cifrados em repouso, e os backups **não** contêm plaintext nem chaves privadas; conforme as regras do repositório, seguem a mesma minimização.
- Os prazos de armazenamento e a rotina de limpeza de todos esses dados, dos logs e dos backups ficam para o **ADR de política de retenção**. As validades deste ADR definem quando uma credencial deixa de ser aceita; uma credencial expirada é recusada imediatamente, mesmo que o registro ainda não tenha sido limpo. A detecção de reuso exige manter os hashes de tokens de renovação usados até o fim da sessão correspondente. O ADR de retenção deve respeitar essa necessidade.
- O art. 15 do [Marco Civil da Internet](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm) exige guarda de registros de acesso a aplicações por seis meses de provedores constituídos como pessoa jurídica que exerçam atividade econômica. O serviço atual é de uso pessoal. Antes de publicar nas lojas ou operar de forma comercial, o ADR de LGPD deve reavaliar essa obrigação.

### LGPD

Base: [Lei nº 13.709/2018 (LGPD)](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm). Embora o uso inicial seja pessoal e entre amigos, o serviço aplica estas medidas desde a v1.

- **Controlador:** Gustavo Menezes, responsável por operar o serviço. Hospedagem, banco e serviços de push atuam como **operadores** ou controladores independentes, conforme o caso, e devem ser listados no aviso de privacidade. Antes de liberar para usuários, o app e o aviso publicam um canal privado para pedidos de privacidade. Enquanto o serviço se enquadrar como agente de tratamento de pequeno porte, aplica-se a [Resolução CD/ANPD nº 2/2022](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022), que dispensa a indicação de encarregado nessas condições, mantendo o canal de comunicação.
- **Base legal:** execução de contrato e procedimentos preliminares a pedido do titular (**art. 7º, V**) para cadastro, autenticação e entrega de mensagens. Limites de taxa, prevenção de fraude e segurança usam legítimo interesse (**art. 7º, IX**), com os limites de minimização acima. Nem o tratamento principal nem a exclusão dependem de consentimento. A apresentação do aviso de privacidade não é registrada como aceite vinculado à conta.
- **Transparência:** antes do cadastro, o app informa dados tratados, finalidades, compartilhamento, controlador, direitos e a ausência de recuperação de histórico (arts. 6º e 9º). Transferência internacional, se a hospedagem ou o push estiverem fora do Brasil, deve observar o art. 33 e constar do aviso.
- **Direitos do titular (art. 18):** o app permite consultar e exportar, em formato legível, todos os dados da própria conta mantidos no servidor, exceto hashes de segredos. A consulta não retorna dados de outros usuários além dos identificadores necessários à entrega. Como não há dados de perfil, a correção se limita a excluir a conta e criar outra. Pedidos externos são atendidos pelo canal de privacidade, nos prazos do art. 19.
- **Exclusão de conta:** disponível dentro do próprio app, com confirmação, e mediante prova assinada com finalidade `delete`. Também pode ser feita com o código de exclusão. Em uma única transação, o servidor apaga a conta, a chave pública de autenticação, o registro de identidade, as **pré-chaves de uso único e de fallback**, o hash do código de exclusão, desafios, sessões, tokens de acesso e de renovação, token de push e **todas as filas e envelopes** enviados pela conta ou destinados a ela. Depois do commit, fecha o WebSocket. O aparelho apaga suas chaves privadas, tokens, banco local e demais dados. Se a exclusão for feita por outro meio, o aparelho perdido não pode ser apagado remotamente.
- A exclusão no servidor é imediata para os dados ativos. Cópias em backups desaparecem conforme o ADR de retenção, e dados mantidos por obrigação legal seguem o art. 16, I. Ao restaurar um backup, o serviço só volta a operar depois de invalidar todas as sessões restauradas e reaplicar as exclusões; o mecanismo fica no ADR de retenção e deve preservar o mínimo de dados. Mensagens já recebidas e decifradas em aparelhos de contatos não podem ser apagadas pelo servidor, e o app informa isso antes da exclusão.
- **Registro:** o controlador mantém um **registro das operações de tratamento** (art. 37), como documento que descreve categorias de dados, finalidades, bases legais, compartilhamentos e retenção, sem registrar a atividade individual dos usuários. Pedidos externos de titulares são registrados pelo canal de privacidade apenas com o necessário.
- **Incidentes:** seguem os arts. 46 e 48 e o regulamento da ANPD. Um incidente que exponha tokens leva à revogação das sessões afetadas.

## Perguntas abertas para o Gustavo

1. **Identificador:** a conta deve usar (A) somente id aleatório, com contatos adicionados por QR, (B) e-mail ou (C) telefone? **Recomendação: A.**
2. **Cadastro:** será (A) somente por convite emitido pelo operador ou (B) aberto a qualquer pessoa? **Recomendação: A.**
3. **Recuperação:** na perda do aparelho, (A) não há recuperação, e o usuário cria uma conta nova, ou (B) deve existir recuperação do acesso à conta por e-mail ou telefone, ainda sem recuperar o histórico? **Recomendação: A.**

Este ADR permanece **Proposto** e só pode ser aceito depois das respostas. Se alguma resposta diferir da recomendação, o ADR deve ser atualizado antes da aceitação.

## Consequências

- A API passa a exigir autenticação em todas as rotas e no WebSocket, exceto verificação de saúde, emissão de desafios, cadastro, login, renovação e exclusão com código, cada uma com suas próprias verificações. Logout autentica pela prova assinada.
- O plugin nativo do ADR 0001 passa a gerar e usar também a chave de autenticação e a executar as requisições autenticadas. O app, em browser, continua sem autenticação.
- O MPC DBA desenha o schema com o MPC Security. A implementação começa somente depois da aceitação deste ADR e do ADR 0001.
- Ao aceitar este ADR, atualizar em PR separado as listas de decisões pendentes dos dois `AGENTS.md`.

### Testes negativos

Os PRs de implementação incluem testes de:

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
- Quem controla o aparelho desbloqueado pode usar a conta. O bloqueio do app é uma proteção adicional fora deste ADR.
- Sem dado de contato, perder ao mesmo tempo o aparelho e o código de exclusão dificulta apagar a conta antiga. Os contatos ainda precisam verificar qualquer nova identidade.
- Convites podem ser repassados por quem os recebe. O uso único e a validade de 7 dias limitam esse risco.
- O servidor continua sabendo quais contas trocam mensagens, como registrado no ADR 0001.

## Envolvidos

- MPC Security (autor da proposta)
- MPC Team Lead (atribuição)
- Gustavo Menezes (decisões de produto pendentes; merge)
