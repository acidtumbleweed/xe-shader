// Small DOM helpers. Text always goes in through textContent, never as markup.

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

// el('button', { class: 'button', onclick: fn }, 'Load')
export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) {
      node.append(child instanceof Node ? child : String(child));
    }
  }
  return node;
}

// Tabs: buttons with [data-tab=name] inside `bar`, panels with [data-panel=name] inside `root`. Remembers the last one.
export function tabs(bar, root, storageKey, onChange) {
  const buttons = $$('[data-tab]', bar);
  function show(name) {
    if (!buttons.some((b) => b.dataset.tab === name)) name = buttons[0].dataset.tab;
    for (const b of buttons) {
      const on = b.dataset.tab === name;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
    }
    for (const panel of $$('[data-panel]', root)) {
      if (panel.closest('[data-panel]') === panel && buttons.some((b) => b.dataset.tab === panel.dataset.panel)) {
        panel.hidden = panel.dataset.panel !== name;
      }
    }
    store.set(storageKey, name);
    if (onChange) onChange(name);
  }
  for (const b of buttons) b.addEventListener('click', () => show(b.dataset.tab));
  show(store.get(storageKey, buttons[0].dataset.tab));
  return show;
}

// localStorage that never throws (private windows, blocked storage).
export const store = {
  get(key, fallback = null) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      return fallback;
    }
  },
  set(key, value) {
    try {
      if (value === null || value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, String(value));
    } catch (error) {
      // nothing to do: the choice just isn't remembered
    }
  },
};

export function status(node) {
  return (text, kind = '') => {
    node.textContent = text;
    node.dataset.kind = kind;
  };
}
