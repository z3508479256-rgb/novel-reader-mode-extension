import { chat, eventSource, event_types, saveSettingsDebounced } from '../../../../script.js';
import { extension_settings } from '../../../extensions.js';

/* ▼▼▼ 小说阅读模式：常量与默认配置 ▼▼▼ */
const EXTENSION_KEY = 'novelReader';
const CONTAINER_ID = 'novel_reader_container';
const OVERLAY_ID = 'novel_reader_overlay';
const DEFAULT_SETTINGS = {
    viewMode: 'vertical', // vertical | paging
    pageEffect: 'slide', // slide | fade | none
    showNames: true,
    fontSize: 20,
    lineHeight: 1.8,
    pagePadding: 24,
};

let currentPageIndex = 0;
let wheelLocked = false;
let touchStartX = 0;
let touchStartY = 0;
let touchPointerActive = false;

/* ▼▼▼ 小说阅读模式：设置初始化与兜底 ▼▼▼ */
function ensureSettings() {
    if (!extension_settings[EXTENSION_KEY] || typeof extension_settings[EXTENSION_KEY] !== 'object') {
        extension_settings[EXTENSION_KEY] = { ...DEFAULT_SETTINGS };
    }

    const settings = extension_settings[EXTENSION_KEY];
    settings.viewMode = ['vertical', 'paging'].includes(settings.viewMode) ? settings.viewMode : DEFAULT_SETTINGS.viewMode;
    settings.pageEffect = ['slide', 'fade', 'none'].includes(settings.pageEffect) ? settings.pageEffect : DEFAULT_SETTINGS.pageEffect;
    settings.showNames = Boolean(settings.showNames);
    settings.fontSize = Number.isFinite(Number(settings.fontSize)) ? Number(settings.fontSize) : DEFAULT_SETTINGS.fontSize;
    settings.lineHeight = Number.isFinite(Number(settings.lineHeight)) ? Number(settings.lineHeight) : DEFAULT_SETTINGS.lineHeight;
    settings.pagePadding = Number.isFinite(Number(settings.pagePadding)) ? Number(settings.pagePadding) : DEFAULT_SETTINGS.pagePadding;
    return settings;
}

/* ▼▼▼ 小说阅读模式：文本安全处理与消息抽取 ▼▼▼ */
function escapeHtml(text) {
    return String(text)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll('\'', '&#39;');
}

function getReadableMessages() {
    return chat
        .filter(item => item && !item.is_system && typeof item.mes === 'string' && item.mes.trim() && item.mes.trim() !== '...')
        .map(item => ({
            name: item.name || (item.is_user ? '你' : '角色'),
            text: item.mes.trim(),
        }));
}

/* ▼▼▼ 小说阅读模式：阅读层创建与开关 ▼▼▼ */
function createOverlayIfNeeded() {
    let overlay = document.getElementById(OVERLAY_ID);
    if (overlay) {
        return overlay;
    }

    overlay = document.createElement('div');
    overlay.id = OVERLAY_ID;
    overlay.className = 'novel-reader-overlay displayNone';
    overlay.innerHTML = `
        <div class="novel-reader-toolbar">
            <div class="novel-reader-title">小说阅读模式</div>
            <div class="novel-reader-toolbar-actions">
                <button id="novel_reader_prev" class="menu_button menu_button_icon" title="上一页">上一页</button>
                <button id="novel_reader_next" class="menu_button menu_button_icon" title="下一页">下一页</button>
                <button id="novel_reader_close" class="menu_button menu_button_icon" title="关闭并返回酒馆界面">
                    关闭阅读模式
                </button>
            </div>
        </div>
        <div id="novel_reader_content" class="novel-reader-content"></div>
        <div id="novel_reader_empty" class="novel-reader-empty displayNone">当前聊天还没有可阅读的消息。</div>
    `;

    document.body.appendChild(overlay);
    bindOverlayEvents();
    return overlay;
}

function openReader() {
    const overlay = createOverlayIfNeeded();
    overlay.classList.remove('displayNone');
    document.body.classList.add('novel-reader-open');
    renderReader({ resetPage: false });
}

function closeReader() {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) {
        return;
    }
    overlay.classList.add('displayNone');
    document.body.classList.remove('novel-reader-open');
}

