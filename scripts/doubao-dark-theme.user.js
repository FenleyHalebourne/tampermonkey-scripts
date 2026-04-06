// ==UserScript==
// @name         豆包强制深色主题
// @namespace    http://tampermonkey.net/
// @version      1.1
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

    // 立即执行一次：在 document-start 阶段，html 元素已存在，尽早修改避免闪烁
    setDarkTheme();

    // 使用 MutationObserver 持续监听 data-theme 属性的变化
    // 如果被页面脚本或用户操作改回 light，则再次强制设为 dark
    const observer = new MutationObserver((mutations) => {
        for (const mutation of mutations) {
            if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
                const currentTheme = document.documentElement.getAttribute('data-theme');
                if (currentTheme !== 'dark') {
                    setDarkTheme();
                }
                break; // 只需处理一次属性变化即可
            }
        }
    });

    // 开始观察 html 元素的属性变化
    if (document.documentElement) {
        observer.observe(document.documentElement, { attributes: true });
    } else {
        // 防御性代码：正常情况下不会执行，但确保万无一失
        document.addEventListener('DOMContentLoaded', () => {
            observer.observe(document.documentElement, { attributes: true });
        });
    }

    // 可选：对于极端情况（例如页面完全重新构建了 html 节点），重新绑定观察者
    // 但通常不会发生，因为 document.documentElement 是持久的
})();