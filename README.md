# DevPrado

Workspace Angular 21 com autenticação Supabase, cadastro por e-mail, entrada com senha e Google, dashboard protegido e logout. Anotações e configurações ainda não estão implementadas.

## Executar

Use Node.js 24 e npm. Instale as dependências e inicie:

```bash
npm ci
npm start
```

Abra http://localhost:4200. As configurações estão em `src/environments/environment.ts` (produção) e `environment.development.ts` (desenvolvimento).

## Configuração do Supabase

A aplicação utiliza apenas a URL do projeto e uma chave **publishable**, destinada ao navegador. Nunca coloque chaves `service_role`, secret keys, senha do banco ou credenciais do Google no frontend.

No painel do Supabase:

1. Para a etapa local, configure Authentication → URL Configuration com Site URL `http://localhost:4200`. Atualize esse valor quando publicar.
2. Autorize `http://localhost:4200/auth/callback` em Redirect URLs. Adicione o callback do domínio real quando publicar.
3. Habilite e-mail/senha e configure a confirmação por e-mail. O cadastro usa o link de confirmação padrão; modelos personalizados de OTP precisam de uma interface específica.
4. Para Google, ative o provedor em Authentication → Providers e configure o Client ID/Secret **somente no painel**. No Google Cloud, use o callback do provedor informado pelo Supabase.
5. Ative RLS e crie políticas apropriadas antes de conectar tabelas com dados de usuários. O guard Angular controla a navegação; as políticas do banco controlam o acesso aos dados.

O fluxo PKCE exige abrir o link de confirmação no mesmo navegador em que o cadastro foi iniciado. Após confirmar, a aplicação troca o código por uma sessão e abre o dashboard. Sem confirmação automática, o usuário recebe uma orientação para conferir o e-mail.

## Testar o login com Google em localhost:4200

O botão **Continuar com Google** está disponível no login e no cadastro e não exige preencher o formulário. Ele inicia OAuth pelo Supabase; o retorno para `/auth/callback` troca o código PKCE por uma sessão e abre `/dashboard`.

| Onde configurar                               | Campo                         | Valor nesta etapa                                           |
| --------------------------------------------- | ----------------------------- | ----------------------------------------------------------- |
| Supabase → Authentication → URL Configuration | Site URL                      | `http://localhost:4200`                                     |
| Supabase → Authentication → URL Configuration | Redirect URLs                 | `http://localhost:4200/auth/callback`                       |
| Google Auth Platform → cliente OAuth Web      | Authorized JavaScript origins | `http://localhost:4200`                                     |
| Google Auth Platform → cliente OAuth Web      | Authorized redirect URIs      | `https://mrwduatwasepqzfxbwmb.supabase.co/auth/v1/callback` |

O endereço de callback no Google é o do Supabase; o callback local é configurado no Supabase. O provedor Google deve estar habilitado com as credenciais do cliente Web correspondente. Se o aplicativo Google estiver em modo de teste, inclua a conta que utilizará como usuário de teste quando essa configuração for exigida pela audiência do aplicativo.

Execute `npm start`, abra `http://localhost:4200/login`, clique no botão e conclua a seleção da conta Google. Confira o perfil no dashboard, recarregue a página e teste **Sair da conta**. Use `localhost` durante todo o fluxo; não alterne com `127.0.0.1`.

Referências: [Google com Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) e [Redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls).

## Estrutura

- `core/services`: cliente Supabase e estado da autenticação.
- `core/guards`: proteção das rotas internas.
- `features/auth`: callback de autenticação.
- `pages`: login, cadastro e dashboard.
- `shared/components`: ícones e inputs compatíveis com Reactive Forms.
- `components`: navbar e sidebar.
- `styles/variables.css`: variáveis de estilo globais.

## Validar

```bash
npm run build
npm test -- --watch=false
```

O GitHub Actions executa os dois comandos em pull requests e alterações na main. Os testes usam mocks e não criam usuários reais.

### Isolamento e homologação

Antes de disponibilizar esta branch para homologação, aplique as migrações em ordem em um projeto de banco **de homologação**. A migração `202612110003_session_tenant_security.sql` é necessária antes da nova versão da aplicação: ela preserva os registros existentes, ajusta as chaves dos dados e instala a função de gravação. Faça backup e valide a migração e a restauração antes de qualquer implantação. Não execute os testes abaixo em bancos com dados reais.

O teste SQL reproduz as funções mínimas de autenticação e exercita as políticas em PostgreSQL 16 descartável; não substitui a validação das configurações e políticas efetivamente instaladas no projeto de homologação. Exemplo local com Docker:

```bash
docker run -d --rm --name devprado-rls-test -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=devprado_security_test -v "$PWD:/project:ro" postgres:16
```

Após o PostgreSQL concluir a inicialização, execute:

```bash
docker exec devprado-rls-test pg_isready -U postgres -d devprado_security_test
docker exec devprado-rls-test psql -U postgres -d devprado_security_test -f /project/supabase/tests/isolation.sql
docker stop devprado-rls-test
```

Após migrar, valide com contas de organizações diferentes e com perfis de proprietário e visualizador: alternância de conta, busca, preferências, edição, logout e recarga. Dados locais antigos sem identificação confiável de conta não são importados automaticamente e permanecem no navegador.

Ao trocar de sessão, o cliente cancela requisições e descarta respostas antigas; uma transação já recebida pelo servidor pode, porém, ter sido efetivada. Cada requisição continua vinculada ao token e às permissões da sessão que a iniciou.

Antes de publicar, valide manualmente cadastro e confirmação por e-mail, senha incorreta, login correto, Google, recarregamento do dashboard e logout. Esses cenários dependem das configurações reais do Supabase.

## Hospedagem

Publique o conteúdo de `dist/devprado/browser`. Configure o servidor para retornar `index.html` nas rotas da aplicação, inclusive `/auth/callback`, e servir os arquivos estáticos normalmente. Sem esse fallback, abrir ou atualizar uma rota diretamente pode retornar 404.

### Notificações de prazo no aparelho

O sino permite ativar Web Push em cada navegador compatível. O dispositivo é
vinculado à sessão atual e os avisos do sistema mostram informações genéricas,
sem títulos ou dados do workspace. O envio roda no servidor uma vez por minuto.
No iPhone, adicione o DevPrado à Tela de Início e abra por lá para ativar.

Para habilitar em um ambiente Supabase:

1. Aplique a migração de notificações e habilite Cron, pg_net e Vault no projeto.
2. Gere um par VAPID próprio do ambiente e um segredo aleatório para o agendador.
   Configure `DEADLINE_VAPID_PUBLIC_KEY`, `DEADLINE_VAPID_PRIVATE_KEY` e
   `DEADLINE_JOB_SECRET` como segredos da Edge Function. Use a mesma chave
   pública em `public.deadline_push_config.public_key` (linha `id = true`).
   Mantenha a chave privada e o segredo fora do Git e do frontend.
3. Publique `deadline-push` com `--no-verify-jwt`. A função valida o segredo no
   cabeçalho `x-devprado-job` e rejeita chamadas sem ele.
4. No Vault, cadastre `deadline_push_url` com a URL completa da função e
   `deadline_push_job_secret` com o mesmo segredo do agendador. Execute
   `supabase/deployment/deadline_push_cron.sql` para configurar a execução por minuto.
5. Em um aparelho de teste, ative o sino e cadastre um prazo futuro. Feche a aba
   e confira o aviso após o vencimento.
