(function () {
  'use strict';
  const cfg = window.CLICKSAUDE_CONFIG || {};
  const configured = /^https:\/\/[\w-]+\.supabase\.co$/.test(cfg.supabaseUrl || '') && !!cfg.supabasePublishableKey && !String(cfg.supabasePublishableKey).includes('SUA_CHAVE');
  const client = configured && window.supabase?.createClient
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabasePublishableKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
    : null;
  window.csSupabase = client;
  window.csReady = !!client;
  const $ = (id) => document.getElementById(id);
  const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const phoneDigits = (s) => String(s || '').replace(/\D/g, '');
  const toast = (message, type = 'info') => {
    let el = $('csToast');
    if (!el) { el = document.createElement('div'); el.id = 'csToast'; el.setAttribute('role','status'); el.style.cssText = 'position:fixed;z-index:10000;bottom:22px;left:50%;transform:translateX(-50%);max-width:min(92vw,520px);padding:13px 18px;border-radius:12px;background:#0B2E4E;color:#fff;box-shadow:0 8px 30px #0b2e4e33;font:600 14px Instrument Sans, sans-serif'; document.body.appendChild(el); }
    el.textContent = message; el.style.background = type === 'error' ? '#9f2d2d' : '#0B2E4E'; el.hidden = false;
    clearTimeout(window.__csToastTimer); window.__csToastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  };
  window.csToast = toast;

  // Máscara simples de telefone brasileiro.
  document.addEventListener('input', (e) => {
    if (!['sfPhone','altPhone'].includes(e.target?.id)) return;
    let v = phoneDigits(e.target.value).slice(0, 11);
    if (v.length > 10) v = v.replace(/^(\d{2})(\d{5})(\d{0,4}).*/, '($1) $2-$3');
    else if (v.length > 6) v = v.replace(/^(\d{2})(\d{4})(\d{0,4}).*/, '($1) $2-$3');
    else if (v.length > 2) v = v.replace(/^(\d{2})(\d{0,5})/, '($1) $2');
    e.target.value = v;
  });

  // Formulário SmartFlow: não coleta sintomas, alergias, medicamentos ou histórico clínico.
  window.submitSmartFlow = async function () {
    if (!client) return toast('Integração ainda não configurada. Configure o Supabase no arquivo config.js antes de receber solicitações.', 'error');
    const name = $('sfName')?.value.trim() || '';
    const phone = phoneDigits($('sfPhone')?.value);
    const email = $('sfEmail')?.value.trim() || null;
    const kind = window.selectedCareType || '';
    const preference = $('sfPreference')?.value || 'Tanto faz';
    const consent = $('sfConsent')?.checked;
    if (name.length < 2 || phone.length < 10 || !kind || !consent) return toast('Confira nome, WhatsApp, tipo de solicitação e consentimento.', 'error');
    const btn = $('submitSmartFlow'); if (btn) { btn.disabled = true; btn.textContent = 'Enviando…'; }
    const payload = { name, phone, email, request_type: kind, contact_preference: preference, source: 'smartflow', status: 'novo', consent_at: new Date().toISOString() };
    try {
      const { error } = await client.from('leads').insert(payload);
      if (error) throw error;
      if (typeof window.goToStep === 'function') window.goToStep(7);
      toast('Solicitação enviada à equipe ClickSaúde.');
    } catch (err) { console.error(err); toast('Não foi possível enviar agora. Verifique a conexão e tente novamente.', 'error'); }
    finally { if (btn) { btn.disabled = false; btn.textContent = 'Enviar solicitação'; } }
  };

  window.submitTraditional = async function () {
    if (!client) return toast('Configure o Supabase antes de receber solicitações.', 'error');
    const name=$('altName')?.value.trim()||'', phone=phoneDigits($('altPhone')?.value), email=$('altEmail')?.value.trim()||null;
    const consent=$('altConsent')?.checked, kind=$('altNeed')?.value||'', preference=$('altPreference')?.value||'Tanto faz';
    if(name.length<2||phone.length<10||!consent) return toast('Preencha nome, WhatsApp válido e autorize o contato.', 'error');
    try { const {error}=await client.from('leads').insert({name,phone,email,request_type:kind,contact_preference:preference,source:'formulario_tradicional',status:'novo',consent_at:new Date().toISOString()}); if(error)throw error; toast('Solicitação enviada à equipe ClickSaúde.'); document.querySelector('details')?.removeAttribute('open'); }
    catch(e){console.error(e);toast('Não foi possível enviar. Tente novamente mais tarde.','error');}
  };

  // Chat público com persistência. O assistente limita-se a informações administrativas.
  let activeConversationId = null;
  const chatBox = () => $('chatMessages');
  function appendChat(sender, text, isUser, time) {
    const box = chatBox(); if (!box) return;
    const wrap = document.createElement('div');
    wrap.className = (isUser ? 'self-end bg-secondary text-on-secondary' : 'self-start bg-surface border border-outline-variant text-on-surface') + ' max-w-lg rounded-lg p-gutter-md flex flex-col gap-1 shadow-sm';
    const who = document.createElement('span'); who.className = 'font-label text-label-sm'; who.textContent = sender;
    const body = document.createElement('p'); body.className = 'font-body text-body-md'; body.textContent = text;
    const stamp = document.createElement('span'); stamp.className = 'font-label text-label-sm opacity-70'; stamp.textContent = time || new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
    wrap.append(who, body, stamp); box.appendChild(wrap); box.scrollTop = box.scrollHeight;
  }
  async function ensureConversation() {
    if (activeConversationId) return activeConversationId;
    if (!client) throw new Error('Supabase não configurado');
    const { data, error } = await client.from('conversations').insert({ channel:'site', status:'novo', source: location.pathname }).select('id').single();
    if (error) throw error; activeConversationId = data.id; return activeConversationId;
  }
  async function persistMessage(content, sender) {
    const conversation_id = await ensureConversation();
    const { error } = await client.from('messages').insert({ conversation_id, sender, content });
    if (error) throw error;
  }
  window.sendQuickReply = async function (msg) { await window.sendChatMessage(msg); };
  window.requestHumanSupport = async function () {
    const status = $('chatStatus'); if (status) status.textContent = 'Solicitação de atendimento humano';
    await window.sendChatMessage('Gostaria de falar com a equipe.');
  };
  window.sendChatMessage = async function (message) {
    const text = String(message || '').trim(); if (!text) return;
    if (text.length > 1200) return toast('Mensagem muito longa. Envie uma mensagem menor.', 'error');
    appendChat('Você', text, true);
    try {
      await persistMessage(text, 'visitor');
      const reply = 'Obrigado pela mensagem! Sou o assistente administrativo da ClickSaúde. Posso explicar o funcionamento e encaminhar sua solicitação à equipe, mas não realizo diagnósticos nem orientações clínicas. Para iniciar, use o SmartFlow.';
      appendChat('Assistente ClickSaúde', reply, false);
      await persistMessage(reply, 'assistant');
    } catch (err) { console.error(err); toast('Chat indisponível no momento. Tente novamente mais tarde.', 'error'); }
  };
  window.handleChatSubmit = function (e) { e.preventDefault(); const input = $('chatInput'); const value = input?.value.trim(); if (!value) return; input.value=''; window.sendChatMessage(value); };

  // Botão flutuante apenas na página inicial; não altera a composição das seções do Stitch.
  function installFloatingChat() {
    if (!location.pathname.endsWith('index.html') && location.pathname !== '/' && !location.pathname.endsWith('/')) return;
    if ($('csFloatingChat')) return;
    const style = document.createElement('style'); style.textContent = '#csFloatingChat{position:fixed;right:22px;bottom:22px;z-index:40;border:0;border-radius:999px;background:#00A859;color:white;padding:14px 19px;font:700 14px Instrument Sans,sans-serif;box-shadow:0 8px 24px #0b2e4e30;cursor:pointer}#csFloatingChat:hover{filter:brightness(.95)}@media(max-width:640px){#csFloatingChat{right:14px;bottom:14px}}'; document.head.appendChild(style);
    const btn = document.createElement('button'); btn.id='csFloatingChat'; btn.type='button'; btn.textContent='Falar com a ClickSaúde'; btn.addEventListener('click',()=>location.href='chat.html'); document.body.appendChild(btn);
  }
  installFloatingChat();
  const waLink = $('clicksaudeWhatsApp'); if (waLink && phoneDigits(cfg.whatsappNumber).length >= 12) { waLink.href = 'https://wa.me/' + phoneDigits(cfg.whatsappNumber) + '?text=' + encodeURIComponent('Olá! Gostaria de informações sobre a ClickSaúde.'); waLink.classList.remove('hidden'); }

  // Área administrativa: autenticação real + consultas protegidas por RLS.
  let adminChannel = null; let selectedLeadId = null; let selectedConversationId = null;
  const statusOptions = ['novo','aguardando_atendimento','em_atendimento','respondido','encerrado'];
  function adminMessage(msg, error=false) { const el=(!$('adminWorkspace') || $('adminWorkspace').classList.contains('hidden')) ? $('adminLoginNotice') : $('adminWorkspaceNotice'); if(el){el.textContent=msg;el.classList.remove('hidden');el.style.color=error?'#a12d2d':'#0B2E4E';} }
  function showWorkspace(show) { $('adminLogin')?.classList.toggle('hidden',show); $('adminWorkspace')?.classList.toggle('hidden',!show); $('adminLogout')?.classList.toggle('hidden',!show); }
  async function requireAdmin() {
    if (!client) { showWorkspace(false); adminMessage('Configure URL e chave publishable no config.js para habilitar o painel.',true); return false; }
    const { data:{session} } = await client.auth.getSession();
    if (!session) { showWorkspace(false); return false; }
    const role = session.user?.app_metadata?.role;
    if (role !== 'admin') { await client.auth.signOut(); showWorkspace(false); adminMessage('Este usuário não possui permissão administrativa.',true); return false; }
    showWorkspace(true); return true;
  }
  async function loadAdminData() {
    const [leadsRes, convRes] = await Promise.all([
      client.from('leads').select('*').order('created_at',{ascending:false}).limit(100),
      client.from('conversations').select('*, messages(id,content,sender,created_at)').order('created_at',{ascending:false}).limit(100)
    ]);
    if (leadsRes.error) throw leadsRes.error; if (convRes.error) throw convRes.error;
    const leads=leadsRes.data||[], convs=convRes.data||[];
    $('statLeads') && ($('statLeads').textContent=leads.length);
    $('statNew') && ($('statNew').textContent=leads.filter(x=>x.status==='novo').length);
    $('statConversations') && ($('statConversations').textContent=convs.filter(x=>!['encerrado','respondido'].includes(x.status)).length);
    const renderLeadList=(list)=>{ if(!list) return; list.innerHTML='';
      const term=($('leadSearch')?.value||'').toLowerCase(); const filter=$('leadStatusFilter')?.value||'todos';
      const filtered=leads.filter(x=>(filter==='todos'||x.status===filter)&&(!term||[x.name,x.phone,x.request_type].some(v=>String(v||'').toLowerCase().includes(term))));
      filtered.forEach(lead=>{ const b=document.createElement('button'); b.type='button'; b.className='w-full px-gutter-lg py-gutter-md flex items-center justify-between gap-3 hover:bg-surface-container text-left border-b border-outline-variant'; b.innerHTML=`<span class="flex flex-col min-w-0"><strong class="font-title text-title-md text-on-surface">${escapeHTML(lead.name)}</strong><span class="font-body text-body-md text-on-surface-variant">${escapeHTML(lead.request_type)} · ${new Date(lead.created_at).toLocaleString('pt-BR')}</span></span><span class="text-xs rounded-full px-3 py-1 bg-primary-container text-on-primary-container">${escapeHTML(lead.status)}</span>`; b.addEventListener('click',()=>selectLead(lead)); list.appendChild(b); });
      if(!filtered.length) list.innerHTML='<p class="p-6 text-sm text-on-surface-variant">Nenhuma solicitação corresponde à busca.</p>';
    }; renderLeadList($('adminRecords')); renderLeadList($('adminLeadList')); 
    const cl=$('adminConversations'); if(cl){cl.innerHTML=''; convs.forEach(c=>{const b=document.createElement('button');b.type='button';b.className='w-full px-gutter-lg py-gutter-md text-left border-b border-outline-variant hover:bg-surface-container';const last=(c.messages||[]).sort((a,b)=>new Date(b.created_at)-new Date(a.created_at))[0];b.innerHTML=`<strong>${escapeHTML(c.visitor_name||'Visitante')}</strong><p class="text-sm text-on-surface-variant">${escapeHTML(last?.content||'Nova conversa')} · ${escapeHTML(c.status)}</p>`;b.addEventListener('click',()=>selectConversation(c));cl.appendChild(b);});if(!convs.length)cl.innerHTML='<p class="p-6 text-sm text-on-surface-variant">Nenhuma conversa iniciada.</p>';}
  }
  function selectLead(lead){selectedLeadId=lead.id;selectedConversationId=null;$('detailTitle')&&($('detailTitle').textContent=lead.name);$('detailType')&&($('detailType').textContent=lead.request_type);$('detailStatus')&&($('detailStatus').textContent=lead.status);$('detailPhone')&&($('detailPhone').textContent=lead.phone);$('detailEmail')&&($('detailEmail').textContent=lead.email||'Não informado');$('detailPreference')&&($('detailPreference').textContent=lead.contact_preference||'—');$('statusSelect')&&($('statusSelect').value=lead.status);$('teamReply')&&($('teamReply').value='');}
  function selectConversation(c){selectedConversationId=c.id; $('conversationTitle') && ($('conversationTitle').textContent=c.visitor_name||'Histórico da conversa');selectedLeadId=null;$('detailTitle')&&($('detailTitle').textContent=c.visitor_name||'Conversa do site');$('detailType')&&($('detailType').textContent='Atendimento pelo site');$('detailStatus')&&($('detailStatus').textContent=c.status);$('statusSelect')&&($('statusSelect').value=c.status);$('conversationStatus')&&($('conversationStatus').value=c.status);const hist=$('conversationHistory');if(hist){hist.innerHTML='';(c.messages||[]).sort((a,b)=>new Date(a.created_at)-new Date(b.created_at)).forEach(m=>{const p=document.createElement('p');p.className='p-2 rounded bg-surface-container mb-2';p.textContent=(m.sender==='team'?'Equipe: ':m.sender==='visitor'?'Visitante: ':'Assistente: ')+m.content;hist.appendChild(p);});}}
  window.csSelectAdminTab=function(tab){document.querySelectorAll('[data-admin-panel]').forEach(p=>p.classList.toggle('hidden',p.dataset.adminPanel!==tab));document.querySelectorAll('.admin-nav').forEach(b=>b.classList.toggle('bg-on-secondary/15',b.dataset.tab===tab));};
  window.showAdminTab=function(tab){window.csSelectAdminTab(tab==='requests'?'leads':tab==='conversations'?'conversations':'overview');};
  window.selectRecord=function(title,type,status){$('detailTitle').textContent=title;$('detailType').textContent=type;$('detailStatus').textContent=status;};
  window.csAdminLogin=async function(e){e.preventDefault();if(!client)return adminMessage('Supabase não configurado.',true);const email=$('adminEmail').value.trim(),password=$('adminPassword').value;const {error}=await client.auth.signInWithPassword({email,password});if(error)return adminMessage('Não foi possível entrar. Confira as credenciais.',true);if(await requireAdmin()){try{await loadAdminData();startRealtime();}catch(err){adminMessage('Falha ao carregar dados: '+err.message,true);}}};
  window.csAdminLogout=async function(){if(adminChannel)client.removeChannel(adminChannel);await client.auth.signOut();showWorkspace(false);};
  window.csUpdateStatus=async function(){const status=(selectedConversationId ? $('conversationStatus')?.value : $('statusSelect')?.value);if(!status)return;let q;if(selectedLeadId)q=client.from('leads').update({status}).eq('id',selectedLeadId);else if(selectedConversationId)q=client.from('conversations').update({status}).eq('id',selectedConversationId);else return toast('Selecione um registro primeiro.','error');const {error}=await q;if(error)return toast('Não foi possível atualizar o status.','error');toast('Status atualizado.');await loadAdminData();};
  window.csSendTeamReply=async function(){const content=($('teamReplyConversation')?.value || $('teamReply')?.value || '').trim();if(!content)return toast('Digite uma resposta.','error');try{if(selectedConversationId){const {error}=await client.from('messages').insert({conversation_id:selectedConversationId,sender:'team',content});if(error)throw error;}else if(selectedLeadId){const {error}=await client.from('lead_events').insert({lead_id:selectedLeadId,event_type:'resposta_equipe',content});if(error)throw error;}else return toast('Selecione uma conversa ou solicitação.','error');if($('teamReply')) $('teamReply').value='';if($('teamReplyConversation')) $('teamReplyConversation').value='';toast('Registro salvo.');await loadAdminData();}catch(e){console.error(e);toast('Falha ao registrar resposta.','error');}};
  function startRealtime(){if(adminChannel)client.removeChannel(adminChannel);adminChannel=client.channel('clicksaude-admin').on('postgres_changes',{event:'*',schema:'public',table:'leads'},()=>loadAdminData()).on('postgres_changes',{event:'*',schema:'public',table:'conversations'},()=>loadAdminData()).on('postgres_changes',{event:'INSERT',schema:'public',table:'messages'},()=>loadAdminData()).subscribe();}
  if(location.pathname.endsWith('admin.html')){
    $('adminLoginForm')?.addEventListener('submit',window.csAdminLogin);
    $('leadSearch')?.addEventListener('input',()=>loadAdminData()); $('leadStatusFilter')?.addEventListener('change',()=>loadAdminData());
    requireAdmin().then(async ok=>{if(ok){try{await loadAdminData();startRealtime();}catch(e){adminMessage('Erro ao carregar painel. Verifique as tabelas e permissões RLS.',true);}}});
    client?.auth.onAuthStateChange(async()=>{const ok=await requireAdmin();if(ok){try{await loadAdminData();startRealtime();}catch(e){console.error(e);}}});
  }
})();
