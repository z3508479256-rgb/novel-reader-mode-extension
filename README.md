# Novel Reader Mode（SillyTavern 第三方扩展）

一个可分享、可导入的 SillyTavern 第三方扩展，用于把聊天界面切换成小说阅读模式。  
本扩展不修改酒馆核心源码，适合公开分发和长期维护。

## 功能特性

- 上下滚动阅读（小说流）
- 左右单页翻页
- 翻页动画：覆盖滑动 / 淡入淡出 / 无动画
- 可调参数：字号、行距、页边距、是否显示说话人
- 一键关闭阅读模式，回到原酒馆界面

## 仓库结构（必须保持）

- `manifest.json`：扩展清单，酒馆通过它识别扩展
- `index.js`：核心逻辑（事件监听、UI 注入、阅读层渲染）
- `style.css`：阅读样式与翻页动画
- `CHANGELOG.md`：版本更新记录
- `LICENSE`：开源许可证（MIT）
- `PUBLISH_GUIDE.md`：发布和分享流程说明

## 安装方式（Git 导入）

1. 把本目录作为仓库根目录上传到 GitHub/GitLab。
2. 在 SillyTavern 打开：扩展 → 管理扩展 → 安装扩展。
3. 粘贴仓库 URL 并安装。
4. 刷新页面后，在扩展设置中找到 `Novel Reader Mode / 小说阅读模式`。

## 使用方式

1. 在扩展面板里选择阅读方式和翻页动画。
2. 点击“打开阅读模式”进入阅读界面。
3. 点击“关闭阅读模式”恢复酒馆默认界面。

## 兼容与维护说明

- 当前导入路径按 `third-party/<extension>/index.js` 层级编写。
- 如 SillyTavern 前端 API 或事件名变更，需要同步更新 `index.js`。
- 发布新版本时，请同步更新 `manifest.json` 的版本号和 `CHANGELOG.md`。
