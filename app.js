(function () {
  const cfg = window.CLICKSAUDE_CONFIG || {};
  let client = null;
  if (cfg.isConfigured && cfg.isConfigured() && window.supabase) {
    client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
  window.csdb = {
    client,
    ready: !!client,
    async createLead(data) {
      if (!client) throw new Error('O atendimento online ainda não está configurado. Entre em contato pelo WhatsApp.');
      const { data: conversationId, error } = await client.rpc('create_lead_request', {
        p_name: data.name, p_phone: data.phone, p_email: data.email || null,
        p_need: data.need, p_preference: data.preference, p_source: data.source || location.pathname
      });
      if (error) throw error;
      return { conversationId };
    },
    async createConversation(name, phone) {
      if (!client) throw new Error('Atendimento indisponível no momento.');
      const { data, error } = await client.rpc('create_chat_conversation', {
        p_name: name || null, p_phone: phone || null
      });
      if (error) throw error;
      return data;
    },
    async sendMessage(conversationId, content, senderType='visitor') {
      if (!client) throw new Error('Atendimento indisponível no momento.');
      const { error } = await client.from('messages').insert({
        conversation_id: conversationId, content, sender_type: senderType
      });
      if (error) throw error;
    }
  };
  window.csWhatsApp = function (message) {
    const number = (cfg.whatsappNumber || '').replace(/\D/g, '');
    if (!number) { alert('O WhatsApp oficial ainda não foi configurado.'); return; }
    window.open('https://wa.me/' + number + '?text=' + encodeURIComponent(message || 'Olá! Gostaria de informações sobre a ClickSaúde.'), '_blank', 'noopener');
  };
})();