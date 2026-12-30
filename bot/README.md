# Captura local do WhatsApp

## Grupo principal em produção

O listener lê apenas DATABASE_URL de `.env.production.local` na raiz e exige `neondb`. Aplique `db/production-whatsapp.sql` uma vez em transação após o esquema do site. Publique a rota autenticada `/api/whatsapp-media/[id]` para exibir mídias no site. Não há escrita de produção pelo MCP público.

O ID configurado e o nome GRUPO DA FALTA d’ÁGUA são validados antes dos comandos. A cada conexão, o bot cadastra os membros com telefone confirmado e vincula as @menções aos nomes do site, sem substituir nomes existentes. O resumo mostra contas sincronizadas (`registered`), nomes pendentes (`pending`) e membros sem telefone confirmado (`unresolved`). Um nome pendente pode ser completado quando a pessoa enviar uma mensagem com nome de perfil. O bot nunca usa o número de um LID como telefone. Somente novos pedidos são processados. O cadastro automático não libera escrita: envie `!agua cadastro` no grupo principal para liberar categorias e indicações. Uma revogação continua valendo. O cadastro usa o nome do perfil e o telefone do WhatsApp (com nono dígito para celulares brasileiros antigos), sem alterar o perfil de uma conta existente. No site use o login normal com nome e telefone. Apenas a conta conectada altera permissões. Não há importação do Grupo teste.

## Atalhos do Rex

Na raiz do projeto, com Rex, jq, Node e Bun disponíveis, escolha **um** modo:

- `bun run bot:teste` — apenas Grupo teste, com Luna, escrita DEV, logs e métricas. Inicia o site em `127.0.0.1:3000` se necessário. O listener usa `npm run sandbox:dev -- --sandbox-only` para não capturar o grupo principal.
- `bun run bot:principal` — captura, comandos, Luna e gravação na temporada ativa de produção. Usa `npm run principal` em `bot/`. `npm start` continua sendo apenas captura.

Para trocar de grupo, feche a aba do bot anterior. Os dois usam a mesma sessão. Se o site já estava aberto em outra aba, os logs dele continuam lá.

Use Node 24 LTS e Bun. Na pasta `bot/`, com uma única instância por sessão:

```sh
bun install --frozen-lockfile
npm run groups
```

Escaneie o QR pelo menu Aparelhos conectados do WhatsApp. Esse modo lista nomes e IDs no terminal e encerra sem abrir o banco. Não compartilhe a tela, o QR nem a sessão. Baileys é um cliente não oficial e pode haver restrições à conta.

Crie `bot/.env` com uma linha, substituindo o exemplo pelo ID exato:

```dotenv
WHATSAPP_GROUP_JID=123456789@g.us
```

Rode `npm start` dentro de `bot/` e mantenha o Mac acordado. Encerre com Ctrl+C antes de trocar o grupo ou listar novamente. Para verificar a captura sem imprimir mensagens:

```sh
sqlite3 data/messages.sqlite 'SELECT count(*) FROM messages;'
```

A sessão vinculada tem acesso à conta inteira. O listener filtra por grupo antes de inserir no SQLite. Registra texto, legendas, IDs, tipo, horário e referência de resposta quando disponíveis nos eventos messages.upsert. Não baixa mídia nem importa histórico completo. Pode haver lacunas após desconexões. Não envia respostas.

Avise o grupo antes de ativar. `data/` contém credenciais e banco locais sem criptografia própria, ignorados pelo Git. Não há expurgo automático, nem ao trocar de grupo ou apagar mensagens no WhatsApp. Defina a retenção antes do uso contínuo. Para refazer o pareamento, pare o processo, desvincule o aparelho no celular e remova apenas `data/session/`.

## Teste real no Grupo teste

Com o listener parado, defina `WHATSAPP_TEST_GROUP_JID` em `bot/.env.test` com o ID do **Grupo teste**, diferente do grupo principal em `.env`. Execute `npm run sandbox` **em vez de** `npm start`. A mesma sessão mantém a captura principal e, após validar ID e nome, grava os novos eventos do grupo de testes em `data/test-messages.sqlite`. Não migra registros antigos. Os testes offline (`npm run verify`) não conectam ao WhatsApp.

Aguarde “Sandbox ativa” e digite `teste` + Enter no terminal do listener (não no WhatsApp). Isso aciona um único teste real: texto, resposta citada e reação 👍. A cada execução o nome e o ID são validados novamente. O teste exige ACK do servidor para cada envio e verifica a citação no banco. ACK não comprova leitura por outro aparelho. Se faltar confirmação, confira o grupo antes de repetir. A reconexão não dispara testes. Ctrl+C e `npm start` voltam ao modo apenas principal.

