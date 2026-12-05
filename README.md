# ClickSaúde — pacote evoluído

## O que está no projeto
- `index.html`: página pública original do Stitch preservada, com acesso flutuante ao atendimento.
- `smartflow.html`: formulário por etapas convertido para captação administrativa, sem campo para sintomas, histórico, alergias ou medicamentos.
- `chat.html`: interface de conversa e opção de WhatsApp.
- `privacidade.html`: página inicial de privacidade (exige completar dados do controlador antes de produção).\n- `admin.html`: painel privado com login Supabase, visão geral, leads, status e conversas.
- `config.js`: configurações públicas (URL/chave anon do Supabase e WhatsApp).
- `app.js`: camada compartilhada de integração.
- `supabase-schema.sql`: tabelas, índices, RLS e RPCs.

## Configuração obrigatória
1. Crie um projeto no Supabase.
2. Abra SQL Editor e execute `supabase-schema.sql`.
3. Em `config.js`, informe `supabaseUrl`, `supabaseAnonKey` e `whatsappNumber`. A chave deve ser a `anon`/publishable; nunca use `service_role`.
4. No Supabase, Authentication > Providers, habilite Email. Crie o usuário da equipe em Authentication > Users.
5. Promova somente o usuário autorizado como administrador executando no SQL Editor:
   ```sql
   insert into public.profiles (id, display_name, is_admin)
   select id, 'Administrador ClickSaúde', true
   from auth.users where email = 'SEU_EMAIL_ADMIN'
   on conflict (id) do update set is_admin = true;
   ```
6. Em Database > Replication (ou Publications), habilite Realtime para `leads` e `conversations`.
7. Publique os arquivos mantendo todos na mesma pasta/raiz do site. O projeto usa CDN para Tailwind, Supabase JS e Google Fonts.

## Acesso
- Site: `/index.html`
- Formulário: `/smartflow.html`
- Chat: `/chat.html`
- Painel: `/admin.html` (não há link público para o painel).

## Como testar
1. Configure o Supabase e publique o SQL.
2. Abra SmartFlow, preencha nome, WhatsApp, tipo de atendimento, necessidade e preferência.
3. Envie. O registro deve aparecer em Leads e uma conversa vinculada deve aparecer em Conversas.
4. Abra Chat, envie uma mensagem. Uma conversa e a mensagem devem aparecer no painel.
5. Faça login no painel com o usuário criado e teste a mudança de status e a resposta da equipe.
6. Teste o botão WhatsApp depois de configurar o número.

## Limites / itens ainda dependentes de configuração
- Não recebi credenciais do Supabase nem número oficial de WhatsApp; portanto não foi possível conectar ou testar banco, autenticação, Realtime ou redirecionamento real nesta execução.
- O chat registra mensagens de visitantes. A resposta digitada pela equipe no painel é persistida no banco; integração de notificações externas (e-mail/WhatsApp Business API) não foi configurada.
- WhatsApp usa link `wa.me`; não é integração oficial de mensagens recebidas/enviadas via API.
- Não existe cadastro público de administradores. A promoção de administrador é manual via SQL.
- Para produção, configure domínio, política de privacidade/termos revisados, monitoramento, backups, rate limiting/anti-spam e revisão jurídica/LGPD. Não use o chat/formulário para dados clínicos ou urgências.
