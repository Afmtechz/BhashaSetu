export function brand() {
  return `<a class="brand" href="#/" aria-label="BhashaSetu home">
    <span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M5 22c4-7 8-11 11-11s7 4 11 11M5 22h22" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span>
    <span>BhashaSetu</span>
  </a>`;
}

export function header({ app = false, user = null } = {}) {
  if (app) {
    return `<header class="app-header"><div class="page-width header-inner">${brand()}
      <nav class="app-nav" id="app-navigation" aria-label="Main navigation">
        <a href="#/${user.role}">My classrooms</a><a href="#/live">Transcript workspace</a>
        <span class="user-chip"><span class="avatar">${escapeHtml((user.name || "U").slice(0, 1).toUpperCase())}</span>${escapeHtml(user.name)}</span>
        <button class="text-button" type="button" data-action="logout">Sign out</button>
      </nav><button class="menu-toggle" type="button" aria-label="Toggle navigation" aria-controls="app-navigation" aria-expanded="false" data-action="menu">Menu</button>
    </div></header>`;
  }
  return `<header class="site-header"><div class="page-width header-inner">${brand()}
    <nav class="site-nav" aria-label="Main navigation"><a href="#how-it-works">How it works</a><a href="#/login">Sign in</a><a class="button button-primary button-small" href="#/signup">Create account</a></nav>
  </div></header>`;
}

export function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character]);
}
