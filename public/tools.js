// Tools: the Tools screen in the main window lists the generators, and each one opens in its own window (/tools/textures, /tools/objects, /tools/materials). A tool window shows only its generator.
(function () {
  const openButton = document.getElementById('tools-open');
  const screen = document.getElementById('tools-screen');
  const closeButton = document.getElementById('tools-close');
  const links = document.getElementById('tools-links');
  if (!openButton || !screen || !closeButton) {
    return;
  }

  const TITLES = { textures: 'Textures', objects: 'Objects', materials: 'Materials' };
  const match = window.location.pathname.match(/^\/tools\/(textures|objects|materials)$/);
  const toolName = match ? match[1] : '';
  const sections = screen.querySelectorAll('[data-tool]');

  // Opens a generator in its own window, or brings its window forward when it is already open.
  async function openTool(name) {
    const url = '/tools/' + name;
    if (!(window.phpxe && window.phpxe.window)) {
      window.open(url, 'tool-' + name);
      return;
    }
    try {
      await window.phpxe.window.open(url, { label: 'tool-' + name, title: TITLES[name], width: 900, height: 720 });
    } catch (error) {
      await window.phpxe.window.focus('tool-' + name);
    }
  }
  window.xeOpenTool = openTool;

  function openTools() {
    screen.hidden = false;
  }

  function closeTools() {
    if (toolName) {
      if (window.phpxe && window.phpxe.window) {
        window.phpxe.window.close();
      } else {
        window.close();
      }
      return;
    }
    screen.hidden = true;
  }

  if (toolName) {
    // A tool window: only its generator, with the title of the tool.
    screen.hidden = false;
    sections.forEach((element) => {
      element.hidden = element.dataset.tool !== toolName;
    });
    if (links) {
      links.hidden = true;
    }
    const title = screen.querySelector('.app-name');
    if (title) {
      title.textContent = TITLES[toolName];
    }
    document.title = TITLES[toolName];
    closeButton.textContent = 'Close window';
  } else {
    // The main window: the list of links, each generator opens in its own window.
    sections.forEach((element) => {
      element.hidden = true;
    });
  }

  openButton.addEventListener('click', openTools);
  closeButton.addEventListener('click', closeTools);
  document.querySelectorAll('[data-open-tool]').forEach((link) => {
    link.addEventListener('click', (event) => {
      event.preventDefault();
      openTool(link.dataset.openTool);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !screen.hidden && !toolName) {
      closeTools();
    }
  });
})();
