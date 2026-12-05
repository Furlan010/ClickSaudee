// Configure no painel Supabase: Project Settings > API
// Nunca coloque a service_role key neste arquivo.
window.CLICKSAUDE_CONFIG = {
  supabaseUrl: 'https://SEU-PROJETO.supabase.co',
  supabaseAnonKey: 'SUA_CHAVE_ANON_PUBLICA',
  whatsappNumber: '', // DDI + DDD + número, somente dígitos. Ex.: 5511999999999
  isConfigured: function () {
    return this.supabaseUrl.includes('.supabase.co') &&
      !this.supabaseUrl.includes('SEU-PROJETO') &&
      !!this.supabaseAnonKey && !this.supabaseAnonKey.includes('SUA_CHAVE');
  }
};
