/* ▼▼▼ 第三方扩展路径修正：Git 安装目录比内置扩展多一层 third-party ▼▼▼ */
import { chat, eventSource, event_types, saveSettingsDebounced, characters, this_chid, getThumbnailUrl } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { download } from '../../../utils.js';

/* ▼▼▼ 本地测试版：常量与默认配置（仅用于先验证体验） ▼▼▼ */
const EXTENSION_KEY = 'novelReaderDev';
const CONTAINER_ID = 'novel_reader_dev_container';
const OVERLAY_ID = 'novel_reader_dev_overlay';
const DEFAULT_SETTINGS = {
    viewMode: 'paging', // vertical | paging
    pageEffect: 'slide', // slide | fade | none
    showNames: false,
    chapterMode: true,
    chapterGrouping: 'pair', // pair | fixed
    roundsPerChapter: 1,
    mergeMessagesAsBook: false,
    hideTopBarInFullscreen: false,
    hideBottomBarInFullscreen: false,
    readerLayout: 'bubble', // bubble | classic
    activeBackgroundId: 'preset-dark',
    backgroundLibrary: [],
    immersiveTextOnly: false,
    fontSize: 20,
    lineHeight: 1.8,
    paragraphSpacing: 14,
    letterSpacing: 0,
    pagePadding: 20,
    showAvatars: false,
    avatarPosition: 'left', // left | right | top | inline
    avatarSize: 34,
    avatarRadius: 999,
    customCss: '',
    fontLibrary: [],
    activeFontId: 'font-system',
    exportedAppTipsLevel: 'detailed',
    textAlign: 'left', // left | justify
    firstLineIndent: 0,
    contentWidth: 920,
};

let currentPageIndex = 0;
let wheelLocked = false;
let touchStartX = 0;
let touchStartY = 0;
let touchStartTime = 0;
let touching = false;
let currentReaderModel = { pages: [], chapters: [], chapterToPageMap: [] };
let pageTransitioning = false;
let queuedPageStep = 0;
const imageLuminanceCache = new Map();
let viewportSyncBound = false;

/* ▼▼▼ 本地测试版：设置初始化与兜底 ▼▼▼ */
function ensureSettings() {
    if (!extension_settings[EXTENSION_KEY] || typeof extension_settings[EXTENSION_KEY] !== 'object') {
        extension_settings[EXTENSION_KEY] = { ...DEFAULT_SETTINGS };
    }
    const settings = extension_settings[EXTENSION_KEY];
    settings.viewMode = ['vertical', 'paging'].includes(settings.viewMode) ? settings.viewMode : DEFAULT_SETTINGS.viewMode;
    settings.pageEffect = ['slide', 'fade', 'none'].includes(settings.pageEffect) ? settings.pageEffect : DEFAULT_SETTINGS.pageEffect;
    settings.showNames = Boolean(settings.showNames);
    settings.chapterMode = settings.chapterMode !== false;
    settings.chapterGrouping = ['pair', 'fixed'].includes(settings.chapterGrouping) ? settings.chapterGrouping : DEFAULT_SETTINGS.chapterGrouping;
    settings.roundsPerChapter = Number.isFinite(Number(settings.roundsPerChapter)) ? Number(settings.roundsPerChapter) : DEFAULT_SETTINGS.roundsPerChapter;
    settings.mergeMessagesAsBook = Boolean(settings.mergeMessagesAsBook);
    settings.hideTopBarInFullscreen = Boolean(settings.hideTopBarInFullscreen);
    settings.hideBottomBarInFullscreen = Boolean(settings.hideBottomBarInFullscreen);
    settings.readerLayout = ['bubble', 'classic'].includes(settings.readerLayout) ? settings.readerLayout : DEFAULT_SETTINGS.readerLayout;
    settings.activeBackgroundId = String(settings.activeBackgroundId ?? DEFAULT_SETTINGS.activeBackgroundId);
    settings.backgroundLibrary = Array.isArray(settings.backgroundLibrary)
        ? settings.backgroundLibrary.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string')
        : [];
    /* ▼▼▼ 本地测试版：统一背景图库（内置+上传）初始化 ▼▼▼ */
    const hasPreset = settings.backgroundLibrary.some(item => String(item.id).startsWith('preset-'));
    if (!hasPreset) {
        settings.backgroundLibrary = [
            { id: 'preset-dark', name: '黑色', type: 'preset', presetKind: 'dark' },
            { id: 'preset-light', name: '白色', type: 'preset', presetKind: 'light' },
            { id: 'preset-transparent', name: '透明', type: 'preset', presetKind: 'transparent' },
            ...settings.backgroundLibrary.filter(item => item.type === 'uploaded'),
        ];
    }
    if (!settings.backgroundLibrary.some(item => item.id === settings.activeBackgroundId)) {
        settings.activeBackgroundId = settings.backgroundLibrary[0]?.id || 'preset-dark';
    }
    settings.immersiveTextOnly = Boolean(settings.immersiveTextOnly);
    settings.fontSize = Number.isFinite(Number(settings.fontSize)) ? Number(settings.fontSize) : DEFAULT_SETTINGS.fontSize;
    settings.lineHeight = Number.isFinite(Number(settings.lineHeight)) ? Number(settings.lineHeight) : DEFAULT_SETTINGS.lineHeight;
    settings.paragraphSpacing = Number.isFinite(Number(settings.paragraphSpacing)) ? Number(settings.paragraphSpacing) : DEFAULT_SETTINGS.paragraphSpacing;
    settings.letterSpacing = Number.isFinite(Number(settings.letterSpacing)) ? Number(settings.letterSpacing) : DEFAULT_SETTINGS.letterSpacing;
    settings.pagePadding = Number.isFinite(Number(settings.pagePadding)) ? Number(settings.pagePadding) : DEFAULT_SETTINGS.pagePadding;
    settings.showAvatars = Boolean(settings.showAvatars);
    settings.avatarPosition = ['left', 'right', 'top', 'inline'].includes(settings.avatarPosition) ? settings.avatarPosition : DEFAULT_SETTINGS.avatarPosition;
    settings.avatarSize = Number.isFinite(Number(settings.avatarSize)) ? Number(settings.avatarSize) : DEFAULT_SETTINGS.avatarSize;
    settings.avatarRadius = Number.isFinite(Number(settings.avatarRadius)) ? Number(settings.avatarRadius) : DEFAULT_SETTINGS.avatarRadius;
    settings.customCss = typeof settings.customCss === 'string' ? settings.customCss : DEFAULT_SETTINGS.customCss;
    settings.exportedAppTipsLevel = ['simple', 'detailed'].includes(settings.exportedAppTipsLevel) ? settings.exportedAppTipsLevel : DEFAULT_SETTINGS.exportedAppTipsLevel;
    settings.textAlign = ['left', 'justify'].includes(settings.textAlign) ? settings.textAlign : DEFAULT_SETTINGS.textAlign;
    settings.firstLineIndent = Number.isFinite(Number(settings.firstLineIndent)) ? Number(settings.firstLineIndent) : DEFAULT_SETTINGS.firstLineIndent;
    settings.contentWidth = Number.isFinite(Number(settings.contentWidth)) ? Number(settings.contentWidth) : DEFAULT_SETTINGS.contentWidth;
    settings.roundsPerChapter = Math.max(1, Math.min(20, settings.roundsPerChapter || 1));
    settings.fontLibrary = Array.isArray(settings.fontLibrary)
        ? settings.fontLibrary.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string')
        : [];
    if (!settings.fontLibrary.some(item => item.id === 'font-system')) {
        settings.fontLibrary.unshift({
            id: 'font-system',
            name: '系统默认',
            family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
            type: 'preset',
        });
    }
    if (!settings.fontLibrary.some(item => item.id === settings.activeFontId)) {
        settings.activeFontId = 'font-system';
    }
    return settings;
}

/* ▼▼▼ 本地测试版：文本安全处理 ▼▼▼ */
function escapeHtml(text) {
    return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll('\'', '&#39;');
}

/* ▼▼▼ 本地测试版：轻量提示工具，避免无提示操作 ▼▼▼ */
function notify(message, type = 'info') {
    if (globalThis.toastr?.[type]) {
        globalThis.toastr[type](message);
        return;
    }
    console[type === 'error' ? 'error' : 'log']('[NovelReaderDev]', message);
}

/* ▼▼▼ 阅读模式：头像与字体工具函数（支持持久化设置） ▼▼▼ */
function normalizeUrl(input) {
    const value = String(input || '').trim();
    if (!value) return '';
    try {
        return new URL(value, location.origin).toString();
    } catch {
        return value;
    }
}

