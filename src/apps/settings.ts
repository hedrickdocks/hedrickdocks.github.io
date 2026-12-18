import { icons } from '../desktop/icons';
import {
  ACCENT_COLORS,
  ICON_SIZE_ORDER,
  WALLPAPERS,
  settingsStore,
  type DesktopSettings,
  type IconSizePreset,
} from '../desktop/settings';
import type { AppDefinition } from '../desktop/windowManager';
import { h } from '../utils/dom';

type SettingsTab = 'appearance' | 'ubuntu-desktop';

const ICON_SIZE_LABELS: Record<IconSizePreset, string> = {
  tiny: 'Tiny',
  small: 'Small',
  standard: 'Standard',
  large: 'Large',
};

export const settingsApp: AppDefinition = {
  id: 'settings',
  name: 'Settings',
  icon: icons.settings,
  width: 820,
  height: 580,
  create(_ctx, arg) {
    let tab: SettingsTab = arg === 'ubuntu-desktop' ? 'ubuntu-desktop' : 'appearance';
    const nav = h('aside', { class: 'settings-nav', 'aria-label': 'Settings categories' });
    const content = h('div', { class: 'settings-content scroll' });
    const el = h('div', { class: 'app app-settings' }, nav, content);

    const renderNav = () => {
      const items: [SettingsTab, string][] = [
        ['appearance', 'Appearance'],
        ['ubuntu-desktop', 'Ubuntu Desktop'],
      ];
      nav.replaceChildren(
        ...items.map(([id, label]) =>
          h(
            'button',
            {
              class: `settings-tab ${tab === id ? 'active' : ''}`,
              type: 'button',
              onclick: () => {
                tab = id;
                render();
              },
            },
            label,
          ),
        ),
      );
    };

    const renderSwitch = (checked: boolean, label: string, sub: string, onToggle: () => void) =>
      h(
        'div',
        { class: 'settings-row' },
        h('div', {}, h('div', { class: 'settings-row-title' }, label), h('div', { class: 'muted small' }, sub)),
        h(
          'button',
          {
            class: `ubuntu-switch ${checked ? 'on' : ''}`,
            type: 'button',
            role: 'switch',
            'aria-checked': String(checked),
            'aria-label': label,
            onclick: onToggle,
          },
          h('span', { class: 'ubuntu-switch-knob' }),
        ),
      );

    const renderAppearance = (s: DesktopSettings) => {
      const styleCards = h(
        'div',
        { class: 'style-cards' },
        (['dark', 'light'] as const).map((mode) =>
          h(
            'button',
            {
              class: `style-card ${s.style === mode ? 'active' : ''}`,
              type: 'button',
              'aria-pressed': String(s.style === mode),
              onclick: () => settingsStore.update({ style: mode }),
            },
            h(
              'span',
              { class: `style-preview style-preview-${mode}` },
              h('span', { class: 'sp-bar' }),
              h('span', { class: 'sp-win' }),
            ),
            h('span', {}, mode === 'dark' ? 'Dark' : 'Light'),
          ),
        ),
      );

      const accentList = h(
        'div',
        { class: 'accent-swatches', role: 'group', 'aria-label': 'Accent color' },
        ACCENT_COLORS.map((c) =>
          h('button', {
            class: `accent-swatch ${s.accent === c.id ? 'active' : ''}`,
            type: 'button',
            title: c.label,
            'aria-label': c.label,
            'aria-pressed': String(s.accent === c.id),
            style: { backgroundColor: c.hex },
            onclick: () => settingsStore.update({ accent: c.id }),
          }),
        ),
      );

      const wpGrid = h(
        'div',
        { class: 'wallpaper-grid' },
        WALLPAPERS.map((wp) => {
          const active = s.wallpaper === wp.id;
          const thumb = h(
            'span',
            { class: 'wp-thumb', style: { backgroundImage: wp.previewGradient } },
            wp.kind === 'web' && wp.thumbUrl
              ? h('img', { src: wp.thumbUrl, alt: wp.name, loading: 'lazy' })
              : null,
            active ? h('span', { class: 'wp-check', html: icons.check }) : null,
          );
          return h(
            'button',
            {
              class: `wp-card ${active ? 'active' : ''}`,
              type: 'button',
              'aria-pressed': String(active),
              onclick: () => settingsStore.update({ wallpaper: wp.id }),
            },
            thumb,
            h('span', { class: 'wp-name' }, wp.name),
          );
        }),
      );

      content.replaceChildren(
        h('h1', {}, 'Appearance'),
        h('section', { class: 'settings-card' }, h('h2', {}, 'Style'), styleCards),
        h('section', { class: 'settings-card' }, h('h2', {}, 'Color'), accentList),
        h(
          'section',
          { class: 'settings-card' },
          h('div', { class: 'settings-card-head' }, h('h2', {}, 'Background'), h('span', { class: 'muted small' }, `${WALLPAPERS.length} wallpapers`)),
          wpGrid,
        ),
      );
    };

    const renderDesktopTab = (s: DesktopSettings) => {
      const sizeGroup = h(
        'div',
        { class: 'seg-control', role: 'group', 'aria-label': 'Desktop icon size' },
        ICON_SIZE_ORDER.map((preset) =>
          h(
            'button',
            {
              class: `seg-btn ${s.iconSize === preset ? 'active' : ''}`,
              type: 'button',
              'aria-pressed': String(s.iconSize === preset),
              onclick: () => settingsStore.update({ iconSize: preset }),
            },
            ICON_SIZE_LABELS[preset],
          ),
        ),
      );

      const cornerGroup = h(
        'div',
        { class: 'seg-control', role: 'group', 'aria-label': 'Position of new icons' },
        (
          [
            ['top-left', 'Top Left'],
            ['top-right', 'Top Right'],
          ] as const
        ).map(([val, label]) =>
          h(
            'button',
            {
              class: `seg-btn ${s.startCorner === val ? 'active' : ''}`,
              type: 'button',
              'aria-pressed': String(s.startCorner === val),
              onclick: () => settingsStore.update({ startCorner: val }),
            },
            label,
          ),
        ),
      );

      const dockPosGroup = h(
        'div',
        { class: 'seg-control', role: 'group', 'aria-label': 'Dock position on screen' },
        (
          [
            ['left', 'Left'],
            ['bottom', 'Bottom'],
          ] as const
        ).map(([val, label]) =>
          h(
            'button',
            {
              class: `seg-btn ${s.dockPosition === val ? 'active' : ''}`,
              type: 'button',
              'aria-pressed': String(s.dockPosition === val),
              onclick: () => settingsStore.update({ dockPosition: val }),
            },
            label,
          ),
        ),
      );

      const dockSizeSlider = h('input', {
        class: 'settings-range',
        type: 'range',
        min: '32',
        max: '64',
        step: '2',
        value: String(s.dockIconSize),
        'aria-label': 'Dock icon size',
      });
      const dockSizeValue = h('span', { class: 'muted small' }, `${s.dockIconSize} px`);
      dockSizeSlider.addEventListener('input', () => {
        const val = Number.parseInt(dockSizeSlider.value, 10);
        dockSizeValue.textContent = `${val} px`;
        settingsStore.update({ dockIconSize: val });
      });

      content.replaceChildren(
        h('h1', {}, 'Ubuntu Desktop'),
        h(
          'section',
          { class: 'settings-card' },
          h('h2', {}, 'Desktop Icons'),
          h(
            'div',
            { class: 'settings-row' },
            h(
              'div',
              {},
              h('div', { class: 'settings-row-title' }, 'Size'),
              h('div', { class: 'muted small' }, 'Scales icons and snap-to-grid cells (Ctrl + / -)'),
            ),
            sizeGroup,
          ),
          h(
            'div',
            { class: 'settings-row' },
            h('div', {}, h('div', { class: 'settings-row-title' }, 'Position of New Icons')),
            cornerGroup,
          ),
          renderSwitch(s.showHome, 'Show Personal Folder', 'Display guest home folder on the desktop', () =>
            settingsStore.update({ showHome: !s.showHome }),
          ),
        ),
        h(
          'section',
          { class: 'settings-card' },
          h('h2', {}, 'Dock'),
          renderSwitch(s.dockPanelMode, 'Panel mode', 'Extend the dock to the screen edges', () =>
            settingsStore.update({ dockPanelMode: !s.dockPanelMode }),
          ),
          h(
            'div',
            { class: 'settings-row' },
            h('div', {}, h('div', { class: 'settings-row-title' }, 'Icon Size'), dockSizeValue),
            dockSizeSlider,
          ),
          h(
            'div',
            { class: 'settings-row' },
            h('div', {}, h('div', { class: 'settings-row-title' }, 'Position on screen')),
            dockPosGroup,
          ),
        ),
      );
    };

    const render = () => {
      const s = settingsStore.get();
      renderNav();
      if (tab === 'appearance') renderAppearance(s);
      else renderDesktopTab(s);
    };

    render();
    const unsub = settingsStore.subscribe(() => render());

    return {
      el,
      reopen(nextArg) {
        if (nextArg === 'appearance' || nextArg === 'ubuntu-desktop') {
          tab = nextArg;
          render();
        }
      },
      onClose: unsub,
    };
  },
};
