import { os, projects, socials } from '../content/profile';
import type { AppDefinition } from '../desktop/windowManager';
import { h } from '../utils/dom';
import { isSafeUrl } from '../utils/text';
import { winIcons } from './icons';
import { DEFAULT_WIFI_NETWORK, winPelSettings, type WinPelSettings } from './settings';

export type BrowserTarget =
  | {
      kind: 'newtab';
      title: string;
      displayUrl: string;
      externalUrl: string;
      isLocal: true;
    }
  | {
      kind: 'iframe';
      title: string;
      displayUrl: string;
      embedUrl: string;
      externalUrl: string;
      isLocal: boolean;
    }
  | {
      kind: 'external-only';
      title: string;
      displayUrl: string;
      externalUrl: string;
      host: string;
      isLocal: false;
    };

const FRAME_BLOCKED_HOSTS = [
  'github.com',
  'linkedin.com',
  'x.com',
  'twitter.com',
  'facebook.com',
  'instagram.com',
  'reddit.com',
];

function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return FRAME_BLOCKED_HOSTS.some((blocked) => host === blocked || host.endsWith(`.${blocked}`));
}

function extractYouTubeId(url: URL): string | null {
  const host = url.hostname.toLowerCase();
  if (host === 'youtu.be') {
    const id = url.pathname.slice(1).split('/')[0];
    return /^[a-zA-Z0-9_-]{6,}$/.test(id) ? id : null;
  }
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
    if (url.pathname === '/watch') {
      const id = url.searchParams.get('v') ?? '';
      return /^[a-zA-Z0-9_-]{6,}$/.test(id) ? id : null;
    }
    const shorts = /^\/shorts\/([a-zA-Z0-9_-]{6,})/.exec(url.pathname);
    if (shorts) return shorts[1];
  }
  return null;
}

function isGoogleHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'google.com' || host === 'www.google.com';
}