/* ▼▼▼ 阅读模式：头像兜底（优先消息头像，缺失时回退到酒馆当前头像） ▼▼▼ */
function getDefaultAvatarByRole(isUser) {
    if (!isUser) {
        const currentChar = Number.isInteger(this_chid) ? characters?.[this_chid] : null;
        if (currentChar?.avatar) {
            return getThumbnailUrl('avatar', currentChar.avatar);
        }
    }
    const selector = isUser
        ? '.mes[is_user="true"] .mesAvatarWrapper .avatar img'
        : '.mes[is_user="false"][is_system="false"] .mesAvatarWrapper .avatar img';
    const imgs = document.querySelectorAll(selector);
    const lastImg = imgs.length ? imgs[imgs.length - 1] : null;
    const src = lastImg?.getAttribute('src') || '';
    return src ? normalizeUrl(src) : '';
}

function resolveMessageAvatar(msg, isUser) {
    const candidates = [
        msg?.force_avatar,
        msg?.original_avatar,
        msg?.avatar,
        msg?.extra?.avatar,
        msg?.extra?.image,
    ].filter(Boolean);

    const raw = candidates[0] || '';
    if (!raw) return getDefaultAvatarByRole(isUser);
    if (/^(data:|https?:|blob:)/i.test(raw)) return raw;
    if (raw.startsWith('/')) return raw;
    if (raw.startsWith('characters/') || raw.startsWith('User Avatars/')) return `/${raw}`;
    return normalizeUrl(raw) || getDefaultAvatarByRole(isUser);
}

function getActiveFont(settings) {
    return settings.fontLibrary.find(item => item.id === settings.activeFontId)
        || settings.fontLibrary.find(item => item.id === 'font-system')
        || { id: 'font-system', name: '系统默认', family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif', type: 'preset' };
}

function buildFontFaceCss(settings) {
    const active = getActiveFont(settings);
    if (!active || active.id === 'font-system') return '';
    const src = active.type === 'uploaded' ? active.dataUrl : active.url;
    if (!src) return '';
    return `
@font-face {
    font-family: "${active.family}";
    src: url("${src}");
    font-display: swap;
}`;
}

function applyCustomCss() {
    const settings = ensureSettings();
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) return;
    const styleId = 'novel_reader_dev_custom_css';
    let styleTag = document.getElementById(styleId);
    if (!styleTag) {
        styleTag = document.createElement('style');
        styleTag.id = styleId;
        document.head.appendChild(styleTag);
    }
    styleTag.textContent = `
/* ▼▼▼ 用户自定义 CSS（阅读模式） ▼▼▼ */
${String(settings.customCss || '')}
`;
}

async function estimateImageLuminance(url) {
    if (!url) return null;
    if (imageLuminanceCache.has(url)) return imageLuminanceCache.get(url);
    const result = await new Promise((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = 16;
                canvas.height = 16;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (!ctx) return resolve(null);
                ctx.drawImage(img, 0, 0, 16, 16);
                const { data } = ctx.getImageData(0, 0, 16, 16);
                let total = 0;
                for (let i = 0; i < data.length; i += 4) {
                    const r = data[i] / 255;
                    const g = data[i + 1] / 255;
                    const b = data[i + 2] / 255;
                    total += 0.2126 * r + 0.7152 * g + 0.0722 * b;
                }
                resolve(total / (data.length / 4));
            } catch {
                resolve(null);
            }
        };
        img.onerror = () => resolve(null);
        img.src = url;
    });
    imageLuminanceCache.set(url, result);
    return result;
}

function getExportAppTips() {
    return `
用途说明：
- 导出仅用于把聊天记录放到外部阅读 App 阅读，不支持回导入酒馆继续对话。
- 更推荐 EPUB：目录/分页更稳定，适合长文阅读和书架管理。
- EPUB 中的美化是静态排版，不支持酒馆内的交互行为（按钮/菜单/实时逻辑不会保留）。
- 推荐阅读 App：小米多看、Reeden。`;
}

/* ▼▼▼ 本地测试版：把正文格式化为段落，支持段间距调节 ▼▼▼ */
function formatBookTextHtml(text) {
    const paragraphs = String(text || '')
        .split(/\n{2,}/)
        .map(item => item.trim())
        .filter(Boolean);

    if (paragraphs.length === 0) {
        return '';
    }

    return paragraphs
        .map(paragraph => `<p>${escapeHtml(paragraph).replaceAll('\n', '<br>')}</p>`)
        .join('');
}

function renderAvatarStripHtml(page, settings) {
    if (!settings.showAvatars) return '';
    const avatarUrl = page?.speakerAvatarUrl || '';
    if (!avatarUrl) return '';
    return `
<div class="novel-reader-dev-avatar-strip">
    <div class="novel-reader-dev-avatar-item ${page?.isUser ? 'is-user' : 'is-char'}">
        <div class="avatar">
            <img class="novel-reader-dev-avatar" src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(page?.chapterSpeaker || '')}">
        </div>
    </div>
</div>`;
}

/* ▼▼▼ 本地测试版：导出内容渲染（沿用当前阅读设置） ▼▼▼ */
function buildExportCss(settings) {
    const isClassic = settings.readerLayout === 'classic';
    const activeBg = getBackgroundById(settings, settings.activeBackgroundId);
    const textColor = activeBg?.presetKind === 'light' ? '#222' : '#e9ecf5';
    const bodyBg = isClassic && activeBg?.presetKind === 'light' ? '#f5f5f5' : '#10131b';
    const bubbleBg = isClassic ? 'transparent' : 'rgba(255,255,255,0.04)';
    const bubbleBorder = isClassic ? '0' : '1px solid rgba(255,255,255,0.10)';

    const fontFaceCss = buildFontFaceCss(settings);
    const activeFont = getActiveFont(settings);
    return `
        ${fontFaceCss}
        body {
            margin: 0;
            padding: 24px;
            color: ${textColor};
            background: ${bodyBg};
            font-size: ${settings.fontSize}px;
            line-height: ${settings.lineHeight};
            letter-spacing: ${settings.letterSpacing}px;
            font-family: ${activeFont.family};
        }
        .chapter {
            margin: 0 auto 20px auto;
            max-width: ${settings.contentWidth}px;
            border-radius: 12px;
            background: ${bubbleBg};
            border: ${bubbleBorder};
            padding: ${settings.pagePadding}px;
        }
        .chapter h2 {
            margin: 0 0 14px 0;
            font-size: ${Math.round(settings.fontSize * 1.18)}px;
            line-height: 1.2;
        }
        .speaker {
            margin: 0 0 10px 0;
            font-size: 0.85em;
            opacity: 0.75;
        }
        .avatars {
            display: flex;
            gap: 8px;
            margin: 0 0 12px 0;
        }
        .avatars img {
            width: ${settings.avatarSize}px;
            height: ${settings.avatarSize}px;
            border-radius: ${settings.avatarRadius}px;
            object-fit: cover;
        }
        .content p {
            margin: 0 0 ${settings.paragraphSpacing}px 0;
            text-align: ${settings.textAlign};
            text-indent: ${settings.firstLineIndent}em;
        }
        .content p:last-child {
            margin-bottom: 0;
        }
    `;
}

function buildExportBodyHtml(settings) {
    const model = buildReaderModel();
    const chapters = model.chapters || [];

    return chapters.map((chapter, chapterIndex) => {
        const chapterText = chapter.entries.map(entry => {
            if (settings.mergeMessagesAsBook || settings.showAvatars) return entry.text;
            return `${entry.name}\n${entry.text}`;
        }).join('\n\n');

        const speaker = [...new Set(chapter.entries.map(entry => entry.name).filter(Boolean))].join(' / ');
        const avatars = chapter.entries
            .filter(entry => entry.avatarUrl)
            .filter((entry, idx, arr) => arr.findIndex(item => item.avatarUrl === entry.avatarUrl) === idx);
        return `
            <section class="chapter">
                <h2>${escapeHtml(chapter.title || `第 ${chapterIndex + 1} 章`)}</h2>
                ${settings.showNames && !settings.showAvatars ? `<div class="speaker">${escapeHtml(speaker)}</div>` : ''}
                ${settings.showAvatars ? `<div class="avatars">${avatars.map(item => `<img src="${escapeHtml(item.avatarUrl)}" alt="${escapeHtml(item.name || '')}" />`).join('')}</div>` : ''}
                <div class="content">${formatBookTextHtml(chapterText)}</div>
            </section>
        `;
    }).join('\n');
}

