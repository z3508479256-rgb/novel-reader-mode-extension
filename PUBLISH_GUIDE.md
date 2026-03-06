# 发布指引（给作者）

## 1) 发布前检查

- 确认 `manifest.json`、`index.js`、`style.css` 在仓库根目录。
- 确认 `manifest.json` 的 `version` 已更新。
- 在 `CHANGELOG.md` 追加本次更新内容。
- 本地安装测试一次（通过 Git URL 或本地目录）确保可加载。

## 2) 仓库准备建议

- 仓库名建议：`novel-reader-mode-extension`
- 将本目录文件直接作为仓库根目录内容，不要再套一层子文件夹。
- 在仓库 README 中写明支持的 SillyTavern 版本范围（可选）。

## 3) 用户安装方式（你可以直接复制给用户）

1. 打开 SillyTavern → 扩展 → 管理扩展 → 安装扩展。  
2. 粘贴仓库 URL。  
3. 点击安装并刷新页面。  
4. 在扩展设置中找到 `Novel Reader Mode / 小说阅读模式`。

## 4) 版本更新流程

1. 修改代码。
2. 更新 `manifest.json` 的版本号（例如 `1.0.0` → `1.1.0`）。
3. 更新 `CHANGELOG.md`。
4. 提交并打标签（可选）：`v1.1.0`。

## 5) 常见错误排查

- 安装后不显示：检查仓库根目录是否存在 `manifest.json`。
- 扩展加载失败：检查 `manifest.json` 的 `js`/`css` 文件名是否对应。
- 运行报错：检查 `index.js` 里第三方扩展的导入路径是否正确。