## Consultas MCP locais

Com o Next.js rodando e o esquema do PostgreSQL já inicializado, configure o mesmo segredo aleatório em `MCP_ACCESS_TOKEN` no `.env.local` da raiz e no `bot/.env`. Adicione `MCP_URL=http://127.0.0.1:3000/api/mcp` em `bot/.env`. Não versione esses arquivos. Se mudar a porta, atualize a URL.

Em `bot/`, execute `npm run test:mcp` para validar autenticação e consultar a temporada real. O cliente usa o SDK oficial via Streamable HTTP local, bloqueia redirecionamentos e com o token de leitura permite apenas `listCategories`, `listNominees` e `getRankings`. O servidor lê em transação PostgreSQL somente leitura, sem inicializar o banco. O teste é separado de `npm run verify` e não acessa WhatsApp nem IA.

## Grupo teste com GPT-6 Luna (opcional)

Execute `npm run sandbox:luna` **no lugar de** `npm run sandbox`, nunca em paralelo. Requer o CLI `pi` no PATH autenticado no provedor `openai-codex`, com o modelo `gpt-6-luna` disponível. O nível de raciocínio é `low`, sem fallback. Em outro painel, `npm run monitor:only` mostra métricas locais do Grupo teste a cada dois segundos. Não abre uma conexão nova. A hora no painel indica a atualização do SQLite, não a saúde da conexão.

Envie `!agua quais categorias temos este ano?` no Grupo teste ou digite a mesma linha no terminal do listener. Comandos diretos são processados localmente. Em indicações recusadas por formato, autor ou tipo incompatível, a Luna pode sugerir uma dica predefinida. Recebe apenas o motivo padronizado e a estrutura mascarada do comando, sem conteúdo, nomes ou histórico. Se falhar, a orientação local permanece. Para consultas, apenas pedidos novos de texto com prefixo `!agua` não reconhecidos localmente, de até 400 caracteres após o prefixo, são encaminhados à Luna. Não inclua dados sensíveis. A IA recebe apenas o pedido, sem acesso a ferramentas, histórico ou credenciais do MCP. Somente `categorias`, `indicacoes` e `ranking` disparam consultas; `desconhecido` recebe ajuda e ❌. A saída livre do modelo não é publicada.

Limites: 6 classificações por minuto, 25 s por processo. `luna_requests` guarda a tentativa, a intenção validada, o tempo e o total de tokens informado pelo Pi (não é uma fatura). Se o modelo falhar, a fila registra a falha e continua. Para voltar a comandos diretos, encerre com Ctrl+C e rode `npm run sandbox`.

## Gravações no DEV pelo Grupo teste

1. Na raiz, com `DATABASE_URL` de DEV e uma temporada ativa, rode `node --env-file=.env.development.local scripts/prepare-dev-whatsapp.mjs`. O script verifica a URL e o banco conectado antes de migrar.
2. Configure o mesmo segredo aleatório `MCP_DEV_WRITE_TOKEN` em `.env.development.local` e `bot/.env.test`, diferente de `MCP_ACCESS_TOKEN`. Não o defina em produção. Rode o site com `bun run dev`.
3. Em `bot/`, com o listener anterior parado, execute **somente** `npm run sandbox:dev`. A conta conectada pode fazer cadastros no **Grupo teste**. Os demais começam em modo de prévia. O primeiro `!agua cadastro` válido executa a sincronização DEV antes de confirmar a liberação de novos envios. O ciclo periódico continua como contingência. O grupo principal continua sem comandos. Para desativar a escrita, pare o listener e volte a `npm run sandbox:luna`.

A conta conectada e participantes autorizados gravam em `testing`. Números e nomes exatos dispensam confirmação quando o conteúdo foi indicado explicitamente.