function exportAsHtml() {
    const settings = ensureSettings();
    const css = buildExportCss(settings);
    const body = buildExportBodyHtml(settings);
    const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Novel Reader Export</title>
<style>${css}</style>
</head>
<body>${body}</body>
</html>`;
    const fileName = `novel-reader-export-${Date.now()}.html`;
    download(html, fileName, 'text/html;charset=utf-8');
    notify(`HTML 已导出。\n${getExportAppTips()}`, 'success');
}

async function exportAsEpub() {
    const settings = ensureSettings();
    if (!('JSZip' in globalThis)) {
        /* ▼▼▼ 第三方扩展路径修正：EPUB 依赖从 public/lib 加载 ▼▼▼ */
        await import('../../../../lib/jszip.min.js');
    }
    const zip = new globalThis.JSZip();

    const chapters = buildReaderModel().chapters || [];
    const css = buildExportCss(settings);
    const chapterFiles = chapters.map((chapter, chapterIndex) => {
        const chapterText = chapter.entries.map(entry => {
            if (settings.mergeMessagesAsBook) return entry.text;
            return `${entry.name}\n${entry.text}`;
        }).join('\n\n');
        const speaker = [...new Set(chapter.entries.map(entry => entry.name).filter(Boolean))].join(' / ');
        const body = `
            <section class="chapter">
                <h2>${escapeHtml(chapter.title || `第 ${chapterIndex + 1} 章`)}</h2>
                ${settings.showNames ? `<div class="speaker">${escapeHtml(speaker)}</div>` : ''}
                <div class="content">${formatBookTextHtml(chapterText)}</div>
            </section>
        `;
        return {
            fileName: `chapter-${chapterIndex + 1}.xhtml`,
            title: chapter.title || `第 ${chapterIndex + 1} 章`,
            content: `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" lang="zh-CN">
<head><meta charset="UTF-8"/><title>${escapeHtml(chapter.title || `第 ${chapterIndex + 1} 章`)}</title><link rel="stylesheet" href="style.css"/></head>
<body>${body}</body></html>`,
        };
    });

    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    zip.folder('META-INF')?.file('container.xml', `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>`);

    const oebps = zip.folder('OEBPS');
    oebps?.file('style.css', css);
    chapterFiles.forEach(ch => oebps?.file(ch.fileName, ch.content));

    const manifestItems = chapterFiles.map((ch, i) => `<item id="c${i + 1}" href="${ch.fileName}" media-type="application/xhtml+xml"/>`).join('\n');
    const spineItems = chapterFiles.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('\n');
    const navItems = chapterFiles.map((ch, i) => `<li><a href="${ch.fileName}">${escapeHtml(ch.title || `第 ${i + 1} 章`)}</a></li>`).join('\n');

    oebps?.file('nav.xhtml', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="zh-CN">
<head><meta charset="UTF-8"/><title>目录</title></head>
<body><nav epub:type="toc" id="toc"><ol>${navItems}</ol></nav></body></html>`);

    oebps?.file('content.opf', `<?xml version="1.0" encoding="UTF-8"?>
<package version="3.0" xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:uuid:${Date.now()}</dc:identifier>
    <dc:title>Novel Reader Export</dc:title>
    <dc:language>zh-CN</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="style" href="style.css" media-type="text/css"/>
    ${manifestItems}
  </manifest>
  <spine>
    ${spineItems}
  </spine>
</package>`);

    const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
    const fileName = `novel-reader-export-${Date.now()}.epub`;
    download(blob, fileName, 'application/epub+zip');
    notify(`EPUB 已导出。\n${getExportAppTips()}`, 'success');
}

/* ▼▼▼ 本地测试版：把聊天拆成“可翻页片段”（防止一条超长消息导致只能竖滑） ▼▼▼ */
function splitMessageIntoPages(text, approxSize = 800) {
    const raw = String(text || '').trim();
    if (!raw) return [];
    if (raw.length <= approxSize) return [raw];

    const chunks = [];
    let start = 0;
    while (start < raw.length) {
        let end = Math.min(start + approxSize, raw.length);

        // 优先在换行或中文句号处分段，提升阅读体验
        const softBreakIndex = Math.max(
            raw.lastIndexOf('\n', end),
            raw.lastIndexOf('。', end),
            raw.lastIndexOf('！', end),
            raw.lastIndexOf('？', end),
            raw.lastIndexOf('.', end),
        );
        if (softBreakIndex > start + Math.floor(approxSize * 0.45)) {
            end = softBreakIndex + 1;
        }
        chunks.push(raw.slice(start, end).trim());
        start = end;
    }
    return chunks.filter(Boolean);
}

/* ▼▼▼ 本地测试版：生成阅读模型（章节、目录、分页映射） ▼▼▼ */
function getBaseMessages() {
    return chat
        .filter(item => item && !item.is_system && typeof item.mes === 'string' && item.mes.trim() && item.mes.trim() !== '...')
        .map(item => ({
            name: item.name || (item.is_user ? '你' : '角色'),
            text: item.mes.trim(),
            isUser: Boolean(item.is_user),
            avatarUrl: resolveMessageAvatar(item, Boolean(item.is_user)),
        }));
}

function buildChapters(messages, settings) {
    if (!settings.chapterMode) {
        return messages.map((msg, idx) => ({
            title: `第 ${idx + 1} 章`,
            entries: [msg],
        }));
    }

    /* ▼▼▼ 先把消息组织成“轮次”：user 开始，到下一条 user 前结束 ▼▼▼ */
    const turns = [];
    let draftTurn = [];
    for (const msg of messages) {
        if (msg.isUser && draftTurn.length > 0) {
            turns.push(draftTurn);
            draftTurn = [msg];
        } else {
            draftTurn.push(msg);
        }
    }
    if (draftTurn.length > 0) turns.push(draftTurn);

    /* ▼▼▼ 章节策略：1轮1章，或每 N 轮一章 ▼▼▼ */
    const roundsPerChapter = settings.chapterGrouping === 'fixed'
        ? Math.max(1, Number(settings.roundsPerChapter) || 1)
        : 1;
    const chapters = [];
    for (let i = 0; i < turns.length; i += roundsPerChapter) {
        const group = turns.slice(i, i + roundsPerChapter).flat();
        chapters.push({ entries: group });
    }

    return chapters.map((item, idx) => ({
        title: `第 ${idx + 1} 章`,
        entries: item.entries,
    }));
}

function buildReaderModel() {
    const settings = ensureSettings();
    const approxSize = settings.viewMode === 'paging' ? 700 : 1400;
    const messages = getBaseMessages();
    const chapters = buildChapters(messages, settings);

    const pages = [];
    const chapterToPageMap = [];

    chapters.forEach((chapter, chapterIdx) => {
        chapterToPageMap[chapterIdx] = pages.length;
        if (settings.showAvatars) {
            /* ▼▼▼ 显示头像时按“单条消息”分页，避免每页并排显示多头像 ▼▼▼ */
            chapter.entries.forEach((entry, entryIdx) => {
                const parts = splitMessageIntoPages(entry.text, approxSize);
                parts.forEach((part, partIdx) => {
                    pages.push({
                        chapterIndex: chapterIdx,
                        chapterTitle: chapter.title,
                        chapterSpeaker: entry.name,
                        speakerAvatarUrl: entry.avatarUrl || getDefaultAvatarByRole(entry.isUser),
                        isUser: entry.isUser,
                        text: part,
                        partIndex: partIdx + 1,
                        partTotal: parts.length,
                        showChapterTitle: entryIdx === 0 && partIdx === 0,
                        segmentLabel: `${chapterIdx + 1}-${entryIdx + 1}-${partIdx + 1}`,
                    });
                });
            });
            return;
        }

        const chapterSpeaker = [...new Set(chapter.entries.map(entry => entry.name).filter(Boolean))].join(' / ');
        const chapterText = chapter.entries.map(entry => {
            if (settings.mergeMessagesAsBook) return entry.text;
            return `${entry.name}\n${entry.text}`;
        }).join('\n\n');

        const parts = splitMessageIntoPages(chapterText, approxSize);
        parts.forEach((part, partIdx) => {
            pages.push({
                chapterIndex: chapterIdx,
                chapterTitle: chapter.title,
                chapterSpeaker,
                speakerAvatarUrl: '',
                isUser: false,
                text: part,
                partIndex: partIdx + 1,
                partTotal: parts.length,
                showChapterTitle: partIdx === 0,
                segmentLabel: `${chapterIdx + 1}-${partIdx + 1}`,
            });
        });
    });

    return { pages, chapters, chapterToPageMap };
}

