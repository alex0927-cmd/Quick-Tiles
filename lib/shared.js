/**
 * Shared utilities for Швидкі Плитки extension.
 * Loaded via importScripts (service worker) or <script> (popup).
 */
(function initExtShared(globalScope) {
    const EXPORT_SCHEMA = 'quick_tiles_backup';
    const EXPORT_SCHEMA_LEGACY = 'expand_tabs_backup';
    const EXPORT_VERSION = 1;
    const DEFAULT_GROUP_NAME = 'Без групи';
    const CHROME_POPUP_MAX_HEIGHT_PX = 600;

    function parseUrl(rawUrl) {
        const source = (rawUrl || '').trim();
        if (!source) {
            return null;
        }

        try {
            return new URL(source);
        } catch (error) {
            try {
                return new URL(`https://${source}`);
            } catch (fallbackError) {
                return null;
            }
        }
    }

    function normalizeUrl(rawUrl) {
        const parsed = parseUrl(rawUrl);
        if (!parsed) {
            return null;
        }
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null;
        }
        return parsed.href;
    }

    function normalizeHost(host) {
        return (host || '').replace(/^www\./i, '').toLowerCase();
    }

    function isHttpUrl(urlObject) {
        return urlObject && (urlObject.protocol === 'http:' || urlObject.protocol === 'https:');
    }

    function isGenericBrowserIcon(iconUrl) {
        if (!iconUrl) {
            return true;
        }
        return (
            iconUrl.startsWith('chrome://theme/') ||
            iconUrl.includes('IDR_DEFAULT_FAVICON') ||
            iconUrl.includes('IDR_PRODUCT_LOGO')
        );
    }

    function isBlockedLocalIconUrl(iconUrl) {
        if (!iconUrl) {
            return false;
        }
        return iconUrl.startsWith('chrome://favicon');
    }

    function isAutoIcon(iconUrl) {
        if (!iconUrl) {
            return true;
        }
        return (
            isGenericBrowserIcon(iconUrl) ||
            iconUrl.includes('/_favicon/?pageUrl=') ||
            iconUrl.startsWith('chrome://favicon') ||
            iconUrl.includes('google.com/s2/favicons') ||
            iconUrl.includes('icons.duckduckgo.com/ip3/')
        );
    }

    function getIconQuality(iconUrl) {
        if (!iconUrl) {
            return 0;
        }
        if (isGenericBrowserIcon(iconUrl)) {
            return 0;
        }
        if (iconUrl.includes('/_favicon/?pageUrl=')) {
            return 1;
        }
        if (iconUrl.startsWith('chrome://favicon')) {
            return 1;
        }
        if (
            iconUrl.includes('google.com/s2/favicons') ||
            iconUrl.includes('icons.duckduckgo.com/ip3/')
        ) {
            return 2;
        }
        return 3;
    }

    function shouldApplyIcon(buttonUrl, tabUrl) {
        const buttonParsed = parseUrl(buttonUrl);
        const tabParsed = parseUrl(tabUrl);

        if (!isHttpUrl(buttonParsed) || !isHttpUrl(tabParsed)) {
            return false;
        }

        return normalizeHost(buttonParsed.host) === normalizeHost(tabParsed.host);
    }

    function buildExtensionFaviconUrl(pageUrl, size) {
        try {
            const params = new URLSearchParams({
                pageUrl: pageUrl,
                size: String(size || 64)
            });
            return chrome.runtime.getURL(`/_favicon/?${params.toString()}`);
        } catch (error) {
            return null;
        }
    }

    function escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function buildFallbackIconDataUrl(button) {
        const labelSource = (button && button.name ? button.name : button && button.url ? button.url : '?').trim();
        const firstChar = (labelSource[0] || '?').toUpperCase();
        const safeText = firstChar.replace(/[<>&"]/g, '');
        const svg = `
            <svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
                <defs>
                    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stop-color="#4b7bec" />
                        <stop offset="100%" stop-color="#6f45c6" />
                    </linearGradient>
                </defs>
                <rect width="64" height="64" rx="14" fill="url(#g)" />
                <text x="32" y="42" text-anchor="middle" font-size="30" font-family="Segoe UI, Arial, sans-serif" fill="#ffffff" font-weight="700">${safeText}</text>
            </svg>
        `;
        return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
    }

    function getFaviconCandidates(button) {
        const candidates = [];
        const explicitIcon = (button.icon || '').trim();
        if (explicitIcon && !isBlockedLocalIconUrl(explicitIcon)) {
            candidates.push(explicitIcon);
        }

        const parsedUrl = parseUrl(button.url);
        if (!parsedUrl || !isHttpUrl(parsedUrl)) {
            return candidates;
        }

        const encodedHost = encodeURIComponent(parsedUrl.hostname);
        const hasHttps = parsedUrl.protocol === 'https:';
        const httpOrigin = `http://${parsedUrl.host}`;
        const httpHref = `${httpOrigin}${parsedUrl.pathname}${parsedUrl.search}${parsedUrl.hash}`;

        const extensionFaviconUrl = buildExtensionFaviconUrl(parsedUrl.href, 64);
        if (extensionFaviconUrl) {
            candidates.push(extensionFaviconUrl);
        }
        if (hasHttps) {
            const extensionHttpFaviconUrl = buildExtensionFaviconUrl(httpHref, 64);
            if (extensionHttpFaviconUrl) {
                candidates.push(extensionHttpFaviconUrl);
            }
        }

        candidates.push(`${parsedUrl.origin}/favicon.ico`);
        candidates.push(`${parsedUrl.origin}/favicon.png`);
        candidates.push(`${parsedUrl.origin}/favicon.svg`);
        candidates.push(`${parsedUrl.origin}/apple-touch-icon.png`);
        candidates.push(`${parsedUrl.origin}/apple-touch-icon-precomposed.png`);
        candidates.push(`${parsedUrl.origin}/favicon-32x32.png`);
        candidates.push(`${parsedUrl.origin}/favicon-16x16.png`);
        candidates.push(`${parsedUrl.origin}/assets/favicon.ico`);
        candidates.push(`${parsedUrl.origin}/img/favicon.ico`);
        if (hasHttps) {
            candidates.push(`${httpOrigin}/favicon.ico`);
            candidates.push(`${httpOrigin}/favicon.png`);
            candidates.push(`${httpOrigin}/apple-touch-icon.png`);
        }

        candidates.push(`https://www.google.com/s2/favicons?domain=${encodedHost}&sz=64`);
        candidates.push(`https://www.google.com/s2/favicons?domain_url=${encodeURIComponent(parsedUrl.href)}&sz=64`);
        candidates.push(`https://icons.duckduckgo.com/ip3/${parsedUrl.hostname}.ico`);
        return Array.from(new Set(candidates));
    }

    const api = {
        EXPORT_SCHEMA,
        EXPORT_SCHEMA_LEGACY,
        EXPORT_VERSION,
        DEFAULT_GROUP_NAME,
        CHROME_POPUP_MAX_HEIGHT_PX,
        parseUrl,
        normalizeUrl,
        normalizeHost,
        isHttpUrl,
        isGenericBrowserIcon,
        isBlockedLocalIconUrl,
        isAutoIcon,
        getIconQuality,
        shouldApplyIcon,
        buildExtensionFaviconUrl,
        escapeHtml,
        buildFallbackIconDataUrl,
        getFaviconCandidates
    };

    globalScope.ExtShared = api;
})(typeof self !== 'undefined' ? self : globalThis);