- Envie `!agua remover`, escolha o número da lista (ou use `!agua remover 2`) e confirme com `sim` ou cancele com `não`. Cada etapa expira em 2 minutos. Só vale para indicações suas sem votos na temporada ativa.
- Use `!agua criar texto Acontecimento do ano` para texto livre ou `!agua criar frase Frase do ano` para citações com autor. Sem aspas, o maior nome de categoria correspondente define o início da indicação. Exemplo: `!agua indicar acontecimento do ano A viagem surpresa`.
- Use `!agua criar áudio Áudio do ano` e responda ao próprio áudio com `!agua indicar "Áudio do ano" "Título"`. O bot preserva Ogg Opus ou M4A de até 1 MB e gera uma capa com a forma de onda. GIFs enviados pelo WhatsApp como MP4 em loop são convertidos em WebP animado (até 12 s e 4 MB). As conversões exigem `ffmpeg` no PATH do bot.
- `!agua editar` lista suas indicações. Use `!agua editar 1 "Novo título"` e confirme em até dois minutos. Para imagens e áudios, muda a legenda. Somente envios próprios pelo WhatsApp na temporada ativa e sem votos.
- Categorias e indicações sem limite por criador. O admin pode alterar o tipo para novos envios sem apagar os anteriores.
- Também funcionam `!água`, `! agua`, `!agua help`, `!agua link` e `!agua app`. Para criar sem emoji, vale `!agua criar imagem Figurinha do ano`.
- Sem responder, use `!agua indicar "Frase do ano" "Hoje chego cedo!" "Ana"` ou `!agua indicar 1 "Hoje chego cedo! - Ana"`. Confira e responda `sim` ou `não`. Ao responder a uma frase, o texto extra continua sendo a legenda.
- A menção também pode vir primeiro, como em `!agua indicar @Ana "Revelação do ano"`.
- Consulte `!agua categorias`. O número corresponde à posição na lista atual da temporada. Use `!agua indicar 3` ou `!agua indicar 3 @Andresa "A própria lenda"`. Para uma categoria com nome numérico, use aspas.
- Com nome parcial ou erro de digitação, por exemplo `!agua indicar "premio chico" @Andresa`, o bot sugere a categoria mais próxima.
- Sem responder a uma mensagem, use `!agua indicar "Piores" "melhor áudio"`. O bot procura sua última foto ou figurinha dos cinco minutos anteriores. Mesmo respondendo diretamente, só pode indicar mídia que você enviou. Para categorias de frase, vale a última frase do grupo nesse intervalo. Para pessoas, mencione o contato ou responda à mensagem dele.
- Quando o bot deduz a categoria ou o conteúdo, pergunta uma vez. Envie apenas `sim` ou `não`, solto no grupo ou respondendo à pergunta do bot. Só vale a resposta do solicitante em até dois minutos. Sem resposta, a indicação expira em silêncio. Uma nova indicação substitui a anterior ainda sem resposta.
- Use aspas retas ou curvas para o nome. Se faltar só a aspa final da legenda, o bot completa e pede confirmação. A forma antiga sem aspas continua aceita.

- `!agua criar frase "Frase do ano"` ou `!agua criar imagem “Melhores fotos” 📷`. O emoji é opcional. Sem ele, a categoria recebe 🏆.
- `!agua criar pessoa "Revelação do ano" ⭐`. Responda a uma mensagem da pessoa com `!agua indicar "Revelação do ano"` ou envie `!agua indicar "Revelação do ano" @pessoa` usando a lista de menções. O bot usa o nome observado no grupo e tenta obter a foto de perfil na gravação autorizada. Se a foto estiver indisponível, salva só o nome.
- Para qualquer tipo, acrescente uma legenda opcional de até 280 caracteres entre aspas no fim. Exemplo ao responder a uma figurinha: `!agua indicar "premio chico bento" "andresa"`. A legenda não seleciona um contato.
- Responda a uma frase capturada com `!agua indicar "Frase do ano"`.
- Responda à figurinha com `!agua indicar "Piores figurinhas"` ou envie uma foto com a legenda `!agua indicar "Melhores fotos"`.

A resposta de sucesso começa com **🧪 DEV**. Não há publicação automática de prévias antigas. A identificação usa o perfil da conta conectada; se o telefone já pertencer a uma conta do site, o cadastro é bloqueado até verificação. No site em DEV (`testing`), entre só com o telefone cadastrado. O prefixo +55 79 é editável. O site procura o número exato primeiro e aceita também um celular brasileiro com o nono dígito quando o WhatsApp usa o formato antigo. Isso não verifica posse do telefone; mantenha o DEV privado.

A gravação guarda um recibo por mensagem, sem incluir JID, e protege contra reentregas. O banco impede duplicatas de mídia por bytes entre envios do bot na mesma categoria. A mídia fica no PostgreSQL de DEV. A rota `/api/dev-media/[id]` exige sessão de um participante cadastrado, mesmo com o link direto. O bot não envia os arquivos para UploadThing ou IA. Excluir a indicação remove a mídia. Não exponha o site de desenvolvimento na internet.