/* ▼▼▼ 小说阅读模式：渲染主流程 ▼▼▼ */
function renderReader({ resetPage = false } = {}) {
    const settings = ensureSettings();
    const overlay = createOverlayIfNeeded();
    const content = overlay.querySelector('#novel_reader_content');
    const empty = overlay.querySelector('#novel_reader_empty');
    const prevBtn = overlay.querySelector('#novel_reader_prev');
    const nextBtn = overlay.querySelector('#novel_reader_next');
    const messages = getReadableMessages();

    content.style.setProperty('--novel-font-size', `${settings.fontSize}px`);
    content.style.setProperty('--novel-line-height', String(settings.lineHeight));
    content.style.setProperty('--novel-page-padding', `${settings.pagePadding}px`);

    if (messages.length === 0) {
        content.innerHTML = '';
        empty.classList.remove('displayNone');
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
    }

    empty.classList.add('displayNone');
    if (resetPage) {
        currentPageIndex = 0;
    } else if (currentPageIndex >= messages.length) {
        currentPageIndex = messages.length - 1;
    }

    if (settings.viewMode === 'vertical') {
        renderVerticalMode(content, messages, settings);
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        return;
    }

    renderPagingMode(content, messages, settings, { animate: false, direction: 1 });
    prevBtn.disabled = currentPageIndex <= 0;
    nextBtn.disabled = currentPageIndex >= messages.length - 1;
}

/* ▼▼▼ 小说阅读模式：上下滚动（小说流） ▼▼▼ */
function renderVerticalMode(content, messages, settings) {
    content.classList.remove('novel-reader-paging');
    content.classList.add('novel-reader-vertical');

    const articleList = messages.map((item, index) => {
        const titleHtml = settings.showNames
            ? `<div class="novel-reader-speaker">${escapeHtml(item.name)} · 第 ${index + 1} 段</div>`
            : '';
        const textHtml = escapeHtml(item.text).replaceAll('\n', '<br>');
        return `
            <section class="novel-reader-article">
                ${titleHtml}
                <div class="novel-reader-text">${textHtml}</div>
            </section>
        `;
    }).join('');

    content.innerHTML = `<div class="novel-reader-scroll">${articleList}</div>`;
}

/* ▼▼▼ 小说阅读模式：左右翻页（覆盖滑动 / 淡入淡出） ▼▼▼ */
function renderPagingMode(content, messages, settings, { animate = false, direction = 1 } = {}) {
    content.classList.remove('novel-reader-vertical');
    content.classList.add('novel-reader-paging');

    if (!content.querySelector('.novel-reader-stage')) {
        content.innerHTML = '<div class="novel-reader-stage"></div>';
    }

    const stage = content.querySelector('.novel-reader-stage');
    const pageHtml = buildPagingPageHtml(messages[currentPageIndex], currentPageIndex, messages.length, settings.showNames);
    const nextPage = document.createElement('div');
    nextPage.className = 'novel-reader-page';
    nextPage.innerHTML = pageHtml;

    const oldPage = stage.querySelector('.novel-reader-page');
    if (!oldPage || !animate || settings.pageEffect === 'none') {
        stage.innerHTML = '';
        stage.appendChild(nextPage);
        return;
    }

    if (settings.pageEffect === 'fade') {
        oldPage.classList.add('nr-fade-out');
        nextPage.classList.add('nr-fade-in');
    } else {
        const isForward = direction >= 0;
        oldPage.classList.add(isForward ? 'nr-slide-out-left' : 'nr-slide-out-right');
        nextPage.classList.add(isForward ? 'nr-slide-in-right' : 'nr-slide-in-left');
    }

    stage.appendChild(nextPage);
    setTimeout(() => {
        oldPage.remove();
        nextPage.classList.remove('nr-fade-in', 'nr-slide-in-right', 'nr-slide-in-left');
    }, 260);
}

function buildPagingPageHtml(message, index, total, showNames) {
    const titleHtml = showNames ? `<div class="novel-reader-speaker">${escapeHtml(message.name)}</div>` : '';
    const textHtml = escapeHtml(message.text).replaceAll('\n', '<br>');

    return `
        <div class="novel-reader-page-inner">
            <div class="novel-reader-page-meta">第 ${index + 1} / ${total} 页</div>
            ${titleHtml}
            <div class="novel-reader-text">${textHtml}</div>
        </div>
    `;
}

