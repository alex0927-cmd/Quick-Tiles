importScripts('lib/shared.js');

const {
    parseUrl,
    isHttpUrl,
    isGenericBrowserIcon,
    isAutoIcon,
    getIconQuality,
    shouldApplyIcon,
    buildExtensionFaviconUrl
} = ExtShared;

function getBestTargetUrl(tab, changeInfo) {
    const variants = [
        changeInfo && changeInfo.url,
        tab && tab.pendingUrl,
        tab && tab.url
    ];

    for (const value of variants) {
        const parsed = parseUrl(value);
        if (isHttpUrl(parsed)) {
            return parsed.href;
        }
    }

    return null;
}

function getAutoFallbackIcon(targetUrl) {
    const parsedTarget = parseUrl(targetUrl);
    if (!isHttpUrl(parsedTarget)) {
        return null;
    }

    return buildExtensionFaviconUrl(parsedTarget.href, 64);
}

function updateButtonsIconByTab(tab, changeInfo) {
    const targetUrl = getBestTargetUrl(tab, changeInfo);
    if (!targetUrl) {
        return;
    }

    const tabIconUrl = tab && !isGenericBrowserIcon(tab.favIconUrl) ? tab.favIconUrl : null;
    const fallbackIconUrl = getAutoFallbackIcon(targetUrl);
    const nextAutoIconUrl = tabIconUrl || fallbackIconUrl;
    if (!nextAutoIconUrl) {
        return;
    }

    chrome.storage.local.get(['buttons'], function(result) {
        const currentButtons = Array.isArray(result.buttons) ? result.buttons : [];
        let hasChanges = false;

        const updatedButtons = currentButtons.map((button) => {
            if (!button || !button.url || !shouldApplyIcon(button.url, targetUrl)) {
                return button;
            }

            if (!isAutoIcon(button.icon)) {
                return button;
            }

            if (button.icon === nextAutoIconUrl) {
                return button;
            }

            if (getIconQuality(button.icon) > getIconQuality(nextAutoIconUrl)) {
                return button;
            }

            hasChanges = true;
            return {
                ...button,
                icon: nextAutoIconUrl
            };
        });

        if (hasChanges) {
            chrome.storage.local.set({ buttons: updatedButtons });
        }
    });
}

chrome.tabs.onUpdated.addListener(function(tabId, changeInfo, tab) {
    if (changeInfo.status !== 'complete' && !changeInfo.favIconUrl && !changeInfo.url) {
        return;
    }
    updateButtonsIconByTab(tab, changeInfo);
});

chrome.tabs.onActivated.addListener(function(activeInfo) {
    chrome.tabs.get(activeInfo.tabId, function(tab) {
        if (chrome.runtime.lastError) {
            return;
        }
        updateButtonsIconByTab(tab, null);
    });
});
