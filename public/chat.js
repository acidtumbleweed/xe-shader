(function () {
  // A shader block in a reply: three backticks, optionally glsl, then vertex or fragment (words after it are fine), the code, then three backticks.
  // A block whose closing fence is missing runs to the end of the reply.
  const SHADER_BLOCK = /```[ \t]*(?:glsl[ \t]+)?(vertex|fragment)\b[^\n]*\n([\s\S]*?)(?:```|$)/gi;
  const fragmentEditor = document.querySelector('#fragment-source .code-editor');
  const vertexEditor = document.querySelector('#vertex-source .code-editor');
  const recompileButton = document.getElementById('editor-recompile');
  const log = document.getElementById('chat-log');
  const form = document.getElementById('chat-form');
  if (!log || !form) {
    return;
  }
  const input = document.getElementById('chat-input');
  const send = document.getElementById('chat-send');
  const conversation = [];

  // Both shaders as they are now, labelled, in one message to the agent.
  function shadersText() {
    return '--- vertex shader ---\n' + (vertexEditor ? vertexEditor.value : '') +
      '\n--- fragment shader ---\n' + (fragmentEditor ? fragmentEditor.value : '');
  }

  // Channel 0 keeps the key it always had; the others have their own (the same keys textures.js uses).
  function channelKey(channel) {
    return channel === 0 ? 'xe-shader.texture' : 'xe-shader.texture.' + channel;
  }

  // Which saved texture is in each channel, by name and size, labelled, for the agent. Empty channels are listed too.
  async function channelsText() {
    let list = [];
    try {
      const response = await fetch('/textures');
      if (response.ok) {
        list = await response.json();
      }
    } catch (error) {
      list = [];
    }
    const lines = [];
    for (let channel = 0; channel < 4; channel++) {
      const id = localStorage.getItem(channelKey(channel));
      const record = list.find((item) => item.id === id);
      lines.push('iChannel' + channel + ': ' + (record ? record.name + ' (' + record.width + ' by ' + record.height + ' pixels)' : 'empty'));
    }
    return '--- texture channels ---\n' + lines.join('\n');
  }

  // The shader blocks in a reply, by stage.
  function findShaders(text) {
    const shaders = {};
    for (const m of text.matchAll(SHADER_BLOCK)) {
      shaders[m[1].toLowerCase()] = m[2];
    }
    return shaders;
  }

  // Sets an editor's text and tells its highlighting to refresh.
  function setText(editor, text) {
    editor.value = text;
    editor.dispatchEvent(new Event('input'));
  }

  // The shaders from a reply go straight into the editors on this page, then are recompiled with the Recompile button.
  function applyShaders(shaders) {
    if (shaders.vertex && vertexEditor) {
      setText(vertexEditor, shaders.vertex);
    }
    if (shaders.fragment && fragmentEditor) {
      setText(fragmentEditor, shaders.fragment);
    }
    if (recompileButton) {
      recompileButton.click();
    }
  }

  function add(role, text) {
    const p = document.createElement('p');
    p.className = 'chat-msg ' + role;
    p.textContent = text;
    log.appendChild(p);
    log.scrollTop = log.scrollHeight;
    return p;
  }

  const conversationStart = conversation;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (text === '') {
      return;
    }
    input.value = '';
    add('user', text);
    conversation.push({ role: 'user', content: text });
    send.disabled = true;
    const thinking = add('thinking', 'Thinking…');
    try {
      const channels = await channelsText();
      const response = await fetch('/chat/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: conversation, code: shadersText() + '\n' + channels }),
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || 'The request failed.');
      }
      thinking.remove();
      const reply = typeof data.text === 'string' ? data.text : '';
      const shaders = findShaders(reply);
      const wanted = Object.keys(shaders);
      if (wanted.length > 0) {
        applyShaders(shaders);
      }
      const prose = reply.replace(SHADER_BLOCK, '').trim();
      if (prose !== '') {
        add('assistant', prose);
      }
      if (wanted.length > 0) {
        add('note', 'Updated the ' + wanted.join(' and ') + ' shader in the editor.');
      } else if (reply.includes('```')) {
        add('error', 'The reply had a code block, but not one labelled vertex or fragment, so the editor is unchanged.');
      } else if (prose === '') {
        add('assistant', 'The reply was empty.');
      }
      conversation.push({ role: 'assistant', content: reply });
    } catch (error) {
      thinking.remove();
      add('error', error.message);
      conversation.pop();
    } finally {
      send.disabled = false;
      input.focus();
    }
  });
})();
