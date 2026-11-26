// ==UserScript==
// @name         豆包深色主题切换
// @namespace    http://tampermonkey.net/
// @version      1.3.3
// @description  为豆包聊天页面提供浅色、深色、跟随系统三段主题切换，修复深色模式文本、图表、代码块及滚动条样式，并优化空心主题图标。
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
    const THEME_STYLE_ID = 'doubao-force-white-text';
    const SWITCHER_STYLE_ID = 'dbx-switcher-style';

    /* ===== 模式状态 ===== */
    let currentMode = 'dark'; // dark / light / system
    let systemListener = null;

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

    /* ===== 系统主题检测 ===== */
    function getSystemDark() {
        return window.matchMedia('(prefers-color-scheme: dark)').matches;
    }

    function isDarkMode(mode) {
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
                --md-box-color-fg: rgb(255 255 255) !important;
                --md-box-color-syntax-text: rgb(255 255 255 / 85%) !important;
            }

            /* --- 工具按钮文字 --- */
            .dbd-button--content-neutral {
                --dbd-text-100: #d9d9d9;
            }

            /* --- 左侧历史会话滚动条 --- */
            [class*="scrollbar-color:var(--scrollbar-color)"],
            [style*="--scrollbar-color"] {
                --scrollbar-color: #444 !important;
                scrollbar-color: #444 transparent !important;
            }

            /* --- fill: white 80%, stroke: none --- */
            .messageText,
            .actor,
            .cluster-label, .edgeLabel, .label,
            .stateGroup .stateLabel,
            .classLabel,
            .relationshipLabel,
            .commit {
                fill: rgb(255 255 255 / 80%) !important;
                stroke: none !important;
            }

            /* --- stroke: white 80% --- */
            .messageLine0, .messageLine1,
            .flowchart-link,
            .branch,
            line {
                stroke: rgb(255 255 255 / 80%) !important;
            }

            /* --- fill + stroke: white 80% --- */
            #arrowhead path {
                fill: rgb(255 255 255 / 80%) !important;
                stroke: rgb(255 255 255 / 80%) !important;
            }

            /* --- stroke: white 40% --- */
            .node rect, .node circle, .node polygon,
            .classGroup rect,
            .entityBox {
                stroke: rgb(255 255 255 / 40%) !important;
            }

            /* --- stroke: white 30%, fill: none --- */
            .relationshipLine,
            .transition,
            .relation {
                stroke: rgb(255 255 255 / 30%) !important;
                fill: none !important;
            }

            /* --- SVG 容器 --- */
            svg {
                fill: rgb(255 255 255 / 80%) !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
                font-size: 12px !important;
            }

            /* --- note (fill 80% + stroke 40%) --- */
            .note {
                fill: rgb(255 255 255 / 80%) !important;
                stroke: rgb(255 255 255 / 40%) !important;
            }

            /* --- stateGroup (fill: none + stroke 40%) --- */
            .stateGroup {
                fill: none !important;
                stroke: rgb(255 255 255 / 40%) !important;
            }

            /* --- extension (class diagram) --- */
            #extensionEnd, .extension {
                stroke: rgb(255 255 255 / 30%) !important;
                fill: transparent !important;
            }

            /* --- legend --- */
            .legend {
                fill: rgb(255 255 255 / 80%) !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
            }
            .legend text {
                fill: rgb(255 255 255 / 80%) !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
                font-size: 17px !important;
            }

            /* --- 坐标轴刻度 --- */
            .grid .tick text {
                fill: rgb(255 255 255 / 80%) !important;
            }

            /* --- 标题 --- */
            .titleText {
                fill: rgb(255 255 255 / 80%) !important;
                font-size: 18px !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
            }
            .pieTitleText {
                fill: rgb(255 255 255 / 80%) !important;
                font-size: 25px !important;
                font-family: "trebuchet ms", verdana, arial, sans-serif !important;
            }

            /* --- 代码区块 --- */
            [class*="code-block-element"] {
                --chat-md-codeblock-bg-color: #2a2a2a !important;
                --chat-md-codeblock-header-bg-color: #1f1f1f !important;
                --code-header-icon-color: rgba(255, 255, 255, 0.5) !important;
                --code-header-text-color: rgba(255, 255, 255, 0.85) !important;
            }
            [class*="container-"] {
                --code-text_v3: #ffffffd9 !important;
                --code-doc_v3: #ffffff73 !important;
                --code-variable_v3: #ffffffd9 !important;
            }
        `;
        document.documentElement.appendChild(style);
    }

    function removeDarkStyles() {
        const el = document.getElementById(THEME_STYLE_ID);
        if (el) el.remove();
    }

    /* ===== JS 兜底覆盖 ===== */
    function fixMarkers() {
        if (!isDarkMode(currentMode)) return;
        document.querySelectorAll('.marker, .extension, .marker path').forEach(el => {
            el.style.setProperty('fill', 'rgb(255 255 255 / 80%)', 'important');
            el.style.setProperty('stroke', 'rgb(255 255 255 / 80%)', 'important');
        });
    }

    function fixCodeBlocks() {
        if (!isDarkMode(currentMode)) return;
        document.querySelectorAll('[class*="code-block-element"], [class*="container-"]').forEach(el => {
            el.style.setProperty('--chat-md-codeblock-bg-color', '#2a2a2a', 'important');
            el.style.setProperty('--chat-md-codeblock-header-bg-color', '#1f1f1f', 'important');
            el.style.setProperty('--code-header-icon-color', 'rgba(255, 255, 255, 0.5)', 'important');
            el.style.setProperty('--code-header-text-color', 'rgba(255, 255, 255, 0.85)', 'important');
            el.style.setProperty('--code-text_v3', '#ffffffd9', 'important');
            el.style.setProperty('--code-doc_v3', '#ffffff73', 'important');
            el.style.setProperty('--code-variable_v3', '#ffffffd9', 'important');
        });
    }

    function overrideInlineVariables() {
        if (!isDarkMode(currentMode)) return;
        document.querySelectorAll('[style*="--md-box-color-fg"]').forEach(el => {
            el.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
            el.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
        });
    }

    function runAllOverrides() {
        overrideInlineVariables();
        fixMarkers();
        fixCodeBlocks();
    }

    function clearAllOverrides() {
        document.querySelectorAll('.marker, .extension, .marker path').forEach(el => {
            el.style.removeProperty('fill');
            el.style.removeProperty('stroke');
        });
        document.querySelectorAll('[class*="code-block-element"], [class*="container-"]').forEach(el => {
            el.style.removeProperty('--chat-md-codeblock-bg-color');
            el.style.removeProperty('--chat-md-codeblock-header-bg-color');
            el.style.removeProperty('--code-header-icon-color');
            el.style.removeProperty('--code-header-text-color');
            el.style.removeProperty('--code-text_v3');
            el.style.removeProperty('--code-doc_v3');
            el.style.removeProperty('--code-variable_v3');
        });
        document.querySelectorAll('[style*="--md-box-color-fg"]').forEach(el => {
            el.style.removeProperty('--md-box-color-fg');
            el.style.removeProperty('--md-box-color-syntax-text');
        });
    }

    /* ===== 系统主题监听 ===== */
    function handleSystemChange(e) {
        if (currentMode === 'system') {
            const isDark = e.matches;
            document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
            if (isDark) {
                addDarkStyles();
                runAllOverrides();
            } else {
                removeDarkStyles();
                clearAllOverrides();
            }
            updateSwitcherUI('system');
        }
    }

    function addSystemListener() {
        removeSystemListener();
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
    function applyThemeMode(mode) {
        currentMode = mode;
        storeMode(mode);
        const isDark = isDarkMode(mode);
        document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
        if (isDark) {
            addDarkStyles();
            runAllOverrides();
        } else {
            removeDarkStyles();
            clearAllOverrides();
        }
        if (mode === 'system') addSystemListener();
        else removeSystemListener();
        updateSwitcherUI(mode);
    }

    /* ===== 开关 UI 样式 ===== */
    function injectSwitcherStyles() {
        if (document.getElementById(SWITCHER_STYLE_ID)) return;
        const style = document.createElement('style');
        style.id = SWITCHER_STYLE_ID;
        style.textContent = `
            .dbx-switcher-pill {
                display: flex; align-items: center; justify-content: flex-end;
                gap: 0; padding: 2px;
                border-radius: 999px; flex-shrink: 0; overflow: hidden;
                background: color-mix(in srgb, currentColor 10%, transparent);
                border: 1px solid color-mix(in srgb, currentColor 15%, transparent);
                transition: gap 0.2s ease;
            }
            .dbx-switcher-btn {
                display: flex; align-items: center; justify-content: center;
                width: 0; height: 28px; border-radius: 999px; border: none;
                background: transparent; cursor: pointer; color: inherit;
                outline: none; padding: 0; flex-shrink: 0; overflow: hidden;
                opacity: 0; pointer-events: none;
                transition: width 0.2s ease, opacity 0.15s ease;
            }
            .dbx-switcher-btn.active {
                width: 28px; opacity: 1; pointer-events: auto;
            }
            .dbx-switcher-pill:hover { gap: 1px; }
            .dbx-switcher-pill:hover .dbx-switcher-btn {
                width: 28px; opacity: 0.45; pointer-events: auto;
            }
            .dbx-switcher-pill:hover .dbx-switcher-btn.active { opacity: 1; }
            .dbx-switcher-pill:hover .dbx-switcher-btn:hover {
                opacity: 0.75;
                background: color-mix(in srgb, currentColor 6%, transparent);
            }
        `;
        document.documentElement.appendChild(style);
    }

    /* ===== 创建开关按钮 ===== */
    function createSwitcherBtn(mode, svg, label) {
        const btn = document.createElement('button');
        btn.className = 'dbx-switcher-btn';
        btn.dataset.mode = mode;
        btn.title = label;
        btn.innerHTML = svg;
        btn.addEventListener('click', () => applyThemeMode(mode));
        return btn;
    }

    /* ===== 更新 UI 选中态 ===== */
    function updateSwitcherUI(mode) {
        document.querySelectorAll('.dbx-switcher-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.mode === mode);
        });
    }

    /* ===== 插入开关到 header ===== */
    function insertThemeSwitcher() {
        if (document.getElementById('dbx-theme-switcher')) return true;
        const readBtn = document.querySelector('button[aria-label="开启自动播报"]');
        if (!readBtn) return false;
        const container = readBtn.parentElement;
        if (!container) return false;

        const pill = document.createElement('div');
        pill.id = 'dbx-theme-switcher';
        pill.className = 'dbx-switcher-pill';

        pill.appendChild(createSwitcherBtn('light',
            '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.5 12h-2M21.5 12h-2M5.28 5.28l1.42 1.42M17.3 17.3l1.42 1.42M18.72 5.28 17.3 6.7M6.7 17.3l-1.42 1.42"/></svg>',
            '浅色'));

        pill.appendChild(createSwitcherBtn('dark',
            '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.5 15.2A8.5 8.5 0 0 1 8.8 3.5a8.5 8.5 0 1 0 11.7 11.7Z"/></svg>',
            '深色'));

        pill.appendChild(createSwitcherBtn('system',
            '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M4 3a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h6v2H7a1 1 0 1 0 0 2h10a1 1 0 1 0 0-2h-3v-2h6a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H4zm0 2h16v10H4V5z"/></svg>',
            '跟随系统'));

        container.insertBefore(pill, readBtn);
        updateSwitcherUI(currentMode);
        return true;
    }

    /* ===== MutationObserver（仅在暗色时覆盖） ===== */
    function startObserver() {
        const observer = new MutationObserver((mutations) => {
            const isDark = isDarkMode(currentMode);
            for (const mutation of mutations) {
                if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
                    if (isDark && document.documentElement.getAttribute('data-theme') !== 'dark') {
                        document.documentElement.setAttribute('data-theme', 'dark');
                    }
                    continue;
                }
                if (mutation.type === 'childList' && isDark) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType !== 1) continue;
                        if (node.matches) {
                            if (node.matches('[style*="--md-box-color-fg"]')) {
                                node.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
                                node.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
                            }
                            if (node.matches('.marker, .extension, .marker path')) {
                                node.style.setProperty('fill', 'rgb(255 255 255 / 80%)', 'important');
                                node.style.setProperty('stroke', 'rgb(255 255 255 / 80%)', 'important');
                            }
                        }
                        if (node.querySelectorAll) {
                            node.querySelectorAll('[style*="--md-box-color-fg"]').forEach(el => {
                                el.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
                                el.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
                            });
                            node.querySelectorAll('.marker, .extension, .marker path').forEach(el => {
                                el.style.setProperty('fill', 'rgb(255 255 255 / 80%)', 'important');
                                el.style.setProperty('stroke', 'rgb(255 255 255 / 80%)', 'important');
                            });
                            node.querySelectorAll('[class*="code-block-element"], [class*="container-"]').forEach(el => {
                                el.style.setProperty('--chat-md-codeblock-bg-color', '#2a2a2a', 'important');
                                el.style.setProperty('--chat-md-codeblock-header-bg-color', '#1f1f1f', 'important');
                                el.style.setProperty('--code-header-icon-color', 'rgba(255, 255, 255, 0.5)', 'important');
                                el.style.setProperty('--code-header-text-color', 'rgba(255, 255, 255, 0.85)', 'important');
                                el.style.setProperty('--code-text_v3', '#ffffffd9', 'important');
                                el.style.setProperty('--code-doc_v3', '#ffffff73', 'important');
                                el.style.setProperty('--code-variable_v3', '#ffffffd9', 'important');
                            });
                        }
                    }
                }
            }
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
    applyThemeMode(currentMode);
    startObserver();

    // 轮询兜底：异步渲染 + 开关插入
    let pollCount = 0;
    const pollTimer = setInterval(() => {
        insertThemeSwitcher();
        if (isDarkMode(currentMode)) {
            runAllOverrides();
        }
        if (++pollCount > 60) clearInterval(pollTimer);
    }, 500);
})();
