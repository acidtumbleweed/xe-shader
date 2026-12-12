// A code editor: a transparent textarea over a highlighted copy of its text, with line numbers and error marks.
// The markup is the code-editor component (components/code-editor.html).

import { errorLines, highlight } from './glsl.js';

export class CodeEditor {
  constructor(wrap, { onRun, onChange } = {}) {
    this.wrap = wrap;
    this.textarea = wrap.querySelector('.code-input');
    this.layer = wrap.querySelector('.code-layer');
    this.code = this.layer.querySelector('code');
    this.gutter = wrap.querySelector('.code-gutter');
    this.onRun = onRun || (() => {});
    this.onChange = onChange || (() => {});
    this.errors = [];
    this.pending = 0;

    this.textarea.addEventListener('input', () => {
      this.schedule();
      this.onChange(this.value);
    });
    this.textarea.addEventListener('scroll', () => this.syncScroll());
    this.textarea.addEventListener('keydown', (e) => this.key(e));
    this.render();
  }

  get value() {
    return this.textarea.value;
  }

  set value(text) {
    this.textarea.value = text;
    this.render();
  }

  // Marks the lines a compile log names (an empty log clears them).
  markErrors(log) {
    this.errors = errorLines(log);
    this.renderGutter();
  }

  key(e) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      this.onRun();
    } else if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
      // Tab indents (two spaces) instead of leaving the editor. Esc then Tab still moves focus on.
      if (this.escaped) return;
      e.preventDefault();
      document.execCommand('insertText', false, '  ') || this.insert('  ');
    }
    this.escaped = e.key === 'Escape';
  }

  insert(text) {
    const t = this.textarea;
    const { selectionStart: s, selectionEnd: end } = t;
    t.setRangeText(text, s, end, 'end');
    t.dispatchEvent(new Event('input'));
  }

  // Highlighting runs at most once a frame, however fast the typing.
  schedule() {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.render();
    });
  }

  render() {
    // The trailing newline keeps the layer as tall as the textarea when the last line is empty.
    this.code.innerHTML = highlight(this.textarea.value) + '\n';
    this.renderGutter();
    this.syncScroll();
  }

  renderGutter() {
    const lines = this.textarea.value.split('\n').length;
    if (lines !== this.lineCount || this.errors.join() !== this.markedErrors) {
      this.lineCount = lines;
      this.markedErrors = this.errors.join();
      const bad = new Set(this.errors);
      const out = [];
      for (let i = 1; i <= lines; i++) out.push(bad.has(i) ? '<span class="bad">' + i + '</span>' : String(i));
      this.gutter.innerHTML = out.join('\n') + '\n';
    }
  }

  syncScroll() {
    this.layer.scrollTop = this.textarea.scrollTop;
    this.layer.scrollLeft = this.textarea.scrollLeft;
    this.gutter.scrollTop = this.textarea.scrollTop;
  }
}
