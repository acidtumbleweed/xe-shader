// The AI tab: a conversation with xe-agent about the shaders in the editor. Shader blocks in a reply
// (```glsl vertex / ```glsl fragment) go straight into the editors and run.

import { post } from './api.js';
import { $, el } from './dom.js';

// Three backticks, optionally glsl, then vertex or fragment (words after it are fine), the code, three backticks.
// A block whose closing fence is missing runs to the end of the reply.
const SHADER_BLOCK = /```[ \t]*(?:glsl[ \t]+)?(vertex|fragment)\b[^\n]*\n([\s\S]*?)(?:```|$)/gi;

export function findShaders(text) {
  const shaders = {};
  for (const m of text.matchAll(SHADER_BLOCK)) shaders[m[1].toLowerCase()] = m[2];
  return shaders;
}

export function setupChat({ editors, channels }) {
  const log = $('#chat-log');
  const form = $('#chat-form');
  const input = $('#chat-input');
  const send = $('#chat-send');
  const conversation = [];

  function add(role, text) {
    const p = el('p', { class: 'chat-msg ' + role }, text);
    log.append(p);
    log.scrollTop = log.scrollHeight;
    return p;
  }

  function shadersText() {
    const { vertex, fragment } = editors.get();
    return '--- vertex shader ---\n' + vertex + '\n--- fragment shader ---\n' + fragment + '\n' + channels.describe();
  }

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      form.requestSubmit();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (text === '' || send.disabled) return;
    input.value = '';
    add('user', text);
    conversation.push({ role: 'user', content: text });
    send.disabled = true;
    const thinking = add('thinking', 'Thinking…');
    try {
      const data = await post('/chat/send', { messages: conversation, code: shadersText() }, 'The request failed.');
      thinking.remove();
      const reply = typeof data.text === 'string' ? data.text : '';
      const shaders = findShaders(reply);
      const changed = Object.keys(shaders);
      const prose = reply.replace(SHADER_BLOCK, '').trim();
      if (prose !== '') add('assistant', prose);
      if (changed.length > 0) {
        const ok = editors.set(shaders);
        add('note', 'Put the new ' + changed.join(' and ') + ' shader in the editor' + (ok ? '.' : ', but it has errors: see the editor.'));
      } else if (reply.includes('```')) {
        add('error', 'The reply had a code block, but not one labelled vertex or fragment, so the editor is unchanged.');
      } else if (prose === '') {
        add('note', 'The reply was empty.');
      }
      conversation.push({ role: 'assistant', content: reply });
    } catch (err) {
      thinking.remove();
      add('error', err.message);
      conversation.pop();
      input.value = input.value || text;
    } finally {
      send.disabled = false;
      input.focus();
    }
  });
}
