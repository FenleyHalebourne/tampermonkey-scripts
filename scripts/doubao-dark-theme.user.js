// ==UserScript==
// @name         豆包深色主题切换
// @namespace    http://tampermonkey.net/
// @version      1.4.2
// @description  为豆包聊天页面提供浅色、深色、跟随系统切换，以及基于背景色、文字色和强调色的独立预设与自定义主题。
// @author       Assistant
// @match        https://www.doubao.com/chat
// @match        https://www.doubao.com/chat/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    /* ===== 常量 ===== */
    const STORAGE_KEY = 'doubao-theme-mode';
    const PALETTE_STORAGE_KEY = 'doubao-custom-palette';
    const LEGACY_PALETTE_STORAGE_KEY = 'doubao-dark-palette';
    const THEME_STYLE_ID = 'doubao-force-white-text';
    const SWITCHER_STYLE_ID = 'dbx-switcher-style';
    const PALETTE_FIELDS = [
        { key: 'background', label: '背景色' },
        { key: 'text', label: '文字颜色' },
        { key: 'accent', label: '强调色' }
    ];
    const DEFAULT_CUSTOM_COLORS = { background: '#191b20', text: '#f1f2f5', accent: '#8ba9f4' };
    const PALETTE_PRESETS = {
        paper: { label: '暖纸', baseMode: 'light', colors: { background: '#faf6ee', text: '#302a23', accent: '#9d502b' } },
        sage: { label: '鼠尾草', baseMode: 'light', colors: { background: '#e9eee4', text: '#26362c', accent: '#3f6249' } },
        charcoal: { label: '炭灰', baseMode: 'dark', colors: { background: '#242629', text: '#eeeeef', accent: '#aebdcb' } }
    };
    const CODE_BACKGROUND = 'var(--dbx-code-bg, #2a2a2a)';
    const MARKDOWN_TEXT = 'var(--dbx-palette-text, rgb(255, 255, 255))';
    const MARKDOWN_SYNTAX_TEXT = 'var(--dbx-palette-text, rgb(255 255 255 / 85%))';
    const MARKDOWN_SELECTOR = '[style*="--md-box-color-fg"]';
    const MARKDOWN_COLORS = {
        '--md-box-color-fg': MARKDOWN_TEXT,
        '--md-box-color-syntax-text': MARKDOWN_SYNTAX_TEXT
    };
    const CODE_BLOCK_SELECTOR = '[class*="code-block-element"]';
    const CODE_SELECTOR = `:is(${CODE_BLOCK_SELECTOR}, ${CODE_BLOCK_SELECTOR} [class*="container-"])`;
    const DIAGRAM_SELECTOR = 'svg:where(.mermaid, .mermaid svg, [id^="mermaid"], [aria-roledescription$="-diagram"], :has(.messageLine0, .flowchart-link, .classGroup, .relationshipLine, .stateGroup, .entityBox, .pieTitleText, .commit))';
    const MARKER_SELECTOR = `${DIAGRAM_SELECTOR} :is(.marker, .extension, .marker path)`;
    const DARK_INLINE_TARGET = `:is(${CODE_SELECTOR}, ${MARKER_SELECTOR})[style]`;
    const DARK_INLINE_ATTR = 'data-dbx-dark-inline';
    const DARK_INLINE_SELECTOR = `[${DARK_INLINE_ATTR}]`;
    const DARK_MARKER_COLORS = { fill: 'rgb(255 255 255 / 80%)', stroke: 'rgb(255 255 255 / 80%)' };
    const DARK_CODE_COLORS = {
        '--chat-md-codeblock-bg-color': CODE_BACKGROUND,
        '--chat-md-codeblock-header-bg-color': 'var(--dbx-code-bg, #1f1f1f)',
        '--code-header-icon-color': 'var(--dbx-palette-code-text, rgba(255, 255, 255, 0.5))',
        '--code-header-text-color': 'var(--dbx-palette-code-text, rgba(255, 255, 255, 0.85))',
        '--code-text_v3': 'var(--dbx-palette-code-text, #ffffffd9)',
        '--code-doc_v3': 'var(--dbx-palette-code-text, #ffffff73)',
        '--code-variable_v3': 'var(--dbx-palette-code-text, #ffffffd9)'
    };
    const originalMarkdownStyles = new WeakMap();
    const originalDarkStyles = new WeakMap();

    /* ===== 模式状态 ===== */
    let currentMode = 'dark'; // dark / light / system
    let systemListener = null;
    let palette = readPalette();

    /* ===== 存储 ===== */
    function getStoredMode() {
        try {
            return localStorage.getItem(STORAGE_KEY) || 'dark';
        } catch {
            return 'dark';
        }
    }

    function storeMode(mode) {
        try {
            localStorage.setItem(STORAGE_KEY, mode);
        } catch {
        }
    }

    function isValidColor(color) {
        return typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);
    }

    function luminance(color) {
        const [r, g, b] = color.slice(1).match(/../g).map(hex => {
            const channel = parseInt(hex, 16) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }

    function contrast(first, second) {
        const a = luminance(first);
        const b = luminance(second);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }

    function mixColors(base, tint, amount) {
        const channels = base.slice(1).match(/../g).map((hex, index) => {
            const from = parseInt(hex, 16);
            const to = parseInt(tint.slice(1 + index * 2, 3 + index * 2), 16);
            return Math.round(from + (to - from) * amount).toString(16).padStart(2, '0');
        });
        return '#' + channels.join('');
    }

    function derivePalette({ background, text, accent }) {
        const tintSurface = (tint, amount) => {
            const surface = mixColors(background, tint, amount);
            return contrast(surface, text) >= 4.5 ? surface : background;
        };
        const sidebar = tintSurface(text, 0.045);
        const sidebarSelection = tintSurface(accent, 0.24);
        const composer = tintSurface(text, 0.085);
        const bubble = tintSurface(accent, 0.17);
        const code = tintSurface(text, 0.06);
        const muted = mixColors(text, background, 0.22);
        return {
            '--dbx-palette-page': background,
            '--dbx-palette-sidebar': sidebar,
            '--dbx-palette-sidebar-selection': sidebarSelection,
            '--dbx-palette-composer': composer,
            '--dbx-palette-bubble': bubble,
            '--dbx-palette-text': text,
            '--dbx-palette-muted': [background, sidebar, sidebarSelection, composer, bubble].every(surface => contrast(surface, muted) >= 4.5) ? muted : text,
            '--dbx-palette-accent': contrast(accent, composer) >= 4.5 ? accent : text,
            '--dbx-scrollbar': mixColors(background, accent, 0.55),
            '--dbx-code-bg': code,
            '--dbx-palette-code-text': contrast(code, text) >= 4.5 ? text : luminance(code) > 0.179 ? '#000' : '#fff'
        };
    }

    function readPalette() {
        let stored;
        try {
            const current = localStorage.getItem(PALETTE_STORAGE_KEY);
            stored = current
                ? JSON.parse(current)
                : { colors: JSON.parse(localStorage.getItem(LEGACY_PALETTE_STORAGE_KEY)) };
        } catch {
        }
        const colors = { ...DEFAULT_CUSTOM_COLORS };
        const imported = { ...stored?.colors, background: stored?.colors?.background ?? stored?.colors?.page };
        for (const { key } of PALETTE_FIELDS) {
            if (isValidColor(imported[key])) colors[key] = imported[key];
        }
        const savedTheme = stored?.theme === 'forest' ? 'sage' : stored?.theme;
        const theme = savedTheme === 'custom' || Object.hasOwn(PALETTE_PRESETS, savedTheme)
            ? savedTheme
            : stored?.enabled === true ? 'custom' : 'native';
        const savedBaseMode = stored?.baseMode;
        const baseMode = savedBaseMode === 'light' || savedBaseMode === 'dark'
            ? savedBaseMode
            : luminance(colors.background) > 0.179 ? 'light' : 'dark';
        return { theme, baseMode, colors };
    }

    function usesPalette() {
        return palette.theme !== 'native';
    }

    function applyPalette() {
        const root = document.documentElement;
        const colors = PALETTE_PRESETS[palette.theme]?.colors ?? palette.colors;
        const active = usesPalette();
        const variables = derivePalette(colors);
        root.toggleAttribute('data-dbx-custom-palette', active);
        if (active) {
            const composerTone = luminance(variables['--dbx-palette-composer']) > 0.179 ? 'light' : 'dark';
            root.setAttribute('data-dbx-composer-tone', composerTone);
        } else {
            root.removeAttribute('data-dbx-composer-tone');
        }
        for (const [variable, value] of Object.entries(variables)) {
            if (active) root.style.setProperty(variable, value);
            else root.style.removeProperty(variable);
        }
    }

    function savePalette() {
        try {
            localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(palette));
        } catch {
        }
    }

    function injectPaletteStyles() {
        const style = document.createElement('style');
        const composer = ':is([class*="input-content-container-"], .guidance-input-content)';
        const lightIcon = 'img[aria-hidden="true"][class~="dark:hidden"]';
        const darkIcon = 'img[aria-hidden="true"].hidden[class~="dark:block"]';
        const lightIconInPair = `${lightIcon}:has(+ ${darkIcon})`;
        const darkIconInPair = `${lightIcon} + ${darkIcon}`;
        const settingsLayer = ':root:is([data-theme="dark"], [data-dbx-custom-palette]) [data-setting-modal-layer]';
        style.textContent = `
            :root[data-dbx-custom-palette] #chat-route-layout {
                --s-color-bg-body: var(--dbx-palette-page) !important;
                --chat-bg-color: var(--dbx-palette-page) !important;
                --input-guidance-input-container-background: var(--dbx-palette-composer) !important;
                --input-guidance-input-editor-color: var(--dbx-palette-text) !important;
                --input-guidance-input-editor-placeholder-color: var(--dbx-palette-muted) !important;
                --input-guidance-input-caret-color: var(--dbx-palette-accent) !important;
                --dbx-text-primary: var(--dbx-palette-text) !important;
                --s-color-text-primary: var(--dbx-palette-text) !important;
                --dbx-text-secondary: var(--dbx-palette-muted) !important;
                --dbx-text-tertiary: var(--dbx-palette-muted) !important;
                --s-color-text-secondary: var(--dbx-palette-muted) !important;
                --s-color-text-tertiary: var(--dbx-palette-muted) !important;
                --md-box-color-fg: var(--dbx-palette-text) !important;
                --md-box-color-syntax-text: var(--dbx-palette-text) !important;
                --scrollbar-color: var(--dbx-scrollbar) !important;
                --scrollbar-hover-color: color-mix(in srgb, var(--dbx-scrollbar) 80%, var(--dbx-palette-text)) !important;
                color: var(--dbx-palette-text);
            }
            :root[data-dbx-custom-palette] #chat-route-main {
                background-color: var(--dbx-palette-page);
            }
            /* 消息导航轨道的渐变遮罩与聊天背景使用同一颜色。 */
            :root[data-dbx-custom-palette] #chat-route-layout .mask-wejXuv {
                --dbx-bg-base-5: var(--dbx-palette-page) !important;
            }
            :root[data-dbx-custom-palette] #flow_chat_sidebar {
                --dbx-bg-base-web: var(--dbx-palette-sidebar) !important;
                background-color: var(--dbx-palette-sidebar) !important;
            }
            :root[data-dbx-custom-palette] #flow_chat_sidebar .bg-dbx-bg-float {
                --dbx-bg-float: var(--dbx-palette-sidebar-selection) !important;
            }
            :root[data-dbx-custom-palette] #flow_chat_sidebar .text-dbx-neutral-1000 {
                --dbx-neutral-1000: var(--dbx-palette-text) !important;
            }
            :root[data-dbx-custom-palette] #chat-route-layout [class*="input-content-container-"] {
                --input-guidance-input-container-background: var(--dbx-palette-composer) !important;
                --input-guidance-input-editor-color: var(--dbx-palette-text) !important;
                --input-guidance-input-editor-placeholder-color: var(--dbx-palette-muted) !important;
                --input-guidance-input-caret-color: var(--dbx-palette-accent) !important;
            }
            /* 成对的工具图片随输入框明暗切换，独立于豆包的基础模式。 */
            :root[data-dbx-composer-tone="light"] #chat-route-layout ${composer} ${lightIconInPair},
            :root[data-dbx-composer-tone="dark"] #chat-route-layout ${composer} ${darkIconInPair} {
                display: block !important;
            }
            :root[data-dbx-composer-tone="light"] #chat-route-layout ${composer} ${darkIconInPair},
            :root[data-dbx-composer-tone="dark"] #chat-route-layout ${composer} ${lightIconInPair} {
                display: none !important;
            }
            :root[data-dbx-custom-palette] #chat-route-layout .bg-g-send-msg-bubble-bg {
                --g-send-msg-bubble-bg: var(--dbx-palette-bubble) !important;
            }
            :root[data-dbx-custom-palette] #chat-route-layout .dbd-button--content-neutral {
                --dbd-text-100: var(--dbx-palette-text) !important;
            }
            :root[data-dbx-custom-palette] #chat-route-layout .container-t76uxW {
                --s-color-bg-float: var(--dbx-palette-composer) !important;
                --s-color-text-secondary: var(--dbx-palette-muted) !important;
            }
            :root[data-dbx-custom-palette] #chat-route-layout .container-t76uxW svg.icon-CZ9clO {
                fill: none !important;
            }
            ${settingsLayer} {
                --setting-background: var(--dbx-palette-page, #181818) !important;
                --setting-cell-background: var(--dbx-palette-composer, #242424) !important;
                --setting-navigation-background: var(--dbx-palette-sidebar, #202020) !important;
                --setting-navigation-selected-background: var(--dbx-palette-sidebar-selection, #343434) !important;
                --dbd-text-100: var(--dbx-palette-text, #ededed) !important;
                --dbx-text-primary: var(--dbx-palette-text, #ededed) !important;
                --dbx-text-secondary: var(--dbx-palette-muted, #bdbdbd) !important;
                --dbx-text-tertiary: var(--dbx-palette-muted, #a6a6a6) !important;
                --s-color-text-primary: var(--dbx-text-primary) !important;
                --s-color-text-secondary: var(--dbx-text-secondary) !important;
                color: var(--dbx-text-primary);
            }
            ${settingsLayer} .text-dbx-text-secondary {
                --dbx-text-secondary: var(--dbx-palette-muted, #bdbdbd) !important;
            }
            ${settingsLayer} input[data-setting-columns-search] {
                --dbx-text-primary: var(--dbx-palette-text, #ededed) !important;
                --dbx-text-tertiary: var(--dbx-palette-muted, #a6a6a6) !important;
            }
            :root[data-dbx-custom-palette] #chat-route-layout [style*="--md-box-color-fg"] a[href] {
                color: var(--dbx-palette-accent);
            }
            :root[data-dbx-custom-palette] #chat-route-layout [class*="code-block-element"] {
                --chat-md-codeblock-bg-color: var(--dbx-code-bg) !important;
                --chat-md-codeblock-header-bg-color: var(--dbx-code-bg) !important;
                --code-header-icon-color: var(--dbx-palette-code-text) !important;
                --code-header-text-color: var(--dbx-palette-code-text) !important;
                --code-text_v3: var(--dbx-palette-code-text) !important;
                --code-variable_v3: var(--dbx-palette-code-text) !important;
                --code-doc_v3: var(--dbx-palette-code-text) !important;
            }
        `;
        document.documentElement.appendChild(style);
    }

    /* ===== 系统主题检测 ===== */
    function getSystemDark() {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function getBaseMode() {
        if (!usesPalette()) return currentMode;
        return PALETTE_PRESETS[palette.theme]?.baseMode ?? palette.baseMode;
    }

    function isDarkMode() {
        const mode = getBaseMode();
        if (mode === 'dark') return true;
        if (mode === 'light') return false;
        return getSystemDark();
    }

    /* ===== 暗色样式注入 / 移除 ===== */
    function addDarkStyles() {
        if (document.getElementById(THEME_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = THEME_STYLE_ID;
        style.textContent = `
            :root {
                --md-box-color-fg: ${MARKDOWN_TEXT} !important;
                --md-box-color-syntax-text: ${MARKDOWN_SYNTAX_TEXT} !important;
            }

            /* --- 工具按钮文字 --- */
            .dbd-button--content-neutral {
                --dbd-text-100: var(--dbx-palette-text, #d9d9d9);
            }

            /* --- 搜索历史按钮 --- */
            button[data-testid="history-item"] {
                --dbd-bg-subtle-2: var(--dbx-palette-sidebar-selection, #494949) !important;
                --dbd-bg-subtle-3: var(--dbx-palette-sidebar-selection, #454545) !important;
                --dbd-bg-subtle-4: var(--dbx-palette-sidebar-selection, #404040) !important;
                --dbd-bg-subtle-5: var(--dbx-palette-composer, #3a3a3a) !important;
                --dbd-text-100: var(--dbx-palette-text, #ededed) !important;
            }

            /* --- 滚动条颜色，显隐交给豆包原生规则 --- */
            #chat-route-layout {
                --scrollbar-color: #444 !important;
            }

            /* --- fill: white 80%, stroke: none --- */
            ${DIAGRAM_SELECTOR} :is(.messageText, .actor, .cluster-label, .edgeLabel, .label,
                .stateGroup .stateLabel, .classLabel, .relationshipLabel, .commit) {
                fill: rgb(255 255 255 / 80%) !important;
                stroke: none !important;
            }

            /* --- stroke: white 80% --- */
            ${DIAGRAM_SELECTOR} :is(.messageLine0, .messageLine1, .flowchart-link, .branch, line) {
                stroke: rgb(255 255 255 / 80%) !important;
            }

            /* --- fill + stroke: white 80% --- */
            ${DIAGRAM_SELECTOR} #arrowhead path,
            ${MARKER_SELECTOR} {
                fill: rgb(255 255 255 / 80%) !important;
                stroke: rgb(255 255 255 / 80%) !important;
            }

            /* --- stroke: white 40% --- */
            ${DIAGRAM_SELECTOR} :is(.node rect, .node circle, .node polygon, .classGroup rect, .entityBox) {
                stroke: rgb(255 255 255 / 40%) !important;
            }

            /* --- stroke: white 30%, fill: none --- */
            ${DIAGRAM_SELECTOR} :is(.relationshipLine, .transition, .relation) {
                stroke: rgb(255 255 255 / 30%) !important;
                fill: none !important;
            }

            /* --- SVG 容器 --- */
            ${DIAGRAM_SELECTOR} {
                fill: rgb(255 255 255 / 80%) !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
                font-size: 12px !important;
            }

            /* --- note (fill 80% + stroke 40%) --- */
            ${DIAGRAM_SELECTOR} .note {
                fill: rgb(255 255 255 / 80%) !important;
                stroke: rgb(255 255 255 / 40%) !important;
            }

            /* --- stateGroup (fill: none + stroke 40%) --- */
            ${DIAGRAM_SELECTOR} .stateGroup {
                fill: none !important;
                stroke: rgb(255 255 255 / 40%) !important;
            }

            /* --- extension (class diagram) --- */
            ${DIAGRAM_SELECTOR} :where(#extensionEnd) {
                stroke: rgb(255 255 255 / 30%) !important;
                fill: transparent !important;
            }

            /* --- legend --- */
            ${DIAGRAM_SELECTOR} .legend {
                fill: rgb(255 255 255 / 80%) !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
            }
            ${DIAGRAM_SELECTOR} .legend text {
                fill: rgb(255 255 255 / 80%) !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
                font-size: 17px !important;
            }

            /* --- 坐标轴刻度 --- */
            ${DIAGRAM_SELECTOR} .grid .tick text {
                fill: rgb(255 255 255 / 80%) !important;
            }

            /* --- 标题 --- */
            ${DIAGRAM_SELECTOR} .titleText {
                fill: rgb(255 255 255 / 80%) !important;
                font-size: 18px !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
            }
            ${DIAGRAM_SELECTOR} .pieTitleText {
                fill: rgb(255 255 255 / 80%) !important;
                font-size: 25px !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
            }

            /* --- 代码区块 --- */
            ${CODE_SELECTOR} {
                ${Object.entries(DARK_CODE_COLORS).map(([property, value]) => `${property}: ${value} !important;`).join('\n                ')}
            }
        `;
        document.documentElement.appendChild(style);
    }

    function removeDarkStyles() {
        const el = document.getElementById(THEME_STYLE_ID);
        if (el) el.remove();
    }

    /* ===== JS 兜底覆盖 ===== */
    function applyInlineOverrides(el, overrides, originals, importantOnly = false) {
        const style = el.style;
        let previous = originals.get(el);
        for (const [property, value] of Object.entries(overrides)) {
            const current = style.getPropertyValue(property);
            const priority = style.getPropertyPriority(property);
            if (priority === 'important' && (current === value || current === previous?.[property]?.applied)) continue;
            if (importantOnly && priority !== 'important') continue;
            if (!previous) previous = {};
            style.setProperty(property, value, 'important');
            previous[property] = { value: current, priority, applied: style.getPropertyValue(property) };
        }
        if (previous) originals.set(el, previous);
    }

    function restoreInlineOverrides(el, originals) {
        const previous = originals.get(el);
        if (!previous) return;
        const style = el.style;
        for (const [property, { value, priority, applied }] of Object.entries(previous)) {
            if (style.getPropertyValue(property) === applied && style.getPropertyPriority(property) === 'important') {
                style.setProperty(property, value, priority);
            }
        }
        originals.delete(el);
    }

    function updateMarkdownColors(el, active) {
        if (active) applyInlineOverrides(el, MARKDOWN_COLORS, originalMarkdownStyles);
        else restoreInlineOverrides(el, originalMarkdownStyles);
    }

    function updateDarkInlineColors(el, active) {
        if (active && el.matches(DARK_INLINE_TARGET)) {
            if (el.matches(CODE_SELECTOR)) applyInlineOverrides(el, DARK_CODE_COLORS, originalDarkStyles, true);
            if (el.matches(MARKER_SELECTOR)) applyInlineOverrides(el, DARK_MARKER_COLORS, originalDarkStyles, true);
            if (originalDarkStyles.has(el) && !el.hasAttribute(DARK_INLINE_ATTR)) el.setAttribute(DARK_INLINE_ATTR, '');
        } else if (el.hasAttribute(DARK_INLINE_ATTR)) {
            restoreInlineOverrides(el, originalDarkStyles);
            el.removeAttribute(DARK_INLINE_ATTR);
        }
    }

    function syncInlineColors(isDark) {
        const markdownActive = isDark || usesPalette();
        document.querySelectorAll(MARKDOWN_SELECTOR).forEach(el => updateMarkdownColors(el, markdownActive));
        const darkTargets = isDark ? `${DARK_INLINE_TARGET}, ${DARK_INLINE_SELECTOR}` : DARK_INLINE_SELECTOR;
        document.querySelectorAll(darkTargets).forEach(el => updateDarkInlineColors(el, isDark));
    }

    /* ===== 系统主题监听 ===== */
    function handleSystemChange() {
        if (getBaseMode() === 'system') applyBaseStyles();
    }

    function addSystemListener() {
        if (systemListener) return;
        try {
            systemListener = window.matchMedia('(prefers-color-scheme: dark)');
            systemListener.addEventListener('change', handleSystemChange);
        } catch {
        }
    }

    function removeSystemListener() {
        if (systemListener) {
            try {
                systemListener.removeEventListener('change', handleSystemChange);
            } catch {
            }
            systemListener = null;
        }
    }

    /* ===== 主入口 ===== */
    function applyBaseStyles() {
        const isDark = isDarkMode();
        const root = document.documentElement;
        const theme = isDark ? 'dark' : 'light';
        if (root.getAttribute('data-theme') !== theme) root.setAttribute('data-theme', theme);
        if (isDark) addDarkStyles();
        else removeDarkStyles();
        syncInlineColors(isDark);
    }

    function applyActiveTheme() {
        applyPalette();
        applyBaseStyles();
        if (getBaseMode() === 'system') addSystemListener();
        else removeSystemListener();
        updateSwitcherUI();
    }

    function selectBaseTheme(mode) {
        if (usesPalette()) {
            palette.theme = 'native';
            savePalette();
        }
        currentMode = mode;
        storeMode(mode);
        applyActiveTheme();
        document.querySelector('#dbx-theme-palette:popover-open')?.hidePopover();
    }

    /* ===== 开关 UI 样式 ===== */
    function injectSwitcherStyles() {
        if (document.getElementById(SWITCHER_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = SWITCHER_STYLE_ID;
        style.textContent = `
            .dbx-switcher { flex-shrink: 0; }
            .dbx-switcher-pill {
                display: flex; align-items: center; justify-content: flex-end;
                gap: 0; padding: 2px;
                border-radius: 999px; flex-shrink: 0; overflow: hidden;
                background: color-mix(in srgb, currentColor 10%, transparent);
                border: 1px solid color-mix(in srgb, currentColor 15%, transparent);
                transition: gap 0.2s ease 0.08s;
            }
            .dbx-switcher-btn {
                display: flex; align-items: center; justify-content: center;
                width: 0; height: 28px; border-radius: 999px; border: none;
                background: transparent; cursor: pointer; color: inherit;
                outline: none; padding: 0; flex-shrink: 0; overflow: hidden;
                opacity: 0; pointer-events: none;
                transition: width 0.2s ease 0.08s, opacity 0.15s ease 0.08s;
            }
            .dbx-switcher-btn.active {
                width: 28px; opacity: 1; pointer-events: auto;
            }
            .dbx-switcher:has(:where(.dbx-switcher-pill:hover, .dbx-switcher-btn:focus-visible, :popover-open)) .dbx-switcher-pill {
                gap: 1px; transition-delay: 0s;
            }
            .dbx-switcher:has(:where(.dbx-switcher-pill:hover, .dbx-switcher-btn:focus-visible, :popover-open)) .dbx-switcher-btn {
                width: 28px; opacity: 0.45; pointer-events: auto;
                transition-delay: 0s;
            }
            .dbx-switcher-pill .dbx-switcher-btn:is(.active, [aria-expanded="true"], :focus-visible, :hover) {
                opacity: 1;
            }
            .dbx-switcher-btn:is([aria-expanded="true"], :hover) {
                background: color-mix(in srgb, currentColor 8%, transparent);
            }
            .dbx-switcher-btn:focus-visible {
                outline: 1px solid currentColor; outline-offset: -2px;
            }

            .dbx-theme-palette {
                position: fixed; inset: auto; margin: 0;
                box-sizing: border-box; width: min(224px, calc(100vw - 16px));
                max-height: calc(100dvh - var(--dbx-palette-top) - 8px); overflow: auto;
                overscroll-behavior: contain;
                padding: 12px;
                background: #fff; color: #242424; color-scheme: light;
                border: 1px solid rgb(0 0 0 / 12%); border-radius: 12px;
                font: 13px/1.5 system-ui, sans-serif;
            }
            :root[data-theme="dark"] .dbx-theme-palette {
                background: #222; color: #ededed; color-scheme: dark;
                border-color: rgb(255 255 255 / 16%);
            }
            .dbx-palette-title { display: block; padding: 0 8px; margin-bottom: 6px; }
            .dbx-palette-row {
                display: flex; align-items: center; justify-content: space-between; gap: 8px;
                min-height: 34px; cursor: pointer;
            }
            .dbx-palette-base {
                padding: 0 8px 8px; margin-bottom: 6px;
                border-bottom: 1px solid color-mix(in srgb, currentColor 14%, transparent);
            }
            .dbx-palette-base-row { cursor: default; }
            .dbx-palette-base-switch {
                position: relative; display: grid; grid-template-columns: repeat(2, 1fr);
                min-width: 104px; padding: 2px; border-radius: 999px;
                background: color-mix(in srgb, currentColor 7%, transparent);
            }
            .dbx-palette-base-switch::before {
                content: ""; position: absolute; inset: 2px auto 2px 2px;
                width: calc(50% - 2px); border-radius: 999px;
                background: color-mix(in srgb, currentColor 16%, transparent);
                transition: transform 0.18s ease;
                pointer-events: none;
            }
            .dbx-palette-base-switch:has(input[value="dark"]:checked)::before {
                transform: translateX(100%);
            }
            .dbx-palette-base-switch label {
                position: relative; padding: 4px 6px; border-radius: 999px;
                text-align: center; line-height: 1.5; cursor: pointer;
            }
            .dbx-palette-base-switch label:has(:checked) { font-weight: 600; }
            .dbx-palette-base-switch label:has(:focus-visible) { outline: 1px solid currentColor; }
            .dbx-palette-base-switch input { position: absolute; opacity: 0; width: 1px; height: 1px; }
            .dbx-palette-base-hint { margin: 4px 0 0; font-size: 12px; }
            .dbx-palette-option { justify-content: flex-start; padding: 0 8px; border-radius: 7px; }
            .dbx-palette-option:is(:hover, :has(:checked)) {
                background: color-mix(in srgb, currentColor 9%, transparent);
            }
            .dbx-palette-option input { margin: 0; cursor: pointer; }
            .dbx-palette-preview { display: flex; gap: 3px; margin-inline-start: auto; }
            .dbx-palette-preview i {
                width: 12px; height: 12px; border-radius: 50%;
                border: 1px solid color-mix(in srgb, currentColor 28%, transparent);
            }
            .dbx-palette-editor { padding: 4px 8px 0 28px; }
            .dbx-palette-row input[type="color"] {
                box-sizing: border-box; width: 44px; height: 30px; padding: 3px;
                border: 1px solid color-mix(in srgb, currentColor 28%, transparent);
                border-radius: 6px; background: transparent; cursor: pointer;
            }
            .dbx-palette-note { margin: 6px 0 0; font-size: 12px; }
            @media (prefers-reduced-motion: reduce) {
                .dbx-switcher-pill, .dbx-switcher-btn, .dbx-palette-base-switch::before { transition: none; }
            }
        `;
        document.documentElement.appendChild(style);
    }

    /* ===== 创建开关按钮 ===== */
    function createSwitcherBtn(mode, svg, label) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'dbx-switcher-btn';
        btn.dataset.mode = mode;
        btn.title = label;
        btn.innerHTML = svg;
        btn.addEventListener('click', () => selectBaseTheme(mode));
        return btn;
    }

    /* ===== 更新 UI 选中态 ===== */
    function updateSwitcherUI() {
        const switcher = document.getElementById('dbx-theme-switcher');
        if (!switcher) return;

        const paletteActive = usesPalette();
        switcher.querySelectorAll('.dbx-switcher-btn[data-mode]').forEach(btn => {
            const selected = !paletteActive && btn.dataset.mode === currentMode;
            btn.classList.toggle('active', selected);
            btn.setAttribute('aria-pressed', String(selected));
        });
        const trigger = switcher.querySelector('[aria-controls="dbx-theme-palette"]');
        const label = palette.theme === 'custom' ? '自定义' : PALETTE_PRESETS[palette.theme]?.label;
        trigger.classList.toggle('active', paletteActive);
        trigger.title = paletteActive ? `配色主题（${label}）` : '配色主题';
        switcher.querySelectorAll('input[name="dbx-palette-theme"]').forEach(radio => {
            radio.checked = radio.value === palette.theme;
        });
        const editingCustom = palette.theme === 'custom';
        switcher.querySelector('.dbx-palette-base').hidden = !editingCustom;
        switcher.querySelector('.dbx-palette-editor').hidden = !editingCustom;
        switcher.querySelectorAll('input[name="dbx-palette-base"]').forEach(radio => {
            radio.checked = radio.value === palette.baseMode;
        });
    }

    function insertPaletteControl(switcher, pill) {
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'dbx-switcher-btn';
        trigger.title = '配色主题';
        trigger.setAttribute('aria-expanded', 'false');
        trigger.setAttribute('aria-controls', 'dbx-theme-palette');
        trigger.innerHTML = `
            <svg viewBox="0 0 24 24" width="17" height="17" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path fill="none" d="M12 3a9 9 0 1 0 0 18h1a1.8 1.8 0 0 0 1.3-3 1.5 1.5 0 0 1 1.1-2.5H17a4 4 0 0 0 4-4C21 6.8 17 3 12 3Z"/>
                <path fill="none" d="M7.5 12h.01m2-4h.01m4.5-1h.01m3 3h.01"/>
            </svg>`;

        const panel = document.createElement('div');
        panel.id = 'dbx-theme-palette';
        panel.className = 'dbx-theme-palette';
        panel.setAttribute('popover', 'auto');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-labelledby', 'dbx-palette-title');
        panel.innerHTML = `
            <strong class="dbx-palette-title" id="dbx-palette-title">配色主题</strong>
            <div class="dbx-palette-base" hidden>
                <div class="dbx-palette-row dbx-palette-base-row">
                    <span id="dbx-palette-base-label">基底颜色</span>
                    <div class="dbx-palette-base-switch" role="radiogroup"
                        aria-labelledby="dbx-palette-base-label" aria-describedby="dbx-palette-base-hint">
                        <label><input type="radio" name="dbx-palette-base" value="light">浅色</label>
                        <label><input type="radio" name="dbx-palette-base" value="dark">深色</label>
                    </div>
                </div>
                <p class="dbx-palette-base-hint" id="dbx-palette-base-hint">决定豆包原生控件使用浅色还是深色样式。</p>
            </div>
            <div class="dbx-palette-options" role="radiogroup" aria-labelledby="dbx-palette-title"></div>
            <div class="dbx-palette-editor">
                <p class="dbx-palette-note" role="status"></p>
            </div>`;

        panel.querySelector('.dbx-palette-base-switch').addEventListener('change', event => {
            palette.baseMode = event.target.value;
            savePalette();
            applyActiveTheme();
        });
        const options = panel.querySelector('.dbx-palette-options');
        const editor = panel.querySelector('.dbx-palette-editor');
        const note = editor.querySelector('.dbx-palette-note');
        const themes = {
            ...PALETTE_PRESETS,
            custom: { label: '自定义', colors: palette.colors }
        };
        let customPreview;
        for (const [theme, { label, colors }] of Object.entries(themes)) {
            const row = document.createElement('label');
            row.className = 'dbx-palette-row dbx-palette-option';
            const radio = document.createElement('input');
            radio.type = 'radio';
            radio.name = 'dbx-palette-theme';
            radio.value = theme;
            radio.addEventListener('change', () => {
                palette.theme = theme;
                savePalette();
                applyActiveTheme();
            });
            row.append(radio, label);
            if (colors) {
                const preview = document.createElement('span');
                preview.className = 'dbx-palette-preview';
                preview.setAttribute('aria-hidden', 'true');
                for (const { key } of PALETTE_FIELDS) {
                    const swatch = document.createElement('i');
                    swatch.style.backgroundColor = colors[key];
                    preview.appendChild(swatch);
                }
                if (theme === 'custom') customPreview = preview;
                row.appendChild(preview);
            }
            options.appendChild(row);
        }

        PALETTE_FIELDS.forEach(({ key, label }, index) => {
            const row = document.createElement('label');
            row.className = 'dbx-palette-row';
            const input = document.createElement('input');
            input.type = 'color';
            input.value = palette.colors[key];
            input.addEventListener('input', () => {
                palette.colors[key] = input.value;
                customPreview.children[index].style.backgroundColor = input.value;
                updatePaletteNote(note);
                applyPalette();
                savePalette();
            });
            row.append(label, input);
            editor.insertBefore(row, note);
        });
        updatePaletteNote(note);

        trigger.popoverTargetElement = panel;
        panel.addEventListener('beforetoggle', event => {
            const opening = event.newState === 'open';
            trigger.setAttribute('aria-expanded', String(opening));
            if (!opening) return;
            const rect = switcher.getBoundingClientRect();
            const top = Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - 208));
            panel.style.top = `${top}px`;
            const right = Math.max(8, Math.min(window.innerWidth - rect.right, window.innerWidth - 232));
            panel.style.right = `${right}px`;
            panel.style.setProperty('--dbx-palette-top', `${top}px`);
        });
        pill.appendChild(trigger);
        switcher.appendChild(panel);
    }

    function updatePaletteNote(note) {
        const { background, text } = palette.colors;
        const lowContrast = contrast(background, text) < 4.5;
        note.textContent = lowContrast ? '文字与背景对比度偏低' : '';
        note.hidden = !lowContrast;
    }

    /* ===== 插入开关到 header ===== */
    function insertThemeSwitcher() {
        if (document.getElementById('dbx-theme-switcher')) return true;
        const readBtn = document.querySelector('button[aria-label="开启自动播报"], button[aria-label="关闭自动播报"]');
        const container = readBtn?.parentElement || document.querySelector('[data-header-host="main"]');
        if (!container) return false;

        const switcher = document.createElement('div');
        switcher.id = 'dbx-theme-switcher';
        switcher.className = 'dbx-switcher';
        const pill = document.createElement('div');
        pill.className = 'dbx-switcher-pill';
        switcher.appendChild(pill);
        insertPaletteControl(switcher, pill);

        pill.appendChild(createSwitcherBtn('light',
            '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.28 5.28l1.42 1.42M17.3 17.3l1.42 1.42M18.72 5.28 17.3 6.7M6.7 17.3l-1.42 1.42"/></svg>',
            '浅色'));

        pill.appendChild(createSwitcherBtn('dark',
            '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5a8.5 8.5 0 1 0 11.7 11.7Z"/></svg>',
            '深色'));

        pill.appendChild(createSwitcherBtn('system',
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M4 3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h6v2H7a1 1 0 1 0 0 2h10a1 1 0 1 0 0-2h-3v-2h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H4zm0 2h16v10H4V5z"/></svg>',
            '跟随系统'));

        container.insertBefore(switcher, readBtn);
        updateSwitcherUI();
        return true;
    }

    /* ===== 处理异步渲染 ===== */
    function startObserver() {
        const observer = new MutationObserver((mutations) => {
            const isDark = isDarkMode();
            const useMarkdownColors = isDark || usesPalette();
            const targets = [DARK_INLINE_SELECTOR];
            if (isDark) targets.push(DARK_INLINE_TARGET);
            if (useMarkdownColors) targets.push(MARKDOWN_SELECTOR);
            const selector = targets.join(', ');
            const refresh = el => {
                if (useMarkdownColors && el.matches(MARKDOWN_SELECTOR)) updateMarkdownColors(el, true);
                if (isDark || el.hasAttribute(DARK_INLINE_ATTR)) updateDarkInlineColors(el, isDark);
            };
            const root = document.documentElement;
            const theme = isDark ? 'dark' : 'light';
            let layoutChanged = false;

            for (const mutation of mutations) {
                if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
                    if (mutation.target === root && root.getAttribute('data-theme') !== theme) {
                        root.setAttribute('data-theme', theme);
                    }
                    continue;
                }
                if (mutation.type === 'attributes') {
                    if (mutation.target.matches(selector)) refresh(mutation.target);
                    continue;
                }
                if (mutation.type === 'childList') {
                    if (mutation.removedNodes.length) layoutChanged = true;
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        layoutChanged = true;
                        if (node.matches(selector)) refresh(node);
                        node.querySelectorAll(selector).forEach(refresh);
                    }
                }
            }
            if (layoutChanged && !document.getElementById('dbx-theme-switcher')) insertThemeSwitcher();
        });
        if (document.documentElement) {
            observer.observe(document.documentElement, {
                attributes: true, childList: true, subtree: true,
                attributeFilter: ['data-theme', 'style']
            });
        } else {
            document.addEventListener('DOMContentLoaded', () => {
                observer.observe(document.documentElement, {
                    attributes: true, childList: true, subtree: true,
                    attributeFilter: ['data-theme', 'style']
                });
            });
        }
    }

    /* ===== 初始化 ===== */
    currentMode = getStoredMode();
    injectSwitcherStyles();
    injectPaletteStyles();
    applyActiveTheme();
    startObserver();

    // 页面尚未挂载顶栏时，只重试定位切换按钮。
    if (!insertThemeSwitcher()) {
        let pollCount = 0;
        const pollTimer = setInterval(() => {
            if (insertThemeSwitcher() || ++pollCount >= 60) clearInterval(pollTimer);
        }, 500);
    }
})();
