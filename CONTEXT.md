# Água Awards — regras de participação

- **Temporada**: edição da premiação. A edição atual não consome cotas de outras edições. Categorias de temporadas diferentes podem repetir o nome.
- **Participante**: pessoa cadastrada com nome e telefone privado em formato internacional. Homônimos com telefones diferentes são pessoas diferentes. O nome, o `pushName` do WhatsApp e o identificador `@lid` não comprovam posse de um telefone. O formulário web não verifica posse por código. Contas antigas completam o número em uma sessão existente; não há associação automática por nome.
- **Categoria**: nome de exibição e chave `clean_name` gerada pelo PostgreSQL. A chave conserva letras latinas básicas e números após decomposição de acentos, em minúsculas e sem espaços ou pontuação. `Fráse do Ano!` e `frase-do-ano` têm a mesma chave `frasedoano`. É única por temporada e não pode ser vazia. O slug continua sendo o endereço da página.
- **Criador** (`created_by`): participante responsável por criar uma categoria ou enviar uma indicação. Não confundir com a pessoa indicada, o autor de uma frase ou quem enviou a mídia original. Até 3 categorias por criador por temporada e 3 indicações por criador em cada categoria. Contam registros existentes, inclusive do painel administrativo. Uma exclusão libera a vaga; registros históricos sem autoria não são atribuídos por suposição.
- **Indicação**: texto em categoria textual ou arquivo em categoria de imagem. Uma figurinha WebP é uma imagem. As cotas não são limites de votos.
- **Prévia**: simulação no Meu only. Não publica a indicação, não cria usuário no site e não consome cotas reais. Somente um comando de cadastro identificado com sucesso no grupo validado habilita a criação automática da conta pela sincronização DEV.

## Limites do ambiente DEV

No banco `testing`, o login por telefone recupera um participante existente. O prefixo `+55 79` é editável. O número exato tem prioridade sobre a variante legada de uma conta do WhatsApp. Esse atalho não verifica posse: não exponha o ambiente de desenvolvimento publicamente.

Com `npm run sandbox:dev`, somente novos pedidos da conta conectada e de participantes autorizados no **Meu only** gravam via MCP. A sincronização DEV libera o primeiro acesso de contas do WhatsApp após cadastro válido, sem sobrescrever decisões anteriores. O titular pode autorizar ou revogar respondendo a um cadastro identificado. Um administrador autenticado também pode gerenciar essas permissões pelo painel local de DEV, sem alterar a titularidade ou os números. O bot confere a autorização na captura e na execução. Permissões e auditoria ficam no SQLite da sandbox. O perfil é criado pela sincronização DEV após `!agua cadastro` ou na primeira submissão aceita, o que ocorrer antes. Uma conta web com o mesmo telefone não é assumida pelo bot. Uma nova entrega do mesmo comando não recria um registro excluído. O grupo principal só tem captura.

## Validação

Cada suíte (`node scripts/test-participation.mjs` e `bun scripts/test-dev-whatsapp.mjs`) cria e encerra um PostgreSQL temporário usando socket local (requer `initdb` e `pg_ctl` no PATH). Não usa `DATABASE_URL`. `cd bot && npm run verify` cobre os cenários da sandbox. O site usa `db/schema.sql` na inicialização do banco; confira nomes conflitantes antes de implantar. Contas legadas sem telefone devem conservar a sessão até completar o cadastro.


## Votação por pódio

Cada participante distribui até três medalhas por categoria (ouro 3, prata 2, bronze 1). Desempate por ouros e depois pratas. Empate persistente divide posição. O Wrapped anuncia apenas posições pontuadas, do bronze ao ouro.

Na inicialização do schema, a temporada ativa passa a usar `podium_votes` e começa sem medalhas. As estrelas em `user_votes` e os totais antigos em `nominees.votes` permanecem guardados. Consulte `nominee_scores` para o placar. Temporadas arquivadas anteriores conservam os totais antigos. Inicialize o site antes de atualizar o bot, que lê o schema existente. Valide com `bun scripts/test-podium.mjs` em PostgreSQL temporário.
