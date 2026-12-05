# ClickSaúde — evolução do projeto Stitch

Esta versão parte dos quatro HTMLs entregues no ZIP original. A página pública `index.html` mantém a composição, as seções, os textos, as cores, as imagens e a tipografia originais; nela foram acrescentados apenas os scripts compartilhados e um atalho flutuante discreto para o chat.

## Arquivos

- `index.html` — página inicial original do Stitch, com o atalho para atendimento.
- `smartflow.html` — formulário progressivo + alternativa tradicional compacta.
- `chat.html` — chat administrativo com persistência no Supabase quando configurado e opção WhatsApp.
- `admin.html` — painel interno com autenticação, leads, conversas, atualização de status, histórico e atualizações em tempo real.
- `privacidade.html` — texto inicial de privacidade que precisa ser revisado e completado antes da operação.
- `config.js` — URL/chave pública do Supabase e número oficial do WhatsApp.
- `app.js` — integração compartilhada das páginas.
- `supabase-schema.sql` — tabelas, índices, triggers, permissões e RLS.

## 1. Configurar Supabase

1. Crie/seleciona um projeto Supabase.
2. No painel do projeto, copie a Project URL e a chave **publishable** (ou a chave legada `anon`). Nunca use `service_role` ou secret key no navegador.
3. Edite `config.js`:

```js
window.CLICKSAUDE_CONFIG = {
  supabaseUrl: 'https://SEU-PROJETO.supabase.co',
  supabasePublishableKey: 'SUA_CHAVE_PUBLISHABLE',
  whatsappNumber: ''
};
```

4. Abra o SQL Editor do Supabase e execute todo o conteúdo de `supabase-schema.sql`.
5. Em Authentication, crie o usuário individual da equipe (não crie cadastro público no site).
6. Promova o usuário autorizado no SQL Editor, substituindo o e-mail:

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = 'EMAIL_DA_EQUIPE';
```

7. Faça logout e login novamente para atualizar o token com o papel `admin`.
8. Confirme que `leads`, `conversations` e `messages` estão habilitadas na publicação Realtime. O SQL tenta adicioná-las automaticamente.

## 2. WhatsApp

Em `config.js`, informe o número oficial no formato internacional, somente números (ex.: `55` + DDD + número). Sem essa configuração, o botão de WhatsApp fica oculto e nenhum número fictício é usado.

## 3. Publicação

O projeto é estático e pode ser publicado na raiz do GitHub Pages ou em hospedagem estática. Mantenha todos os HTMLs, `app.js`, `config.js` e `supabase-schema.sql` no mesmo diretório. Configure no Supabase Authentication os URLs permitidos para o domínio publicado.

## 4. Acessos

- Site: `index.html`
- Solicitação: `smartflow.html`
- Chat: `chat.html`
- Painel: `admin.html`

O HTML do painel pode ser carregado publicamente, mas as consultas e alterações administrativas dependem de sessão autenticada e do claim `app_metadata.role=admin`, além das políticas RLS no banco. A proteção real dos dados é aplicada no PostgreSQL, não apenas por esconder a interface.

## 5. Limites e itens para produção

- O banco e as integrações só funcionam depois de configurar um projeto Supabase real. Não há dados de demonstração nem sucesso falso quando a conexão está ausente.
- O formulário comercial coleta somente dados de contato e a categoria geral do pedido. Não envie sintomas, diagnósticos, exames, alergias, medicamentos ou prontuário pelo formulário/chat comercial.
- A resposta automática do chat é administrativa e não diagnostica nem oferece conduta clínica.
- O envio de e-mail/notificações externas ainda depende de provedor e função de servidor configurados.
- Antes de receber tráfego público, implemente proteção anti-spam/rate limit no servidor (por exemplo, Edge Function + CAPTCHA), monitore abuso e revise retenção/backup.
- A política de privacidade é um rascunho técnico: complete controlador, canal do encarregado, finalidades, bases legais, retenção, operadores e direitos; obtenha revisão jurídica e de privacidade.
- A autorização do formulário registra o horário informado pelo navegador; isso não substitui um fluxo completo de gestão de consentimento e auditoria.
- O painel registra respostas da equipe no histórico; o chat público não oferece ainda uma sessão autenticada do visitante para acompanhar uma resposta posterior.
- O projeto não substitui avaliação médica, prontuário eletrônico ou sistema clínico regulado. Emissão de atestado/receita depende sempre de avaliação e decisão do profissional habilitado.

## 6. Testes realizados nesta entrega

- Verificação de sintaxe JavaScript do código compartilhado e dos scripts inline.
- Verificação estrutural dos HTMLs e IDs duplicados (exceto atributos de design repetidos na página inicial, mantidos do Stitch).
- Verificação de integridade do arquivo ZIP.

Não foi possível executar testes reais de login, gravação, RLS ou Realtime porque não foram fornecidas credenciais de um projeto Supabase. Faça primeiro a configuração acima e teste com um usuário administrativo de teste.
