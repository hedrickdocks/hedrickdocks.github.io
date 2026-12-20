import { isSafeUrl } from './text';

type Child = Node | string | number | null | undefined | false;
type Props = Record<string, unknown>;

const URL_ATTRS = new Set(['href', 'src', 'action', 'formaction']);

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    const lower = key.toLowerCase();
    if (key === 'class') el.className = String(value);
    else if (key === 'html') el.innerHTML = String(value);
    else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
    else if (lower.startsWith('on')) {
      if (typeof value === 'function') {
        el.addEventListener(lower.slice(2), value as EventListener);
      } else {
        throw new Error(`Unsafe inline event attribute: ${key}`);
      }
    } else if (URL_ATTRS.has(lower)) {
      const raw = String(value);
      el.setAttribute(key, isSafeUrl(raw) ? raw.trim() : '#');
    } else el.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

export function fromHTML<T extends Element = HTMLElement>(markup: string): T {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as T;
}

export function storageGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function storageSet(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
  }
}

export function storageRemove(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export const prefersReducedMotion = () =>
  typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isMobile = () => typeof matchMedia !== 'undefined' && matchMedia('(max-width: 768px)').matches;
