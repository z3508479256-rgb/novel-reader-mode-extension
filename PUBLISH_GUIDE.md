# 发布指引（给作者）

## 一、你要初始化 Git 仓库的文件夹

你应该初始化 Git 仓库的文件夹是：

`c:\$WinREAgent\st\jiuguan\novel-reader-mode-extension`

不是它的上一级：

- `c:\$WinREAgent\st\jiuguan`

也不是把它再额外包进一个新子文件夹。

## 二、发布后的仓库根目录必须长这样

你的 Git 仓库首页打开后，第一层就应该直接看到这些文件：

- `manifest.json`
- `index.js`
- `style.css`
- `README.md`
- `PUBLISH_GUIDE.md`
- `CHANGELOG.md`
- `LICENSE`

如果 GitHub 仓库首页第一层看不到 `manifest.json`，那这个仓库就不符合 SillyTavern 第三方扩展的安装要求。

## 三、在本机初始化仓库的推荐步骤

在终端进入下面这个目录：

`c:\$WinREAgent\st\jiuguan\novel-reader-mode-extension`

然后依次执行：

```powershell
git init
git add .
git commit -m "Initial release of novel reader mode"
git branch -M main
git remote add origin 你的仓库地址
git push -u origin main
```

## 四、发布前检查清单

发布前请逐项确认：

1. `manifest.json`、`index.js`、`style.css` 都在仓库根目录
2. `manifest.json` 的 `js` 字段是 `index.js`
3. `manifest.json` 的 `css` 字段是 `style.css`
4. `manifest.json` 的版本号已经更新
5. 你推送到远程仓库的是当前这个文件夹，而不是上级目录

## 五、给 SillyTavern 安装时的正确理解

SillyTavern 用 Git URL 安装扩展时，会：

1. 把仓库 clone 到扩展目录
2. 直接读取克隆结果根目录下的 `manifest.json`
3. 按 `manifest.json` 中的 `js` / `css` 加载扩展

所以只要仓库根目录不对，扩展就会“不显示”或者“安装后没有出现在列表里”。

## 六、版本更新流程

1. 修改扩展文件
2. 更新 `manifest.json` 的版本号
3. 更新 `CHANGELOG.md`
4. 提交到 Git
5. 推送到远程仓库

## 七、常见错误排查

- 安装后不显示：先检查远程仓库首页第一层有没有 `manifest.json`
- 扩展加载失败：检查 `manifest.json` 中的 `js` / `css` 文件名是否和实际文件一致
- 安装的是错误仓库：检查你填入酒馆的 URL 是否正好指向这个扩展仓库
- 代码运行报错：再检查 `index.js` 里的第三方扩展相对路径是否正确
