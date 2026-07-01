// ==UserScript==
// @name         豆包强制深色主题
// @namespace    http://tampermonkey.net/
// @version      1.2.2
// @description  在豆包聊天页面强制将 data-theme 属性设置为 dark，实现深色模式。支持单页应用路由变化，并防止被页面脚本重置。
// @author       Assistant
// @match        https://www.doubao.com/chat
// @match        https://www.doubao.com/chat/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function() {
    'use strict';

    // 设置深色主题的核心函数
    function setDarkTheme() {
        const htmlElem = document.documentElement;
        if (htmlElem && htmlElem.getAttribute('data-theme') !== 'dark') {
            htmlElem.setAttribute('data-theme', 'dark');
        }
    }

    // 用 !important 覆盖字体颜色的样式（捕获未被 inline style 覆盖的元素）
    function injectFontColorStyle() {
        const styleId = 'doubao-force-white-text';
        if (document.getElementById(styleId)) return;
        const style = document.createElement('style');
        style.id = styleId;
        style.textContent = `
            :root {
                --md-box-color-fg: rgb(255 255 255) !important;
                --md-box-color-syntax-text: rgb(255 255 255 / 85%) !important;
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

    // 用 JS 直接覆盖 .marker（页面用 #svg-mermaid-xxx .marker / .extension 带 ID 权重, CSS 无法匹敌）
    function fixMarkers() {
        document.querySelectorAll('.marker, .extension, .marker path').forEach(el => {
            el.style.setProperty('fill', 'rgb(255 255 255 / 80%)', 'important');
            el.style.setProperty('stroke', 'rgb(255 255 255 / 80%)', 'important');
        });
    }

    // JS 兜底覆盖代码区块变量（页面可能通过内联 style 或高优先级 CSS 设置）
    function fixCodeBlocks() {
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

    // 覆盖内联 style 中的深色变量（页面在容器上设置了 inline style）
    function overrideInlineVariables() {
        document.querySelectorAll('[style*="--md-box-color-fg"]').forEach(el => {
            el.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
            el.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
        });
    }

    // 立即执行一次：在 document-start 阶段，html 元素已存在，尽早修改避免闪烁
    setDarkTheme();
    injectFontColorStyle();
    overrideInlineVariables();
    fixMarkers();
    fixCodeBlocks();
    // 轮询兜底：Mermaid / 代码区块异步渲染, MutationObserver 可能遗漏
    let pollCount = 0;
    const pollTimer = setInterval(() => {
        fixMarkers();
        overrideInlineVariables();
        fixCodeBlocks();
        if (++pollCount > 20) clearInterval(pollTimer);
    }, 500);

    // 合并的 MutationObserver：监听 data-theme + 新元素 + style 属性变化
    const observer = new MutationObserver((mutations) => {
        let themeChanged = false;
        for (const mutation of mutations) {
            // 监听 data-theme 变化
            if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
                themeChanged = true;
                continue;
            }
            // 监听新添加的节点，覆盖其上的深色变量
            if (mutation.type === 'childList') {
                for (const node of mutation.addedNodes) {
                    if (node.nodeType === 1) {
                        if (node.matches && node.matches('[style*="--md-box-color-fg"]')) {
                            node.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
                            node.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
                        }
                        const markerSel = '.marker, .extension, .marker path';
                        if (node.matches && node.matches(markerSel)) {
                            node.style.setProperty('fill', 'rgb(255 255 255 / 80%)', 'important');
                            node.style.setProperty('stroke', 'rgb(255 255 255 / 80%)', 'important');
                        }
                        if (node.querySelectorAll) {
                            node.querySelectorAll('[style*="--md-box-color-fg"]').forEach(el => {
                                el.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
                                el.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
                            });
                            node.querySelectorAll(markerSel).forEach(el => {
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
        }
        if (themeChanged) {
            const currentTheme = document.documentElement.getAttribute('data-theme');
            if (currentTheme !== 'dark') {
                setDarkTheme();
            }
        }
    });

    if (document.documentElement) {
        observer.observe(document.documentElement, {
            attributes: true,
            childList: true,
            subtree: true,
            attributeFilter: ['data-theme', 'style']
        });
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            observer.observe(document.documentElement, {
                attributes: true,
                childList: true,
                subtree: true,
                attributeFilter: ['data-theme', 'style']
            });
        });
    }
})();