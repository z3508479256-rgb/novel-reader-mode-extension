/* ▼▼▼ 小说模式：第三方扩展路径（third-party/<name>/ 比内置多一层）▼▼▼ */
import {
    chat,
    characters,
    default_avatar,
    eventSource,
    event_types,
    getThumbnailUrl,
    saveSettingsDebounced,
    system_avatar,
    this_chid,
} from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';
import { download } from '../../../utils.js';
import { user_avatar } from '../../../personas.js';

/* ▼▼▼ 本地测试版：常量与默认配置（仅用于先验证体验） ▼▼▼ */
const EXTENSION_KEY = 'novelReaderDev';
const CONTAINER_ID = 'novel_reader_dev_container';
const OVERLAY_ID = 'novel_reader_dev_overlay';
const DEFAULT_SETTINGS = {
    viewMode: 'paging', // vertical | paging
    pageEffect: 'slide', // slide | fade | simulation | none
    showNames: false,
    chapterMode: true,
    mergeMessagesAsBook: false,
    hideTopBarInFullscreen: false,
    hideBottomBarInFullscreen: false,
    readerLayout: 'bubble', // bubble | classic
    activeBackgroundId: 'preset-dark',
    backgroundLibrary: [],
    showAvatars: false,
    avatarSize: 38,
    avatarShape: 'circle', // circle | rounded | square
    avatarPlacement: 'split', // split | left | right
    fontLibrary: [],
    activeFontId: 'font-system-default',
    fontSize: 20,
    lineHeight: 1.8,
    paragraphSpacing: 14,
    letterSpacing: 0,
    textAlign: 'justify', // left | justify
    firstLineIndent: 0, // em
    contentWidth: 920, // px
    articleGap: 14, // px
    titleScale: 1.15,
    titleMarginBottom: 12,
    pagePadding: 20,
    customCss: '',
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
let menuVisible = false;
let backButtonToneToken = 0;
let dragState = null;

/* ▼▼▼ 本地测试版：设置初始化与兜底 ▼▼▼ */
function ensureSettings() {
    if (!extension_settings[EXTENSION_KEY] || typeof extension_settings[EXTENSION_KEY] !== 'object') {
        extension_settings[EXTENSION_KEY] = { ...DEFAULT_SETTINGS };
    }
    const settings = extension_settings[EXTENSION_KEY];
    settings.viewMode = ['vertical', 'paging'].includes(settings.viewMode) ? settings.viewMode : DEFAULT_SETTINGS.viewMode;
    settings.pageEffect = ['slide', 'fade', 'simulation', 'none'].includes(settings.pageEffect) ? settings.pageEffect : DEFAULT_SETTINGS.pageEffect;
    settings.showNames = Boolean(settings.showNames);
    settings.chapterMode = settings.chapterMode !== false;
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
    settings.showAvatars = Boolean(settings.showAvatars);
    settings.avatarSize = Number.isFinite(Number(settings.avatarSize)) ? Number(settings.avatarSize) : DEFAULT_SETTINGS.avatarSize;
    settings.avatarShape = ['circle', 'rounded', 'square'].includes(settings.avatarShape) ? settings.avatarShape : DEFAULT_SETTINGS.avatarShape;
    settings.avatarPlacement = ['split', 'left', 'right'].includes(settings.avatarPlacement) ? settings.avatarPlacement : DEFAULT_SETTINGS.avatarPlacement;
    settings.fontLibrary = Array.isArray(settings.fontLibrary)
        ? settings.fontLibrary.filter(item => item && typeof item.id === 'string' && typeof item.name === 'string')
        : [];
    /* ▼▼▼ 本地测试版：字体图库初始化（系统默认 + 可上传 + 可外链） ▼▼▼ */
    const hasDefaultFont = settings.fontLibrary.some(item => item.id === 'font-system-default');
    if (!hasDefaultFont) {
        settings.fontLibrary = [
            { id: 'font-system-default', name: '系统默认', type: 'preset', family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' },
            ...settings.fontLibrary,
        ];
    }
    settings.activeFontId = String(settings.activeFontId ?? DEFAULT_SETTINGS.activeFontId);
    if (!settings.fontLibrary.some(item => item.id === settings.activeFontId)) {
        settings.activeFontId = 'font-system-default';
    }
    settings.fontSize = Number.isFinite(Number(settings.fontSize)) ? Number(settings.fontSize) : DEFAULT_SETTINGS.fontSize;
    settings.lineHeight = Number.isFinite(Number(settings.lineHeight)) ? Number(settings.lineHeight) : DEFAULT_SETTINGS.lineHeight;
    settings.paragraphSpacing = Number.isFinite(Number(settings.paragraphSpacing)) ? Number(settings.paragraphSpacing) : DEFAULT_SETTINGS.paragraphSpacing;
    settings.letterSpacing = Number.isFinite(Number(settings.letterSpacing)) ? Number(settings.letterSpacing) : DEFAULT_SETTINGS.letterSpacing;
    settings.textAlign = ['left', 'justify'].includes(settings.textAlign) ? settings.textAlign : DEFAULT_SETTINGS.textAlign;
    settings.firstLineIndent = Number.isFinite(Number(settings.firstLineIndent)) ? Number(settings.firstLineIndent) : DEFAULT_SETTINGS.firstLineIndent;
    settings.contentWidth = Number.isFinite(Number(settings.contentWidth)) ? Number(settings.contentWidth) : DEFAULT_SETTINGS.contentWidth;
    settings.articleGap = Number.isFinite(Number(settings.articleGap)) ? Number(settings.articleGap) : DEFAULT_SETTINGS.articleGap;
    settings.titleScale = Number.isFinite(Number(settings.titleScale)) ? Number(settings.titleScale) : DEFAULT_SETTINGS.titleScale;
    settings.titleMarginBottom = Number.isFinite(Number(settings.titleMarginBottom)) ? Number(settings.titleMarginBottom) : DEFAULT_SETTINGS.titleMarginBottom;
    settings.pagePadding = Number.isFinite(Number(settings.pagePadding)) ? Number(settings.pagePadding) : DEFAULT_SETTINGS.pagePadding;
    settings.customCss = typeof settings.customCss === 'string' ? settings.customCss : DEFAULT_SETTINGS.customCss;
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

/* ▼▼▼ 本地测试版：按酒馆主题逻辑提取消息头像（user/char） ▼▼▼ */
function getMessageAvatarUrl(message) {
    if (!message) return '';
    if (message.force_avatar) {
        return String(message.force_avatar);
    }
    if (message.isUser) {
        return getThumbnailUrl('persona', user_avatar);
    }
    if (this_chid === undefined) {
        return system_avatar;
    }
    if (characters[this_chid] && characters[this_chid].avatar !== 'none') {
        return getThumbnailUrl('avatar', characters[this_chid].avatar);
    }
    return default_avatar;
}

/* ▼▼▼ 本地测试版：章节头像条（可在 CSS 中控制位置/大小/风格） ▼▼▼ */
function renderChapterAvatarsHtml(avatars = [], settings, { onlyFirstPart = false, partIndex = 1 } = {}) {
    if (!settings.showAvatars) return '';
    if (onlyFirstPart && partIndex !== 1) return '';
    if (!Array.isArray(avatars) || avatars.length === 0) return '';

    const placementClass = `avatar-placement-${settings.avatarPlacement}`;
    const shapeClass = `avatar-shape-${settings.avatarShape}`;
    const items = avatars.map(item => `
        <div class="novel-reader-dev-avatar-item ${item.isUser ? 'is-user' : 'is-char'}" title="${escapeHtml(item.name || '')}">
            <img src="${escapeHtml(item.avatarUrl || '')}" alt="${escapeHtml(item.name || '')}">
        </div>
    `).join('');

    return `<div class="novel-reader-dev-avatars ${placementClass} ${shapeClass}">${items}</div>`;
}

function getActiveFont(settings) {
    return settings.fontLibrary.find(item => item.id === settings.activeFontId) || settings.fontLibrary[0] || { id: 'font-system-default', family: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' };
}

/* ▼▼▼ 本地测试版：根据字体来源生成可复用 CSS 片段（阅读/导出共用） ▼▼▼ */
function buildFontCss(settings) {
    const font = getActiveFont(settings);
    if (!font || font.id === 'font-system-default') {
        return { fontFaceCss: '', fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' };
    }
    const familyName = `NRDev_${font.id.replaceAll(/[^a-zA-Z0-9_-]/g, '_')}`;
    if (font.type === 'uploaded' && font.dataUrl) {
        return {
            fontFaceCss: `@font-face { font-family: "${familyName}"; src: url("${font.dataUrl}"); font-display: swap; }`,
            fontFamily: `"${familyName}", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`,
        };
    }
    if (font.type === 'url' && font.url) {
        return {
            fontFaceCss: `@font-face { font-family: "${familyName}"; src: url("${font.url}"); font-display: swap; }`,
            fontFamily: `"${familyName}", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`,
        };
    }
    return { fontFaceCss: '', fontFamily: font.family || '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' };
}

/* ▼▼▼ 本地测试版：根据背景明暗自适应返回键颜色（浅底深色箭头，深底浅色箭头） ▼▼▼ */
async function updateBackButtonTone() {
    const overlay = document.getElementById(OVERLAY_ID);
    const settings = ensureSettings();
    if (!overlay) return;
    const activeBg = getBackgroundById(settings, settings.activeBackgroundId);
    const token = ++backButtonToneToken;

    if (activeBg?.presetKind === 'light') {
        overlay.setAttribute('data-back-tone', 'dark');
        return;
    }
    if (activeBg?.presetKind === 'dark' || activeBg?.presetKind === 'transparent' || !activeBg) {
        overlay.setAttribute('data-back-tone', 'light');
        return;
    }
    if (activeBg?.type !== 'uploaded' || !activeBg?.dataUrl) {
        overlay.setAttribute('data-back-tone', 'light');
        return;
    }

    try {
        const img = await new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => resolve(image);
            image.onerror = reject;
            image.src = activeBg.dataUrl;
        });
        if (token !== backButtonToneToken) return;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        canvas.width = 32;
        canvas.height = 32;
        ctx.drawImage(img, 0, 0, 32, 32);
        const pixels = ctx.getImageData(0, 0, 32, 32).data;
        let sum = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            const r = pixels[i];
            const g = pixels[i + 1];
            const b = pixels[i + 2];
            sum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
        }
        const avgLuma = sum / (pixels.length / 4);
        overlay.setAttribute('data-back-tone', avgLuma >= 150 ? 'dark' : 'light');
    } catch {
        overlay.setAttribute('data-back-tone', 'light');
    }
}

/* ▼▼▼ 本地测试版：导出内容渲染（沿用当前阅读设置） ▼▼▼ */
function buildExportCss(settings) {
    const isClassic = settings.readerLayout === 'classic';
    const activeBg = getBackgroundById(settings, settings.activeBackgroundId);
    const fontCss = buildFontCss(settings);
    const textColor = activeBg?.presetKind === 'light' ? '#222' : '#e9ecf5';
    const bodyBg = isClassic && activeBg?.presetKind === 'light' ? '#f5f5f5' : '#10131b';
    const bubbleBg = isClassic ? 'transparent' : 'rgba(255,255,255,0.04)';
    const bubbleBorder = isClassic ? '0' : '1px solid rgba(255,255,255,0.10)';

    return `
        ${fontCss.fontFaceCss}
        body {
            margin: 0;
            padding: 24px;
            color: ${textColor};
            background: ${bodyBg};
            font-size: ${settings.fontSize}px;
            line-height: ${settings.lineHeight};
            letter-spacing: ${settings.letterSpacing}px;
            font-family: ${fontCss.fontFamily};
        }
        .chapter {
            margin: 0 auto ${settings.articleGap}px auto;
            max-width: ${settings.contentWidth}px;
            border-radius: 12px;
            background: ${bubbleBg};
            border: ${bubbleBorder};
            padding: ${settings.pagePadding}px;
        }
        .chapter h2 {
            margin: 0 0 14px 0;
            font-size: ${Math.round(settings.fontSize * settings.titleScale)}px;
            line-height: 1.2;
        }
        .speaker {
            margin: 0 0 10px 0;
            font-size: 0.85em;
            opacity: 0.75;
        }
        .content p {
            margin: 0 0 ${settings.paragraphSpacing}px 0;
            text-align: ${settings.textAlign};
            text-indent: ${settings.firstLineIndent}em;
        }
        .content p:last-child {
            margin-bottom: 0;
        }
        h2 {
            margin-bottom: ${settings.titleMarginBottom}px;
            font-size: ${Math.round(settings.fontSize * settings.titleScale)}px;
        }
        ${settings.customCss || ''}
    `;
}

function buildExportBodyHtml(settings) {
    const model = buildReaderModel();
    const chapters = model.chapters || [];

    return chapters.map((chapter, chapterIndex) => {
        const chapterText = chapter.entries.map(entry => {
            if (settings.mergeMessagesAsBook) return entry.text;
            return `${entry.name}\n${entry.text}`;
        }).join('\n\n');

        const speaker = [...new Set(chapter.entries.map(entry => entry.name).filter(Boolean))].join(' / ');
        return `
            <section class="chapter">
                <h2>${escapeHtml(chapter.title || `第 ${chapterIndex + 1} 章`)}</h2>
                ${settings.showNames ? `<div class="speaker">${escapeHtml(speaker)}</div>` : ''}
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
    notify('HTML 已导出。推荐：桌面排版预览用 Edge/Chrome；安卓轻量阅读用 Kiwi；需要目录与书签建议用 ReadEra 导入 HTML。', 'success');
}

async function exportAsEpub() {
    const settings = ensureSettings();
    if (!('JSZip' in globalThis)) {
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
    notify('EPUB 已导出。推荐：ReadEra（兼容稳）、Moon+ Reader（排版强）、Lithium（简洁）。iOS 可用 Apple Books。', 'success');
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
        .map(item => {
            const message = {
                name: item.name || (item.is_user ? '你' : '角色'),
                text: item.mes.trim(),
                isUser: Boolean(item.is_user),
                force_avatar: item.force_avatar || '',
            };
            return {
                ...message,
                avatarUrl: getMessageAvatarUrl(message),
            };
        });
}

function buildChapters(messages, settings) {
    if (!settings.chapterMode) {
        return messages.map((msg, idx) => ({
            title: `第 ${idx + 1} 章`,
            entries: [msg],
        }));
    }

    const chapters = [];
    let draftChapter = [];

    for (const msg of messages) {
        if (msg.isUser) {
            if (draftChapter.length > 0) {
                chapters.push({ entries: draftChapter });
            }
            draftChapter = [msg];
            continue;
        }

        if (draftChapter.length === 0) {
            draftChapter = [msg];
            chapters.push({ entries: draftChapter });
            draftChapter = [];
            continue;
        }

        draftChapter.push(msg);
        chapters.push({ entries: draftChapter });
        draftChapter = [];
    }

    if (draftChapter.length > 0) {
        chapters.push({ entries: draftChapter });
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
        const chapterSpeaker = [...new Set(chapter.entries.map(entry => entry.name).filter(Boolean))].join(' / ');
        const chapterAvatars = [];
        chapter.entries.forEach(entry => {
            const avatarUrl = entry.avatarUrl || getMessageAvatarUrl(entry);
            if (!avatarUrl) return;
            const key = `${entry.isUser ? 'u' : 'c'}:${avatarUrl}`;
            if (chapterAvatars.some(item => item.key === key)) return;
            chapterAvatars.push({
                key,
                name: entry.name,
                isUser: Boolean(entry.isUser),
                avatarUrl,
            });
        });

        /* ▼▼▼ 每章正文拼接：可选择“书籍模式”去除人物边界 ▼▼▼ */
        const chapterText = chapter.entries.map(entry => {
            if (settings.mergeMessagesAsBook) {
                return entry.text;
            }
            return `${entry.name}\n${entry.text}`;
        }).join('\n\n');

        const parts = splitMessageIntoPages(chapterText, approxSize);
        parts.forEach((part, partIdx) => {
            pages.push({
                chapterIndex: chapterIdx,
                chapterTitle: chapter.title,
                chapterSpeaker,
                chapterAvatars,
                text: part,
                partIndex: partIdx + 1,
                partTotal: parts.length,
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
        <div id="novel_reader_dev_menu" class="novel-reader-dev-menu displayNone">
            <div class="novel-reader-dev-menu-meta" id="novel_reader_dev_meta">模式: --</div>
            <div class="novel-reader-dev-menu-actions">
                <button id="novel_reader_dev_toc" class="menu_button menu_button_icon">目录</button>
                <button id="novel_reader_dev_prev" class="menu_button menu_button_icon">上一页</button>
                <button id="novel_reader_dev_next" class="menu_button menu_button_icon">下一页</button>
                <button id="novel_reader_dev_toggle_topbar" class="menu_button menu_button_icon">顶栏</button>
                <button id="novel_reader_dev_toggle_bottombar" class="menu_button menu_button_icon">底栏</button>
                <button id="novel_reader_dev_close" class="menu_button menu_button_icon">退出阅读</button>
            </div>
        </div>
        <div id="novel_reader_dev_toc_panel" class="novel-reader-dev-toc-panel displayNone">
            <div class="novel-reader-dev-toc-header">
                <b>章节目录</b>
                <button id="novel_reader_dev_toc_close" class="menu_button menu_button_icon">关闭目录</button>
            </div>
            <div id="novel_reader_dev_toc_list" class="novel-reader-dev-toc-list"></div>
        </div>
    `;

    document.body.appendChild(overlay);
    bindOverlayEvents(overlay);
    return overlay;
}

function openReader() {
    const overlay = createOverlayIfNeeded();
    overlay.classList.remove('displayNone');
    document.body.classList.add('novel-reader-dev-open');
    menuVisible = false;
    overlay.querySelector('#novel_reader_dev_menu')?.classList.add('displayNone');
    applyFullscreenVisibility();
    applyReaderVisualMode();
    refreshReaderMenuLabels();
    renderReader({ resetPage: false });
}

function closeReader() {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) return;
    overlay.classList.add('displayNone');
    document.body.classList.remove('novel-reader-dev-open');
    document.body.classList.remove('novel-reader-dev-hide-topbar', 'novel-reader-dev-hide-bottombar');
    menuVisible = false;
}

/* ▼▼▼ 本地测试版：全屏可见性控制（顶栏/底栏） ▼▼▼ */
function applyFullscreenVisibility() {
    const settings = ensureSettings();
    const overlay = document.getElementById(OVERLAY_ID);
    const isOpen = overlay && !overlay.classList.contains('displayNone');
    document.body.classList.toggle('novel-reader-dev-hide-topbar', Boolean(isOpen && settings.hideTopBarInFullscreen));
    document.body.classList.toggle('novel-reader-dev-hide-bottombar', Boolean(isOpen && settings.hideBottomBarInFullscreen));

    if (overlay) {
        /* ▼▼▼ 自动纯净阅读：顶栏和底栏都隐藏时，进入纯净内容态 ▼▼▼ */
        overlay.classList.toggle('novel-reader-dev-clean', Boolean(settings.hideTopBarInFullscreen && settings.hideBottomBarInFullscreen));
    }
}

function refreshReaderMenuLabels() {
    const settings = ensureSettings();
    const topBtn = document.getElementById('novel_reader_dev_toggle_topbar');
    const bottomBtn = document.getElementById('novel_reader_dev_toggle_bottombar');
    if (topBtn) topBtn.textContent = settings.hideTopBarInFullscreen ? '显示顶栏' : '隐藏顶栏';
    if (bottomBtn) bottomBtn.textContent = settings.hideBottomBarInFullscreen ? '显示底栏' : '隐藏底栏';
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

/* ▼▼▼ 本地测试版：字体控件刷新（系统字体 + 上传字体 + URL 字体） ▼▼▼ */
function refreshFontControls() {
    const settings = ensureSettings();
    const fontSelect = document.getElementById('novel_reader_dev_font_select');
    if (!fontSelect) return;

    fontSelect.innerHTML = settings.fontLibrary.length
        ? settings.fontLibrary.map(item => `<option value="${escapeHtml(item.id)}">${escapeHtml(item.name || '未命名字体')}</option>`).join('')
        : '<option value="font-system-default">系统默认</option>';
    fontSelect.value = settings.activeFontId || 'font-system-default';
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

    const fontCss = buildFontCss(settings);
    const styleId = 'novel_reader_dev_runtime_font';
    let styleEl = document.getElementById(styleId);
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = styleId;
        document.head.appendChild(styleEl);
    }
    styleEl.textContent = `${fontCss.fontFaceCss}
        #${OVERLAY_ID} { --nr-dev-font-family: ${fontCss.fontFamily}; --nr-dev-avatar-size: ${settings.avatarSize}px; }`;

    /* ▼▼▼ 本地测试版：用户自定义 CSS（高级排版与头像细调入口） ▼▼▼ */
    const customStyleId = 'novel_reader_dev_custom_css';
    let customStyleEl = document.getElementById(customStyleId);
    if (!customStyleEl) {
        customStyleEl = document.createElement('style');
        customStyleEl.id = customStyleId;
        document.head.appendChild(customStyleEl);
    }
    customStyleEl.textContent = settings.customCss ? `#${OVERLAY_ID} { }\n${settings.customCss}` : '';

    void updateBackButtonTone();
}

/* ▼▼▼ 本地测试版：渲染主流程 ▼▼▼ */
function renderReader({ resetPage = false } = {}) {
    const settings = ensureSettings();
    const overlay = createOverlayIfNeeded();
    const content = overlay.querySelector('#novel_reader_dev_content');
    const empty = overlay.querySelector('#novel_reader_dev_empty');
    const prevBtn = overlay.querySelector('#novel_reader_dev_prev');
    const nextBtn = overlay.querySelector('#novel_reader_dev_next');
    const meta = overlay.querySelector('#novel_reader_dev_meta');
    const model = buildReaderModel();
    currentReaderModel = model;
    const pages = model.pages;

    overlay.setAttribute('data-view-mode', settings.viewMode);
    overlay.classList.toggle('novel-reader-dev-book-flow', settings.mergeMessagesAsBook);
    refreshBackgroundControls();
    applyReaderVisualMode();
    applyFullscreenVisibility();
    content.style.setProperty('--nr-dev-font-size', `${settings.fontSize}px`);
    content.style.setProperty('--nr-dev-line-height', String(settings.lineHeight));
    content.style.setProperty('--nr-dev-page-padding', `${settings.pagePadding}px`);
    content.style.setProperty('--nr-dev-paragraph-spacing', `${settings.paragraphSpacing}px`);
    content.style.setProperty('--nr-dev-letter-spacing', `${settings.letterSpacing}px`);
    content.style.setProperty('--nr-dev-text-align', settings.textAlign);
    content.style.setProperty('--nr-dev-first-line-indent', `${settings.firstLineIndent}em`);
    content.style.setProperty('--nr-dev-content-width', `${settings.contentWidth}px`);
    content.style.setProperty('--nr-dev-article-gap', `${settings.articleGap}px`);
    content.style.setProperty('--nr-dev-title-scale', String(settings.titleScale));
    content.style.setProperty('--nr-dev-title-margin-bottom', `${settings.titleMarginBottom}px`);

    if (!pages.length) {
        content.innerHTML = '';
        empty.classList.remove('displayNone');
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        meta.textContent = `模式: ${settings.viewMode === 'paging' ? '左右翻页' : '上下滚动'} / 空内容`;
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
        meta.textContent = '模式: 上下滚动';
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
        const chapterTitle = item.partIndex === 1 ? `<h2 class="novel-reader-dev-chapter-title">${escapeHtml(item.chapterTitle || `第 ${item.chapterIndex + 1} 章`)}</h2>` : '';
        const title = settings.showNames ? `<div class="novel-reader-dev-speaker">${escapeHtml(speakerLabel)}</div>` : '';
        const avatars = renderChapterAvatarsHtml(item.chapterAvatars, settings, { onlyFirstPart: true, partIndex: item.partIndex });
        return `
            <section class="novel-reader-dev-article">
                ${chapterTitle}
                ${title}
                ${avatars}
                <div class="novel-reader-dev-text">${formatBookTextHtml(item.text)}</div>
            </section>
        `;
    }).join('');

    content.innerHTML = `
        <div class="novel-reader-dev-scroll">${html}</div>
        <button class="novel-reader-dev-tap-zone-center" aria-label="打开阅读菜单"></button>
    `;
}

/* ▼▼▼ 本地测试版：创建分页页片（普通动画与拖拽仿真共用） ▼▼▼ */
function createPagingPageElement(page, settings) {
    const node = document.createElement('div');
    node.className = 'novel-reader-dev-page';
    const avatars = renderChapterAvatarsHtml(page.chapterAvatars, settings, { onlyFirstPart: true, partIndex: page.partIndex });
    node.innerHTML = `
        <div class="novel-reader-dev-page-inner">
            ${page.partIndex === 1 ? `<h2 class="novel-reader-dev-chapter-title">${escapeHtml(page.chapterTitle || `第 ${page.chapterIndex + 1} 章`)}</h2>` : ''}
            ${settings.showNames ? `<div class="novel-reader-dev-speaker">${escapeHtml(page.chapterSpeaker || '')}</div>` : ''}
            ${avatars}
            <div class="novel-reader-dev-text">${formatBookTextHtml(page.text)}</div>
        </div>
    `;
    return node;
}

function clearDragInlineStyle(element) {
    if (!element) return;
    element.style.transform = '';
    element.style.opacity = '';
    element.style.transition = '';
    element.style.filter = '';
}

/* ▼▼▼ 本地测试版：实时拖拽仿真翻页（拖动中动态卷页，松手判定翻页/回弹） ▼▼▼ */
function updateSimulationDragFrame(state, ratio) {
    const currentPage = state.currentPageEl;
    const targetPage = state.targetPageEl;
    const direction = state.direction;
    const rotateOut = 28 * ratio;
    const shiftOut = 14 * ratio;
    const rotateIn = 26 * (1 - ratio);
    const shiftIn = 12 * (1 - ratio);
    const sign = direction > 0 ? 1 : -1;

    currentPage.style.transform = `perspective(1400px) rotateY(${sign * rotateOut}deg) translateX(${-sign * shiftOut}%) scale(${1 - ratio * 0.015})`;
    currentPage.style.opacity = `${1 - ratio * 0.55}`;
    currentPage.style.filter = `drop-shadow(${sign * 12}px 0 16px rgba(0,0,0,${0.18 + ratio * 0.14}))`;

    targetPage.style.transform = `perspective(1400px) rotateY(${-sign * rotateIn}deg) translateX(${sign * shiftIn}%) scale(${0.985 + ratio * 0.015})`;
    targetPage.style.opacity = `${0.7 + ratio * 0.3}`;
    targetPage.style.filter = `drop-shadow(${-sign * 10}px 0 14px rgba(0,0,0,${0.14 + ratio * 0.12}))`;
}

function cancelSimulationDrag() {
    if (!dragState) return;
    const state = dragState;
    dragState = null;
    pageTransitioning = false;

    state.currentPageEl.style.transition = 'transform 180ms ease, opacity 180ms ease, filter 180ms ease';
    state.targetPageEl.style.transition = 'transform 180ms ease, opacity 180ms ease, filter 180ms ease';
    clearDragInlineStyle(state.currentPageEl);
    state.targetPageEl.style.opacity = '0';
    state.targetPageEl.style.transform = '';
    state.targetPageEl.style.filter = '';
    setTimeout(() => {
        state.targetPageEl.remove();
        clearDragInlineStyle(state.currentPageEl);
        state.currentPageEl.classList.remove('nr-dev-sim-drag-current');
    }, 190);
}

function commitSimulationDrag(step) {
    if (!dragState) return;
    const state = dragState;
    const pages = state.pages;
    const settings = state.settings;
    const targetIndex = Math.max(0, Math.min(pages.length - 1, currentPageIndex + step));
    if (targetIndex === currentPageIndex) {
        cancelSimulationDrag();
        return;
    }

    const targetPage = state.targetPageEl;
    targetPage.style.transition = 'transform 160ms ease, opacity 160ms ease, filter 160ms ease';
    targetPage.style.transform = 'perspective(1400px) rotateY(0deg) translateX(0) scale(1)';
    targetPage.style.opacity = '1';
    targetPage.style.filter = '';

    state.currentPageEl.style.transition = 'transform 160ms ease, opacity 160ms ease, filter 160ms ease';
    state.currentPageEl.style.opacity = '0';
    state.currentPageEl.style.transform = `perspective(1400px) rotateY(${step > 0 ? 30 : -30}deg) translateX(${step > 0 ? -16 : 16}%)`;

    dragState = null;
    currentPageIndex = targetIndex;
    setTimeout(() => {
        const overlay = document.getElementById(OVERLAY_ID);
        const content = overlay?.querySelector('#novel_reader_dev_content');
        if (content) {
            renderPagingMode(content, pages, settings, { animate: false, direction: step });
        }
        pageTransitioning = false;
        updatePagingControls(pages.length);
        renderTocPanel();
    }, 170);
}

function startSimulationDrag({ stage, pointerId, startX, pages, settings }) {
    if (dragState || pageTransitioning || menuVisible) return;
    const currentPageEl = stage.querySelector('.novel-reader-dev-page');
    if (!currentPageEl) return;
    dragState = {
        stage,
        pointerId,
        startX,
        direction: 0,
        ratio: 0,
        pages,
        settings,
        currentPageEl,
        targetPageEl: null,
        targetIndex: -1,
    };
}

function moveSimulationDrag(clientX) {
    if (!dragState) return;
    const state = dragState;
    const stageRect = state.stage.getBoundingClientRect();
    const width = Math.max(320, stageRect.width);
    const dx = clientX - state.startX;
    if (!state.direction) {
        if (Math.abs(dx) < 8) return;
        state.direction = dx < 0 ? 1 : -1;
        state.targetIndex = currentPageIndex + state.direction;
        if (state.targetIndex < 0 || state.targetIndex >= state.pages.length) {
            cancelSimulationDrag();
            return;
        }
        state.targetPageEl = createPagingPageElement(state.pages[state.targetIndex], state.settings);
        state.targetPageEl.classList.add('nr-dev-sim-drag-target');
        state.currentPageEl.classList.add('nr-dev-sim-drag-current');
        state.stage.appendChild(state.targetPageEl);
    }
    const raw = (state.direction > 0 ? -dx : dx) / width;
    state.ratio = Math.max(0, Math.min(1, raw));
    updateSimulationDragFrame(state, state.ratio);
}

function endSimulationDrag() {
    if (!dragState) return;
    const state = dragState;
    const threshold = 0.30;
    if (state.ratio >= threshold && state.direction !== 0) {
        pageTransitioning = true;
        commitSimulationDrag(state.direction);
    } else {
        cancelSimulationDrag();
    }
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
            <button class="novel-reader-dev-tap-zone-center" aria-label="打开阅读菜单"></button>
            <button class="novel-reader-dev-tap-zone right" data-step="1" aria-label="下一页"></button>
        `;
    }

    const stage = content.querySelector('.novel-reader-dev-stage');
    if (!stage) return;
    if (dragState) {
        dragState = null;
    }
    stage.setAttribute('data-page-effect', settings.pageEffect);

    const current = pages[currentPageIndex];
    const nextPage = createPagingPageElement(current, settings);

    const oldPage = stage.querySelector('.novel-reader-dev-page');
    if (!oldPage) {
        stage.innerHTML = '';
        stage.appendChild(nextPage);
        pageTransitioning = false;
        return;
    }

    if (settings.pageEffect === 'none' || !animate) {
        stage.innerHTML = '';
        stage.appendChild(nextPage);
        pageTransitioning = false;
        return;
    }

    const forward = direction >= 0;
    pageTransitioning = true;
    if (settings.pageEffect === 'fade') {
        oldPage.classList.add('nr-dev-fade-out');
        nextPage.classList.add('nr-dev-fade-in');
    } else if (settings.pageEffect === 'simulation') {
        oldPage.classList.add(forward ? 'nr-dev-sim-out-next' : 'nr-dev-sim-out-prev');
        nextPage.classList.add(forward ? 'nr-dev-sim-in-next' : 'nr-dev-sim-in-prev');
    } else {
        oldPage.classList.add(forward ? 'nr-dev-slide-out-left' : 'nr-dev-slide-out-right');
        nextPage.classList.add(forward ? 'nr-dev-slide-in-right' : 'nr-dev-slide-in-left');
    }

    stage.appendChild(nextPage);
    setTimeout(() => {
        oldPage.remove();
        nextPage.classList.remove('nr-dev-fade-in', 'nr-dev-slide-in-right', 'nr-dev-slide-in-left', 'nr-dev-sim-in-next', 'nr-dev-sim-in-prev');
        pageTransitioning = false;
        if (queuedPageStep !== 0) {
            const step = queuedPageStep;
            queuedPageStep = 0;
            movePage(step);
        }
    }, 420);
}

/* ▼▼▼ 本地测试版：统一更新分页状态显示与按钮状态 ▼▼▼ */
function updatePagingControls(totalPages) {
    const overlay = document.getElementById(OVERLAY_ID);
    const prevBtn = overlay?.querySelector('#novel_reader_dev_prev');
    const nextBtn = overlay?.querySelector('#novel_reader_dev_next');
    const meta = overlay?.querySelector('#novel_reader_dev_meta');
    if (prevBtn) prevBtn.disabled = currentPageIndex <= 0;
    if (nextBtn) nextBtn.disabled = currentPageIndex >= Math.max(0, totalPages - 1);
    const currentPage = currentReaderModel.pages[currentPageIndex];
    if (meta) {
        if (currentPage?.chapterTitle) {
            meta.textContent = `模式: 左右翻页 / ${currentPage.chapterTitle}`;
        } else {
            meta.textContent = '模式: 左右翻页';
        }
    }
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
    if (dragState) return;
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
    overlay.querySelector('#novel_reader_dev_toggle_topbar')?.addEventListener('click', () => {
        const settings = ensureSettings();
        settings.hideTopBarInFullscreen = !settings.hideTopBarInFullscreen;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
    });
    overlay.querySelector('#novel_reader_dev_toggle_bottombar')?.addEventListener('click', () => {
        const settings = ensureSettings();
        settings.hideBottomBarInFullscreen = !settings.hideBottomBarInFullscreen;
        saveSettingsDebounced();
        applyFullscreenVisibility();
        refreshReaderMenuLabels();
    });
    overlay.querySelector('#novel_reader_dev_toc_close')?.addEventListener('click', () => {
        document.getElementById('novel_reader_dev_toc_panel')?.classList.add('displayNone');
    });

    /* ▼▼▼ 本地测试版：仿真翻页拖拽手势（pointer 统一鼠标与触屏） ▼▼▼ */
    overlay.addEventListener('pointerdown', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging' || settings.pageEffect !== 'simulation') return;
        if (event.button !== 0) return;
        if (menuVisible) return;
        if (event.target.closest('.novel-reader-dev-tap-zone') || event.target.closest('.novel-reader-dev-tap-zone-center')) return;
        if (event.target.closest('.novel-reader-dev-menu') || event.target.closest('.novel-reader-dev-toc-panel') || event.target.closest('.novel-reader-dev-back-btn')) return;
        const stage = event.target.closest('.novel-reader-dev-stage');
        if (!stage) return;
        if (pageTransitioning) return;
        startSimulationDrag({
            stage,
            pointerId: event.pointerId,
            startX: event.clientX,
            pages: currentReaderModel.pages || [],
            settings,
        });
    });

    overlay.addEventListener('pointermove', (event) => {
        if (!dragState) return;
        if (dragState.pointerId !== event.pointerId) return;
        event.preventDefault();
        moveSimulationDrag(event.clientX);
    }, { passive: false });

    overlay.addEventListener('pointerup', (event) => {
        if (!dragState) return;
        if (dragState.pointerId !== event.pointerId) return;
        endSimulationDrag();
    });

    overlay.addEventListener('pointercancel', (event) => {
        if (!dragState) return;
        if (dragState.pointerId !== event.pointerId) return;
        cancelSimulationDrag();
    });

    overlay.addEventListener('click', (event) => {
        const tapZone = event.target.closest('.novel-reader-dev-tap-zone');
        if (tapZone) {
            const step = Number(tapZone.getAttribute('data-step') ?? 0);
            if (!Number.isNaN(step) && step !== 0) {
                movePage(step);
            }
            return;
        }
        const centerTap = event.target.closest('.novel-reader-dev-tap-zone-center');
        if (centerTap) {
            const menu = document.getElementById('novel_reader_dev_menu');
            if (menu) {
                menuVisible = !menuVisible;
                menu.classList.toggle('displayNone', !menuVisible);
                if (!menuVisible) {
                    document.getElementById('novel_reader_dev_toc_panel')?.classList.add('displayNone');
                }
                refreshReaderMenuLabels();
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
        const menu = document.getElementById('novel_reader_dev_menu');
        if (menu && !menu.classList.contains('displayNone') && !menu.contains(event.target)) {
            menu.classList.add('displayNone');
            menuVisible = false;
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
        if (settings.pageEffect === 'simulation') return;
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
        if (settings.pageEffect === 'simulation') return;
        const point = event.touches?.[0];
        if (!point) return;
        const dx = Math.abs(point.clientX - touchStartX);
        const dy = Math.abs(point.clientY - touchStartY);
        if (dx > dy) {
            // 检测到横向手势时，阻止浏览器把它当成上下滚动
            event.preventDefault();
        }
    }, { passive: false });

    overlay.addEventListener('touchend', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging' || !touching) return;
        if (settings.pageEffect === 'simulation') return;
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
        if (settings.pageEffect === 'simulation') return;
        if (!overlay.contains(event.target)) return;
        movePage(1);
    });

    overlay.addEventListener('swiped-right', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') return;
        if (settings.pageEffect === 'simulation') return;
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
                <b>Novel Reader Dev / 阅读模式本地测试版</b>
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
                            <option value="vertical">滚动</option>
                            <option value="paging">翻页</option>
                        </select>
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">翻页动画</span>
                        <select id="novel_reader_dev_page_effect" class="text_pole">
                            <option value="slide">覆盖</option>
                            <option value="fade">淡入</option>
                            <option value="simulation">仿真</option>
                            <option value="none">无</option>
                        </select>
                    </label>
                    <small class="novel-reader-dev-help">仿真模式会模拟纸页翻转，性能开销更大。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">阅读布局</span>
                        <select id="novel_reader_dev_reader_layout" class="text_pole">
                            <option value="bubble">气泡</option>
                            <option value="classic">经典</option>
                        </select>
                    </label>
                    <small class="novel-reader-dev-help">气泡偏聊天感，经典偏纸书感。</small>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>章节与目录</h4>
                    <small class="novel-reader-dev-help">按对话轮次自动分章并支持目录跳转。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_chapter_mode" type="checkbox">
                        <span>按轮分章</span>
                    </label>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_merge_book" type="checkbox">
                        <span>合并正文</span>
                    </label>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>全屏与沉浸</h4>
                    <small class="novel-reader-dev-help">隐藏酒馆 UI，只保留阅读内容。顶栏+底栏都隐藏时会自动进入纯净阅读，并可点屏幕中间呼出菜单。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_hide_topbar" type="checkbox">
                        <span>隐藏顶栏</span>
                    </label>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_hide_bottombar" type="checkbox">
                        <span>隐藏底栏</span>
                    </label>
                </div>

                <div class="novel-reader-dev-settings-group">
                    <h4>背景与排版</h4>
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
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">字号</span>
                        <input id="novel_reader_dev_font_size" type="number" class="text_pole widthNatural" min="14" max="42" step="1">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">行距</span>
                        <input id="novel_reader_dev_line_height" type="number" class="text_pole widthNatural" min="1.2" max="2.6" step="0.1">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">段距</span>
                        <input id="novel_reader_dev_paragraph_spacing" type="number" class="text_pole widthNatural" min="0" max="48" step="1">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">字距</span>
                        <input id="novel_reader_dev_letter_spacing" type="number" class="text_pole widthNatural" min="-1" max="6" step="0.1">
                    </label>
                    <small class="novel-reader-dev-help">排版调整会在阅读与导出中同步生效。</small>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>头像显示</h4>
                    <small class="novel-reader-dev-help">按当前酒馆头像规则显示 user/char 头像；可用 CSS 继续自定义位置、大小和风格。</small>
                    <label class="checkbox_label">
                        <input id="novel_reader_dev_show_avatars" type="checkbox">
                        <span>显示头像</span>
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">头像位置</span>
                        <select id="novel_reader_dev_avatar_placement" class="text_pole">
                            <option value="split">分边（user 右 / char 左）</option>
                            <option value="left">全部靠左</option>
                            <option value="right">全部靠右</option>
                        </select>
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">头像形状</span>
                        <select id="novel_reader_dev_avatar_shape" class="text_pole">
                            <option value="circle">圆形</option>
                            <option value="rounded">圆角</option>
                            <option value="square">方形</option>
                        </select>
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">头像大小</span>
                        <input id="novel_reader_dev_avatar_size" type="number" class="text_pole widthNatural" min="22" max="90" step="1">
                    </label>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>字体</h4>
                    <small class="novel-reader-dev-help">支持本地字体上传和字体链接导入；导入后会长期保存，阅读与导出都可沿用。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">当前字体</span>
                        <select id="novel_reader_dev_font_select" class="text_pole"></select>
                    </label>
                    <div class="flex-container flexGap5 marginTopBot5">
                        <button id="novel_reader_dev_upload_font_btn" class="menu_button menu_button_icon">上传字体文件</button>
                        <button id="novel_reader_dev_remove_font_btn" class="menu_button menu_button_icon">删除选中字体</button>
                        <input id="novel_reader_dev_font_upload_input" type="file" accept=".ttf,.otf,.woff,.woff2,font/*" hidden>
                    </div>
                    <div class="flex-container flexGap5 marginTopBot5">
                        <input id="novel_reader_dev_font_url_input" type="text" class="text_pole flex1" placeholder="https://example.com/font.woff2">
                        <button id="novel_reader_dev_add_font_url_btn" class="menu_button menu_button_icon">导入链接字体</button>
                    </div>
                    <small class="novel-reader-dev-help">建议优先使用 woff2；外链字体在离线阅读器可能无法加载。</small>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>高级排版（图2风格）</h4>
                    <small class="novel-reader-dev-help">这里是更细颗粒的排版参数，适合你说的“阅读 App 级”微调。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">对齐方式</span>
                        <select id="novel_reader_dev_text_align" class="text_pole">
                            <option value="justify">两端对齐</option>
                            <option value="left">左对齐</option>
                        </select>
                    </label>
                    <small class="novel-reader-dev-help">两端对齐更像书籍排版，左对齐更像聊天阅读。</small>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">首行缩进(em)</span>
                        <input id="novel_reader_dev_first_line_indent" type="number" class="text_pole widthNatural" min="0" max="4" step="0.1">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">正文宽度(px)</span>
                        <input id="novel_reader_dev_content_width" type="number" class="text_pole widthNatural" min="560" max="1400" step="10">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">章节块间距(px)</span>
                        <input id="novel_reader_dev_article_gap" type="number" class="text_pole widthNatural" min="0" max="60" step="1">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">标题字号倍率</span>
                        <input id="novel_reader_dev_title_scale" type="number" class="text_pole widthNatural" min="1" max="2.2" step="0.05">
                    </label>
                    <label class="flex-container alignItemsCenter marginTopBot5">
                        <span class="flex1">标题下间距(px)</span>
                        <input id="novel_reader_dev_title_margin_bottom" type="number" class="text_pole widthNatural" min="0" max="42" step="1">
                    </label>
                    <small class="novel-reader-dev-help">这些参数会同步影响阅读界面和导出结果。</small>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>高级 CSS 自定义</h4>
                    <small class="novel-reader-dev-help">你可以写 CSS 精确控制头像位置、正文细节、特殊动画等（仅影响本插件阅读层）。</small>
                    <textarea id="novel_reader_dev_custom_css" class="text_pole" rows="7" placeholder=".novel-reader-dev-avatar-item { box-shadow: 0 0 0 1px rgba(255,255,255,.2); }"></textarea>
                    <small class="novel-reader-dev-help">建议逐步修改并测试，错误 CSS 可能导致显示异常。</small>
                </div>
                <div class="novel-reader-dev-settings-group">
                    <h4>导出</h4>
                    <small class="novel-reader-dev-help">导出会沿用当前布局、背景、排版等设置。</small>
                    <div class="flex-container flexGap5 marginTopBot5">
                        <button id="novel_reader_dev_export_html" class="menu_button menu_button_icon">导出 HTML</button>
                        <button id="novel_reader_dev_export_epub" class="menu_button menu_button_icon">导出 EPUB</button>
                    </div>
                    <small class="novel-reader-dev-help">HTML（更像网页，样式还原高）：桌面推荐 Edge/Chrome；安卓推荐 Kiwi。EPUB（阅读器兼容强）：安卓推荐 ReadEra（稳定）/Moon+（排版强）/Lithium（轻量）；iOS 推荐 Apple Books。</small>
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
    const mergeBook = document.getElementById('novel_reader_dev_merge_book');
    const hideTopBar = document.getElementById('novel_reader_dev_hide_topbar');
    const hideBottomBar = document.getElementById('novel_reader_dev_hide_bottombar');
    const showAvatars = document.getElementById('novel_reader_dev_show_avatars');
    const avatarPlacement = document.getElementById('novel_reader_dev_avatar_placement');
    const avatarShape = document.getElementById('novel_reader_dev_avatar_shape');
    const avatarSize = document.getElementById('novel_reader_dev_avatar_size');
    const fontSize = document.getElementById('novel_reader_dev_font_size');
    const lineHeight = document.getElementById('novel_reader_dev_line_height');
    const paragraphSpacing = document.getElementById('novel_reader_dev_paragraph_spacing');
    const letterSpacing = document.getElementById('novel_reader_dev_letter_spacing');
    const textAlign = document.getElementById('novel_reader_dev_text_align');
    const firstLineIndent = document.getElementById('novel_reader_dev_first_line_indent');
    const contentWidth = document.getElementById('novel_reader_dev_content_width');
    const articleGap = document.getElementById('novel_reader_dev_article_gap');
    const titleScale = document.getElementById('novel_reader_dev_title_scale');
    const titleMarginBottom = document.getElementById('novel_reader_dev_title_margin_bottom');
    const customCss = document.getElementById('novel_reader_dev_custom_css');
    const fontSelect = document.getElementById('novel_reader_dev_font_select');
    const uploadFontBtn = document.getElementById('novel_reader_dev_upload_font_btn');
    const removeFontBtn = document.getElementById('novel_reader_dev_remove_font_btn');
    const fontUploadInput = document.getElementById('novel_reader_dev_font_upload_input');
    const fontUrlInput = document.getElementById('novel_reader_dev_font_url_input');
    const addFontUrlBtn = document.getElementById('novel_reader_dev_add_font_url_btn');
    const exportHtmlBtn = document.getElementById('novel_reader_dev_export_html');
    const exportEpubBtn = document.getElementById('novel_reader_dev_export_epub');
    if (!viewMode || !pageEffect || !readerLayout || !backgroundSelect || !uploadBgBtn || !removeBgBtn || !bgUploadInput || !chapterMode || !mergeBook || !hideTopBar || !hideBottomBar || !showAvatars || !avatarPlacement || !avatarShape || !avatarSize || !fontSize || !lineHeight || !paragraphSpacing || !letterSpacing || !textAlign || !firstLineIndent || !contentWidth || !articleGap || !titleScale || !titleMarginBottom || !customCss || !fontSelect || !uploadFontBtn || !removeFontBtn || !fontUploadInput || !fontUrlInput || !addFontUrlBtn || !exportHtmlBtn || !exportEpubBtn) return;

    viewMode.value = settings.viewMode;
    pageEffect.value = settings.pageEffect;
    readerLayout.value = settings.readerLayout;
    backgroundSelect.value = settings.activeBackgroundId;
    chapterMode.checked = settings.chapterMode;
    mergeBook.checked = settings.mergeMessagesAsBook;
    hideTopBar.checked = settings.hideTopBarInFullscreen;
    hideBottomBar.checked = settings.hideBottomBarInFullscreen;
    showAvatars.checked = settings.showAvatars;
    avatarPlacement.value = settings.avatarPlacement;
    avatarShape.value = settings.avatarShape;
    avatarSize.value = String(settings.avatarSize);
    fontSize.value = String(settings.fontSize);
    lineHeight.value = String(settings.lineHeight);
    paragraphSpacing.value = String(settings.paragraphSpacing);
    letterSpacing.value = String(settings.letterSpacing);
    textAlign.value = settings.textAlign;
    firstLineIndent.value = String(settings.firstLineIndent);
    contentWidth.value = String(settings.contentWidth);
    articleGap.value = String(settings.articleGap);
    titleScale.value = String(settings.titleScale);
    titleMarginBottom.value = String(settings.titleMarginBottom);
    customCss.value = settings.customCss;
    refreshBackgroundControls();
    refreshFontControls();

    const rerender = () => renderReader({ resetPage: false });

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
        saveSettingsDebounced();
        rerender();
    });

    mergeBook.addEventListener('change', () => {
        settings.mergeMessagesAsBook = mergeBook.checked;
        saveSettingsDebounced();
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

    showAvatars.addEventListener('change', () => {
        settings.showAvatars = showAvatars.checked;
        saveSettingsDebounced();
        rerender();
    });

    avatarPlacement.addEventListener('change', () => {
        settings.avatarPlacement = avatarPlacement.value;
        saveSettingsDebounced();
        rerender();
    });

    avatarShape.addEventListener('change', () => {
        settings.avatarShape = avatarShape.value;
        saveSettingsDebounced();
        rerender();
    });

    avatarSize.addEventListener('change', () => {
        settings.avatarSize = Math.max(22, Math.min(90, Number(avatarSize.value) || DEFAULT_SETTINGS.avatarSize));
        avatarSize.value = String(settings.avatarSize);
        saveSettingsDebounced();
        applyReaderVisualMode();
        rerender();
    });

    fontSize.addEventListener('change', () => {
        settings.fontSize = Math.max(14, Math.min(42, Number(fontSize.value) || DEFAULT_SETTINGS.fontSize));
        fontSize.value = String(settings.fontSize);
        saveSettingsDebounced();
        rerender();
    });

    lineHeight.addEventListener('change', () => {
        settings.lineHeight = Math.max(1.2, Math.min(2.6, Number(lineHeight.value) || DEFAULT_SETTINGS.lineHeight));
        lineHeight.value = String(settings.lineHeight);
        saveSettingsDebounced();
        rerender();
    });

    paragraphSpacing.addEventListener('change', () => {
        settings.paragraphSpacing = Math.max(0, Math.min(48, Number(paragraphSpacing.value) || DEFAULT_SETTINGS.paragraphSpacing));
        paragraphSpacing.value = String(settings.paragraphSpacing);
        saveSettingsDebounced();
        rerender();
    });

    letterSpacing.addEventListener('change', () => {
        settings.letterSpacing = Math.max(-1, Math.min(6, Number(letterSpacing.value) || DEFAULT_SETTINGS.letterSpacing));
        letterSpacing.value = String(settings.letterSpacing);
        saveSettingsDebounced();
        rerender();
    });

    textAlign.addEventListener('change', () => {
        settings.textAlign = textAlign.value;
        saveSettingsDebounced();
        rerender();
    });

    firstLineIndent.addEventListener('change', () => {
        settings.firstLineIndent = Math.max(0, Math.min(4, Number(firstLineIndent.value) || DEFAULT_SETTINGS.firstLineIndent));
        firstLineIndent.value = String(settings.firstLineIndent);
        saveSettingsDebounced();
        rerender();
    });

    contentWidth.addEventListener('change', () => {
        settings.contentWidth = Math.max(560, Math.min(1400, Number(contentWidth.value) || DEFAULT_SETTINGS.contentWidth));
        contentWidth.value = String(settings.contentWidth);
        saveSettingsDebounced();
        rerender();
    });

    articleGap.addEventListener('change', () => {
        settings.articleGap = Math.max(0, Math.min(60, Number(articleGap.value) || DEFAULT_SETTINGS.articleGap));
        articleGap.value = String(settings.articleGap);
        saveSettingsDebounced();
        rerender();
    });

    titleScale.addEventListener('change', () => {
        settings.titleScale = Math.max(1, Math.min(2.2, Number(titleScale.value) || DEFAULT_SETTINGS.titleScale));
        titleScale.value = String(settings.titleScale);
        saveSettingsDebounced();
        rerender();
    });

    titleMarginBottom.addEventListener('change', () => {
        settings.titleMarginBottom = Math.max(0, Math.min(42, Number(titleMarginBottom.value) || DEFAULT_SETTINGS.titleMarginBottom));
        titleMarginBottom.value = String(settings.titleMarginBottom);
        saveSettingsDebounced();
        rerender();
    });

    customCss.addEventListener('change', () => {
        settings.customCss = String(customCss.value || '');
        saveSettingsDebounced();
        applyReaderVisualMode();
        rerender();
    });

    fontSelect.addEventListener('change', () => {
        settings.activeFontId = fontSelect.value;
        saveSettingsDebounced();
        applyReaderVisualMode();
        rerender();
    });

    uploadFontBtn.addEventListener('click', () => fontUploadInput.click());
    fontUploadInput.addEventListener('change', () => {
        const file = fontUploadInput.files?.[0];
        if (!file) return;
        const valid = /\.(ttf|otf|woff2?|TTF|OTF|WOFF2?)$/.test(file.name) || file.type.startsWith('font/');
        if (!valid) {
            notify('请选择字体文件（ttf/otf/woff/woff2）。', 'warning');
            return;
        }
        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = String(reader.result || '');
            if (!dataUrl.startsWith('data:')) {
                notify('字体读取失败，请重试。', 'error');
                return;
            }
            const id = `font_${Date.now()}`;
            settings.fontLibrary.push({
                id,
                name: file.name.replace(/\.[^/.]+$/, ''),
                type: 'uploaded',
                dataUrl,
            });
            settings.activeFontId = id;
            saveSettingsDebounced();
            refreshFontControls();
            applyReaderVisualMode();
            rerender();
            notify('字体已导入并保存。', 'success');
        };
        reader.readAsDataURL(file);
        fontUploadInput.value = '';
    });

    addFontUrlBtn.addEventListener('click', () => {
        const url = String(fontUrlInput.value || '').trim();
        if (!/^https?:\\/\\//i.test(url)) {
            notify('请输入有效的字体链接（http/https）。', 'warning');
            return;
        }
        const id = `font_${Date.now()}`;
        let name = '';
        try {
            const parsed = new URL(url);
            name = decodeURIComponent(parsed.pathname.split('/').pop() || '链接字体').replace(/\.[^/.]+$/, '');
        } catch {
            name = '链接字体';
        }
        settings.fontLibrary.push({
            id,
            name: name || '链接字体',
            type: 'url',
            url,
        });
        settings.activeFontId = id;
        saveSettingsDebounced();
        refreshFontControls();
        applyReaderVisualMode();
        rerender();
        notify('链接字体已添加并保存。', 'success');
    });

    removeFontBtn.addEventListener('click', () => {
        const id = fontSelect.value;
        if (!id || id === 'font-system-default') {
            notify('系统默认字体不能删除。', 'warning');
            return;
        }
        settings.fontLibrary = settings.fontLibrary.filter(item => item.id !== id);
        if (!settings.fontLibrary.some(item => item.id === settings.activeFontId)) {
            settings.activeFontId = 'font-system-default';
        }
        saveSettingsDebounced();
        refreshFontControls();
        applyReaderVisualMode();
        rerender();
        notify('已删除选中字体。', 'success');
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
