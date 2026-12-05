// config.js — Variáveis públicas de configuração (sem service_role)
window.CLICKSAUDE_CONFIG = {
  brandName: "ClickSaúde",
  supabaseUrl: window.__ENV__?.SUPABASE_URL || "",
  supabaseAnonKey: window.__ENV__?.SUPABASE_ANON_KEY || "",
  // Somente dígitos (ex.: "5515999999999"). Deixe vazio "" até definir o número oficial.
  whatsappNumber: window.__ENV__?.WHATSAPP_NUMBER || "",
  // Endpoint opcional futuro para notificações externas (e-mail/webhook)
  notificationWebhookUrl: window.__ENV__?.NOTIFICATION_WEBHOOK_URL || ""
};
