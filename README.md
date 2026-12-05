# ClickSaúde — Plataforma de Atendimento Digital

Pacote contendo os arquivos do projeto ClickSaúde:
- `index.html`, `styles.css`, `app.js`: página pública, formulário híbrido em 6 etapas + alternativa tradicional, convites contextuais de CRO, chat em dois canais (site + WhatsApp) e avisos de LGPD e responsabilidade assistencial.
- `admin.html`, `admin.js`: painel administrativo restrito com autenticação Supabase Auth, verificação em `profiles`, CRM de leads, central de conversas, auditoria (`audit_logs`) e atualizações em tempo real.
- `config.js`: configuração de variáveis públicas (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `WHATSAPP_NUMBER`, `NOTIFICATION_WEBHOOK_URL`).
- `supabase/schema.sql`: estrutura de tabelas, índices, triggers, funções e políticas RLS para PostgreSQL/Supabase.