/* ▼▼▼ 小说阅读模式：翻页控制（按钮 / 键盘 / 滚轮） ▼▼▼ */
function movePage(step) {
    const settings = ensureSettings();
    if (settings.viewMode !== 'paging') {
        return;
    }

    const messages = getReadableMessages();
    if (!messages.length) {
        return;
    }

    const targetIndex = Math.max(0, Math.min(messages.length - 1, currentPageIndex + step));
    if (targetIndex === currentPageIndex) {
        return;
    }

    currentPageIndex = targetIndex;
    const overlay = document.getElementById(OVERLAY_ID);
    const content = overlay?.querySelector('#novel_reader_content');
    if (content) {
        renderPagingMode(content, messages, settings, { animate: true, direction: step });
    }

    const prevBtn = overlay?.querySelector('#novel_reader_prev');
    const nextBtn = overlay?.querySelector('#novel_reader_next');
    if (prevBtn) prevBtn.disabled = currentPageIndex <= 0;
    if (nextBtn) nextBtn.disabled = currentPageIndex >= messages.length - 1;
}

function bindOverlayEvents() {
    const overlay = document.getElementById(OVERLAY_ID);
    if (!overlay) {
        return;
    }

    overlay.querySelector('#novel_reader_close')?.addEventListener('click', closeReader);
    overlay.querySelector('#novel_reader_prev')?.addEventListener('click', () => movePage(-1));
    overlay.querySelector('#novel_reader_next')?.addEventListener('click', () => movePage(1));

    overlay.addEventListener('wheel', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') {
            return;
        }
        if (wheelLocked) {
            return;
        }
        if (Math.abs(event.deltaY) < 20) {
            return;
        }
        wheelLocked = true;
        movePage(event.deltaY > 0 ? 1 : -1);
        setTimeout(() => {
            wheelLocked = false;
        }, 180);
    }, { passive: true });

    /* ▼▼▼ 小说阅读模式：移动端触摸手势（左右滑动翻页） ▼▼▼ */
    overlay.addEventListener('touchstart', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging') {
            return;
        }

        const point = event.touches?.[0];
        if (!point) {
            return;
        }
        touchPointerActive = true;
        touchStartX = point.clientX;
        touchStartY = point.clientY;
    }, { passive: true });

    overlay.addEventListener('touchend', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging' || !touchPointerActive) {
            return;
        }

        const point = event.changedTouches?.[0];
        touchPointerActive = false;
        if (!point) {
            return;
        }

        const deltaX = point.clientX - touchStartX;
        const deltaY = point.clientY - touchStartY;
        const absX = Math.abs(deltaX);
        const absY = Math.abs(deltaY);

        // 只把“明显水平滑动”识别为翻页，避免误触
        if (absX < 36 || absX <= absY * 1.2) {
            return;
        }

        movePage(deltaX < 0 ? 1 : -1);
    }, { passive: true });

    overlay.addEventListener('touchmove', (event) => {
        const settings = ensureSettings();
        if (settings.viewMode !== 'paging' || !touchPointerActive) {
            return;
        }
        const point = event.touches?.[0];
        if (!point) {
            return;
        }
        const deltaX = Math.abs(point.clientX - touchStartX);
        const deltaY = Math.abs(point.clientY - touchStartY);

        // 分页模式下，检测到水平拖动时阻止浏览器默认上下滚动
        if (deltaX > deltaY) {
            event.preventDefault();
        }
    }, { passive: false });

    document.addEventListener('keydown', (event) => {
        const isOpen = !overlay.classList.contains('displayNone');
        if (!isOpen) {
            return;
        }
        if (event.key === 'Escape') {
            closeReader();
            return;
        }
        if (event.key === 'ArrowLeft') {
            movePage(-1);
            return;
        }
        if (event.key === 'ArrowRight') {
            movePage(1);
        }
    });
}

