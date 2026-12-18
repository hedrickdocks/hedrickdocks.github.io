export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isSafeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed || /[\u0000-\u0020\u007f]/.test(trimmed)) return false;
  return /^(https?:\/\/|mailto:|#(?!\/)|\/(?!\/))/i.test(trimmed);
}

export function shellQuote(arg: string): string {
  if (/^[A-Za-z0-9_./~-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

export function cmdLink(command: string, label = command, cls = 't-cmd'): string {
  return `<span class="${cls}" role="button" tabindex="0" data-cmd="${escapeHtml(command)}">${escapeHtml(label)}</span>`;
}

export function urlLink(url: string, label = url): string {
  const safe = isSafeUrl(url) ? url.trim() : '#';
  return `<a class="t-url" href="${escapeHtml(safe)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
}

export function span(cls: string, text: string): string {
  return `<span class="${cls}">${escapeHtml(text)}</span>`;
}

export function formatUptime(ms: number): string {
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h) return `${h} hour${h > 1 ? 's' : ''}, ${m} min${m !== 1 ? 's' : ''}`;
  if (m) return `${m} min${m !== 1 ? 's' : ''}, ${sec} sec${sec !== 1 ? 's' : ''}`;
  return `${sec} sec${sec !== 1 ? 's' : ''}`;
}

export function commonPrefix(items: string[]): string {
  if (!items.length) return '';
  let prefix = items[0];
  for (const item of items.slice(1)) {
    while (!item.startsWith(prefix)) prefix = prefix.slice(0, -1);
  }
  return prefix;
}

export function renderMarkdown(md: string): string {
  const formatEmphasis = (escaped: string) =>
    escaped
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/(^|\W)_([^_]+)_(?=\W|$)/g, '$1<em>$2</em>');

  const inline = (text: string) => {
    const tokens: string[] = [];
    const stash = (html: string) => `\u0000${tokens.push(html) - 1}\u0000`;

    const clean = text.replace(/\u0000/g, '');
    const tokenized = clean.replace(
      /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g,
      (_match, code: string | undefined, label: string | undefined, rawUrl: string | undefined) => {
        if (code !== undefined) return stash(`<code>${escapeHtml(code)}</code>`);
        const safeLabel = formatEmphasis(escapeHtml(label ?? ''));
        const href = rawUrl && isSafeUrl(rawUrl) ? escapeHtml(rawUrl.trim()) : '#';
        return stash(`<a href="${href}" target="_blank" rel="noopener noreferrer">${safeLabel}</a>`);
      },
    );

    return formatEmphasis(escapeHtml(tokenized)).replace(/\u0000(\d+)\u0000/g, (_m, idx: string) => tokens[Number(idx)] ?? '');
  };

  const out: string[] = [];
  let list: string[] | null = null;
  const flushList = () => {
    if (list) out.push(`<ul>${list.map((li) => `<li>${li}</li>`).join('')}</ul>`);
    list = null;
  };

  for (const raw of md.split('\n')) {
    const lineText = raw.trimEnd();
    const heading = /^(#{1,3})\s+(.*)$/.exec(lineText);
    const item = /^\s*[-*]\s+(.*)$/.exec(lineText);
    if (heading) {
      flushList();
      out.push(`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`);
    } else if (item) {
      (list ??= []).push(inline(item[1]));
    } else if (lineText === '') {
      flushList();
    } else {
      flushList();
      out.push(`<p>${inline(lineText)}</p>`);
    }
  }
  flushList();
  return out.join('\n');
}