/* ▼▼▼ 本地测试版：阅读层创建与开关 ▼▼▼ */
function createOverlayIfNeeded() {
    let overlay = document.getElementById(OVERLAY_ID);
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'novel-reader-dev-overlay displayNone';
    // 复用酒馆内置 swiped-events 的参数，提升移动端识别稳定性
    overlay.setAttribute('data-swipe-threshold', '3');
    overlay.setAttribute('data-swipe-unit', 'vw');
    overlay.setAttribute('data-swipe-timeout', '1100');
    overlay.innerHTML = `
        <button id="novel_reader_dev_back_btn" class="novel-reader-dev-back-btn" title="退出阅读模式">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15.4 5.4a1 1 0 0 1 0 1.4L10.2 12l5.2 5.2a1 1 0 1 1-1.4 1.4l-5.9-5.9a1 1 0 0 1 0-1.4l5.9-5.9a1 1 0 0 1 1.4 0z"></path>
            </svg>
        </button>
        <div id="novel_reader_dev_content" class="novel-reader-dev-content"></div>
        <div id="novel_reader_dev_empty" class="novel-reader-dev-empty displayNone">当前聊天还没有可阅读内容。</div>
        <div id="novel_reader_dev_toc_panel" class="novel-reader-dev-toc-panel displayNone">
            <div class="novel-reader-dev-toc-header">
                <b>章节目录</b>
                <button id="novel_reader_dev_toc_close" class="menu_button menu_button_icon">关闭目录</button>
            </div>
            <div id="novel_reader_dev_toc_list" class="novel-reader-dev-toc-list"></div>
        </div>
        <div id="novel_reader_dev_center_menu" class="novel-reader-dev-center-menu displayNone">
            <div class="novel-reader-dev-center-menu-row">
                <button id="novel_reader_dev_prev" class="menu_button menu_button_icon">上一页</button>
                <button id="novel_reader_dev_next" class="menu_button menu_button_icon">下一页</button>
                <button id="novel_reader_dev_toc" class="menu_button menu_button_icon">目录</button>
                <button id="novel_reader_dev_close" class="menu_button menu_button_icon">退出</button>
            </div>
            <div class="novel-reader-dev-center-menu-row">
                <button id="novel_reader_dev_action_toggle_topbar" class="menu_button menu_button_icon">切换顶栏</button>
                <button id="novel_reader_dev_action_toggle_bottombar" class="menu_button menu_button_icon">切换底栏</button>
                <button id="novel_reader_dev_action_toggle_names" class="menu_button menu_button_icon">切换名字</button>
                <button id="novel_reader_dev_action_toggle_avatars" class="menu_button menu_button_icon">切换头像</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);
    bindOverlayEvents(overlay);
    return overlay;
}

function openReader() {
    /* ▼▼▼ 移动端兜底：打开阅读前强制从面板同步一次设置 ▼▼▼ */
    syncSettingsFromPanel();
    const overlay = createOverlayIfNeeded();
    overlay.classList.remove('displayNone');
    document.body.classList.add('novel-reader-dev-open');
    applyFullscreenVisibility();
    applyReaderVisualMode();
    refreshReaderMenuLabels();
    applyCustomCss();
    renderReader({ resetPage: false });
    bindViewportSync();
}

function syncSettingsFromPanel() {
    const settings = ensureSettings();
    const get = (id) => document.getElementById(id);
    const viewMode = get('novel_reader_dev_view_mode');
    const pageEffect = get('novel_reader_dev_page_effect');
    const readerLayout = get('novel_reader_dev_reader_layout');
    const chapterMode = get('novel_reader_dev_chapter_mode');
    const chapterGrouping = get('novel_reader_dev_chapter_grouping');
    const roundsPerChapter = get('novel_reader_dev_rounds_per_chapter');
    const mergeBook = get('novel_reader_dev_merge_book');
    const showAvatars = get('novel_reader_dev_show_avatars');
    const hideTopBar = get('novel_reader_dev_hide_topbar');
    const hideBottomBar = get('novel_reader_dev_hide_bottombar');
    const immersiveTextOnly = get('novel_reader_dev_immersive_text_only');
    const backgroundSelect = get('novel_reader_dev_background_select');
    const customCss = get('novel_reader_dev_custom_css');

    if (viewMode) settings.viewMode = viewMode.value;
    if (pageEffect) settings.pageEffect = pageEffect.value;
    if (readerLayout) settings.readerLayout = readerLayout.value;
    if (chapterMode) settings.chapterMode = chapterMode.checked;
    if (chapterGrouping) settings.chapterGrouping = chapterGrouping.value;
    if (roundsPerChapter) settings.roundsPerChapter = Math.max(1, Math.min(20, Number(roundsPerChapter.value) || 1));
    if (mergeBook) settings.mergeMessagesAsBook = mergeBook.checked;
    if (showAvatars) settings.showAvatars = showAvatars.checked;
    if (hideTopBar) settings.hideTopBarInFullscreen = hideTopBar.checked;
    if (hideBottomBar) settings.hideBottomBarInFullscreen = hideBottomBar.checked;
    if (immersiveTextOnly) settings.immersiveTextOnly = immersiveTextOnly.checked;
    if (backgroundSelect && backgroundSelect.value) settings.activeBackgroundId = backgroundSelect.value;
    if (customCss) settings.customCss = customCss.value;

    saveSettingsDebounced();
}

function closeReader() {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) return;
    overlay.classList.add('displayNone');
    document.body.classList.remove('novel-reader-dev-open');
    document.body.classList.remove('novel-reader-dev-hide-topbar', 'novel-reader-dev-hide-bottombar');
    unbindViewportSync();
}

/* ▼▼▼ 阅读模式：窗口变化时同步阅读层边距，确保顶栏/底栏可点 ▼▼▼ */
function syncOverlayInsetsIfOpen() {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay || overlay.classList.contains('displayNone')) return;
    const settings = ensureSettings();
    applyOverlayInsets(overlay, settings);
}

function bindViewportSync() {
    if (viewportSyncBound) return;
    viewportSyncBound = true;
    window.addEventListener('resize', syncOverlayInsetsIfOpen);
    window.visualViewport?.addEventListener('resize', syncOverlayInsetsIfOpen);
}

function unbindViewportSync() {
    if (!viewportSyncBound) return;
    viewportSyncBound = false;
    window.removeEventListener('resize', syncOverlayInsetsIfOpen);
    window.visualViewport?.removeEventListener('resize', syncOverlayInsetsIfOpen);
}

/* ▼▼▼ 本地测试版：全屏可见性控制（顶栏/底栏） ▼▼▼ */
function applyFullscreenVisibility() {
    const settings = ensureSettings();
    const overlay = document.getElementById(OVERLAY_ID);
    const isOpen = overlay && !overlay.classList.contains('displayNone');
    document.body.classList.toggle('novel-reader-dev-hide-topbar', Boolean(isOpen && settings.hideTopBarInFullscreen));
    document.body.classList.toggle('novel-reader-dev-hide-bottombar', Boolean(isOpen && settings.hideBottomBarInFullscreen));

    if (overlay) {
        overlay.classList.toggle('novel-reader-dev-immersive', Boolean(settings.immersiveTextOnly));
        applyOverlayInsets(overlay, settings);
    }
}

/* ▼▼▼ 阅读模式：精确计算顶栏/底栏可交互区域，避免被阅读层拦截 ▼▼▼ */
function getVisibleRect(selector) {
    const el = document.querySelector(selector);
    if (!el) return null;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return null;
    const rect = el.getBoundingClientRect();
    if (!rect || rect.height <= 0 || rect.width <= 0) return null;
    return rect;
}

function applyOverlayInsets(overlay, settings) {
    const topRects = [getVisibleRect('#top-bar'), getVisibleRect('#top-settings-holder')].filter(Boolean);
    const bottomRects = [getVisibleRect('#form_sheld'), getVisibleRect('#send_form')].filter(Boolean);
    const topOffset = settings.hideTopBarInFullscreen ? 0 : (topRects.length ? Math.max(...topRects.map(rect => rect.bottom)) : 0);
    const bottomOffset = settings.hideBottomBarInFullscreen
        ? 0
        : (bottomRects.length ? Math.max(0, window.innerHeight - Math.min(...bottomRects.map(rect => rect.top))) : 0);
    overlay.style.top = `${Math.max(0, Math.round(topOffset))}px`;
    overlay.style.bottom = `${Math.max(0, Math.round(bottomOffset))}px`;
    /* ▼▼▼ 统一高层级，避免小屏布局下被页面其他层遮挡 ▼▼▼ */
    overlay.style.zIndex = '52000';
}

function refreshReaderMenuLabels() {
    const settings = ensureSettings();
    const topBtn = document.getElementById('novel_reader_dev_action_toggle_topbar');
    const bottomBtn = document.getElementById('novel_reader_dev_action_toggle_bottombar');
    const nameBtn = document.getElementById('novel_reader_dev_action_toggle_names');
    const avatarBtn = document.getElementById('novel_reader_dev_action_toggle_avatars');
    if (topBtn) topBtn.textContent = settings.hideTopBarInFullscreen ? '显示顶栏' : '隐藏顶栏';
    if (bottomBtn) bottomBtn.textContent = settings.hideBottomBarInFullscreen ? '显示底栏' : '隐藏底栏';
    if (nameBtn) nameBtn.textContent = settings.showNames ? '隐藏名字' : '显示名字';
    if (avatarBtn) avatarBtn.textContent = settings.showAvatars ? '隐藏头像' : '显示头像';
}

/* ▼▼▼ 本地测试版：应用阅读布局（气泡/经典）与书籍背景 ▼▼▼ */
function getBackgroundById(settings, id) {
    return settings.backgroundLibrary.find(item => item.id === id);
}

function refreshBackgroundControls() {
    const settings = ensureSettings();
    const bgSelect = document.getElementById('novel_reader_dev_background_select');
    if (!bgSelect) {
        return;
    }

    bgSelect.innerHTML = settings.backgroundLibrary.length
        ? settings.backgroundLibrary.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || '未命名背景')}</option>`).join('')
        : '<option value="">暂无已上传背景</option>';
    bgSelect.value = settings.activeBackgroundId || '';
    bgSelect.disabled = settings.backgroundLibrary.length === 0;
}

