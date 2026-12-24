/* ============================================================================
   Bhasha-Setu AI — Shared UI Helpers (ui.js)
   Toasts, modals, drawers, password toggle, validation helpers, clipboard
   ============================================================================ */

(function (global) {
  const ICONS = {
    info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>`,
    pending: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
    error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
    eye: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    eyeOff: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`,
  };

  function ensureToastContainer() {
    let container = document.querySelector(".toast-container");
    if (!container) {
      container = document.createElement("div");
      container.className = "toast-container";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }
    return container;
  }

  function toast({ title, body = "", type = "info", duration = 4500 }) {
    const container = ensureToastContainer();
    const el = document.createElement("div");
    el.className = `toast is-${type}`;

    const iconWrap = document.createElement("span");
    iconWrap.className = "toast-icon";
    iconWrap.innerHTML = ICONS[type] || ICONS.info;

    const content = document.createElement("div");
    const titleEl = document.createElement("div");
    titleEl.className = "toast-title";
    titleEl.textContent = title;
    content.appendChild(titleEl);

    if (body) {
      const bodyEl = document.createElement("div");
      bodyEl.className = "toast-body";
      bodyEl.textContent = body;
      content.appendChild(bodyEl);
    }

    el.appendChild(iconWrap);
    el.appendChild(content);
    container.appendChild(el);

    setTimeout(() => {
      el.classList.add("is-leaving");
      setTimeout(() => el.remove(), 220);
    }, duration);
  }

  function renderNotice(container, { type = "pending", title, message, code }) {
    if (!container) return;
    container.textContent = "";
    const box = document.createElement("div");
    box.className = `notice notice-${type}`;
    box.setAttribute("role", "status");

    const icon = document.createElement("span");
    icon.innerHTML = type === "error" ? ICONS.error : type === "info" ? ICONS.info : ICONS.pending;
    box.appendChild(icon);

    const text = document.createElement("div");
    if (title) {
      const strong = document.createElement("strong");
      strong.textContent = title;
      strong.style.display = "block";
      strong.style.marginBottom = "2px";
      text.appendChild(strong);
    }
    const span = document.createElement("span");
    span.textContent = message;
    text.appendChild(span);

    if (code) {
      text.appendChild(document.createTextNode(" "));
      const codeEl = document.createElement("code");
      codeEl.textContent = code;
      text.appendChild(codeEl);
    }

    box.appendChild(text);
    container.appendChild(box);
  }

  function setFieldError(fieldEl, message) {
    if (!fieldEl) return;
    const errorEl = fieldEl.querySelector(".field-error");
    if (message) {
      fieldEl.classList.add("has-error");
      if (errorEl) errorEl.textContent = message;
    } else {
      fieldEl.classList.remove("has-error");
      if (errorEl) errorEl.textContent = "";
    }
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value || "").trim());
  }

  function setButtonLoading(btn, loading) {
    if (!btn) return;
    btn.disabled = loading;
    btn.classList.toggle("is-loading", loading);
  }

  function initPasswordToggles() {
    document.querySelectorAll("[data-toggle-password]").forEach((btn) => {
      const targetId = btn.getAttribute("data-toggle-password");
      const input = document.getElementById(targetId);
      if (!input) return;
      btn.innerHTML = ICONS.eye;
      btn.addEventListener("click", () => {
        const isHidden = input.type === "password";
        input.type = isHidden ? "text" : "password";
        btn.innerHTML = isHidden ? ICONS.eyeOff : ICONS.eye;
        btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
        btn.setAttribute("aria-pressed", String(isHidden));
      });
    });
  }

  function initModals() {
    document.querySelectorAll("[data-modal-open]").forEach((trigger) => {
      trigger.addEventListener("click", (e) => {
        e.preventDefault();
        const id = trigger.getAttribute("data-modal-open");
        const modal = document.getElementById(id);
        if (modal) modal.classList.add("is-open");
      });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.classList.remove("is-open");
      });
      backdrop.querySelectorAll("[data-modal-close]").forEach((closeBtn) => {
        closeBtn.addEventListener("click", () => backdrop.classList.remove("is-open"));
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop.is-open").forEach((m) => m.classList.remove("is-open"));
      }
    });
  }

  function initMobileNav() {
    const toggle = document.querySelector("[data-nav-toggle]");
    const drawer = document.getElementById("mobileDrawer");
    if (!toggle || !drawer) return;

    const close = () => {
      drawer.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      document.body.style.overflow = "";
    };

    toggle.addEventListener("click", () => {
      const open = drawer.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
      document.body.style.overflow = open ? "hidden" : "";
    });

    drawer.addEventListener("click", (e) => {
      if (e.target === drawer) close();
    });
    drawer.querySelectorAll("[data-drawer-close], a").forEach((el) => el.addEventListener("click", close));
  }

  function initSidebar() {
    const sidebar = document.getElementById("appSidebar");
    const backdrop = document.getElementById("sidebarBackdrop");
    const toggle = document.querySelector("[data-sidebar-toggle]");
    if (!sidebar) return;

    const close = () => {
      sidebar.classList.remove("is-open");
      if (backdrop) backdrop.classList.remove("is-open");
    };

    if (toggle) {
      toggle.addEventListener("click", () => {
        const willOpen = !sidebar.classList.contains("is-open");
        sidebar.classList.toggle("is-open", willOpen);
        if (backdrop) backdrop.classList.toggle("is-open", willOpen);
      });
    }
    if (backdrop) backdrop.addEventListener("click", close);

    // Switch dashboard views smoothly
    const topbarTitle = document.getElementById("topbarTitle");
    sidebar.querySelectorAll("[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const viewName = btn.getAttribute("data-view");
        sidebar.querySelectorAll("[data-view]").forEach((b) => {
          b.classList.remove("is-active");
          b.removeAttribute("aria-current");
        });
        btn.classList.add("is-active");
        btn.setAttribute("aria-current", "page");
        document.querySelectorAll(".dash-view").forEach((v) => {
          v.classList.toggle("is-active", v.id === `view-${viewName}`);
        });
        if (topbarTitle && btn.dataset.title) {
          topbarTitle.textContent = btn.dataset.title;
        }
        close();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    // External buttons that jump to a specific dashboard tab
    document.querySelectorAll("[data-jump-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = btn.getAttribute("data-jump-view");
        const navBtn = sidebar.querySelector(`[data-view="${target}"]`);
        if (navBtn) navBtn.click();
      });
    });
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      area.remove();
      return ok;
    }
  }

  function populateLanguageSelect(selectEl, options = {}) {
    if (!selectEl || !global.BhashaSetuConfig) return;
    const { includeCodes, selected, includeAuto = false, compact = false } = options;
    const list = includeCodes
      ? global.BhashaSetuConfig.languages.filter((l) => includeCodes.includes(l.code))
      : global.BhashaSetuConfig.languages;

    selectEl.textContent = "";
    if (includeAuto) {
      const opt = document.createElement("option");
      opt.value = "auto";
      opt.textContent = compact ? "Auto-detect" : "Auto-detect (Code-mixed)";
      selectEl.appendChild(opt);
    }

    list.forEach((lang) => {
      const opt = document.createElement("option");
      opt.value = lang.code;
      opt.textContent = compact ? `${lang.name} (${lang.native})` : `${lang.name} — ${lang.native}`;
      if (selected && lang.code === selected) opt.selected = true;
      selectEl.appendChild(opt);
    });
  }

  global.BhashaSetuUI = {
    toast,
    renderNotice,
    setFieldError,
    isValidEmail,
    setButtonLoading,
    initPasswordToggles,
    initModals,
    initMobileNav,
    initSidebar,
    copyText,
    populateLanguageSelect,
  };
})(window);
