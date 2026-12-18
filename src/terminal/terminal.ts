import type { VFS } from '../fs/vfs';
import { Shell, MAX_INPUT_LENGTH, type ShellHost, type ShellIO } from '../shell/shell';
import { h, sleep } from '../utils/dom';
import { escapeHtml } from '../utils/text';

export interface TerminalOptions {
  fs: VFS;
  host: ShellHost;
  chips?: string[];
  className?: string;
}

export class TerminalView implements ShellIO {
  private static readonly MAX_LINES = 500;
  readonly el: HTMLElement;
  readonly shell: Shell;
  private readonly screen: HTMLElement;
  private readonly output: HTMLElement;
  private readonly inputRow: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly input: HTMLInputElement;
  private historyIndex = -1;
  private draft = '';
  private busy = false;
  private destroyed = false;

  constructor(opts: TerminalOptions) {
    this.output = h('div', { class: 'term-output', role: 'log', 'aria-live': 'polite' });
    this.promptEl = h('span', { class: 'term-prompt' });
    this.input = h('input', {
      class: 'term-input',
      type: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      enterkeyhint: 'go',
      maxlength: MAX_INPUT_LENGTH,
      'aria-label': 'Terminal input',
    });
    this.inputRow = h('div', { class: 'term-input-row' }, this.promptEl, this.input);
    this.screen = h('div', { class: 'term-screen' }, this.output, this.inputRow);

    const chips = opts.chips?.length
      ? h(
          'div',
          { class: 'term-chips', 'aria-label': 'Quick commands' },
          opts.chips.map((c) =>
            h('button', { class: 'term-chip', type: 'button', onclick: () => this.typeAndRun(c, 25) }, c),
          ),
        )
      : null;

    this.el = h('div', { class: `terminal ${opts.className ?? ''}` }, this.screen, chips);
    this.shell = new Shell(opts.fs, this, opts.host);
    this.inputRow.hidden = true;
    this.bindEvents();
  }

  print(text: string, cls = ''): HTMLElement {
    const line = h('div', { class: `t-line ${cls}` }, text);
    this.output.append(line);
    this.trimOutput();
    this.scroll();
    return line;
  }

  html(markup: string): void {
    this.output.append(h('div', { class: 't-line', html: markup }));
    this.trimOutput();
    this.scroll();
  }

  clear(): void {
    this.output.replaceChildren();
  }

  focus(): void {
    if (!this.inputRow.hidden) this.input.focus({ preventScroll: true });
  }

  ready(): void {
    this.updatePrompt();
    this.inputRow.hidden = false;
    this.scroll();
    this.focus();
  }

  destroy(): void {
    this.destroyed = true;
  }

  async run(command: string): Promise<void> {
    if (this.busy || this.destroyed) return;
    this.busy = true;
    this.echo(command);
    this.input.value = '';
    this.inputRow.hidden = true;
    this.historyIndex = -1;
    await this.shell.execute(command);
    this.busy = false;
    if (this.destroyed) return;
    this.updatePrompt();
    this.inputRow.hidden = false;
    this.scroll();
    this.focus();
  }

  async typeAndRun(command: string, delay = 45): Promise<void> {
    if (this.busy) return;
    this.inputRow.hidden = false;
    this.input.value = '';
    for (const ch of command) {
      if (this.destroyed) return;
      this.input.value += ch;
      await sleep(delay);
    }
    await this.run(command);
  }

  private promptHTML(): string {
    return (
      `<span class="p-user">${escapeHtml(this.shell.user)}@${escapeHtml(this.shell.hostname)}</span>` +
      `:<span class="p-path">${escapeHtml(this.shell.promptPath)}</span>$ `
    );
  }

  private updatePrompt(): void {
    this.promptEl.innerHTML = this.promptHTML();
  }

  private echo(command: string): void {
    this.output.append(
      h('div', { class: 't-line t-echo' }, h('span', { html: this.promptHTML() }), command),
    );
    this.trimOutput();
  }

  private trimOutput(): void {
    while (this.output.childElementCount > TerminalView.MAX_LINES) {
      this.output.firstElementChild?.remove();
    }
  }

  private scroll(): void {
    this.screen.scrollTop = this.screen.scrollHeight;
  }

  private bindEvents(): void {
    this.input.addEventListener('keydown', (e) => this.onKey(e));

    this.el.addEventListener('mouseup', () => {
      if (!window.getSelection()?.toString()) this.focus();
    });

    const activate = (e: Event) => {
      if (!(e.target instanceof Element)) return;
      const target = e.target.closest<HTMLElement>('[data-cmd]');
      if (!target) return;
      e.preventDefault();
      void this.run(target.dataset.cmd!);
    };
    this.output.addEventListener('click', activate);
    this.output.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') activate(e);
    });
  }

  private onKey(e: KeyboardEvent): void {
    const history = this.shell.history;
    if (e.key === 'Enter') {
      e.preventDefault();
      void this.run(this.input.value);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!history.length) return;
      if (this.historyIndex === -1) {
        this.draft = this.input.value;
        this.historyIndex = history.length - 1;
      } else this.historyIndex = Math.max(0, this.historyIndex - 1);
      this.setInput(history[this.historyIndex]);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (this.historyIndex === -1) return;
      this.historyIndex++;
      if (this.historyIndex >= history.length) {
        this.historyIndex = -1;
        this.setInput(this.draft);
      } else this.setInput(history[this.historyIndex]);
    } else if (e.key === 'Tab') {
      e.preventDefault();
      const { value, options } = this.shell.complete(this.input.value);
      if (options.length > 1) {
        this.echo(this.input.value);
        this.print(options.join('   '), 't-dim');
      }
      this.setInput(value);
    } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
      e.preventDefault();
      this.clear();
    } else if (e.ctrlKey && e.key.toLowerCase() === 'c' && !window.getSelection()?.toString()) {
      e.preventDefault();
      this.echo(this.input.value + '^C');
      this.setInput('');
    }
  }

  private setInput(value: string): void {
    this.input.value = value;
    const end = value.length;
    requestAnimationFrame(() => this.input.setSelectionRange(end, end));
  }
}