/* ▼▼▼ 小说阅读模式：扩展设置面板 ▼▼▼ */
function renderSettingsPanel() {
    ensureSettings();

    const root = document.getElementById('extensions_settings2');
    if (!root || document.getElementById(CONTAINER_ID)) {
        return;
    }

    const wrapper = document.createElement('div');
    wrapper.id = CONTAINER_ID;
    wrapper.className = 'extension_container';
    wrapper.innerHTML = `
        <div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header">
                <b>Novel Reader Mode / 小说阅读模式</b>
                <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
            </div>
            <div class="inline-drawer-content">
                <div class="marginBot10">
                    <small>把聊天内容切换成小说阅读界面，可随时关闭回到原界面。</small>
                </div>
                <label class="checkbox_label">
                    <input id="novel_reader_show_names" type="checkbox">
                    <span>显示说话人名字</span>
                </label>
                <label class="flex-container alignItemsCenter marginTopBot5">
                    <span class="flex1">阅读方式</span>
                    <select id="novel_reader_view_mode" class="text_pole">
                        <option value="vertical">上下滚动（小说流）</option>
                        <option value="paging">左右翻页（单页）</option>
                    </select>
                </label>
                <label class="flex-container alignItemsCenter marginTopBot5">
                    <span class="flex1">翻页动画</span>
                    <select id="novel_reader_page_effect" class="text_pole">
                        <option value="slide">左右覆盖滑动</option>
                        <option value="fade">左右淡入淡出</option>
                        <option value="none">关闭动画</option>
                    </select>
                </label>
                <label class="flex-container alignItemsCenter marginTopBot5">
                    <span class="flex1">字号</span>
                    <input id="novel_reader_font_size" type="number" class="text_pole widthNatural" min="14" max="40" step="1">
                </label>
                <label class="flex-container alignItemsCenter marginTopBot5">
                    <span class="flex1">行距</span>
                    <input id="novel_reader_line_height" type="number" class="text_pole widthNatural" min="1.2" max="2.6" step="0.1">
                </label>
                <label class="flex-container alignItemsCenter marginTopBot5">
                    <span class="flex1">页边距</span>
                    <input id="novel_reader_page_padding" type="number" class="text_pole widthNatural" min="12" max="80" step="1">
                </label>
                <div class="flex-container flexGap5 marginTop10">
                    <button id="novel_reader_open" class="menu_button menu_button_icon">打开阅读模式</button>
                    <button id="novel_reader_close_from_panel" class="menu_button menu_button_icon">关闭阅读模式</button>
                </div>
            </div>
        </div>
    `;

    root.prepend(wrapper);
    bindSettingsPanel();
}

function bindSettingsPanel() {
    const settings = ensureSettings();
    const viewMode = document.getElementById('novel_reader_view_mode');
    const pageEffect = document.getElementById('novel_reader_page_effect');
    const showNames = document.getElementById('novel_reader_show_names');
    const fontSize = document.getElementById('novel_reader_font_size');
    const lineHeight = document.getElementById('novel_reader_line_height');
    const pagePadding = document.getElementById('novel_reader_page_padding');

    if (!viewMode || !pageEffect || !showNames || !fontSize || !lineHeight || !pagePadding) {
        return;
    }

    viewMode.value = settings.viewMode;
    pageEffect.value = settings.pageEffect;
    showNames.checked = settings.showNames;
    fontSize.value = String(settings.fontSize);
    lineHeight.value = String(settings.lineHeight);
    pagePadding.value = String(settings.pagePadding);

    const onViewModeChanged = () => {
        settings.viewMode = viewMode.value;
        saveSettingsDebounced();
        renderReader({ resetPage: false });
    };
    viewMode.addEventListener('change', onViewModeChanged);
    viewMode.addEventListener('input', onViewModeChanged);

    const onPageEffectChanged = () => {
        settings.pageEffect = pageEffect.value;
        saveSettingsDebounced();
        renderReader({ resetPage: false });
    };
    pageEffect.addEventListener('change', onPageEffectChanged);
    pageEffect.addEventListener('input', onPageEffectChanged);

    showNames.addEventListener('change', () => {
        settings.showNames = showNames.checked;
        saveSettingsDebounced();
        renderReader({ resetPage: false });
    });

    fontSize.addEventListener('change', () => {
        settings.fontSize = Math.max(14, Math.min(40, Number(fontSize.value) || DEFAULT_SETTINGS.fontSize));
        fontSize.value = String(settings.fontSize);
        saveSettingsDebounced();
        renderReader({ resetPage: false });
    });

    lineHeight.addEventListener('change', () => {
        settings.lineHeight = Math.max(1.2, Math.min(2.6, Number(lineHeight.value) || DEFAULT_SETTINGS.lineHeight));
        lineHeight.value = String(settings.lineHeight);
        saveSettingsDebounced();
        renderReader({ resetPage: false });
    });

    pagePadding.addEventListener('change', () => {
        settings.pagePadding = Math.max(12, Math.min(80, Number(pagePadding.value) || DEFAULT_SETTINGS.pagePadding));
        pagePadding.value = String(settings.pagePadding);
        saveSettingsDebounced();
        renderReader({ resetPage: false });
    });

    document.getElementById('novel_reader_open')?.addEventListener('click', openReader);
    document.getElementById('novel_reader_close_from_panel')?.addEventListener('click', closeReader);
}

/* ▼▼▼ 小说阅读模式：监听聊天事件，保证阅读层实时刷新 ▼▼▼ */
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

/* ▼▼▼ 小说阅读模式：扩展入口初始化 ▼▼▼ */
jQuery(() => {
    ensureSettings();
    renderSettingsPanel();
    createOverlayIfNeeded();
    bindChatEvents();
});
