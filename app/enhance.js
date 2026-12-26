function flashLabel(button, message) {
  if (!button.dataset.label) button.dataset.label = button.textContent;
  button.textContent = message;
  clearTimeout(button._feedbackTimer);
  button._feedbackTimer = setTimeout(() => {
    button.textContent = button.dataset.label;
  }, 1600);
}

function setupCopyButtons() {
  document.addEventListener('click', async (event) => {
    const button = event.target.closest?.('.copy-button[data-copy="code-block"]');
    if (!button) return;
    const code = button.closest('.code-block')?.querySelector('pre code')?.textContent ?? '';
    try {
      await navigator.clipboard.writeText(code);
      flashLabel(button, 'Copied');
    } catch {
      flashLabel(button, 'Copy unavailable');
    }
  });
}

function setupCopyPage() {
  document.addEventListener('click', async (event) => {
    const button = event.target.closest?.('[data-copy-page]');
    if (!button) return;
    event.preventDefault();
    const path = button.dataset.copyPage;
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error('Markdown could not be loaded');
      await navigator.clipboard.writeText(await response.text());
      flashLabel(button, 'Copied');
    } catch {
      window.open(path, '_blank', 'noopener');
    }
  });
}

function setupTryLab() {
  document.addEventListener('click', (event) => {
    const link = event.target.closest?.('[data-try-lab]');
    if (!link) return;
    const code = link.closest('.code-block')?.querySelector('pre code')?.textContent ?? '';
    if (!code) return;
    try {
      sessionStorage.setItem('modelhike:lab-source', code);
    } catch {
      // Storage can be unavailable in private or restricted contexts.
    }
  });
}

function setupTabs() {
  for (const root of document.querySelectorAll('[data-tabs]')) {
    const buttons = [...root.querySelectorAll(':scope > .tab-list [role="tab"]')];
    const panels = [...root.querySelectorAll(':scope > .tab-panel')];
    if (!buttons.length || !panels.length) continue;
    const activate = (index, focus = false) => {
      buttons.forEach((button, buttonIndex) => {
        const selected = buttonIndex === index;
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
        if (focus && selected) button.focus();
      });
      panels.forEach((panel, panelIndex) => { panel.hidden = panelIndex !== index; });
    };
    buttons.forEach((button, index) => {
      button.addEventListener('click', () => activate(index));
    });
    root.querySelector('.tab-list')?.addEventListener('keydown', (event) => {
      const current = buttons.findIndex((button) => button.getAttribute('aria-selected') === 'true');
      let next = current;
      if (event.key === 'ArrowRight') next = (current + 1) % buttons.length;
      else if (event.key === 'ArrowLeft') next = (current - 1 + buttons.length) % buttons.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = buttons.length - 1;
      else return;
      event.preventDefault();
      activate(next, true);
    });
    activate(0);
  }
}

function setupScrollSpy() {
  const links = [...document.querySelectorAll('.contents a[href^="#"], .mobile-contents a[href^="#"]')];
  if (!links.length) return;
  const targets = [...new Map(links.map((link) => {
    const id = decodeURIComponent(link.getAttribute('href').slice(1));
    return [id, document.getElementById(id)];
  }).filter(([, element]) => element))];
  if (!targets.length) return;
  let frame = 0;
  const update = () => {
    frame = 0;
    let activeId = targets[0][0];
    for (const [id, element] of targets) {
      if (element.getBoundingClientRect().top <= 140) activeId = id;
      else break;
    }
    for (const link of links) {
      const id = decodeURIComponent(link.getAttribute('href').slice(1));
      if (id === activeId) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
  };
  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(update);
  };
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  update();
}

function setupSearch() {
  const root = document.getElementById('search-island');
  const trigger = root?.querySelector('.search-trigger');
  if (!root || !trigger) return;
  let loading;
  const load = () => {
    loading ??= import('./search-island.jsx').then(({ mountSearch }) => mountSearch());
    return loading;
  };
  const controller = new AbortController();
  const openAfterLoad = () => {
    controller.abort();
    load()
      .then(() => setTimeout(() => trigger.click(), 0))
      .catch(() => {});
  };
  trigger.addEventListener('pointerenter', () => { void import('./search-island.jsx'); }, { once: true, signal: controller.signal });
  trigger.addEventListener('focus', () => { void import('./search-island.jsx'); }, { once: true, signal: controller.signal });
  trigger.addEventListener('click', (event) => {
    if (root.dataset.hydrated === 'true') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openAfterLoad();
  }, { capture: true, signal: controller.signal });
  document.addEventListener('keydown', (event) => {
    if (!((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) return;
    if (root.dataset.hydrated === 'true') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openAfterLoad();
  }, { capture: true, signal: controller.signal });
}

function setupModelLab() {
  const root = document.getElementById('model-lab-island');
  if (!root) return;
  import('./model-lab-island.jsx')
    .then(({ mountModelLab }) => mountModelLab())
    .catch((error) => console.error('Model lab could not load.', error));
}

export function enhance() {
  setupCopyButtons();
  setupCopyPage();
  setupTryLab();
  setupTabs();
  setupScrollSpy();
  setupSearch();
  setupModelLab();
}
