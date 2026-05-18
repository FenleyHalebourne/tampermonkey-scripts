// ==UserScript==
// @name         豆包强制深色主题
// @namespace    http://tampermonkey.net/
// @version      1.2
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
        `;
        document.documentElement.appendChild(style);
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
                        if (node.querySelectorAll) {
                            node.querySelectorAll('[style*="--md-box-color-fg"]').forEach(el => {
                                el.style.setProperty('--md-box-color-fg', 'rgb(255, 255, 255)', 'important');
                                el.style.setProperty('--md-box-color-syntax-text', 'rgb(255, 255, 255 / 85%)', 'important');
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