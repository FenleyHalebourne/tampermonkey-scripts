# Tampermonkey Scripts

该项目用于存放一些油猴脚本（Tampermonkey User Scripts）。

## 脚本列表

### doubao-dark-theme

豆包（doubao.com）聊天页面强制深色主题脚本。将页面的 `data-theme` 属性强制设为 `dark`，并覆盖字体颜色为白色，适用于新版豆包深色模式不生效的场景。

- 匹配地址：`https://www.doubao.com/chat` 及子路径
- 自动监听页面变化，防止被页面脚本重置主题