function refreshFontControls() {
    const settings = ensureSettings();
    const fontSelect = document.getElementById('novel_reader_dev_font_select');
    if (!fontSelect) return;
    fontSelect.innerHTML = settings.fontLibrary
        .map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name)}</option>`)
        .join('');
    fontSelect.value = settings.activeFontId;
}

function applyReaderVisualMode() {
    const settings = ensureSettings();
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) {
        return;
    }
    overlay.classList.toggle('novel-reader-dev-layout-bubble', settings.readerLayout === 'bubble');
    overlay.classList.toggle('novel-reader-dev-layout-classic', settings.readerLayout === 'classic');
    const activeBg = getBackgroundById(settings, settings.activeBackgroundId);
    const presetKind = activeBg?.presetKind || 'dark';
    overlay.setAttribute('data-book-bg', presetKind);
    const activeFont = getActiveFont(settings);
    overlay.style.setProperty('--nr-dev-font-family', activeFont.family);

    /* ▼▼▼ 本地测试版：经典模式下启用图库背景（内置与上传统一） ▼▼▼ */
    if (settings.readerLayout === 'classic' && activeBg?.type === 'uploaded' && activeBg?.dataUrl) {
        overlay.style.backgroundImage = `linear-gradient(rgba(0, 0, 0, 0.16), rgba(0, 0, 0, 0.16)), url("${activeBg.dataUrl}")`;
        overlay.style.backgroundSize = 'cover';
        overlay.style.backgroundPosition = 'center center';
        overlay.style.backgroundRepeat = 'no-repeat';
    } else {
        overlay.style.backgroundImage = '';
        overlay.style.backgroundSize = '';
        overlay.style.backgroundPosition = '';
        overlay.style.backgroundRepeat = '';
    }

    /* ▼▼▼ 返回键颜色：根据背景明暗自动切换（浅底深色，深底浅色） ▼▼▼ */
    const setTone = (isLight) => overlay.setAttribute('data-back-tone', isLight ? 'dark' : 'light');
    if (presetKind === 'light') {
        setTone(true);
    } else if (activeBg?.type === 'uploaded' && activeBg?.dataUrl) {
        estimateImageLuminance(activeBg.dataUrl).then((luma) => {
            if (luma == null) return setTone(false);
            setTone(luma > 0.62);
        }).catch(() => setTone(false));
    } else {
        setTone(false);
    }
}

/* ▼▼▼ 本地测试版：渲染主流程 ▼▼▼ */
function renderReader({ resetPage = false } = {}) {
    const settings = ensureSettings();
    const overlay = createOverlayIfNeeded();
    const content = overlay.querySelector('#novel_reader_dev_content');
    const empty = overlay.querySelector('#novel_reader_dev_empty');
    const prevBtn = overlay.querySelector('#novel_reader_dev_prev');
    const nextBtn = overlay.querySelector('#novel_reader_dev_next');
    const model = buildReaderModel();
    currentReaderModel = model;
    const pages = model.pages;

    overlay.setAttribute('data-view-mode', settings.viewMode);
    overlay.classList.toggle('novel-reader-dev-book-flow', settings.mergeMessagesAsBook);
    refreshBackgroundControls();
    refreshFontControls();
    applyReaderVisualMode();
    applyCustomCss();
    applyFullscreenVisibility();
    content.style.setProperty('--nr-dev-font-size', `${settings.fontSize}px`);
    content.style.setProperty('--nr-dev-line-height', String(settings.lineHeight));
    content.style.setProperty('--nr-dev-page-padding', `${settings.pagePadding}px`);
    content.style.setProperty('--nr-dev-paragraph-spacing', `${settings.paragraphSpacing}px`);
    content.style.setProperty('--nr-dev-letter-spacing', `${settings.letterSpacing}px`);
    content.style.setProperty('--nr-dev-text-align', settings.textAlign);
    content.style.setProperty('--nr-dev-first-line-indent', `${settings.firstLineIndent}em`);
    content.style.setProperty('--nr-dev-content-width', `${settings.contentWidth}px`);

    if (!pages.length) {
        content.innerHTML = '';
        empty.classList.remove('displayNone');
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        renderTocPanel();
        return;
    }

    empty.classList.add('displayNone');
    renderTocPanel();
    if (resetPage) {
        currentPageIndex = 0;
    } else if (currentPageIndex >= pages.length) {
        currentPageIndex = pages.length - 1;
    }

    if (settings.viewMode === 'vertical') {
        renderVerticalMode(content, pages, settings);
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
    }

    renderPagingMode(content, pages, settings, { animate: false, direction: 1 });
    updatePagingControls(pages.length);
    renderTocPanel();
}

/* ▼▼▼ 本地测试版：上下滚动模式 ▼▼▼ */
function renderVerticalMode(content, pages, settings) {
    content.classList.remove('novel-reader-dev-paging');
    content.classList.add('novel-reader-dev-vertical');

    const html = pages.map((item, idx) => {
        const speakerLabel = item.chapterSpeaker || item.chapterTitle || '';
        const chapterTitle = item.showChapterTitle ? `<h2 class="novel-reader-dev-chapter-title">${escapeHtml(item.chapterTitle || `第 ${item.chapterIndex + 1} 章`)}</h2>` : '';
        const title = settings.showNames && !settings.showAvatars ? `<div class="novel-reader-dev-speaker">${escapeHtml(speakerLabel)}</div>` : '';
        const avatars = renderAvatarStripHtml(item, settings);
        return `
            <section class="novel-reader-dev-article">
                ${chapterTitle}
                ${title}
                ${avatars}
                <div class="novel-reader-dev-text">${formatBookTextHtml(item.text)}</div>
            </section>
        `;
    }).join('');

    content.innerHTML = `<div class="novel-reader-dev-scroll">${html}</div>`;
}

/* ▼▼▼ 本地测试版：左右翻页模式 ▼▼▼ */
function renderPagingMode(content, pages, settings, { animate = false, direction = 1 } = {}) {
    content.classList.remove('novel-reader-dev-vertical');
    content.classList.add('novel-reader-dev-paging');

    /* ▼▼▼ 本地测试版：受控单页翻页（一次动作只翻一页，避免直接滑到最后） ▼▼▼ */
    if (!content.querySelector('.novel-reader-dev-stage')) {
        content.innerHTML = `
            <div class="novel-reader-dev-stage"></div>
            <button class="novel-reader-dev-tap-zone left" data-step="-1" aria-label="上一页"></button>
            <button class="novel-reader-dev-tap-zone center" data-step="0" aria-label="打开阅读菜单"></button>
            <button class="novel-reader-dev-tap-zone right" data-step="1" aria-label="下一页"></button>
        `;
    }

    const stage = content.querySelector('.novel-reader-dev-stage');
    if (!stage) return;

    const current = pages[currentPageIndex];
    const pageHtml = `
        <div class="novel-reader-dev-page-inner">
            ${current.showChapterTitle ? `<h2 class="novel-reader-dev-chapter-title">${escapeHtml(current.chapterTitle || `第 ${current.chapterIndex + 1} 章`)}</h2>` : ''}
            ${settings.showNames && !settings.showAvatars ? `<div class="novel-reader-dev-speaker">${escapeHtml(current.chapterSpeaker || '')}</div>` : ''}
            ${renderAvatarStripHtml(current, settings)}
            <div class="novel-reader-dev-text">${formatBookTextHtml(current.text)}</div>
        </div>
    `;

    const oldPage = stage.querySelector('.novel-reader-dev-page');
    if (!oldPage) {
        stage.innerHTML = '';
        const page = document.createElement('div');
        page.className = 'novel-reader-dev-page';
        page.innerHTML = pageHtml;
        stage.appendChild(page);
        pageTransitioning = false;
        return;
    }

    if (settings.pageEffect === 'none' || !animate) {
        oldPage.classList.remove('nr-dev-fade-out', 'nr-dev-fade-in', 'nr-dev-slide-out-left', 'nr-dev-slide-out-right', 'nr-dev-slide-in-right', 'nr-dev-slide-in-left');
        oldPage.innerHTML = pageHtml;
        pageTransitioning = false;
        return;
    }

    const forward = direction >= 0;
    pageTransitioning = true;
    const inClass = settings.pageEffect === 'fade'
        ? 'nr-dev-fade-in'
        : (forward ? 'nr-dev-slide-in-right' : 'nr-dev-slide-in-left');
    const inDuration = settings.pageEffect === 'fade' ? 140 : 170;

    oldPage.classList.remove('nr-dev-fade-out', 'nr-dev-fade-in', 'nr-dev-slide-out-left', 'nr-dev-slide-out-right', 'nr-dev-slide-in-right', 'nr-dev-slide-in-left');
    let finished = false;
    const finish = () => {
        if (finished) return;
        finished = true;
        oldPage.classList.remove('nr-dev-fade-out', 'nr-dev-fade-in', 'nr-dev-slide-out-left', 'nr-dev-slide-out-right', 'nr-dev-slide-in-right', 'nr-dev-slide-in-left');
        pageTransitioning = false;
        if (queuedPageStep !== 0) {
            const step = queuedPageStep;
            queuedPageStep = 0;
            movePage(step);
        }
    };
    oldPage.innerHTML = pageHtml;
    void oldPage.offsetWidth;
    oldPage.classList.add(inClass);
    oldPage.addEventListener('animationend', finish, { once: true });
    setTimeout(finish, inDuration + 80);
}

/* ▼▼▼ 本地测试版：统一更新分页状态显示与按钮状态 ▼▼▼ */
function updatePagingControls(totalPages) {
    const overlay = document.getElementById(OVERLAY_ID);
    const prevBtn = overlay?.querySelector('#novel_reader_dev_prev');
    const nextBtn = overlay?.querySelector('#novel_reader_dev_next');
    if (prevBtn) prevBtn.disabled = currentPageIndex <= 0;
    if (nextBtn) nextBtn.disabled = currentPageIndex >= Math.max(0, totalPages - 1);
}

/* ▼▼▼ 本地测试版：目录渲染与跳章 ▼▼▼ */
function renderTocPanel() {
    const list = document.getElementById('novel_reader_dev_toc_list');
    if (!list) {
        return;
    }

    const chapters = currentReaderModel.chapters || [];
    if (chapters.length === 0) {
        list.innerHTML = '<div class="novel-reader-dev-toc-empty">暂无章节</div>';
        return;
    }

    list.innerHTML = chapters.map((chapter, idx) => {
        const pageIndex = currentReaderModel.chapterToPageMap?.[idx] ?? 0;
        const active = currentReaderModel.pages[currentPageIndex]?.chapterIndex === idx;
        return `
            <button class="novel-reader-dev-toc-item ${active ? 'active' : ''}" data-chapter-index="${idx}" data-page-index="${pageIndex}">
                <span>${escapeHtml(chapter.title)}</span>
            </button>
        `;
    }).join('');
}

/* ▼▼▼ 本地测试版：翻页控制 ▼▼▼ */
function movePage(step) {
    const settings = ensureSettings();
    if (settings.viewMode !== 'paging') return;
    if (pageTransitioning && step !== 0) {
        queuedPageStep = step > 0 ? 1 : -1;
        return;
    }

    const pages = currentReaderModel.pages ?? [];
    if (!pages.length) return;

    const target = Math.max(0, Math.min(pages.length - 1, currentPageIndex + step));
    if (target === currentPageIndex && step !== 0) return;
    const direction = target - currentPageIndex;
    currentPageIndex = target;

    const overlay = document.getElementById(OVERLAY_ID);
    const content = overlay?.querySelector('#novel_reader_dev_content');
    if (content) {
        renderPagingMode(content, pages, settings, { animate: step !== 0, direction });
    }
    updatePagingControls(pages.length);
    renderTocPanel();
}

function bindOverlayEvents(overlay) {
    overlay.querySelector('#novel_reader_dev_close')?.addEventListener('click', closeReader);
    overlay.querySelector('#novel_reader_dev_back_btn')?.addEventListener('click', closeReader);
    overlay.querySelector('#novel_reader_dev_toc')?.addEventListener('click', () => {
        document.getElementById('novel_reader_dev_toc_panel')?.classList.toggle('displayNone');
        renderTocPanel();
    });
    overlay.querySelector('#novel_reader_dev_prev')?.addEventListener('click', () => movePage(-1));
    overlay.querySelector('#novel_reader_dev_next')?.addEventListener('click', () => movePage(1));
    overlay.querySelector('#novel_reader_dev_toc_close')?.addEventListener('click', () => {
        document.getElementById('novel_reader_dev_toc_panel')?.classList.add('displayNone');
    });
    overlay.querySelector('#novel_reader_dev_action_toggle_topbar')?.addEventListener('click', () => {
        const settings = ensureSettings();
        settings.hideTopBarInFullscreen = !settings.hideTopBarInFullscreen;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
    });
    overlay.querySelector('#novel_reader_dev_action_toggle_bottombar')?.addEventListener('click', () => {
        const settings = ensureSettings();
        settings.hideBottomBarInFullscreen = !settings.hideBottomBarInFullscreen;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
    });
    overlay.querySelector('#novel_reader_dev_action_toggle_names')?.addEventListener('click', () => {
        const settings = ensureSettings();
        settings.showNames = !settings.showNames;
        saveSettingsDebounced();
        refreshReaderMenuLabels();
        renderReader({ resetPage: false });
    });
    overlay.querySelector('#novel_reader_dev_action_toggle_avatars')?.addEventListener('click', () => {
        const settings = ensureSettings();
        settings.showAvatars = !settings.showAvatars;
        saveSettingsDebounced();
        refreshReaderMenuLabels();
        renderReader({ resetPage: false });
    });

    overlay.addEventListener('click', (event) => {
        const settings = ensureSettings();
        const content = document.getElementById('novel_reader_dev_content');
        /* ▼▼▼ 上下滚动模式：点击屏幕正中间也可呼出菜单 ▼▼▼ */
        if (settings.viewMode === 'vertical' && content?.contains(event.target) && !event.target.closest('#novel_reader_dev_center_menu')) {
            const ratio = event.clientX / Math.max(window.innerWidth, 1);
            if (ratio >= 0.41 && ratio <= 0.59) {
                document.getElementById('novel_reader_dev_center_menu')?.classList.toggle('displayNone');
                refreshReaderMenuLabels();
                return;
            }
        }

        const tapZone = event.target.closest('.novel-reader-dev-tap-zone');
        if (tapZone) {
            const step = Number(tapZone.getAttribute('data-step') ?? 0);
            if (!Number.isNaN(step) && step === 0) {
                document.getElementById('novel_reader_dev_center_menu')?.classList.toggle('displayNone');
                refreshReaderMenuLabels();
            } else if (!Number.isNaN(step) && step !== 0) {
                movePage(step);
            }
            return;
        }
        const tocItem = event.target.closest('.novel-reader-dev-toc-item');
        if (tocItem) {
            const targetPage = Number(tocItem.getAttribute('data-page-index') ?? 0);
            if (!Number.isNaN(targetPage)) {
                currentPageIndex = targetPage;
                movePage(0);
                document.getElementById('novel_reader_dev_toc_panel')?.classList.add('displayNone');
            }
            return;
        }
        const centerMenu = document.getElementById('novel_reader_dev_center_menu');
        if (centerMenu && !centerMenu.classList.contains('displayNone')) {
            if (!centerMenu.contains(event.target) && !event.target.closest('.novel-reader-dev-tap-zone[data-step="0"]')) {
                centerMenu.classList.add('displayNone');
            }
        }
    });

    overlay.addEventListener('wheel', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') return;
        if (wheelLocked) return;
        if (Math.abs(event.deltaY) < 16) return;
        wheelLocked = true;
        movePage(event.deltaY > 0 ? 1 : -1);
        setTimeout(() => { wheelLocked = false; }, 140);
    }, { passive: true });

    /* ▼▼▼ 本地测试版：移动端核心手势（保留兜底，主逻辑由横向分页容器承担） ▼▼▼ */
    overlay.addEventListener('touchstart', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') return;
        const point = event.touches?.[0];
        if (!point) return;
        touching = true;
        touchStartX = point.clientX;
        touchStartY = point.clientY;
        touchStartTime = Date.now();
    }, { passive: true });

    overlay.addEventListener('touchmove', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging' || !touching) return;
        // 允许目录面板内部滚动，不拦截
        if (event.target instanceof Element && event.target.closest('#novel_reader_dev_toc_panel')) return;
        // ▼▼▼ 移动端关键修复：分页模式强制拦截默认竖向滚动 ▼▼▼
        event.preventDefault();
    }, { passive: false });

    overlay.addEventListener('touchend', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging' || !touching) return;
        touching = false;
        const point = event.changedTouches?.[0];
        if (!point) return;

        const dx = point.clientX - touchStartX;
        const dy = point.clientY - touchStartY;
        const adx = Math.abs(dx);
        const ady = Math.abs(dy);
        const elapsed = Date.now() - touchStartTime;

        // 满足：横向位移明显，且优先于竖向位移；时间给到 900ms 防慢滑
        if (elapsed <= 900 && adx >= 26 && adx > ady * 1.05) {
            movePage(dx < 0 ? 1 : -1);
        }
    }, { passive: true });

    /* ▼▼▼ 本地测试版：接入酒馆原生 swiped-left / swiped-right 事件 ▼▼▼ */
    overlay.addEventListener('swiped-left', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') return;
        if (!overlay.contains(event.target)) return;
        movePage(1);
    });

    overlay.addEventListener('swiped-right', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') return;
        if (!overlay.contains(event.target)) return;
        movePage(-1);
    });

    document.addEventListener('keydown', (event) => {
        const isOpen = !overlay.classList.contains('displayNone');
        if (!isOpen) return;
        if (event.key === 'Escape') return closeReader();
        if (event.key === 'ArrowLeft') return movePage(-1);
        if (event.key === 'ArrowRight') return movePage(1);
    });

}

/* ▼▼▼ 本地测试版：设置面板 ▼▼▼ */
function renderSettingsPanel() {
    ensureSettings();
    const root = document.getElementById('extensions_settings2');
    if (!root || document.getElementById(CONTAINER_ID)) return;

    const wrapper = document.createElement('div');
    wrapper.id = CONTAINER_ID;
    wrapper.className = 'extension_container';
    wrapper.innerHTML = `
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>小说阅读模式</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="marginBot10">
                    <small>先验证阅读体验，再迁移到分享插件。</small>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>翻页与布局</h4>
                    <small class="novel-reader-dev-help">控制翻页方式和页面风格。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">阅读方式</span>
                        <select id="novel_reader_dev_view_mode" class="text_pole">
                            <option value="vertical">上下滚动</option>
                            <option value="paging">左右翻页</option>
                        </select>
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">翻页动画</span>
                        <select id="novel_reader_dev_page_effect" class="text_pole">
                            <option value="slide">覆盖</option>
                            <option value="fade">淡入</option>
                            <option value="none">无</option>
                        </select>
                    </label>
                    <small class="novel-reader-dev-help">当前版本保留稳定动画：覆盖与淡入；“无”表示瞬时切页。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">阅读布局</span>
                        <select id="novel_reader_dev_reader_layout" class="text_pole">
                            <option value="bubble">气泡</option>
                            <option value="classic">经典</option>
                        </select>
                    </label>
                    <small class="novel-reader-dev-help">气泡偏聊天感，经典偏纸书感。</small>
                    <small class="novel-reader-dev-help">阅读时：左侧点上一页，右侧点下一页，中间点呼出阅读菜单。</small>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>章节与目录</h4>
                    <small class="novel-reader-dev-help">按对话轮次自动分章并支持目录跳转。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_chapter_mode" type="checkbox">
                        <span>按轮分章</span>
                    </label>
                    <small class="novel-reader-dev-help">开启后按对话“轮次”分章；关闭后按消息逐条分章。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">每章包含几轮对话</span>
                        <select id="novel_reader_dev_chapter_grouping" class="text_pole">
                            <option value="pair">每章 1 轮（推荐）</option>
                            <option value="fixed">自定义：每章多轮</option>
                        </select>
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">每章轮数</span>
                        <input id="novel_reader_dev_rounds_per_chapter" type="number" class="text_pole widthNatural" min="1" max="20" step="1">
                    </label>
                    <small class="novel-reader-dev-help">“1 轮”= 你说一句 + 角色回复一句。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_merge_book" type="checkbox">
                        <span>合并正文</span>
                    </label>
                    <small class="novel-reader-dev-help">开启后会把章节内多条消息拼成连续正文，弱化聊天分隔感。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_show_avatars" type="checkbox">
                        <span>显示头像</span>
                    </label>
                    <small class="novel-reader-dev-help">开启后阅读页展示 user/char 头像，关闭则纯文本。</small>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>全屏与沉浸</h4>
                    <small class="novel-reader-dev-help">隐藏酒馆 UI，只保留阅读内容。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_hide_topbar" type="checkbox">
                        <span>隐藏顶栏</span>
                    </label>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_hide_bottombar" type="checkbox">
                        <span>隐藏底栏</span>
                    </label>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_immersive_text_only" type="checkbox">
                        <span>纯文字沉浸</span>
                    </label>
                    <small class="novel-reader-dev-help">纯文字模式会隐藏多数按钮，只保留左上返回键。</small>
                    <small class="novel-reader-dev-help">当顶栏/底栏不隐藏时，阅读层会自动让出可点击区域，不影响发送与菜单操作。</small>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>背景</h4>
                    <small class="novel-reader-dev-help">背景统一图库：内置黑/白/透明 + 可上传自定义。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">背景</span>
                        <select id="novel_reader_dev_background_select" class="text_pole"></select>
                    </label>
                    <small class="novel-reader-dev-help">选择后即应用；上传背景会长期保存在插件里。</small>
                    <div class="flex-container flexGap5 marginTopBot5">
                        <button id="novel_reader_dev_upload_bg_btn" class="menu_button menu_button_icon">上传背景图</button>
                        <button id="novel_reader_dev_remove_bg_btn" class="menu_button menu_button_icon">删除选中背景</button>
                        <input id="novel_reader_dev_bg_upload_input" type="file" accept="image/*" hidden>
                    </div>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>自定义 CSS</h4>
                    <small class="novel-reader-dev-help">如需高级样式，请在此输入 CSS（例如间距、颜色、阴影）。</small>
                    <label class="marginTopBot5">自定义 CSS</label>
                    <textarea id="novel_reader_dev_custom_css" class="text_pole" rows="6" placeholder=".novel-reader-dev-avatar{ box-shadow: 0 0 0 2px #fff; }"></textarea>
                    <small class="novel-reader-dev-help">会实时生效并自动保存。</small>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>导出</h4>
                    <small class="novel-reader-dev-help">导出会沿用当前布局、背景、排版等设置。</small>
                    <div class="flex-container flexGap5 marginTopBot5">
                        <button id="novel_reader_dev_export_html" class="menu_button menu_button_icon">导出 HTML</button>
                        <button id="novel_reader_dev_export_epub" class="menu_button menu_button_icon">导出 EPUB</button>
                    </div>
                    <small class="novel-reader-dev-help">导出仅用于外部阅读 App 阅读，不支持回导入酒馆继续对话。</small>
                    <small class="novel-reader-dev-help">更推荐 EPUB：目录分页稳定，但仅保留静态排版，不支持交互。</small>
                    <small class="novel-reader-dev-help">EPUB 推荐阅读 App：小米多看、Reeden。</small>
                </div>
                <div class="flex-container flexGap5 marginTop10">
                    <button id="novel_reader_dev_open" class="menu_button menu_button_icon">打开阅读模式</button>
                    <button id="novel_reader_dev_close_from_panel" class="menu_button menu_button_icon">关闭阅读模式</button>
                </div>
            </div>
        </div>
    `;
    root.prepend(wrapper);
    bindSettingsPanel();
}

function bindSettingsPanel() {
    const settings = ensureSettings();
    const viewMode = document.getElementById('novel_reader_dev_view_mode');
    const pageEffect = document.getElementById('novel_reader_dev_page_effect');
    const readerLayout = document.getElementById('novel_reader_dev_reader_layout');
    const backgroundSelect = document.getElementById('novel_reader_dev_background_select');
    const uploadBgBtn = document.getElementById('novel_reader_dev_upload_bg_btn');
    const removeBgBtn = document.getElementById('novel_reader_dev_remove_bg_btn');
    const bgUploadInput = document.getElementById('novel_reader_dev_bg_upload_input');
    const chapterMode = document.getElementById('novel_reader_dev_chapter_mode');
    const chapterGrouping = document.getElementById('novel_reader_dev_chapter_grouping');
    const roundsPerChapter = document.getElementById('novel_reader_dev_rounds_per_chapter');
    const mergeBook = document.getElementById('novel_reader_dev_merge_book');
    const showAvatars = document.getElementById('novel_reader_dev_show_avatars');
    const hideTopBar = document.getElementById('novel_reader_dev_hide_topbar');
    const hideBottomBar = document.getElementById('novel_reader_dev_hide_bottombar');
    const immersiveTextOnly = document.getElementById('novel_reader_dev_immersive_text_only');
    const customCss = document.getElementById('novel_reader_dev_custom_css');
    const exportHtmlBtn = document.getElementById('novel_reader_dev_export_html');
    const exportEpubBtn = document.getElementById('novel_reader_dev_export_epub');
    if (!viewMode || !pageEffect || !readerLayout || !backgroundSelect || !uploadBgBtn || !removeBgBtn || !bgUploadInput || !chapterMode || !chapterGrouping || !roundsPerChapter || !mergeBook || !showAvatars || !hideTopBar || !hideBottomBar || !immersiveTextOnly || !customCss || !exportHtmlBtn || !exportEpubBtn) return;

    viewMode.value = settings.viewMode;
    pageEffect.value = settings.pageEffect;
    readerLayout.value = settings.readerLayout;
    backgroundSelect.value = settings.activeBackgroundId;
    chapterMode.checked = settings.chapterMode;
    chapterGrouping.value = settings.chapterGrouping;
    roundsPerChapter.value = String(settings.roundsPerChapter);
    mergeBook.checked = settings.mergeMessagesAsBook;
    showAvatars.checked = settings.showAvatars;
    hideTopBar.checked = settings.hideTopBarInFullscreen;
    hideBottomBar.checked = settings.hideBottomBarInFullscreen;
    immersiveTextOnly.checked = settings.immersiveTextOnly;
    customCss.value = settings.customCss;
    refreshBackgroundControls();

    const rerender = () => renderReader({ resetPage: false });
    const refreshChapterControls = () => {
        const enabled = chapterMode.checked;
        chapterGrouping.disabled = !enabled;
        roundsPerChapter.disabled = !enabled || chapterGrouping.value !== 'fixed';
    };
    refreshChapterControls();

    const onModeChange = () => {
        settings.viewMode = viewMode.value;
        saveSettingsDebounced();
        rerender();
    };
    viewMode.addEventListener('input', onModeChange);
    viewMode.addEventListener('change', onModeChange);

    const onEffectChange = () => {
        settings.pageEffect = pageEffect.value;
        saveSettingsDebounced();
        rerender();
    };
    const onReaderLayoutChange = () => {
        settings.readerLayout = readerLayout.value;
        saveSettingsDebounced();
        applyReaderVisualMode();
        rerender();
    };
    readerLayout.addEventListener('input', onReaderLayoutChange);
    readerLayout.addEventListener('change', onReaderLayoutChange);

    const onBackgroundChange = () => {
        settings.activeBackgroundId = backgroundSelect.value;
        saveSettingsDebounced();
        applyReaderVisualMode();
        rerender();
    };
    backgroundSelect.addEventListener('input', onBackgroundChange);
    backgroundSelect.addEventListener('change', onBackgroundChange);

    pageEffect.addEventListener('input', onEffectChange);
    pageEffect.addEventListener('change', onEffectChange);

    chapterMode.addEventListener('change', () => {
        settings.chapterMode = chapterMode.checked;
        currentPageIndex = 0;
        refreshChapterControls();
        saveSettingsDebounced();
        rerender();
    });

    chapterGrouping.addEventListener('change', () => {
        settings.chapterGrouping = chapterGrouping.value;
        refreshChapterControls();
        saveSettingsDebounced();
        rerender();
    });

    roundsPerChapter.addEventListener('change', () => {
        settings.roundsPerChapter = Math.max(1, Math.min(20, Number(roundsPerChapter.value) || DEFAULT_SETTINGS.roundsPerChapter));
        roundsPerChapter.value = String(settings.roundsPerChapter);
        saveSettingsDebounced();
        rerender();
    });

    mergeBook.addEventListener('change', () => {
        settings.mergeMessagesAsBook = mergeBook.checked;
        saveSettingsDebounced();
        rerender();
    });

    showAvatars.addEventListener('change', () => {
        settings.showAvatars = showAvatars.checked;
        saveSettingsDebounced();
        refreshReaderMenuLabels();
        rerender();
    });

    hideTopBar.addEventListener('change', () => {
        settings.hideTopBarInFullscreen = hideTopBar.checked;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
    });

    hideBottomBar.addEventListener('change', () => {
        settings.hideBottomBarInFullscreen = hideBottomBar.checked;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
    });

    immersiveTextOnly.addEventListener('change', () => {
        settings.immersiveTextOnly = immersiveTextOnly.checked;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
        rerender();
    });

    customCss.addEventListener('input', () => {
        settings.customCss = customCss.value;
        saveSettingsDebounced();
        applyCustomCss();
    });

    uploadBgBtn.addEventListener('click', () => bgUploadInput.click());
    bgUploadInput.addEventListener('change', () => {
        const file = bgUploadInput.files?.[0];
        if (!file) return;
        if (!file.type.startsWith('image/')) {
            notify('请选择图片文件。', 'warning');
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            if (!dataUrl.startsWith('data:image')) {
                notify('背景读取失败，请重试。', 'error');
                return;
            }
            const id = `bg_${Date.now()}`;
            settings.backgroundLibrary.push({
                id,
                name: file.name,
                type: 'uploaded',
                dataUrl,
            });
            settings.activeBackgroundId = id;
            saveSettingsDebounced();
            refreshBackgroundControls();
            applyReaderVisualMode();
            rerender();
            notify('背景已上传并保存，可重复选择。', 'success');
        };
        reader.readAsDataURL(file);
        bgUploadInput.value = '';
    });

    removeBgBtn.addEventListener('click', () => {
        const targetId = backgroundSelect.value;
        if (!targetId) {
            notify('没有可删除的背景。', 'warning');
            return;
        }
        const targetBg = getBackgroundById(settings, targetId);
        if (!targetBg || targetBg.type !== 'uploaded') {
            notify('内置背景不能删除。', 'warning');
            return;
        }
        settings.backgroundLibrary = settings.backgroundLibrary.filter(item => item.id !== targetId);
        if (settings.activeBackgroundId === targetId) {
            settings.activeBackgroundId = settings.backgroundLibrary[0]?.id || 'preset-dark';
        }
        saveSettingsDebounced();
        refreshBackgroundControls();
        applyReaderVisualMode();
        rerender();
        notify('已删除选中的背景。', 'success');
    });

    exportHtmlBtn.addEventListener('click', exportAsHtml);
    exportEpubBtn.addEventListener('click', () => {
        exportAsEpub().catch(error => {
            console.error(error);
            notify('EPUB 导出失败，请查看控制台。', 'error');
        });
    });

    document.getElementById('novel_reader_dev_open')?.addEventListener('click', openReader);
    document.getElementById('novel_reader_dev_close_from_panel')?.addEventListener('click', closeReader);
}

/* ▼▼▼ 本地测试版：消息变化时刷新 ▼▼▼ */
function bindChatEvents() {
    const rerenderIfOpen = () => {
        const overlay = document.getElementById(OVERLAY_ID);
        if (overlay && !overlay.classList.contains('displayNone')) {
            renderReader({ resetPage: false });
        }
    };
    eventSource.on(event_types.CHAT_CHANGED, () => {
        currentPageIndex = 0;
        rerenderIfOpen();
    });
    eventSource.on(event_types.USER_MESSAGE_RENDERED, rerenderIfOpen);
    eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, rerenderIfOpen);
}

/* ▼▼▼ 本地测试版：扩展入口初始化 ▼▼▼ */
jQuery(() => {
    ensureSettings();
    renderSettingsPanel();
    createOverlayIfNeeded();
    bindChatEvents();
});
