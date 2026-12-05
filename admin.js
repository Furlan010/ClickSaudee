// admin.js — Autenticação, CRM de leads, Central de conversas, Realtime e Auditoria
(() => {
  const cfg = window.CLICKSAUDE_CONFIG || {};
  const sb = cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase
    ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey)
    : null;

  const LEAD_STATUSES = [
    "Novo contato",
    "Aguardando atendimento",
    "Em atendimento",
    "Respondido",
    "Encerrado"
  ];

  const state = {
    user: null,
    profile: null,
    leads: [],
    conversations: [],
    selectedConversationId: null,
    messages: [],
    realtimeChannel: null
  };

  const authAlert = document.getElementById("admin-auth-alert");
  const loginPanel = document.getElementById("login-panel");
  const dashboardPanel = document.getElementById("dashboard-panel");
  const sessionBar = document.getElementById("admin-session-bar");
  const userLabel = document.getElementById("admin-user-label");
  const notifBanner = document.getElementById("admin-notification-banner");

  function setAlert(type, msg) {
    if (!authAlert) return;
    authAlert.innerHTML = msg
      ? `<div class="${type === "error" ? "error-msg" : "success-msg"}">${escapeHtml(msg)}</div>`
      : "";
  }

  function escapeHtml(str) {
    const d = document.createElement("div");
    d.textContent = String(str ?? "");
    return d.innerHTML;
  }

  function showNewLeadNotification(lead) {
    if (!notifBanner) return;
    const hora = lead?.created_at
      ? new Date(lead.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
      : new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    notifBanner.innerHTML = `
      <div class="success-msg">
        <strong>Novo contato recebido às ${escapeHtml(hora)}:</strong> ${escapeHtml(lead?.full_name || "Visitante")} (${escapeHtml(lead?.phone || "")}) — ${escapeHtml(lead?.need_option || "")}
      </div>
    `;
  }

  async function writeAuditLog(action, entityType, entityId, metadata = {}) {
    if (!sb || !state.user) return;
    await sb.from("audit_logs").insert({
      actor_id: state.user.id,
      action,
      entity_type: entityType,
      entity_id: entityId || null,
      metadata
    });
  }

  async function verifyStaffAccess(userId) {
    const { data, error } = await sb
      .from("profiles")
      .select("id, full_name, role, active")
      .eq("id", userId)
      .maybeSingle();

    if (error || !data || !data.active || !["admin", "attendant"].includes(data.role)) {
      return null;
    }
    return data;
  }

  async function loadAllData() {
    const [{ data: leadsData }, { data: convsData }] = await Promise.all([
      sb.from("leads").select("*").order("created_at", { ascending: false }),
      sb.from("conversations").select("*").order("last_message_at", { ascending: false })
    ]);
    state.leads = leadsData || [];
    state.conversations = convsData || [];
    renderOverview();
    renderLeadsTable();
    renderConversationsList();
    if (state.selectedConversationId) {
      await openConversation(state.selectedConversationId);
    }
  }

  function renderOverview() {
    const total = state.leads.length;
    const newCount = state.leads.filter((l) => l.status === "Novo contato").length;
    const activeCount = state.leads.filter((l) => l.status === "Em atendimento" || l.status === "Aguardando atendimento").length;
    const closedCount = state.leads.filter((l) => l.status === "Encerrado" || l.status === "Respondido").length;

    document.getElementById("kpi-total").textContent = String(total);
    document.getElementById("kpi-new").textContent = String(newCount);
    document.getElementById("kpi-active-closed").textContent = `${activeCount} / ${closedCount}`;

    const byChannel = state.leads.reduce((acc, l) => {
      const k = l.source_channel || "web_form";
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});

    document.getElementById("overview-channels").innerHTML = Object.keys(byChannel).length
      ? Object.entries(byChannel).map(([k, v]) => `<span class="badge-pill" style="margin-right: 0.4rem;">${escapeHtml(k)}: ${v}</span>`).join("")
      : "<span>Nenhum registro ainda.</span>";

    const recent = state.leads.slice(0, 5);
    document.getElementById("overview-recent").innerHTML = recent.length
      ? `<ul style="margin: 0; padding-left: 1.1rem;">${recent.map((l) => `<li><strong>${escapeHtml(l.full_name)}</strong> — ${escapeHtml(l.status)} (${new Date(l.created_at).toLocaleString("pt-BR")})</li>`).join("")}</ul>`
      : "<p style='color: var(--ink-muted); margin: 0;'>Sem contatos recentes.</p>";
  }

  function renderLeadsTable() {
    const wrap = document.getElementById("leads-table-wrap");
    if (!wrap) return;

    const query = (document.getElementById("lead-search")?.value || "").trim().toLowerCase();
    const period = document.getElementById("lead-period")?.value || "all";
    const now = Date.now();

    const filtered = state.leads.filter((l) => {
      const matchesText =
        !query ||
        String(l.full_name || "").toLowerCase().includes(query) ||
        String(l.phone || "").toLowerCase().includes(query);

      const createdMs = new Date(l.created_at).getTime();
      let matchesPeriod = true;
      if (period === "today") matchesPeriod = now - createdMs <= 24 * 60 * 60 * 1000;
      if (period === "7d") matchesPeriod = now - createdMs <= 7 * 24 * 60 * 60 * 1000;
      if (period === "30d") matchesPeriod = now - createdMs <= 30 * 24 * 60 * 60 * 1000;

      return matchesText && matchesPeriod;
    });

    if (!filtered.length) {
      wrap.innerHTML = "<p style='color: var(--ink-muted);'>Nenhum lead encontrado para os filtros aplicados.</p>";
      return;
    }

    wrap.innerHTML = `
      <table style="width: 100%; border-collapse: collapse; font-size: 0.9rem;">
        <thead>
          <tr style="text-align: left; border-bottom: 1px solid var(--border-soft);">
            <th style="padding: 0.6rem;">Nome</th>
            <th style="padding: 0.6rem;">Telefone</th>
            <th style="padding: 0.6rem;">Necessidade</th>
            <th style="padding: 0.6rem;">Preferência</th>
            <th style="padding: 0.6rem;">Origem</th>
            <th style="padding: 0.6rem;">Data</th>
            <th style="padding: 0.6rem;">Status</th>
          </tr>
        </thead>
        <tbody>
          ${filtered.map((l) => `
            <tr style="border-bottom: 1px solid var(--border-soft);">
              <td style="padding: 0.6rem;"><strong>${escapeHtml(l.full_name)}</strong></td>
              <td style="padding: 0.6rem;">${escapeHtml(l.phone)}</td>
              <td style="padding: 0.6rem;">${escapeHtml(l.need_option)}</td>
              <td style="padding: 0.6rem;">${escapeHtml(l.preferred_channel)}</td>
              <td style="padding: 0.6rem;">${escapeHtml(l.source_channel)}</td>
              <td style="padding: 0.6rem;">${new Date(l.created_at).toLocaleString("pt-BR")}</td>
              <td style="padding: 0.6rem;">
                <select class="field-select" style="min-height: 36px; padding: 0.25rem 0.5rem;" data-lead-status-id="${escapeHtml(l.id)}">
                  ${LEAD_STATUSES.map((st) => `<option value="${escapeHtml(st)}" ${l.status === st ? "selected" : ""}>${escapeHtml(st)}</option>`).join("")}
                </select>
              </td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;

    wrap.querySelectorAll("[data-lead-status-id]").forEach((sel) => {
      sel.addEventListener("change", async (e) => {
        const id = sel.getAttribute("data-lead-status-id");
        const newStatus = e.target.value;
        const { error } = await sb.from("leads").update({ status: newStatus }).eq("id", id);
        if (!error) {
          await writeAuditLog("update_lead_status", "lead", id, { status: newStatus });
          await loadAllData();
        }
      });
    });
  }

  function renderConversationsList() {
    const listEl = document.getElementById("conversations-list");
    if (!listEl) return;
    const q = (document.getElementById("conv-search")?.value || "").trim().toLowerCase();

    const filtered = state.conversations.filter((c) => {
      if (!q) return true;
      return (
        String(c.visitor_name || "").toLowerCase().includes(q) ||
        String(c.last_message || "").toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      listEl.innerHTML = "<p style='color: var(--ink-muted);'>Nenhuma conversa encontrada.</p>";
      return;
    }

    listEl.innerHTML = filtered.map((c) => `
      <button
        type="button"
        class="btn btn-option ${state.selectedConversationId === c.id ? "is-selected" : ""}"
        data-conv-id="${escapeHtml(c.id)}"
      >
        <div style="width: 100%;">
          <div style="display: flex; justify-content: space-between; gap: 0.5rem;">
            <strong>${escapeHtml(c.visitor_name || "Visitante anônimo")}</strong>
            <span style="font-size: 0.78rem; color: var(--brand-primary);">${escapeHtml(c.status)}</span>
          </div>
          <div style="font-size: 0.82rem; color: var(--ink-secondary); margin-top: 0.2rem;">
            Canal: ${escapeHtml(c.channel)} • Origem: ${escapeHtml(c.origin)} • ${new Date(c.last_message_at).toLocaleString("pt-BR")}
          </div>
          <div style="font-size: 0.84rem; color: var(--ink-muted); margin-top: 0.25rem;">
            ${escapeHtml(c.last_message || "")}
          </div>
        </div>
      </button>
    `).join("");

    listEl.querySelectorAll("[data-conv-id]").forEach((btn) => {
      btn.addEventListener("click", () => openConversation(btn.getAttribute("data-conv-id")));
    });
  }

  async function openConversation(convId) {
    state.selectedConversationId = convId;
    renderConversationsList();

    const conv = state.conversations.find((c) => c.id === convId);
    const detailEl = document.getElementById("conversation-detail");
    if (!conv || !detailEl) return;

    if (conv.is_new) {
      await sb.from("conversations").update({ is_new: false }).eq("id", convId);
      conv.is_new = false;
    }

    const { data: msgs } = await sb
      .from("messages")
      .select("*")
      .eq("conversation_id", convId)
      .order("created_at", { ascending: true });

    state.messages = msgs || [];

    detailEl.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 0.75rem; flex-wrap: wrap; margin-bottom: 0.75rem;">
        <div>
          <strong>${escapeHtml(conv.visitor_name || "Visitante")}</strong>
          <div style="font-size: 0.82rem; color: var(--ink-muted);">Canal: ${escapeHtml(conv.channel)} • Origem: ${escapeHtml(conv.origin)}</div>
        </div>
        <select id="conv-status-select" class="field-select" style="max-width: 210px; min-height: 38px;">
          ${LEAD_STATUSES.map((st) => `<option value="${escapeHtml(st)}" ${conv.status === st ? "selected" : ""}>${escapeHtml(st)}</option>`).join("")}
        </select>
      </div>
      <div style="max-height: 300px; overflow-y: auto; display: flex; flex-direction: column; gap: 0.5rem; padding: 0.75rem; background: var(--bg-page); border-radius: var(--radius-sm); margin-bottom: 0.75rem;">
        ${state.messages.length
          ? state.messages.map((m) => `
              <div class="msg-bubble ${m.sender_type === "visitor" ? "msg-visitor" : "msg-assistant"}">
                <div style="font-size: 0.72rem; opacity: 0.75; margin-bottom: 0.15rem;">${escapeHtml(m.sender_type)} • ${new Date(m.created_at).toLocaleTimeString("pt-BR")}</div>
                <div>${escapeHtml(m.body)}</div>
              </div>
            `).join("")
          : "<p style='color: var(--ink-muted); margin: 0;'>Sem mensagens registradas.</p>"
        }
      </div>
      <form id="staff-reply-form" style="display: flex; gap: 0.5rem;">
        <input id="staff-reply-input" type="text" class="field-input" placeholder="Registrar resposta da equipe no histórico..." required />
        <button type="submit" class="btn btn-primary">Registrar</button>
      </form>
    `;

    document.getElementById("conv-status-select")?.addEventListener("change", async (e) => {
      const nextStatus = e.target.value;
      await sb.from("conversations").update({ status: nextStatus }).eq("id", convId);
      await writeAuditLog("update_conversation_status", "conversation", convId, { status: nextStatus });
      conv.status = nextStatus;
      renderConversationsList();
    });

    document.getElementById("staff-reply-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const inputEl = document.getElementById("staff-reply-input");
      const txt = (inputEl?.value || "").trim();
      if (!txt) return;
      const { error } = await sb.from("messages").insert({
        conversation_id: convId,
        sender_type: "staff",
        sender_id: state.user.id,
        body: txt
      });
      if (!error) {
        await writeAuditLog("staff_message_registered", "conversation", convId);
        inputEl.value = "";
        await openConversation(convId);
      }
    });
  }

  function subscribeRealtime() {
    if (!sb || state.realtimeChannel) return;
    state.realtimeChannel = sb
      .channel("clicksaude-admin-live")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "leads" }, (payload) => {
        showNewLeadNotification(payload.new);
        loadAllData();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "conversations" }, () => {
        loadAllData();
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        if (payload.new?.conversation_id === state.selectedConversationId) {
          openConversation(state.selectedConversationId);
        }
      })
      .subscribe();
  }

  async function enterAuthorizedSession(user, profile) {
    state.user = user;
    state.profile = profile;
    setAlert("", "");
    loginPanel.style.display = "none";
    dashboardPanel.style.display = "block";
    sessionBar.style.display = "flex";
    userLabel.textContent = `${profile.full_name} (${profile.role})`;
    await writeAuditLog("admin_login", "profile", profile.id);
    await loadAllData();
    subscribeRealtime();
  }

  async function forceSignOutUnauthorized(msg) {
    if (sb) await sb.auth.signOut();
    state.user = null;
    state.profile = null;
    dashboardPanel.style.display = "none";
    sessionBar.style.display = "none";
    loginPanel.style.display = "block";
    setAlert("error", msg);
  }

  document.getElementById("login-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    setAlert("", "");
    if (!sb) {
      setAlert("error", "Configure SUPABASE_URL e SUPABASE_ANON_KEY em config.js antes de autenticar.");
      return;
    }
    const email = (document.getElementById("login-email")?.value || "").trim();
    const password = document.getElementById("login-password")?.value || "";
    const btn = document.getElementById("btn-login-submit");
    btn.disabled = true;
    btn.textContent = "Entrando...";

    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error || !data?.user) {
        setAlert("error", "Credenciais inválidas ou falha de autenticação.");
        return;
      }
      const profile = await verifyStaffAccess(data.user.id);
      if (!profile) {
        await forceSignOutUnauthorized("Acesso negado: sua conta não possui permissão ativa no painel administrativo.");
        return;
      }
      await enterAuthorizedSession(data.user, profile);
    } finally {
      btn.disabled = false;
      btn.textContent = "Entrar";
    }
  });

  document.getElementById("btn-logout")?.addEventListener("click", async () => {
    await writeAuditLog("admin_logout", "profile", state.profile?.id);
    if (state.realtimeChannel && sb) {
      await sb.removeChannel(state.realtimeChannel);
      state.realtimeChannel = null;
    }
    await forceSignOutUnauthorized("");
  });

  document.querySelectorAll("[data-admin-tab]").forEach((tabBtn) => {
    tabBtn.addEventListener("click", () => {
      const target = tabBtn.getAttribute("data-admin-tab");
      document.querySelectorAll("[data-admin-tab]").forEach((b) => {
        b.classList.toggle("btn-primary", b === tabBtn);
        b.classList.toggle("btn-secondary", b !== tabBtn);
      });
      document.querySelectorAll("[data-admin-view]").forEach((view) => {
        view.style.display = view.id === `tab-${target}` ? "block" : "none";
      });
    });
  });

  document.getElementById("lead-search")?.addEventListener("input", renderLeadsTable);
  document.getElementById("lead-period")?.addEventListener("change", renderLeadsTable);
  document.getElementById("conv-search")?.addEventListener("input", renderConversationsList);

  (async () => {
    if (!sb) {
      setAlert("error", "Supabase ainda não configurado em config.js. A autenticação e os dados reais exigem variáveis configuradas.");
      return;
    }
    const { data } = await sb.auth.getSession();
    if (data?.session?.user) {
      const profile = await verifyStaffAccess(data.session.user.id);
      if (profile) {
        await enterAuthorizedSession(data.session.user, profile);
      } else {
        await forceSignOutUnauthorized("Sessão sem permissão administrativa.");
      }
    }
  })();
})();