Testes isolados: na raiz, `bun scripts/test-dev-whatsapp.mjs` e `node scripts/test-participation.mjs` criam e descartam clusters locais (requerem `initdb` e `pg_ctl`).

## Acesso e auditoria no Grupo teste

### Aba Participantes

Com o listener em `sandbox:dev`, abra [Administração](http://localhost:3000/admin) e selecione **Participantes** no Mac que executa o bot. Entre primeiro no site com o telefone cadastrado. O acesso administrativo exige usuário `admin`, `ADMIN_PASSWORD` definida em arquivo local ignorado e `ADMIN_SESSION_SECRET` de pelo menos 32 caracteres. Não há senha padrão. Use Node.js 22.13+ para o servidor Next.js. A aba de participantes do WhatsApp não está disponível em produção.

A lista vem do SQLite da sandbox. O bot registra a conta titular ao validar o Grupo teste; ela não pode ser alterada pelo painel. Para outro participante, aguarde a identificação por `!agua cadastro`, clique em **Atualizar**, confira o nome e os quatro dígitos finais e confirme **Liberar envios** ou **Revogar acesso**. Uma alteração simultânea invalida o formulário antigo. As permissões são as mesmas do WhatsApp; no histórico, IDs negativos representam alterações pelo painel ou pela sincronização DEV.

### Pelo WhatsApp

Com `npm run sandbox:dev`, use **somente no Grupo teste**:

1. O participante envia `!agua cadastro` do próprio WhatsApp. Não digite nome ou telefone. Aguarde a confirmação de identificação.
2. Após a confirmação, já é possível criar e consultar categorias e indicações. Se a sincronização estiver pendente, aguarde 15 s e confira com `!agua acesso`. Repetir o cadastro não desfaz uma revogação. Para liberar manualmente, a conta conectada responde **à mensagem do participante**, não à resposta do bot, com `!agua autorizar`. Para remover o acesso, responda à mesma mensagem com `!agua revogar`. Também vale uma nova mensagem de cadastro do mesmo participante.
3. Qualquer participante pode enviar `!agua acesso` para ver seu nível. Consultas e prévias continuam disponíveis sem autorização de escrita. A permissão vale para novos pedidos e não concede administração. Só permita pessoas de confiança: a autorização libera publicações pelo bot em DEV. Revogá-la não remove o login do site.

O bot usa o remetente da mensagem citada no grupo, não o texto incorporado à citação, o nome ou dígitos de um LID. A permissão persiste no SQLite, associada à conta conectada e ao grupo. Revogar impede novos envios pelo bot; não desfaz gravações, sessões web ou operações já em andamento.

A auditoria local mantém uma linha por comando DEV de acesso ou escrita, com resultado, horário e chaves aleatórias de participantes. O restante do SQLite contém dados privados. Para consultar apenas metadados, em `bot/`:

```sh
sqlite3 -readonly data/test-messages.sqlite "SELECT command_id,datetime(updated_at,'unixepoch','localtime'),operation,outcome FROM sandbox_audit ORDER BY command_id DESC LIMIT 20;"
```

## Diagnóstico de captura no Grupo teste

No terminal do listener, `diagnostico` confirma o grupo e pede ao celular até 20 mensagens anteriores a uma mensagem de referência. Envia uma referência visível se não houver uma dos últimos 30 minutos. O histórico sob demanda serve apenas para contagem: não é gravado nem reexecutado. Um retorno vazio não prova que a mensagem nunca foi enviada.

Para diagnosticar uma tentativa ao vivo, compare os eventos `Grupo teste · pacote recebido` (transporte), `lote recebido` (Baileys), `conteúdo recuperado` (atualização de evento incompleto) e o painel da fila. Os logs não incluem texto, identificadores ou chaves de mídia. Na reconexão, até 500 eventos do grupo configurado aguardam a validação antes de entrar na sandbox.

## Cadastro e mídias no Grupo teste (modo de prévia, sem escrita DEV)

- Não é necessário se cadastrar no chat. Após validar o Grupo teste, a sandbox sincroniza o nome e número da conta conectada. Para outros participantes, usa o nome do perfil (`pushName`) e o telefone do remetente do primeiro `!agua`, atualizando o nome nos usos seguintes. O telefone é o identificador privado do WhatsApp, sem inventar dígitos nem converter LIDs. Se faltarem dados, o bot continua funcionando e tenta novamente no próximo comando. `!agua cadastro` registra a identificação do remetente; o texto enviado não define o nome. Com `scripts/sync-dev-participants.mjs` ativo, o cadastro bem-sucedido cria a conta de login em `testing` sem exigir uma publicação.
- Para imagem ou figurinha, responda a ela com `!agua indicar "Piores figurinhas"`. Uma foto também pode levar o comando na própria legenda. Apenas indicações explícitas em categoria de imagem baixam o arquivo (WebP, JPEG ou PNG, até 4 MB). Figurinhas com som aceitam WebP de até 16 MB e áudio Ogg Opus ou M4A de até 1 MB. O som fica disponível no cartão da indicação. Use uma das últimas 100 mídias disponíveis desde a conexão e reenvie se necessário. Mídias de visualização única não são baixadas.
- Arquivos de prévia ficam apenas no SQLite local. A limpeza de anexos com 24 h ou mais ocorre ao iniciar a sandbox ou preparar outro anexo. Nenhuma mídia vai para a IA, UploadThing ou banco da premiação por esse fluxo. Não compartilhe `data/` nem os backups: incluem contatos, mensagens e arquivos privados.

## Simulação de indicação (Grupo teste)

Responda a uma mensagem que o bot já capturou com `!agua indicar "Frase do ano"`, ou selecione uma pessoa na lista de menções do WhatsApp e envie `!agua indicar "Nome da categoria" @pessoa`. Uma menção digitada como texto simples não identifica o participante. Para o teste sintético, digite `simular` no terminal do listener: serão enviados uma frase de teste e um comando citando essa frase.

Na prévia, o bot consulta as categorias via MCP e prioriza o original do grupo. Se faltar o original, aceita texto embutido com referência e participante, pede confirmação e não usa a citação para dar acesso ou baixar mídia. O bot aceita número, nome ou slug e pede confirmação para sugestões aproximadas ou ambíguas. A prévia mantém o autor da frase e a pessoa indicada quando aplicável. Nomes de exibição são informativos, não comprovam identidade. Se não houver nome disponível, usa um identificador parcial. O SQLite da sandbox armazena esses nomes e metadados de menções; esse fluxo não chama a Luna nem cria indicações no PostgreSQL.

👍 significa prévia completa, não cadastro. ❌ com `incomplete_preview` indica contexto insuficiente, categoria ausente ou ambígua, tipo incompatível ou arquivo indisponível.

## Comandos no Grupo teste (somente sandbox)

Depois de “Sandbox ativa”, envie um comando no **Grupo teste** ou digite apenas o nome no terminal do listener (por exemplo, `categorias`).

| WhatsApp | Comportamento |
| --- | --- |
| `!agua comandos` ou `!agua ajuda` | Mostra os comandos públicos e exemplos do modo ativo, sem consultar MCP ou Luna. |
| `!agua site` | Envia https://agua-awards.vercel.app sem consultar MCP ou Luna. |
| `!agua ping` | Valida as reações sem usar MCP. |
| `!agua categorias` | Lista os nomes das categorias da temporada. |
| `!agua indicacoes` ou `!agua indicações` | Lista os títulos das indicações. |
| `!agua ranking` | Mostra a classificação se divulgada; antes disso, apenas um aviso. |

As consultas dependem do servidor MCP local e não usam IA. O terminal não chama o worker diretamente: o envio passa pelo evento de mensagem do WhatsApp. O grupo principal continua somente em leitura. `npm start` não ativa a fila.

O bot ignora silenciosamente comandos repetidos do mesmo remetente no grupo enquanto o primeiro está pendente ou em execução e por 5 segundos após sucesso. Uma falha libera nova tentativa com outra mensagem. Indicações distinguem mensagem citada, menções, legenda e conteúdo da foto. Autorizar e revogar continuam disponíveis para permitir mudanças de acesso imediatas.

Entram na fila os comandos de texto novos e as indicações em legendas de imagens. Reentregas do mesmo ID não criam outro comando. A inserção da mensagem e do comando é atômica no SQLite da sandbox. Até três comandos rodam em paralelo. Criação de categoria e comandos de acesso aguardam os anteriores e bloqueiam os seguintes até terminar. Cada comando verifica o grupo e aguarda a confirmação de 🤖 e depois 👍. Em caso de erro de reação, tenta ❌; se a validação do grupo falhar, não envia nada. O painel agrega todos os comandos do banco de testes. A primeira inicialização migra o histórico da tabela `ping_commands` para `commands` sem reprocessar pings concluídos.

Após reiniciar, o worker retoma pendentes e interrompidos. Uma interrupção entre ACK e persistência pode repetir uma reação; mensagens duplicadas não criam outro comando. Falhas finais não são reenviadas automaticamente. Se houve interrupção após o início do envio de texto, a fila registra `reply_uncertain` em vez de arriscar uma resposta duplicada. Para ver o histórico sem exibir conversas:

```sh
sqlite3 -readonly data/test-messages.sqlite "SELECT id,command,status,attempts,datetime(started_at,'unixepoch','localtime'),failure FROM commands ORDER BY id DESC LIMIT 20;"
```

## Captura, logs e visualização

```mermaid
flowchart TD
  WA[WhatsApp] -->|WebSocket| B[Baileys]
  B -->|messages.upsert| F{Grupo configurado?}
  F -->|Não| D[Ignorar]
  F -->|Sim| T[Normalizar e inserir em lote]
  T -->|Transação e deduplicação| DB[(data/messages.sqlite)]
  DB -->|Após COMMIT: contagens| L[Pino]
  T -->|Erro: rollback e parada| L
  B -->|Conexão e reconexão| L
  L --> C[Terminal]
  L --> A[data/bot.log]
  DB -->|Somente leitura| V[npm run messages]
  V --> M[Últimas 20 do grupo no terminal]
```

`npm start` mostra eventos operacionais e grava JSON por linha em `data/bot.log`. `inserted` conta mensagens novas e `duplicates` conta reentregas. Acompanhe com `tail -F data/bot.log`. O listener rotaciona antes de ultrapassar 5 MiB e mantém até 3 arquivos antigos (`bot.log.1` é o mais recente). Configure `BOT_LOG_MAX_BYTES` (inteiro positivo) e `BOT_LOG_KEEP` (1 a 100) em `.env` e reinicie o listener. Uma linha nunca é dividida. A retenção não apaga dados do SQLite. O logger não recebe mensagens, remetentes, QR ou dados de sessão. Não redirecione toda a saída do terminal para arquivo: o QR aparece nele durante o pareamento.

Em outro terminal, na pasta `bot/`, rode `npm run messages` após iniciar a captura. É uma consulta pontual, não uma transmissão ao vivo. Exibe horário local, autor, tipo e texto ou legenda. O autor pode ser um identificador do WhatsApp. Não envia confirmação de leitura. Evite compartilhar essa tela.

## Desenvolvimento contínuo no Rex

Execute em painéis separados, a partir de `bot/`:

- **Captura:** uma única instância de `npm start`, sem reinício automático ao editar arquivos. Nunca execute `groups` ou outro listener com a mesma sessão enquanto ela estiver ativa.
- **Abas do bot:** `npm run monitor` (Grupo da Água) e `npm run monitor:only` (Grupo teste) mostram a mesma sessão do WhatsApp, cada um com as mensagens do seu grupo. O primeiro mostra os lotes da captura principal; o segundo mostra a fila e o uso da Luna. Mantenha um único listener em uma terceira aba. A conexão compartilhada não confirma a validação da sandbox.
- **Monitor:** `caffeinate -i npm run monitor:dev` no Mac. Atualiza a cada 2 s sem mostrar textos ou autores. O total salvo vem do SQLite do grupo. A janela de 60 s usa o horário de gravação dos lotes, não o envio. Os contadores da sessão e o uptime começam no último evento de conexão em `data/bot.log`. O estado do WhatsApp é o último registrado, não um teste de rede. A cada 10 s, `lsof` verifica se há um gravador com o log aberto; sem essa confirmação o uptime fica oculto. Enquanto o monitor rodar, o Mac não dorme por inatividade; fechar a tampa ainda pode suspendê-lo.
- **Prévia opcional:** `npm run monitor -- --messages` em um terminal privado mostra até 120 caracteres dos últimos cinco registros, sem gravá-los no log. Omita a opção para ocultar. `NO_COLOR=1` desliga cores. As falhas e desconexões contam eventos nos logs ainda retidos; se a conexão original já saiu dos arquivos, o monitor mostra apenas as métricas disponíveis, sem estimar uptime.
- **Desenvolvimento:** `npm run test:watch` reexecuta os testes ao editar testes e dependências importadas. Use bancos temporários ou em memória, nunca a sessão real.

Antes de aplicar mudanças ao listener, rode `npm run verify` (requer dependências da raiz e do bot). Pare a instância antiga com Ctrl+C, rode `npm start` e confirme a reconexão e um novo registro no monitor. Reinicie também o monitor se trocar o grupo no arquivo .env.
