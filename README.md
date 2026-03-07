# 小说模式（SillyTavern 第三方扩展）

一个可分享、可通过 Git URL 导入的 SillyTavern 第三方扩展，用于把聊天界面切换成更接近小说阅读器的阅读模式。  
本扩展以“第三方扩展仓库”形式发布，不直接修改 SillyTavern 核心源码，便于分享、安装和更新。

## 这个仓库最重要的规则

**发布时，必须把当前这个文件夹本身作为 Git 仓库根目录。**

正确做法：

- 仓库根目录直接看到 `manifest.json`
- 仓库根目录直接看到 `index.js`
- 仓库根目录直接看到 `style.css`

错误做法：

- 仓库根目录下面再套一层 `novel-reader-mode-extension/`
- 让 `manifest.json` 变成 `novel-reader-mode-extension/manifest.json`

SillyTavern 的 Git 安装逻辑会直接读取“克隆后的仓库根目录”中的 `manifest.json`。  
如果仓库根目录里没有这个文件，扩展就算克隆成功，也不会正常出现在扩展列表里。

## 当前仓库结构

- `manifest.json`：扩展清单，酒馆通过它识别扩展
- `index.js`：扩展主逻辑
- `style.css`：扩展样式
- `README.md`：仓库说明
- `PUBLISH_GUIDE.md`：发布步骤说明
- `CHANGELOG.md`：版本记录
- `LICENSE`：许可证

## 已实现的主要能力

- 小说阅读模式覆盖层
- 左右分页阅读与竖向阅读
- 多种翻页效果
- 章节目录
- 阅读背景与排版设置
- 自定义字体与背景资源保存
- HTML / EPUB 导出
- 阅读菜单、顶栏底栏隐藏控制

## 安装方式

1. 把当前文件夹作为独立 Git 仓库发布到 GitHub 或其他 Git 服务。
2. 在 SillyTavern 中打开“扩展 → 管理扩展 → 安装扩展”。
3. 粘贴仓库 URL 并安装。
4. 安装完成后刷新页面。
5. 在扩展列表中查找 `小说模式`。

## 不显示时先检查什么

优先检查下面三项：

1. 仓库根目录是否直接包含 `manifest.json`
2. 仓库根目录中的 `manifest.json` 是否指向 `index.js` 与 `style.css`
3. 你安装的是否真的是这个文件夹对应的仓库，而不是它的上级目录仓库

## 兼容说明

- 当前导入路径按 `third-party/<extension>/index.js` 层级编写
- 如果 SillyTavern 前端 API 或目录结构变化，需要同步更新 `index.js`
- 发布新版本时，请同步更新 `manifest.json` 和 `CHANGELOG.md`
