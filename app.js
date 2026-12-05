// app.js — Formulário híbrido, Chat em dois canais, WhatsApp e convites CRO
(() => {
  const cfg = window.CLICKSAUDE_CONFIG || {};
  const hasSupabase = Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey && window.supabase);
  const sb = hasSupabase ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey) : null;

  const NEED_OPTIONS = [
    "Quero informações sobre consultas.",
    "Quero iniciar uma consulta.",
    "Tenho dúvidas sobre os serviços.",
    "Preciso de ajuda com um atendimento existente.",
    "Outro assunto."
  ];

  const PREF_OPTIONS = ["WhatsApp", "Atendimento pelo site", "Tanto faz"];

  function formatPhoneBR(rawValue) {
    const digits = String(rawValue || "").replace(/\D/g, "").slice(0, 11);
    if (digits.length === 0) return "";
    if (digits.length <= 2) return `(${digits}`;
    if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
    if (digits.length <= 10) {
      return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
    }
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }

  function isValidPhoneBR(formattedOrDigits) {
    const digits = String(formattedOrDigits || "").replace(/\D/g, "");
    return digits.length === 10 || digits.length === 11;
  }

  function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = String(text ?? "");
    return div.innerHTML;
  }

  const state = {
    step: 1,
    isTraditional: false,
    submitting: false,
    formData: {
      full_name: "",
      phone: "",
      need_option: "",
      preferred_channel: "WhatsApp",
      lgpd_consent: true
    },
    conversationId: null,
    chatSending: false
  };

  const stepViewport = document.getElementById("step-viewport");
  const stepLabel = document.getElementById("intake-step-label");
  const progressFill = document.getElementById("intake-progress-fill");
  const btnPrev = document.getElementById("btn-prev-step");
  const btnNext = document.getElementById("btn-next-step");
  const btnSubmitStepped = document.getElementById("btn-submit-stepped");
  const steppedForm = document.getElementById("stepped-intake-form");
  const tradForm = document.getElementById("traditional-intake-form");
  const toggleModeBtn = document.getElementById("toggle-form-mode");
  const feedbackBox = document.getElementById("intake-feedback");

  function showFeedback(type, html) {
    if (!feedbackBox) return;
    const cls = type === "error" ? "error-msg" : "success-msg";
    feedbackBox.innerHTML = `<div class="${cls}">${html}</div>`;
  }

  function clearFeedback() {
    if (feedbackBox) feedbackBox.innerHTML = "";
  }

  function renderStep() {
    if (!stepViewport) return;
    clearFeedback();

    const totalSteps = 6;
    if (stepLabel) stepLabel.textContent = `Etapa ${state.step} de ${totalSteps}`;
    if (progressFill) progressFill.style.width = `${(state.step / totalSteps) * 100}%`;

    if (btnPrev) btnPrev.style.display = state.step > 1 ? "inline-flex" : "none";
    if (btnNext) btnNext.style.display = state.step < 6 ? "inline-flex" : "none";
    if (btnSubmitStepped) btnSubmitStepped.style.display = state.step === 6 ? "inline-flex" : "none";

    if (state.step === 1) {
      stepViewport.innerHTML = `
        <h3 style="margin: 0 0 0.5rem;">Boas-vindas</h3>
        <p style="color: var(--ink-secondary); margin: 0;">
          Vamos ajudar você a encontrar o atendimento adequado. É rápido e simples.
        </p>
      `;
    } else if (state.step === 2) {
      stepViewport.innerHTML = `
        <div class="field-group">
          <label for="step-name" class="field-label">Como podemos chamar você?</label>
          <input
            id="step-name"
            type="text"
            class="field-input"
            placeholder="Digite seu nome"
            value="${escapeHtml(state.formData.full_name)}"
            autocomplete="name"
          />
        </div>
      `;
      document.getElementById("step-name")?.focus();
    } else if (state.step === 3) {
      stepViewport.innerHTML = `
        <div class="field-group">
          <label for="step-phone" class="field-label">Qual é o seu WhatsApp para que nossa equipe possa retornar?</label>
          <input
            id="step-phone"
            type="tel"
            class="field-input"
            placeholder="(00) 00000-0000"
            value="${escapeHtml(state.formData.phone)}"
            inputmode="numeric"
            autocomplete="tel"
          />
        </div>
      `;
      const phoneEl = document.getElementById("step-phone");
      phoneEl?.addEventListener("input", (e) => {
        e.target.value = formatPhoneBR(e.target.value);
        state.formData.phone = e.target.value;
      });
      phoneEl?.focus();
    } else if (state.step === 4) {
      stepViewport.innerHTML = `
        <p class="field-label">Como podemos ajudar?</p>
        <div style="display: grid; gap: 0.55rem;">
          ${NEED_OPTIONS.map((opt) => {
            const selected = state.formData.need_option === opt;
            return `
              <button
                type="button"
                class="btn btn-option ${selected ? "is-selected" : ""}"
                data-need-choice="${escapeHtml(opt)}"
              >
                ${escapeHtml(opt)}
              </button>
            `;
          }).join("")}
        </div>
      `;
      stepViewport.querySelectorAll("[data-need-choice]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.formData.need_option = btn.getAttribute("data-need-choice") || "";
          renderStep();
        });
      });
    } else if (state.step === 5) {
      stepViewport.innerHTML = `
        <p class="field-label">Como prefere receber nosso retorno?</p>
        <div style="display: grid; gap: 0.55rem;">
          ${PREF_OPTIONS.map((pref) => {
            const selected = state.formData.preferred_channel === pref;
            return `
              <button
                type="button"
                class="btn btn-option ${selected ? "is-selected" : ""}"
                data-pref-choice="${escapeHtml(pref)}"
              >
                ${escapeHtml(pref)}
              </button>
            `;
          }).join("")}
        </div>
        <div style="margin-top: 1rem;">
          <label style="display: flex; align-items: flex-start; gap: 0.5rem; font-size: 0.88rem; color: var(--ink-secondary); cursor: pointer;">
            <input id="step-lgpd" type="checkbox" ${state.formData.lgpd_consent ? "checked" : ""} style="margin-top: 0.25rem;" />
            <span>
              Autorizo o uso dos meus dados de contato para retorno da equipe ClickSaúde conforme a LGPD. Não incluo dados médicos sensíveis neste formulário.
            </span>
          </label>
        </div>
      `;
      stepViewport.querySelectorAll("[data-pref-choice]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.formData.preferred_channel = btn.getAttribute("data-pref-choice") || "WhatsApp";
          renderStep();
        });
      });
      document.getElementById("step-lgpd")?.addEventListener("change", (e) => {
        state.formData.lgpd_consent = Boolean(e.target.checked);
      });
    } else if (state.step === 6) {
      stepViewport.innerHTML = `
        <h3 style="margin: 0 0 0.4rem;">Confirmação</h3>
        <p style="color: var(--ink-secondary); margin: 0 0 0.75rem;">
          Confira os dados antes de enviar sua solicitação:
        </p>
        <div class="summary-box">
          <div><strong>Nome:</strong> ${escapeHtml(state.formData.full_name)}</div>
          <div><strong>WhatsApp:</strong> ${escapeHtml(state.formData.phone)}</div>
          <div><strong>Necessidade:</strong> ${escapeHtml(state.formData.need_option)}</div>
          <div><strong>Preferência de retorno:</strong> ${escapeHtml(state.formData.preferred_channel)}</div>
        </div>
        <p style="font-size: 0.84rem; color: var(--ink-muted); margin: 0;">
          A emissão de documentos médicos ou receitas depende de avaliação individual por profissional habilitado.
        </p>
      `;
    }
  }

  function validateCurrentStep() {
    if (state.step === 2) {
      const nameInput = document.getElementById("step-name");
      const val = (nameInput ? nameInput.value : state.formData.full_name).trim();
      state.formData.full_name = val;
      if (val.length < 2) {
        showFeedback("error", "Por favor, informe como podemos chamar você (mínimo de 2 caracteres).");
        return false;
      }
    }
    if (state.step === 3) {
      const phoneInput = document.getElementById("step-phone");
      const formatted = formatPhoneBR(phoneInput ? phoneInput.value : state.formData.phone);
      state.formData.phone = formatted;
      if (!isValidPhoneBR(formatted)) {
        showFeedback("error", "Informe um telefone válido com DDD no formato (00) 00000-0000.");
        return false;
      }
    }
    if (state.step === 4) {
      if (!state.formData.need_option) {
        showFeedback("error", "Selecione uma opção para indicar como podemos ajudar.");
        return false;
      }
    }
    if (state.step === 5) {
      const lgpdEl = document.getElementById("step-lgpd");
      if (lgpdEl) state.formData.lgpd_consent = Boolean(lgpdEl.checked);
      if (!state.formData.preferred_channel) {
        showFeedback("error", "Escolha como prefere receber nosso retorno.");
        return false;
      }
      if (!state.formData.lgpd_consent) {
        showFeedback("error", "É necessário confirmar o consentimento de contato conforme a LGPD para prosseguir.");
        return false;
      }
    }
    return true;
  }

  async function persistLead(payload, modeLabel) {
    if (!sb) {
      return {
        ok: false,
        reason: "backend_not_configured",
        message: "O backend Supabase ainda não está configurado neste ambiente. Nenhum dado foi salvo no banco."
      };
    }

    const { data: leadRow, error: leadError } = await sb
      .from("leads")
      .insert({
        full_name: payload.full_name,
        phone: payload.phone,
        need_option: payload.need_option,
        preferred_channel: payload.preferred_channel,
        source_channel: modeLabel === "traditional" ? "traditional_form" : "web_form",
        origin_page: window.location.pathname || "/",
        form_mode: modeLabel,
        status: "Novo contato",
        lgpd_consent: true
      })
      .select("id, created_at")
      .single();

    if (leadError || !leadRow) {
      return { ok: false, reason: "db_error", message: leadError?.message || "Falha ao salvar solicitação." };
    }

    await sb.from("contact_preferences").insert({
      lead_id: leadRow.id,
      channel: payload.preferred_channel,
      whatsapp_opted_in: payload.preferred_channel === "WhatsApp" || payload.preferred_channel === "Tanto faz"
    });

    const { data: convRow } = await sb
      .from("conversations")
      .insert({
        lead_id: leadRow.id,
        visitor_name: payload.full_name,
        visitor_phone: payload.phone,
        channel: payload.preferred_channel === "WhatsApp" ? "whatsapp" : "site",
        origin: window.location.pathname || "/",
        status: "Novo contato",
        is_new: true,
        last_message: `Solicitação via formulário (${modeLabel}): ${payload.need_option}`
      })
      .select("id")
      .single();

    if (convRow?.id) {
      await sb.from("messages").insert({
        conversation_id: convRow.id,
        sender_type: "visitor",
        body: `Necessidade: ${payload.need_option} | Preferência de retorno: ${payload.preferred_channel}`
      });
    }

    return { ok: true, leadId: leadRow.id };
  }

  async function handleSubmitPayload(payload, modeLabel, buttonEl) {
    if (state.submitting) return;
    state.submitting = true;
    clearFeedback();

    const originalText = buttonEl ? buttonEl.textContent : "";
    if (buttonEl) {
      buttonEl.disabled = true;
      buttonEl.textContent = "Enviando...";
    }

    try {
      const res = await persistLead(payload, modeLabel);
      if (!res.ok) {
        showFeedback("error", escapeHtml(res.message));
        return;
      }

      showFeedback(
        "success",
        `<strong>Solicitação enviada com sucesso.</strong><br/>Recebemos seu contato (${escapeHtml(payload.full_name)}) e nossa equipe retornará pelo canal escolhido: <strong>${escapeHtml(payload.preferred_channel)}</strong>.`
      );

      state.step = 1;
      state.formData = {
        full_name: "",
        phone: "",
        need_option: "",
        preferred_channel: "WhatsApp",
        lgpd_consent: true
      };
      if (tradForm) tradForm.reset();
      if (!state.isTraditional) renderStep();
    } catch {
      showFeedback("error", "Ocorreu um erro inesperado ao enviar. Tente novamente em instantes.");
    } finally {
      state.submitting = false;
      if (buttonEl) {
        buttonEl.disabled = false;
        buttonEl.textContent = originalText || "Enviar solicitação";
      }
    }
  }

  btnNext?.addEventListener("click", () => {
    if (validateCurrentStep() && state.step < 6) {
      state.step += 1;
      renderStep();
    }
  });

  btnPrev?.addEventListener("click", () => {
    if (state.step > 1) {
      state.step -= 1;
      renderStep();
    }
  });

  steppedForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!validateCurrentStep()) return;
    await handleSubmitPayload({ ...state.formData }, "stepped", btnSubmitStepped);
  });

  const tradPhoneInput = document.getElementById("trad-phone");
  tradPhoneInput?.addEventListener("input", (e) => {
    e.target.value = formatPhoneBR(e.target.value);
  });

  tradForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    clearFeedback();
    const fullName = (document.getElementById("trad-name")?.value || "").trim();
    const phone = formatPhoneBR(tradPhoneInput?.value || "");
    const needOption = document.getElementById("trad-need")?.value || "";
    const prefChannel = document.getElementById("trad-pref")?.value || "WhatsApp";
    const lgpdChecked = Boolean(document.getElementById("trad-lgpd")?.checked);

    if (fullName.length < 2) {
      showFeedback("error", "Informe seu nome completo.");
      return;
    }
    if (!isValidPhoneBR(phone)) {
      showFeedback("error", "Informe um telefone válido com DDD.");
      return;
    }
    if (!needOption) {
      showFeedback("error", "Selecione como podemos ajudar.");
      return;
    }
    if (!lgpdChecked) {
      showFeedback("error", "Marque o consentimento de contato conforme a LGPD.");
      return;
    }

    await handleSubmitPayload(
      {
        full_name: fullName,
        phone,
        need_option: needOption,
        preferred_channel: prefChannel,
        lgpd_consent: true
      },
      "traditional",
      document.getElementById("btn-submit-traditional")
    );
  });

  toggleModeBtn?.addEventListener("click", () => {
    state.isTraditional = !state.isTraditional;
    clearFeedback();
    if (state.isTraditional) {
      steppedForm.style.display = "none";
      tradForm.style.display = "block";
      stepLabel.textContent = "Formulário tradicional";
      progressFill.style.width = "100%";
      toggleModeBtn.textContent = "Prefere responder em etapas? Usar conversa guiada.";
    } else {
      tradForm.style.display = "none";
      steppedForm.style.display = "block";
      toggleModeBtn.textContent = "Prefere preencher tudo de uma vez? Acessar formulário tradicional.";
      renderStep();
    }
  });

  document.querySelectorAll("[data-open-intake]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      if (state.isTraditional) toggleModeBtn?.click();
      if (state.step === 1) state.step = 2;
      renderStep();
      document.getElementById("atendimento-form")?.scrollIntoView({ behavior: "smooth" });
    });
  });

  document.querySelectorAll("[data-select-need]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const need = btn.getAttribute("data-select-need") || "";
      state.formData.need_option = need;
      if (!state.isTraditional) {
        state.step = 2;
        renderStep();
      } else {
        const sel = document.getElementById("trad-need");
        if (sel) sel.value = need;
      }
      document.getElementById("atendimento-form")?.scrollIntoView({ behavior: "smooth" });
    });
  });

  const chatFab = document.getElementById("chat-fab");
  const chatDrawer = document.getElementById("chat-drawer");
  const btnCloseChat = document.getElementById("btn-close-chat");
  const chatMessagesEl = document.getElementById("chat-messages");
  const chatForm = document.getElementById("chat-form");
  const chatInput = document.getElementById("chat-input");
  const btnStaySiteChat = document.getElementById("btn-stay-site-chat");
  const btnOpenWhatsapp = document.getElementById("btn-open-whatsapp");

  function appendChatBubble(senderType, text) {
    if (!chatMessagesEl) return;
    const div = document.createElement("div");
    div.className = `msg-bubble ${senderType === "visitor" ? "msg-visitor" : "msg-assistant"}`;
    div.textContent = text;
    chatMessagesEl.appendChild(div);
    chatMessagesEl.scrollTop = chatMessagesEl.scrollHeight;
  }

  function ensureGreeting() {
    if (!chatMessagesEl || chatMessagesEl.children.length > 0) return;
    appendChatBubble("assistant", "Olá! Seja bem-vindo à ClickSaúde. Como podemos ajudar você hoje?");
  }

  async function ensureConversationRecord(firstText) {
    if (state.conversationId || !sb) return state.conversationId;
    const { data, error } = await sb
      .from("conversations")
      .insert({
        channel: "site",
        origin: window.location.pathname || "/",
        status: "Novo contato",
        is_new: true,
        last_message: firstText.slice(0, 240)
      })
      .select("id")
      .single();
    if (!error && data?.id) {
      state.conversationId = data.id;
    }
    return state.conversationId;
  }

  function buildAdministrativeReply(userText) {
    const t = userText.toLowerCase();
    if (t.includes("funciona")) {
      return "O atendimento inicial organiza sua solicitação pelo site ou WhatsApp. Quando o assunto envolve avaliação clínica, consulta ou documentos médicos, o encaminhamento é feito para profissional habilitado, sem garantia prévia de emissão.";
    }
    if (t.includes("iniciar") || t.includes("consulta")) {
      return "Para iniciar, você pode preencher o formulário guiado na página ou informar seu nome e WhatsApp para que nossa equipe retorne. Dúvidas clínicas são tratadas com profissional habilitado.";
    }
    if (t.includes("dúvidas") || t.includes("duvidas")) {
      return "Posso ajudar com informações gerais sobre o fluxo de atendimento e canais da ClickSaúde. Caso tenha dúvida médica específica, ela deve ser avaliada por profissional habilitado.";
    }
    return "Sua mensagem foi registrada para nossa equipe administrativa. Se preferir, você também pode iniciar o formulário em etapas na página ou seguir para o WhatsApp oficial.";
  }

  async function sendChatMessage(text) {
    const clean = String(text || "").trim();
    if (!clean || state.chatSending) return;
    state.chatSending = true;

    appendChatBubble("visitor", clean);
    if (chatInput) chatInput.value = "";

    const convId = await ensureConversationRecord(clean);
    if (sb && convId) {
      await sb.from("messages").insert({
        conversation_id: convId,
        sender_type: "visitor",
        body: clean
      });
    }

    const reply = buildAdministrativeReply(clean);
    appendChatBubble("assistant", reply);

    if (sb && convId) {
      await sb.from("messages").insert({
        conversation_id: convId,
        sender_type: "assistant",
        body: reply
      });
    }

    state.chatSending = false;
  }

  function openChat() {
    if (!chatDrawer || !chatFab) return;
    chatDrawer.classList.add("is-open");
    chatFab.setAttribute("aria-expanded", "true");
    ensureGreeting();
    chatInput?.focus();
  }

  function closeChat() {
    if (!chatDrawer || !chatFab) return;
    chatDrawer.classList.remove("is-open");
    chatFab.setAttribute("aria-expanded", "false");
  }

  chatFab?.addEventListener("click", () => {
    const isOpen = chatDrawer?.classList.contains("is-open");
    if (isOpen) closeChat();
    else openChat();
  });

  btnCloseChat?.addEventListener("click", closeChat);
  btnStaySiteChat?.addEventListener("click", openChat);
  document.getElementById("btn-hero-team")?.addEventListener("click", openChat);

  btnOpenWhatsapp?.addEventListener("click", () => {
    const phoneDigits = String(cfg.whatsappNumber || "").replace(/\D/g, "");
    const contextMsg = encodeURIComponent(
      "Olá, equipe ClickSaúde! Vim pelo site e gostaria de informações sobre o atendimento."
    );
    if (!phoneDigits) {
      appendChatBubble(
        "assistant",
        "O número oficial do WhatsApp ainda não foi configurado em config.js. Você pode continuar o atendimento aqui pelo site ou pelo formulário."
      );
      return;
    }
    window.open(`https://wa.me/${phoneDigits}?text=${contextMsg}`, "_blank", "noopener,noreferrer");
  });

  document.querySelectorAll("[data-quick]").forEach((chip) => {
    chip.addEventListener("click", () => {
      openChat();
      sendChatMessage(chip.getAttribute("data-quick") || "");
    });
  });

  chatForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    await sendChatMessage(chatInput?.value || "");
  });

  const nudgeEl = document.getElementById("contextual-nudge");
  const nudgeTitle = document.getElementById("nudge-title");
  const btnCloseNudge = document.getElementById("btn-close-nudge");
  const btnNudgeAction = document.getElementById("btn-nudge-action");
  let nudgeDismissed = false;

  function showNudge(text) {
    if (nudgeDismissed || !nudgeEl || !nudgeTitle) return;
    nudgeTitle.textContent = text;
    nudgeEl.classList.add("is-visible");
  }

  btnCloseNudge?.addEventListener("click", () => {
    nudgeDismissed = true;
    nudgeEl?.classList.remove("is-visible");
  });

  btnNudgeAction?.addEventListener("click", () => {
    nudgeEl?.classList.remove("is-visible");
    openChat();
  });

  setTimeout(() => {
    showNudge("Ficou com alguma dúvida? Nossa equipe pode ajudar.");
  }, 14000);

  const servicesSec = document.querySelector("[data-services-section]");
  const footerSec = document.getElementById("rodape-anchor");

  if ("IntersectionObserver" in window) {
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting || nudgeDismissed) return;
          if (entry.target === servicesSec) {
            showNudge("Quer entender qual atendimento é adequado para você?");
          } else if (entry.target === footerSec) {
            showNudge("Estamos aqui para ajudar você a dar o próximo passo.");
          }
        });
      },
      { threshold: 0.35 }
    );
    if (servicesSec) obs.observe(servicesSec);
    if (footerSec) obs.observe(footerSec);
  }

  renderStep();
})();