function looksLikeUrl(input: string): boolean {
  if (/^https?:\/\//i.test(input)) return true;
  if (/\s/.test(input)) return false;
  return /^(?:localhost|\d{1,3}(?:\.\d{1,3}){3}|[a-z0-9-]+(?:\.[a-z0-9-]+)+)(?::\d+)?(?:[/?#].*)?$/i.test(input);
}

function googleSearchTarget(query: string): BrowserTarget {
  const encoded = encodeURIComponent(query);
  return {
    kind: 'iframe',
    title: `${query} - Google Search`,
    displayUrl: `https://www.google.com/search?q=${encoded}`,
    embedUrl: `https://www.google.com/search?igu=1&q=${encoded}`,
    externalUrl: `https://www.google.com/search?q=${encoded}`,
    isLocal: false,
  };
}

export function resolveBrowserInput(raw: string): BrowserTarget {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'browser://newtab' || trimmed === 'about:blank') {
    return {
      kind: 'newtab',
      title: 'New Tab',
      displayUrl: '',
      externalUrl: 'https://www.google.com/',
      isLocal: true,
    };
  }

  if (trimmed === '/resume.pdf' || trimmed === 'browser://files/resume.pdf') {
    return {
      kind: 'iframe',
      title: 'resume.pdf',
      displayUrl: 'browser://files/resume.pdf',
      embedUrl: os.resumeUrl,
      externalUrl: os.resumeUrl,
      isLocal: true,
    };
  }

  if (looksLikeUrl(trimmed)) {
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    if (!isSafeUrl(candidate)) return googleSearchTarget(trimmed);
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return googleSearchTarget(trimmed);
      }

      if (isGoogleHost(parsed.hostname)) {
        const cleanUrl = new URL(parsed.toString());
        cleanUrl.searchParams.delete('igu');
        const embedUrl = new URL(parsed.toString());
        embedUrl.searchParams.set('igu', '1');
        const q = parsed.searchParams.get('q');
        return {
          kind: 'iframe',
          title: q ? `${q} - Google Search` : 'Google',
          displayUrl: cleanUrl.toString(),
          embedUrl: embedUrl.toString(),
          externalUrl: cleanUrl.toString(),
          isLocal: false,
        };
      }

      const ytId = extractYouTubeId(parsed);
      if (ytId) {
        return {
          kind: 'iframe',
          title: 'YouTube',
          displayUrl: parsed.toString(),
          embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}`,
          externalUrl: parsed.toString(),
          isLocal: false,
        };
      }

      if (isBlockedHost(parsed.hostname)) {
        const cleanHost = parsed.hostname.replace(/^www\./i, '');
        return {
          kind: 'external-only',
          title: cleanHost,
          displayUrl: parsed.toString(),
          externalUrl: parsed.toString(),
          host: cleanHost,
          isLocal: false,
        };
      }

      const cleanHost = parsed.hostname.replace(/^www\./i, '');
      return {
        kind: 'iframe',
        title: cleanHost || 'Web Page',
        displayUrl: parsed.toString(),
        embedUrl: parsed.toString(),
        externalUrl: parsed.toString(),
        isLocal: false,
      };
    } catch {
      return googleSearchTarget(trimmed);
    }
  }

  return googleSearchTarget(trimmed);
}

interface BookmarkEntry {
  label: string;
  url: string;
  short: string;
  color: string;
}

interface BrowserTab {
  id: string;
  entries: string[];
  index: number;
}

function isOnline(s: WinPelSettings): boolean {
  return s.wifi && !s.airplaneMode && Boolean(s.wifiNetwork);
}

function buildGoogleWordmark(): HTMLElement {
  const letters: [string, string][] = [
    ['G', '#4285f4'],
    ['o', '#ea4335'],
    ['o', '#fbbc05'],
    ['g', '#4285f4'],
    ['l', '#34a853'],
    ['e', '#ea4335'],
  ];
  return h(
    'div',
    { class: 'wb-google-logo', 'aria-label': 'Google' },
    ...letters.map(([ch, color]) => h('span', { style: { color } }, ch)),
  );
}

const githubUrl = socials.find((s) => s.label.toLowerCase() === 'github')?.url ?? 'https://github.com/hedrickdocks';

const BASE_BOOKMARKS: BookmarkEntry[] = [
  { label: 'Google', url: 'browser://newtab', short: 'G', color: '#4285f4' },
  { label: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Windows_11', short: 'W', color: '#475569' },
  { label: 'Portfolio', url: 'https://hedrickdocks.github.io/', short: 'P', color: '#0284c7' },
  { label: 'GitHub', url: githubUrl, short: 'GH', color: '#18181b' },
  { label: 'Resume PDF', url: '/resume.pdf', short: 'PDF', color: '#dc2626' },
];

const BOOKMARKS: BookmarkEntry[] = [
  ...BASE_BOOKMARKS,
  ...projects
    .filter((p) => Boolean(p.demo))
    .map((p) => ({
      label: p.name,
      url: p.demo!,
      short: p.name.slice(0, 1).toUpperCase(),
      color: '#7c3aed',
    })),
];

export const browserApp: AppDefinition = {
  id: 'browser',
  name: 'Browser',
  icon: winIcons.browser,
  width: 940,
  height: 640,
  create(ctx, initialArg) {
    let tabSeq = 0;
    const tabs: BrowserTab[] = [];
    let activeTabId = '';
    let lastRenderedKey = '';

    const tabStrip = h('div', { class: 'wb-tabs-list', role: 'tablist' });
    const addTabBtn = h('button', {
      class: 'wb-tab-add',
      type: 'button',
      title: 'New tab',
      'aria-label': 'New tab',
      html: winIcons.plus,
      onclick: () => openNewTab('browser://newtab'),
    });

    const backBtn = h('button', {
      class: 'wb-nav-btn',
      type: 'button',
      title: 'Back',
      'aria-label': 'Back',
      html: winIcons.back,
      onclick: () => goBack(),
    });
    const fwdBtn = h('button', {
      class: 'wb-nav-btn',
      type: 'button',
      title: 'Forward',
      'aria-label': 'Forward',
      html: winIcons.forward,
      onclick: () => goForward(),
    });
    const reloadBtn = h('button', {
      class: 'wb-nav-btn',
      type: 'button',
      title: 'Reload',
      'aria-label': 'Reload',
      html: winIcons.refresh,
      onclick: () => reloadCurrent(),
    });
    const homeBtn = h('button', {
      class: 'wb-nav-btn',
      type: 'button',
      title: 'Home',
      'aria-label': 'Home',
      html: winIcons.home,
      onclick: () => navigate('browser://newtab'),
    });

    const omniIcon = h('span', { class: 'wb-omni-ico', html: winIcons.search });
    const omniInput = h('input', {
      class: 'wb-omnibox-input',
      type: 'text',
      placeholder: 'Search Google or type a URL',
      'aria-label': 'Address and search bar',
      autocomplete: 'off',
      spellcheck: 'false',
    });

    omniInput.addEventListener('focus', () => {
      omniInput.select();
    });

    const omniForm = h(
      'form',
      { class: 'wb-omnibox' },
      omniIcon,
      omniInput,
    );
    omniForm.addEventListener('submit', (e) => {
      e.preventDefault();
      navigate(omniInput.value);
      omniInput.blur();
    });

    const openExternalLink = h(
      'a',
      {
        class: 'wb-open-ext',
        href: 'https://www.google.com/',
        target: '_blank',
        rel: 'noopener noreferrer',
        title: 'Open in real browser tab',
        'aria-label': 'Open in real browser tab',
      },
      h('span', { class: 'wb-open-ext-ico', html: winIcons.external }),
      h('span', { class: 'wb-open-ext-txt' }, 'Open'),
    );

    const bookmarksBar = h(
      'div',
      { class: 'wb-bookmarks', role: 'toolbar', 'aria-label': 'Bookmarks' },
      ...BOOKMARKS.map((b) =>
        h(
          'button',
          {
            class: 'wb-bookmark',
            type: 'button',
            title: b.url,
            onclick: () => navigate(b.url),
          },
          h('span', { class: 'wb-bm-dot', style: { backgroundColor: b.color } }, b.short),
          h('span', {}, b.label),
        ),
      ),
    );

    const viewport = h('div', { class: 'wb-viewport' });

    const el = h(
      'div',
      { class: 'app w11-browser' },
      h('div', { class: 'wb-tabs' }, tabStrip, addTabBtn),
      h(
        'div',
        { class: 'wb-toolbar' },
        backBtn,
        fwdBtn,
        reloadBtn,
        homeBtn,
        omniForm,
        openExternalLink,
      ),
      bookmarksBar,
      viewport,
    );

    function getActiveTab(): BrowserTab {
      return tabs.find((t) => t.id === activeTabId) ?? tabs[0];
    }

    function currentRaw(tab: BrowserTab): string {
      return tab.entries[tab.index] ?? 'browser://newtab';
    }

    function openNewTab(url = 'browser://newtab') {
      const id = `wb-tab-${++tabSeq}`;
      const tab: BrowserTab = { id, entries: [url.trim() || 'browser://newtab'], index: 0 };
      tabs.push(tab);
      activeTabId = id;
      render();
    }

    function closeTab(id: string) {
      const idx = tabs.findIndex((t) => t.id === id);
      if (idx === -1) return;
      tabs.splice(idx, 1);
      if (!tabs.length) {
        ctx.close();
        return;
      }
      if (activeTabId === id) {
        activeTabId = tabs[Math.min(idx, tabs.length - 1)].id;
      }
      render();
    }

    function navigate(raw: string) {
      const tab = getActiveTab();
      const next = raw.trim() || 'browser://newtab';
      if (currentRaw(tab) === next) {
        lastRenderedKey = '';
        render();
        return;
      }
      tab.entries.splice(tab.index + 1);
      tab.entries.push(next);
      tab.index = tab.entries.length - 1;
      render();
    }

    function goBack() {
      const tab = getActiveTab();
      if (tab.index <= 0) return;
      tab.index -= 1;
      render();
    }

    function goForward() {
      const tab = getActiveTab();
      if (tab.index >= tab.entries.length - 1) return;
      tab.index += 1;
      render();
    }

    function reloadCurrent() {
      lastRenderedKey = '';
      render();
    }

    function buildNewTabView(): HTMLElement {
      const searchInput = h('input', {
        class: 'wb-nt-input',
        type: 'search',
        placeholder: 'Search Google or type a URL',
        'aria-label': 'Search Google',
        autocomplete: 'off',
      });
      const form = h(
        'form',
        { class: 'wb-nt-form' },
        h(
          'div',
          { class: 'wb-search-pill' },
          h('span', { class: 'wb-nt-ico', html: winIcons.search }),
          searchInput,
        ),
        h(
          'div',
          { class: 'wb-nt-actions' },
          h('button', { class: 'wb-nt-btn', type: 'submit' }, 'Google Search'),
          h(
            'button',
            {
              class: 'wb-nt-btn',
              type: 'button',
              onclick: () => {
                const q = searchInput.value.trim();
                navigate(q ? `https://www.google.com/search?btnI=1&q=${encodeURIComponent(q)}` : 'https://en.wikipedia.org/wiki/Special:Random');
              },
            },
            "I'm Feeling Lucky",
          ),
        ),
      );
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        if (!searchInput.value.trim()) {
          searchInput.focus();
          return;
        }
        navigate(searchInput.value);
      });

      const shortcuts = BOOKMARKS.filter((b) => b.url !== 'browser://newtab').slice(0, 6);
      const wrap = h(
        'div',
        { class: 'wb-newtab scroll' },
        buildGoogleWordmark(),
        form,
        h(
          'div',
          { class: 'wb-shortcuts' },
          ...shortcuts.map((sc) =>
            h(
              'button',
              { class: 'wb-shortcut', type: 'button', onclick: () => navigate(sc.url) },
              h('span', { class: 'wb-shortcut-ico', style: { backgroundColor: sc.color } }, sc.short),
              h('span', { class: 'wb-shortcut-lbl' }, sc.label),
            ),
          ),
        ),
      );
      setTimeout(() => searchInput.focus(), 20);
      return wrap;
    }

    function buildOfflineView(): HTMLElement {
      const s = winPelSettings.get();
      const reason = s.airplaneMode
        ? 'Airplane mode is currently turned on.'
        : !s.wifi
          ? 'Wi-Fi is turned off in Quick Settings.'
          : 'No Wi-Fi network is currently connected.';
      return h(
        'div',
        { class: 'wb-offline' },
        h('div', { class: 'wb-offline-ico', html: winIcons.wifiOff }),
        h('h2', {}, 'No internet'),
        h('p', { class: 'wb-offline-reason' }, reason),
        h('ul', { class: 'wb-offline-tips' },
          h('li', {}, 'Turn off Airplane mode or reconnect Wi-Fi from Quick Settings.'),
          h('li', {}, 'Local files like Resume PDF remain available offline.'),
        ),
        h('code', { class: 'wb-offline-code' }, 'ERR_INTERNET_DISCONNECTED'),
        h(
          'div',
          { class: 'wb-offline-actions' },
          h(
            'button',
            {
              class: 'w11-btn primary',
              type: 'button',
              onclick: () => {
                winPelSettings.update({
                  airplaneMode: false,
                  wifi: true,
                  wifiNetwork: winPelSettings.get().wifiNetwork || DEFAULT_WIFI_NETWORK,
                });
              },
            },
            'Turn on Wi-Fi',
          ),
          h(
            'button',
            {
              class: 'w11-btn',
              type: 'button',
              onclick: () => reloadCurrent(),
            },
            'Reload',
          ),
        ),
      );
    }

    function buildExternalCard(target: Extract<BrowserTarget, { kind: 'external-only' }>): HTMLElement {
      return h(
        'div',
        { class: 'wb-ext-card' },
        h('div', { class: 'wb-ext-ico', html: winIcons.globe }),
        h('h2', {}, `${target.host} opens in a new tab`),
        h(
          'p',
          { class: 'w11-muted' },
          `${target.host} blocks embedding inside frames for security. Click below to open it directly.`,
        ),
        h('div', { class: 'wb-ext-url' }, target.externalUrl),
        h(
          'div',
          { class: 'wb-ext-actions' },
          h(
            'a',
            {
              class: 'w11-btn primary',
              href: target.externalUrl,
              target: '_blank',
              rel: 'noopener noreferrer',
            },
            h('span', { class: 'w11-btn-ico', html: winIcons.external }),
            `Open ${target.host}`,
          ),
          h(
            'button',
            {
              class: 'w11-btn',
              type: 'button',
              onclick: () => navigate(target.host),
            },
            'Search on Google',
          ),
        ),
      );
    }

    function renderTabs() {
      tabStrip.replaceChildren(
        ...tabs.map((tab) => {
          const target = resolveBrowserInput(currentRaw(tab));
          const isActive = tab.id === activeTabId;
          const btn = h(
            'div',
            {
              class: `wb-tab ${isActive ? 'active' : ''}`.trim(),
              role: 'tab',
              'aria-selected': String(isActive),
              title: target.title,
              onclick: () => {
                if (activeTabId === tab.id) return;
                activeTabId = tab.id;
                render();
              },
            },
            h('span', { class: 'wb-tab-ico', html: target.kind === 'newtab' ? winIcons.browser : winIcons.globe }),
            h('span', { class: 'wb-tab-title' }, target.title),
            h('button', {
              class: 'wb-tab-close',
              type: 'button',
              'aria-label': `Close ${target.title}`,
              html: winIcons.close,
              onclick: (e: Event) => {
                e.stopPropagation();
                closeTab(tab.id);
              },
            }),
          );
          return btn;
        }),
      );
    }

    function render() {
      const tab = getActiveTab();
      const raw = currentRaw(tab);
      const target = resolveBrowserInput(raw);
      const online = isOnline(winPelSettings.get());
      const renderKey = `${tab.id}|${tab.index}|${raw}|${online}`;

      renderTabs();
      backBtn.toggleAttribute('disabled', tab.index <= 0);
      fwdBtn.toggleAttribute('disabled', tab.index >= tab.entries.length - 1);
      omniInput.value = target.displayUrl;
      omniIcon.innerHTML = target.kind === 'newtab' ? winIcons.search : target.isLocal ? winIcons.lock : winIcons.globe;
      openExternalLink.setAttribute('href', target.externalUrl);
      ctx.setTitle(`${target.title} — Browser`);

      if (renderKey === lastRenderedKey) return;
      lastRenderedKey = renderKey;

      if (!target.isLocal && !online) {
        viewport.replaceChildren(buildOfflineView());
        return;
      }

      if (target.kind === 'newtab') {
        viewport.replaceChildren(buildNewTabView());
        return;
      }

      if (target.kind === 'external-only') {
        viewport.replaceChildren(buildExternalCard(target));
        return;
      }

      const frame = h('iframe', {
        class: 'wb-frame',
        src: target.embedUrl,
        title: target.title,
        referrerpolicy: 'no-referrer-when-downgrade',
        sandbox: 'allow-forms allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox',
      });
      viewport.replaceChildren(frame);
    }

    openNewTab(initialArg || 'browser://newtab');

    const unsub = winPelSettings.subscribe(() => {
      render();
    });

    return {
      el,
      title: 'New Tab — Browser',
      reopen(nextArg?: string) {
        if (nextArg) openNewTab(nextArg);
      },
      onClose() {
        unsub();
      },
    };
  },
};
