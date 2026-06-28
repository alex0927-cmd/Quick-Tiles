// Сховище для кнопок
let buttons = [];
let isEditMode = false;
let editingIndex = null;
let isGrouped = false;
let viewMode = 'grid';
let selectedGroup = '__all';
let selectedSort = 'name_asc';
let customGroups = [];
let customGroupIcons = {};
let selectedIconFileDataUrl = null;
let draggedButtonIndex = null;
let draggedButtonElement = null;
let draggedFromContainer = null;
let dragDropHandled = false;
let suppressNextTileClick = false;
let contextMenuButtonIndex = null;
let contextMenuGroupName = null;
let pendingGroupDeleteName = null;
let pendingGroupRenameName = null;
const {
    EXPORT_SCHEMA,
    EXPORT_SCHEMA_LEGACY,
    EXPORT_VERSION,
    DEFAULT_GROUP_NAME,
    CHROME_POPUP_MAX_HEIGHT_PX,
    parseUrl: parseSiteUrl,
    normalizeUrl,
    normalizeHost,
    isGenericBrowserIcon,
    isBlockedLocalIconUrl,
    buildExtensionFaviconUrl,
    escapeHtml,
    buildFallbackIconDataUrl,
    getFaviconCandidates,
    shouldApplyIcon: shouldSyncIconByUrl
} = ExtShared;
const NEW_GROUP_VALUE = '__new_group';
const uiSettings = getDefaultUiSettings();

// Завантаження кнопок під час старту
document.addEventListener('DOMContentLoaded', function() {
    loadButtons();
    setupEventListeners();
    initializeGroupManagerModal();
});

function loadButtons() {
    chrome.storage.local.get(['buttons', 'isGrouped', 'viewMode', 'selectedGroup', 'selectedSort', 'uiSettings', 'customGroups', 'customGroupIcons'], function(result) {
        buttons = result.buttons || [];
        customGroups = normalizeCustomGroups(result.customGroups);
        customGroupIcons = normalizeCustomGroupIcons(result.customGroupIcons);
        isGrouped = Boolean(result.isGrouped);
        viewMode = result.viewMode === 'list' ? 'list' : 'grid';
        selectedGroup = result.selectedGroup || '__all';
        selectedSort = normalizeSortValue(result.selectedSort);
        Object.assign(uiSettings, normalizeUiSettings(result.uiSettings));
        applyUiSettings();
        syncControlsState();
        renderButtons();
        syncIconsFromOpenTabs();
    });
}

function saveButtons() {
    chrome.storage.local.set({ buttons: buttons }, function() {
        renderButtons();
    });
}

function saveViewSettings() {
    chrome.storage.local.set({
        isGrouped: isGrouped,
        viewMode: viewMode,
        selectedGroup: selectedGroup,
        selectedSort: selectedSort
    });
}

function saveUiSettings() {
    chrome.storage.local.set({ uiSettings: uiSettings });
}

function renderButtons() {
    const grid = document.getElementById('buttonsGrid');
    const searchTerm = document.getElementById('searchInput').value.toLowerCase();

    const filteredButtons = buttons
        .map((button, originalIndex) => ({ button, originalIndex }))
        .filter(({ button }) =>
            button.name.toLowerCase().includes(searchTerm) ||
            button.url.toLowerCase().includes(searchTerm)
        )
        .filter(({ button }) => !isGrouped || selectedGroup === '__all' || getGroupName(button) === selectedGroup);

    const sortedButtons = isGrouped ? filteredButtons : sortButtonsBySelectedMode(filteredButtons);

    grid.innerHTML = '';

    document.body.classList.toggle('edit-mode', isEditMode);
    document.body.classList.toggle('list-view', viewMode === 'list');
    document.body.classList.toggle('grouped-view', isGrouped);
    updateCompactTilesClass();

    updateGroupFilterOptions();

    if (isGrouped) {
        renderGroupedButtons(sortedButtons, grid);
        return;
    }

    sortedButtons.forEach(({ button, originalIndex }) => {
        const buttonElement = createButtonElement(button, originalIndex);
        grid.appendChild(buttonElement);
    });

    const prefillGroup = isGrouped && selectedGroup !== '__all' ? selectedGroup : '';
    if (uiSettings.showAddTile) {
        grid.appendChild(createAddTileElement(prefillGroup));
    }
    hideCellContextMenu();
    hideGroupContextMenu();
}

function renderGroupedButtons(filteredButtons, rootElement) {
    const grouped = new Map();

    filteredButtons.forEach(({ button, originalIndex }) => {
        const groupName = getGroupName(button);
        if (!grouped.has(groupName)) {
            grouped.set(groupName, []);
        }
        grouped.get(groupName).push({ button, originalIndex });
    });

    Array.from(grouped.keys())
        .sort((a, b) => a.localeCompare(b))
        .forEach((groupName) => {
            const section = document.createElement('section');
            section.className = 'group-section';

            const header = document.createElement('div');
            header.className = 'group-header';

            const heading = document.createElement('h3');
            heading.className = 'group-title';
            heading.title = groupName;
            const groupIconDataUrl = getCustomGroupIcon(groupName);
            if (groupIconDataUrl) {
                const iconElement = document.createElement('img');
                iconElement.className = 'group-title-icon';
                iconElement.src = groupIconDataUrl;
                iconElement.alt = '';
                iconElement.loading = 'lazy';
                heading.appendChild(iconElement);
            }
            const headingText = document.createElement('span');
            headingText.textContent = groupName;
            heading.appendChild(headingText);

            const addToGroupButton = document.createElement('button');
            addToGroupButton.className = 'group-add-button';
            addToGroupButton.textContent = '+';
            addToGroupButton.title = `Додати до групи: ${groupName}`;
            addToGroupButton.addEventListener('click', function() {
                openModal(null, groupName);
            });

            const editGroupButton = document.createElement('button');
            editGroupButton.className = 'group-edit-button';
            editGroupButton.textContent = '✎';
            editGroupButton.title = `Редагувати групу: ${groupName}`;
            editGroupButton.addEventListener('click', function() {
                openGroupManagerModal(groupName);
            });

            const headerActions = document.createElement('div');
            headerActions.className = 'group-header-actions';

            const groupGrid = document.createElement('div');
            groupGrid.className = 'buttons-grid group-grid';

            grouped.get(groupName).forEach(({ button, originalIndex }) => {
                groupGrid.appendChild(createButtonElement(button, originalIndex));
            });

            if (uiSettings.showAddTile) {
                groupGrid.appendChild(createAddTileElement(groupName));
            }

            header.appendChild(heading);
            headerActions.appendChild(editGroupButton);
            headerActions.appendChild(addToGroupButton);
            header.appendChild(headerActions);
            section.appendChild(header);
            section.appendChild(groupGrid);
            rootElement.appendChild(section);

            section.addEventListener('contextmenu', function(e) {
                if (e.shiftKey) {
                    hideGroupContextMenu();
                    return;
                }

                if (e.target.closest('.button-item')) {
                    return;
                }

                e.preventDefault();
                e.stopPropagation();
                hideCellContextMenu();
                showGroupContextMenu(e.clientX, e.clientY, groupName);
            });
        });
}

function createButtonElement(button, index) {
    const div = document.createElement('div');
    div.className = 'button-item';
    div.draggable = canReorderButtons();
    div.dataset.index = String(index);

    div.innerHTML = `
        <div class="button-icon">
            <img class="button-icon-img" alt="" loading="lazy" referrerpolicy="no-referrer">
        </div>
        <div class="button-text">
            <div class="button-name">${escapeHtml(button.name)}</div>
            <div class="button-url">${escapeHtml(button.url)}</div>
            <div class="button-group-label">${escapeHtml(getGroupName(button))}</div>
        </div>
        <button class="edit-btn" data-index="${index}" type="button" aria-label="Редагувати">✎</button>
        <button class="delete-btn" data-index="${index}" type="button" aria-label="Видалити">×</button>
    `;

    setupButtonIcon(div.querySelector('.button-icon-img'), button);
    
    // Відкриття посилання при кліку (якщо вимкнено режим редагування)
    div.addEventListener('click', function(e) {
        hideCellContextMenu();

        if (suppressNextTileClick) {
            suppressNextTileClick = false;
            return;
        }

        if (e.target.classList.contains('delete-btn') || e.target.classList.contains('edit-btn')) {
            return;
        }

        if (isEditMode) {
            openModal(index);
        } else {
            chrome.tabs.create({ url: button.url });
            window.close();
        }
    });

    div.addEventListener('contextmenu', function(e) {
        // Shift + ПКМ: показати стандартне контекстне меню браузера (Inspect/DevTools).
        if (e.shiftKey) {
            hideCellContextMenu();
            return;
        }
        e.preventDefault();
        e.stopPropagation();
        showCellContextMenu(e.clientX, e.clientY, index);
    });
    
    // Обробка редагування
    const editBtn = div.querySelector('.edit-btn');
    editBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        const itemIndex = parseInt(this.dataset.index, 10);
        openModal(itemIndex);
    });

    // Обробка видалення
    const deleteBtn = div.querySelector('.delete-btn');
    deleteBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        const itemIndex = parseInt(this.dataset.index, 10);
        buttons.splice(itemIndex, 1);
        saveButtons();
    });

    setupDragAndDropForButton(div, index);
    
    return div;
}

function setupDragAndDropForButton(element, index) {
    if (!canReorderButtons()) {
        return;
    }

    const parentContainer = element.parentElement;
    setupDragAndDropForContainer(parentContainer);

    element.addEventListener('dragstart', function(e) {
        draggedButtonIndex = index;
        draggedButtonElement = element;
        draggedFromContainer = element.parentElement;
        dragDropHandled = false;
        suppressNextTileClick = true;
        element.classList.add('dragging');
        if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', String(index));
        }
    });

    element.addEventListener('dragover', function(e) {
        if (!draggedButtonElement || draggedButtonIndex === null || draggedButtonIndex === index) {
            return;
        }

        if (draggedButtonElement.parentElement !== element.parentElement) {
            return;
        }

        e.preventDefault();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'move';
        }

        const rect = element.getBoundingClientRect();
        const insertBefore = shouldInsertBeforeTarget(e, rect);
        const parent = element.parentElement;
        const referenceNode = insertBefore ? element : element.nextElementSibling;
        if (referenceNode !== draggedButtonElement) {
            parent.insertBefore(draggedButtonElement, referenceNode);
        }
        element.classList.add('drag-over');
    });

    element.addEventListener('dragleave', function() {
        element.classList.remove('drag-over');
    });

    element.addEventListener('drop', function(e) {
        e.preventDefault();
        e.stopPropagation();
        element.classList.remove('drag-over');

        if (draggedButtonIndex === null) {
            return;
        }

        commitDragDrop(element.parentElement);
        suppressNextTileClick = true;
    });

    element.addEventListener('dragend', function() {
        if (!dragDropHandled) {
            // Фолбек: якщо drop не спрацював, зберігаємо фактичний порядок з DOM.
            commitDragDrop(draggedFromContainer || element.parentElement);
        }
        resetDragState();
    });
}

function setupDragAndDropForContainer(container) {
    if (!container || container.dataset.dndContainerBound === '1') {
        return;
    }
    container.dataset.dndContainerBound = '1';

    container.addEventListener('dragover', function(e) {
        if (!draggedButtonElement) {
            return;
        }
        e.preventDefault();
        if (e.dataTransfer) {
            e.dataTransfer.dropEffect = 'move';
        }
    });

    container.addEventListener('drop', function(e) {
        if (!draggedButtonElement || draggedButtonIndex === null) {
            return;
        }
        e.preventDefault();
        commitDragDrop(container);
        suppressNextTileClick = true;
    });
}

function shouldInsertBeforeTarget(event, rect) {
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const offsetX = event.clientX - centerX;
    const offsetY = event.clientY - centerY;

    // Для grid спершу орієнтуємося по осі з більшим відхиленням курсора:
    // це дає передбачувану вставку саме туди, куди фактично наведений курсор.
    if (Math.abs(offsetX) > Math.abs(offsetY)) {
        return event.clientX < centerX;
    }
    return event.clientY < centerY;
}

function persistButtonsOrderFromContainer(container) {
    if (!container) {
        renderButtons();
        return;
    }

    const orderedIndexes = Array.from(container.querySelectorAll('.button-item[data-index]'))
        .map((item) => Number(item.dataset.index))
        .filter((value) => Number.isInteger(value));

    if (!orderedIndexes.length) {
        renderButtons();
        return;
    }

    const orderedIndexSet = new Set(orderedIndexes);
    const subsetFromOriginal = buttons
        .map((button, idx) => ({ button, idx }))
        .filter(({ idx }) => orderedIndexSet.has(idx));

    if (subsetFromOriginal.length !== orderedIndexes.length) {
        renderButtons();
        return;
    }

    const reorderedSubset = orderedIndexes.map((sourceIndex) => buttons[sourceIndex]).filter(Boolean);
    if (reorderedSubset.length !== orderedIndexes.length) {
        renderButtons();
        return;
    }

    let subsetCursor = 0;
    const nextButtons = buttons.map((button, idx) => {
        if (!orderedIndexSet.has(idx)) {
            return button;
        }
        const nextButton = reorderedSubset[subsetCursor];
        subsetCursor += 1;
        return nextButton;
    });

    if (subsetCursor !== reorderedSubset.length) {
        renderButtons();
        return;
    }

    if (isSameButtonsOrder(buttons, nextButtons)) {
        return;
    }

    buttons = nextButtons;
    saveButtons();
}

function commitDragDrop(container) {
    if (dragDropHandled) {
        return;
    }
    dragDropHandled = true;
    persistButtonsOrderFromContainer(container);
}

function resetDragState() {
    draggedButtonIndex = null;
    draggedButtonElement = null;
    draggedFromContainer = null;
    dragDropHandled = false;
    suppressNextTileClick = true;
    document.querySelectorAll('.button-item.dragging').forEach((item) => item.classList.remove('dragging'));
    document.querySelectorAll('.button-item.drag-over').forEach((item) => item.classList.remove('drag-over'));
}

function canReorderButtons() {
    return isEditMode;
}

function isSameButtonsOrder(currentButtons, nextButtons) {
    if (!Array.isArray(currentButtons) || !Array.isArray(nextButtons) || currentButtons.length !== nextButtons.length) {
        return false;
    }
    for (let i = 0; i < currentButtons.length; i += 1) {
        if (currentButtons[i] !== nextButtons[i]) {
            return false;
        }
    }
    return true;
}

function setupButtonIcon(imgElement, button) {
    const candidates = getFaviconCandidates(button);
    const fallbackIconDataUrl = buildFallbackIconDataUrl(button);

    if (!candidates.length) {
        applyFallbackIcon(imgElement, fallbackIconDataUrl);
        return;
    }

    let candidateIndex = 0;
    const tryNext = function() {
        if (candidateIndex >= candidates.length) {
            applyFallbackIcon(imgElement, fallbackIconDataUrl);
            return;
        }
        const nextUrl = candidates[candidateIndex];
        candidateIndex += 1;
        imgElement.src = nextUrl;
    };

    imgElement.addEventListener('error', tryNext);
    imgElement.addEventListener('load', function() {
        imgElement.classList.remove('hidden');
    });

    tryNext();
}

function applyFallbackIcon(imgElement, fallbackIconDataUrl) {
    if (!fallbackIconDataUrl) {
        imgElement.classList.add('hidden');
        return;
    }
    imgElement.src = fallbackIconDataUrl;
    imgElement.classList.remove('hidden');
}

function syncIconsFromOpenTabs() {
    if (!chrome.tabs || !chrome.tabs.query) {
        return;
    }

    chrome.tabs.query({}, function(tabs) {
        if (chrome.runtime.lastError || !Array.isArray(tabs) || !tabs.length) {
            return;
        }

        let hasChanges = false;
        const updatedButtons = buttons.map((button) => {
            if (!button || !button.url) {
                return button;
            }

            const currentIcon = (button.icon || '').trim();
            const allowReplace = !currentIcon || currentIcon.startsWith('chrome://favicon') || isGenericBrowserIcon(currentIcon);
            if (!allowReplace) {
                return button;
            }

            const matchedTab = tabs.find((tab) => {
                if (!tab || !tab.url || !tab.favIconUrl || isGenericBrowserIcon(tab.favIconUrl)) {
                    return false;
                }
                return shouldSyncIconByUrl(button.url, tab.url);
            });

            if (!matchedTab || matchedTab.favIconUrl === currentIcon) {
                return button;
            }

            hasChanges = true;
            return {
                ...button,
                icon: matchedTab.favIconUrl
            };
        });

        if (!hasChanges) {
            return;
        }

        buttons = updatedButtons;
        chrome.storage.local.set({ buttons: buttons }, function() {
            renderButtons();
        });
    });
}

function createAddTileElement(prefillGroup = '') {
    const div = document.createElement('div');
    div.className = 'button-item add-tile-item';
    div.innerHTML = `
        <div class="add-tile-plus" aria-hidden="true"></div>
        <div class="add-tile-text">Додати</div>
    `;

    div.addEventListener('click', function() {
        openModal(null, prefillGroup);
    });

    return div;
}

function setupEventListeners() {
    chrome.storage.onChanged.addListener(function(changes, areaName) {
        if (areaName !== 'local' || !changes.buttons) {
            return;
        }
        buttons = Array.isArray(changes.buttons.newValue) ? changes.buttons.newValue : [];
        renderButtons();
    });

    // Пошук
    document.getElementById('searchInput').addEventListener('input', renderButtons);
    
    // Додавання нової кнопки
    const addButton = document.getElementById('addButton');
    if (addButton) {
        addButton.addEventListener('click', function() {
            openModal();
        });
    }

    // Перемикання режиму редагування
    document.getElementById('editModeButton').addEventListener('click', function() {
        setEditMode(!isEditMode);
    });

    const manageGroupsButton = document.getElementById('manageGroupsButton');
    if (manageGroupsButton) {
        manageGroupsButton.addEventListener('click', function() {
            openGroupManagerModal();
        });
    }

    // Перемикання вигляду: плитки/список
    const viewModeButton = document.getElementById('viewModeButton');
    if (viewModeButton) {
        viewModeButton.addEventListener('click', toggleViewMode);
    }

    const mainViewModeButton = document.getElementById('mainViewModeButton');
    if (mainViewModeButton) {
        mainViewModeButton.addEventListener('click', toggleViewMode);
    }

    // Перемикання групування
    document.getElementById('groupingToggle').addEventListener('change', function(e) {
        isGrouped = e.target.checked;
        saveViewSettings();
        renderButtons();
    });

    // Фільтр за групою
    document.getElementById('groupFilter').addEventListener('change', function(e) {
        if (isGrouped) {
            selectedGroup = e.target.value;
        } else {
            selectedSort = normalizeSortValue(e.target.value);
        }
        saveViewSettings();
        renderButtons();
    });

    // Вибір групи в модальному вікні
    document.getElementById('buttonGroupSelect').addEventListener('change', function() {
        syncModalGroupInputVisibility();
    });

    document.getElementById('buttonIconFile').addEventListener('change', handleIconFileSelection);
    document.getElementById('buttonIcon').addEventListener('input', function() {
        if (selectedIconFileDataUrl) {
            selectedIconFileDataUrl = null;
            const iconPreview = document.getElementById('iconPreview');
            iconPreview.src = '';
            iconPreview.classList.add('hidden');
        }
    });

    document.getElementById('exportConfigButton').addEventListener('click', exportConfiguration);
    document.getElementById('importConfigButton').addEventListener('click', function() {
        const importInput = document.getElementById('importConfigFileInput');
        importInput.value = '';
        importInput.click();
    });
    document.getElementById('importConfigFileInput').addEventListener('change', importConfigurationFromFile);

    const contextEditButton = document.getElementById('contextEditButton');
    contextEditButton.addEventListener('click', function(e) {
        e.stopPropagation();
        if (!Number.isInteger(contextMenuButtonIndex)) {
            hideCellContextMenu();
            return;
        }
        const targetIndex = contextMenuButtonIndex;
        hideCellContextMenu();
        openModal(targetIndex);
    });

    document.addEventListener('click', function() {
        hideCellContextMenu();
        hideGroupContextMenu();
    });

    window.addEventListener('resize', function() {
        hideCellContextMenu();
        hideGroupContextMenu();
    });

    document.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            hideCellContextMenu();
            hideGroupContextMenu();
            closeGroupRenameModal();
            closeGroupDeleteModal();
            closeTileVisibilityGuardModal();
            closeHelpModal();
            closeGroupManagerModal();
        }
    });

    const groupContextRenameButton = document.getElementById('groupContextRenameButton');
    if (groupContextRenameButton) {
        groupContextRenameButton.addEventListener('click', function(e) {
            e.stopPropagation();
            if (!contextMenuGroupName) {
                hideGroupContextMenu();
                return;
            }
            const targetGroup = contextMenuGroupName;
            hideGroupContextMenu();
            openGroupRenameModal(targetGroup);
        });
    }

    const groupContextDeleteButton = document.getElementById('groupContextDeleteButton');
    if (groupContextDeleteButton) {
        groupContextDeleteButton.addEventListener('click', function(e) {
            e.stopPropagation();
            if (!contextMenuGroupName) {
                hideGroupContextMenu();
                return;
            }
            const targetGroup = contextMenuGroupName;
            hideGroupContextMenu();
            openGroupDeleteModal(targetGroup);
        });
    }

    const groupContextManageButton = document.getElementById('groupContextManageButton');
    if (groupContextManageButton) {
        groupContextManageButton.addEventListener('click', function(e) {
            e.stopPropagation();
            const targetGroup = contextMenuGroupName || '';
            hideGroupContextMenu();
            openGroupManagerModal(targetGroup);
        });
    }

    const groupRenameSaveButton = document.getElementById('groupRenameSaveButton');
    if (groupRenameSaveButton) {
        groupRenameSaveButton.addEventListener('click', function() {
            if (!pendingGroupRenameName) {
                closeGroupRenameModal();
                return;
            }
            const renameInput = document.getElementById('groupRenameInput');
            renameGroupFromManager(pendingGroupRenameName, renameInput ? renameInput.value : '');
            closeGroupRenameModal();
        });
    }

    const groupRenameCancelButton = document.getElementById('groupRenameCancelButton');
    if (groupRenameCancelButton) {
        groupRenameCancelButton.addEventListener('click', closeGroupRenameModal);
    }

    const groupRenameModal = document.getElementById('groupRenameModal');
    if (groupRenameModal) {
        groupRenameModal.addEventListener('click', function(e) {
            if (e.target === groupRenameModal) {
                closeGroupRenameModal();
            }
        });
    }

    const groupDeleteModalPrimaryButton = document.getElementById('groupDeleteModalPrimaryButton');
    if (groupDeleteModalPrimaryButton) {
        groupDeleteModalPrimaryButton.addEventListener('click', function() {
            if (!pendingGroupDeleteName) {
                closeGroupDeleteModal();
                return;
            }
            deleteGroupWithTiles(pendingGroupDeleteName);
            closeGroupDeleteModal();
            if (isGroupManagerModalOpen()) {
                renderGroupManagerList();
            }
        });
    }

    const groupDeleteModalSecondaryButton = document.getElementById('groupDeleteModalSecondaryButton');
    if (groupDeleteModalSecondaryButton) {
        groupDeleteModalSecondaryButton.addEventListener('click', function() {
            if (!pendingGroupDeleteName) {
                closeGroupDeleteModal();
                return;
            }
            deleteGroupKeepTiles(pendingGroupDeleteName);
            closeGroupDeleteModal();
            if (isGroupManagerModalOpen()) {
                renderGroupManagerList();
            }
        });
    }

    const groupDeleteModalCancelButton = document.getElementById('groupDeleteModalCancelButton');
    if (groupDeleteModalCancelButton) {
        groupDeleteModalCancelButton.addEventListener('click', closeGroupDeleteModal);
    }

    const groupDeleteModal = document.getElementById('groupDeleteModal');
    if (groupDeleteModal) {
        groupDeleteModal.addEventListener('click', function(e) {
            if (e.target === groupDeleteModal) {
                closeGroupDeleteModal();
            }
        });
    }

    const tileVisibilityGuardOkButton = document.getElementById('tileVisibilityGuardOkButton');
    if (tileVisibilityGuardOkButton) {
        tileVisibilityGuardOkButton.addEventListener('click', closeTileVisibilityGuardModal);
    }

    const tileVisibilityGuardModal = document.getElementById('tileVisibilityGuardModal');
    if (tileVisibilityGuardModal) {
        tileVisibilityGuardModal.addEventListener('click', function(e) {
            if (e.target === tileVisibilityGuardModal) {
                closeTileVisibilityGuardModal();
            }
        });
    }

    const helpToggleButton = document.getElementById('helpToggleButton');
    if (helpToggleButton) {
        helpToggleButton.addEventListener('click', openHelpModal);
    }

    const helpModalCloseButton = document.getElementById('helpModalCloseButton');
    if (helpModalCloseButton) {
        helpModalCloseButton.addEventListener('click', closeHelpModal);
    }

    const helpModalOkButton = document.getElementById('helpModalOkButton');
    if (helpModalOkButton) {
        helpModalOkButton.addEventListener('click', closeHelpModal);
    }

    const helpModal = document.getElementById('helpModal');
    if (helpModal) {
        helpModal.addEventListener('click', function(e) {
            if (e.target === helpModal) {
                closeHelpModal();
            }
        });
    }

    // Кнопка-шестерня: показати/сховати панель із повзунками та налаштуваннями
    document.getElementById('settingsToggleButton').addEventListener('click', function() {
        const panel = document.getElementById('settingsPanel');
        const panelBody = document.getElementById('settingsPanelBody');
        panel.classList.toggle('collapsed');
        const isHidden = panelBody.classList.toggle('hidden');
        this.setAttribute('aria-expanded', String(!isHidden));
    });

    const advancedLayoutToggleButton = document.getElementById('advancedLayoutToggleButton');
    if (advancedLayoutToggleButton) {
        updateCollapsibleToggleButtonLabel(advancedLayoutToggleButton, true, 'Розміри та сітка');
        advancedLayoutToggleButton.addEventListener('click', function() {
            const advancedLayoutPanel = document.getElementById('advancedLayoutPanel');
            const isHidden = advancedLayoutPanel.classList.toggle('hidden');
            this.setAttribute('aria-expanded', String(!isHidden));
            updateCollapsibleToggleButtonLabel(this, isHidden, 'Розміри та сітка');
        });
    }

    const colorSettingsToggleButton = document.getElementById('colorSettingsToggleButton');
    if (colorSettingsToggleButton) {
        updateCollapsibleToggleButtonLabel(colorSettingsToggleButton, true, 'Плитки: кольори та наведення');
        colorSettingsToggleButton.addEventListener('click', function() {
            const colorSettingsPanel = document.getElementById('colorSettingsPanel');
            const isHidden = colorSettingsPanel.classList.toggle('hidden');
            this.setAttribute('aria-expanded', String(!isHidden));
            updateCollapsibleToggleButtonLabel(this, isHidden, 'Плитки: кольори та наведення');
        });
    }

    const tileVisibilityToggleButton = document.getElementById('tileVisibilityToggleButton');
    if (tileVisibilityToggleButton) {
        updateCollapsibleToggleButtonLabel(tileVisibilityToggleButton, true, 'Плитки: що показувати');
        tileVisibilityToggleButton.addEventListener('click', function() {
            const tileVisibilityPanel = document.getElementById('tileVisibilityPanel');
            const isHidden = tileVisibilityPanel.classList.toggle('hidden');
            this.setAttribute('aria-expanded', String(!isHidden));
            updateCollapsibleToggleButtonLabel(this, isHidden, 'Плитки: що показувати');
        });
    }

    const groupSettingsToggleButton = document.getElementById('groupSettingsToggleButton');
    if (groupSettingsToggleButton) {
        updateCollapsibleToggleButtonLabel(groupSettingsToggleButton, true, 'Групи: стиль та кольори');
        groupSettingsToggleButton.addEventListener('click', function() {
            const groupSettingsPanel = document.getElementById('groupSettingsPanel');
            const isHidden = groupSettingsPanel.classList.toggle('hidden');
            this.setAttribute('aria-expanded', String(!isHidden));
            updateCollapsibleToggleButtonLabel(this, isHidden, 'Групи: стиль та кольори');
        });
    }

    const borderSettingsToggleButton = document.getElementById('borderSettingsToggleButton');
    if (borderSettingsToggleButton) {
        updateCollapsibleToggleButtonLabel(borderSettingsToggleButton, true, 'Бордери: керування');
        borderSettingsToggleButton.addEventListener('click', function() {
            const borderSettingsPanel = document.getElementById('borderSettingsPanel');
            const isHidden = borderSettingsPanel.classList.toggle('hidden');
            this.setAttribute('aria-expanded', String(!isHidden));
            updateCollapsibleToggleButtonLabel(this, isHidden, 'Бордери: керування');
        });
    }

    const tileAppearanceToggleButton = document.getElementById('tileAppearanceToggleButton');
    if (tileAppearanceToggleButton) {
        updateCollapsibleToggleButtonLabel(tileAppearanceToggleButton, true, 'Вигляд плиток');
        tileAppearanceToggleButton.addEventListener('click', function() {
            const tileAppearancePanel = document.getElementById('tileAppearancePanel');
            const isHidden = tileAppearancePanel.classList.toggle('hidden');
            this.setAttribute('aria-expanded', String(!isHidden));
            updateCollapsibleToggleButtonLabel(this, isHidden, 'Вигляд плиток');
        });
    }

    setupSettingsControls();
    
    // Модальне вікно
    const modal = document.getElementById('modal');
    const saveBtn = document.getElementById('saveButton');
    const cancelBtn = document.getElementById('cancelButton');
    
    saveBtn.addEventListener('click', function() {
        const name = document.getElementById('buttonName').value;
        const url = document.getElementById('buttonUrl').value;
        const group = getSelectedGroupFromModal();
        const icon = getModalSelectedIcon();
        
        if (name && url) {
            const fullUrl = normalizeUrl(url);
            if (!fullUrl) {
                alert('Будь ласка, вкажіть коректний URL (http або https).');
                return;
            }

            const payload = {
                name: name.trim(),
                url: fullUrl,
                group: normalizeGroup(group),
                icon: icon
            };

            if (editingIndex === null) {
                buttons.push(payload);
            } else {
                buttons[editingIndex] = payload;
            }

            ensureCustomGroup(payload.group);
            saveButtons();
            closeModal();
        } else {
            alert('Будь ласка, заповніть назву та URL');
        }
    });
    
    cancelBtn.addEventListener('click', closeModal);
    
    // Закриття модального вікна при кліку поза ним
    window.addEventListener('click', function(e) {
        if (e.target === modal) {
            closeModal();
        }
    });

    updateEditModeButton();
}

function openModal(index = null, prefillGroup = '') {
    editingIndex = index;
    const isEditing = index !== null;
    const modalTitle = document.getElementById('modalTitle');
    const iconInput = document.getElementById('buttonIcon');
    const iconFileInput = document.getElementById('buttonIconFile');
    const iconPreview = document.getElementById('iconPreview');

    selectedIconFileDataUrl = null;
    iconFileInput.value = '';
    iconPreview.src = '';
    iconPreview.classList.add('hidden');
    updateModalGroupOptions();

    if (isEditing) {
        const button = buttons[index];
        modalTitle.textContent = 'Редагувати кнопку';
        document.getElementById('buttonName').value = button.name;
        document.getElementById('buttonUrl').value = button.url;
        setModalGroupValue(button.group);
        if (isDataImageUrl(button.icon)) {
            selectedIconFileDataUrl = button.icon;
            iconInput.value = '';
            iconPreview.src = button.icon;
            iconPreview.classList.remove('hidden');
        } else {
            iconInput.value = button.icon || '';
        }
    } else {
        modalTitle.textContent = 'Додати нову кнопку';
        document.getElementById('buttonName').value = '';
        document.getElementById('buttonUrl').value = '';
        setModalGroupValue(prefillGroup || '');
        iconInput.value = '';
    }

    document.getElementById('modal').style.display = 'block';
}

function closeModal() {
    editingIndex = null;
    selectedIconFileDataUrl = null;
    document.getElementById('modal').style.display = 'none';
}

function showCellContextMenu(clientX, clientY, index) {
    const menu = document.getElementById('cellContextMenu');
    contextMenuButtonIndex = index;
    menu.classList.remove('hidden');
    menu.setAttribute('aria-hidden', 'false');

    const menuRect = menu.getBoundingClientRect();
    const maxLeft = window.innerWidth - menuRect.width - 8;
    const maxTop = window.innerHeight - menuRect.height - 8;
    const nextLeft = Math.max(8, Math.min(clientX, maxLeft));
    const nextTop = Math.max(8, Math.min(clientY, maxTop));

    menu.style.left = `${nextLeft}px`;
    menu.style.top = `${nextTop}px`;
}

function hideCellContextMenu() {
    const menu = document.getElementById('cellContextMenu');
    if (!menu) {
        return;
    }
    menu.classList.add('hidden');
    menu.setAttribute('aria-hidden', 'true');
    contextMenuButtonIndex = null;
}

function showGroupContextMenu(clientX, clientY, groupName) {
    const menu = document.getElementById('groupContextMenu');
    if (!menu) {
        return;
    }

    const isDefaultGroup = groupName === DEFAULT_GROUP_NAME;
    const renameButton = document.getElementById('groupContextRenameButton');
    const deleteButton = document.getElementById('groupContextDeleteButton');
    if (renameButton) {
        renameButton.disabled = isDefaultGroup;
        renameButton.textContent = 'Перейменувати групу';
    }
    if (deleteButton) {
        deleteButton.textContent = isDefaultGroup ? 'Очистити групу' : 'Видалити групу';
    }

    contextMenuGroupName = groupName;
    menu.classList.remove('hidden');
    menu.setAttribute('aria-hidden', 'false');

    const menuRect = menu.getBoundingClientRect();
    const maxLeft = window.innerWidth - menuRect.width - 8;
    const maxTop = window.innerHeight - menuRect.height - 8;
    const nextLeft = Math.max(8, Math.min(clientX, maxLeft));
    const nextTop = Math.max(8, Math.min(clientY, maxTop));

    menu.style.left = `${nextLeft}px`;
    menu.style.top = `${nextTop}px`;
}

function hideGroupContextMenu() {
    const menu = document.getElementById('groupContextMenu');
    if (!menu) {
        return;
    }
    menu.classList.add('hidden');
    menu.setAttribute('aria-hidden', 'true');
    contextMenuGroupName = null;
}

function openGroupRenameModal(groupName) {
    if (!groupName) {
        return;
    }
    if (groupName === DEFAULT_GROUP_NAME) {
        alert('Групу «Без групи» не можна перейменувати.');
        return;
    }

    const modal = document.getElementById('groupRenameModal');
    const input = document.getElementById('groupRenameInput');
    const title = document.getElementById('groupRenameModalTitle');
    if (!modal || !input || !title) {
        return;
    }

    pendingGroupRenameName = groupName;
    title.textContent = `Перейменувати групу: ${groupName}`;
    input.value = groupName;
    modal.style.display = 'block';
    setTimeout(function() {
        input.focus();
        input.select();
    }, 0);
}

function closeGroupRenameModal() {
    const modal = document.getElementById('groupRenameModal');
    if (modal) {
        modal.style.display = 'none';
    }
    pendingGroupRenameName = null;
}

function openGroupDeleteModal(groupName) {
    if (!groupName) {
        return;
    }

    const modal = document.getElementById('groupDeleteModal');
    const title = document.getElementById('groupDeleteModalTitle');
    const text = document.getElementById('groupDeleteModalText');
    const primaryButton = document.getElementById('groupDeleteModalPrimaryButton');
    const secondaryButton = document.getElementById('groupDeleteModalSecondaryButton');
    if (!modal || !title || !text || !primaryButton || !secondaryButton) {
        return;
    }

    const tilesCount = buttons.filter((button) => getGroupName(button) === groupName).length;
    pendingGroupDeleteName = groupName;

    if (groupName === DEFAULT_GROUP_NAME) {
        title.textContent = 'Очищення групи';
        text.textContent = tilesCount <= 0
            ? `Група «${DEFAULT_GROUP_NAME}» порожня. Нічого очищати.`
            : `Група «${DEFAULT_GROUP_NAME}» не видаляється. Очистити всі плитки в цій групі?`;
        primaryButton.textContent = 'Очистити групу';
        primaryButton.disabled = tilesCount <= 0;
        secondaryButton.classList.add('hidden');
    } else if (tilesCount <= 0) {
        title.textContent = 'Видалення групи';
        text.textContent = `Група «${groupName}» порожня. Видалити її?`;
        primaryButton.textContent = 'Видалити групу';
        primaryButton.disabled = false;
        secondaryButton.classList.add('hidden');
    } else {
        title.textContent = 'Видалення групи';
        text.textContent = `У групі «${groupName}» є плитки (${tilesCount}). Оберіть, як видаляти групу.`;
        primaryButton.textContent = 'Видалити групу з усіма плитками';
        primaryButton.disabled = false;
        secondaryButton.classList.remove('hidden');
    }

    modal.style.display = 'block';
}

function closeGroupDeleteModal() {
    const modal = document.getElementById('groupDeleteModal');
    const secondaryButton = document.getElementById('groupDeleteModalSecondaryButton');
    const primaryButton = document.getElementById('groupDeleteModalPrimaryButton');
    if (modal) {
        modal.style.display = 'none';
    }
    if (secondaryButton) {
        secondaryButton.classList.remove('hidden');
    }
    if (primaryButton) {
        primaryButton.disabled = false;
    }
    pendingGroupDeleteName = null;
}

function openTileVisibilityGuardModal() {
    const modal = document.getElementById('tileVisibilityGuardModal');
    const okButton = document.getElementById('tileVisibilityGuardOkButton');
    if (!modal) {
        return;
    }
    modal.style.display = 'block';
    if (okButton) {
        setTimeout(function() {
            okButton.focus();
        }, 0);
    }
}

function closeTileVisibilityGuardModal() {
    const modal = document.getElementById('tileVisibilityGuardModal');
    if (!modal) {
        return;
    }
    modal.style.display = 'none';
}

function openHelpModal() {
    const modal = document.getElementById('helpModal');
    const closeButton = document.getElementById('helpModalCloseButton');
    const versionEl = document.getElementById('helpExtensionVersion');
    if (!modal) {
        return;
    }
    if (versionEl) {
        versionEl.textContent = chrome.runtime.getManifest().version;
    }
    modal.style.display = 'block';
    if (closeButton) {
        setTimeout(function() {
            closeButton.focus();
        }, 0);
    }
}

function closeHelpModal() {
    const modal = document.getElementById('helpModal');
    if (!modal) {
        return;
    }
    modal.style.display = 'none';
}

function isGroupManagerModalOpen() {
    const modal = document.getElementById('groupManagerModal');
    return Boolean(modal && modal.style.display === 'block');
}

function exportConfiguration() {
    chrome.storage.local.get(null, function(allData) {
        const payload = {
            schema: EXPORT_SCHEMA,
            version: EXPORT_VERSION,
            extension: 'quick-tiles',
            extensionVersion: chrome.runtime.getManifest().version,
            exportedAt: new Date().toISOString(),
            data: allData || {}
        };

        const serialized = JSON.stringify(payload, null, 2);
        const blob = new Blob([serialized], { type: 'application/json' });
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement('a');
        const timestamp = formatExportTimestamp(new Date());
        link.href = objectUrl;
        link.download = `quick-tiles-backup-${timestamp}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(objectUrl);
    });
}

function importConfigurationFromFile(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) {
        return;
    }

    const reader = new FileReader();
    reader.onload = function(loadEvent) {
        try {
            const rawText = String(loadEvent.target && loadEvent.target.result ? loadEvent.target.result : '');
            const parsed = JSON.parse(rawText);
            const importedData = extractImportedStorage(parsed);

            if (!confirm('Імпорт замінить поточні дані. Продовжити?')) {
                return;
            }

            chrome.storage.local.clear(function() {
                chrome.storage.local.set(importedData, function() {
                    if (chrome.runtime.lastError) {
                        alert('Не вдалося завершити імпорт конфігурації.');
                        return;
                    }
                    alert('Імпорт завершено успішно.');
                    loadButtons();
                });
            });
        } catch (error) {
            alert('Некоректний файл конфігурації. Перевірте формат JSON.');
        } finally {
            event.target.value = '';
        }
    };
    reader.readAsText(file, 'utf-8');
}

function extractImportedStorage(parsedPayload) {
    if (!parsedPayload || typeof parsedPayload !== 'object') {
        throw new Error('Invalid payload');
    }

    if (
        (parsedPayload.schema === EXPORT_SCHEMA || parsedPayload.schema === EXPORT_SCHEMA_LEGACY) &&
        parsedPayload.data &&
        typeof parsedPayload.data === 'object'
    ) {
        return parsedPayload.data;
    }

    // Підтримка імпорту "сирого" storage-об'єкта без обгортки.
    return parsedPayload;
}

function formatExportTimestamp(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${year}${month}${day}-${hours}${minutes}${seconds}`;
}

function isDataImageUrl(value) {
    return typeof value === 'string' && value.startsWith('data:image/');
}

function getModalSelectedIcon() {
    if (selectedIconFileDataUrl) {
        return selectedIconFileDataUrl;
    }
    const iconInput = document.getElementById('buttonIcon');
    const iconValue = (iconInput.value || '').trim();
    return iconValue || null;
}

function handleIconFileSelection(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) {
        selectedIconFileDataUrl = null;
        return;
    }

    if (!file.type.startsWith('image/')) {
        alert('Виберіть файл зображення');
        event.target.value = '';
        selectedIconFileDataUrl = null;
        return;
    }

    if (file.size > 1024 * 1024) {
        alert('Файл занадто великий. Виберіть зображення до 1 MB.');
        event.target.value = '';
        selectedIconFileDataUrl = null;
        return;
    }

    const reader = new FileReader();
    reader.onload = function(loadEvent) {
        const result = loadEvent.target && loadEvent.target.result;
        if (typeof result !== 'string' || !isDataImageUrl(result)) {
            alert('Не вдалося прочитати зображення');
            selectedIconFileDataUrl = null;
            return;
        }

        selectedIconFileDataUrl = result;
        document.getElementById('buttonIcon').value = '';
        const iconPreview = document.getElementById('iconPreview');
        iconPreview.src = result;
        iconPreview.classList.remove('hidden');
    };
    reader.readAsDataURL(file);
}

function updateEditModeButton() {
    const editModeButton = document.getElementById('editModeButton');
    if (isEditMode) {
        editModeButton.textContent = 'Завершити редагування';
        editModeButton.classList.add('active');
    } else {
        editModeButton.textContent = 'Редагувати плитки';
        editModeButton.classList.remove('active');
    }
}

function setEditMode(nextValue) {
    isEditMode = Boolean(nextValue);
    updateEditModeButton();
    syncControlsState();
    renderButtons();
}

function toggleViewMode() {
    viewMode = viewMode === 'grid' ? 'list' : 'grid';
    saveViewSettings();
    syncControlsState();
    renderButtons();
}

function getGroupName(button) {
    return normalizeGroup(button.group);
}

function normalizeGroup(value) {
    const normalized = (value || '').trim();
    return normalized || DEFAULT_GROUP_NAME;
}

function normalizeCustomGroups(rawGroups) {
    if (!Array.isArray(rawGroups)) {
        return [];
    }
    return Array.from(
        new Set(
            rawGroups
                .map((groupName) => normalizeGroup(groupName))
                .filter(Boolean)
        )
    ).sort((a, b) => a.localeCompare(b));
}

function normalizeCustomGroupIcons(rawIcons) {
    if (!rawIcons || typeof rawIcons !== 'object' || Array.isArray(rawIcons)) {
        return {};
    }

    const normalized = {};
    Object.entries(rawIcons).forEach(([groupNameRaw, iconDataUrlRaw]) => {
        const groupName = normalizeGroup(groupNameRaw);
        const iconDataUrl = typeof iconDataUrlRaw === 'string' ? iconDataUrlRaw.trim() : '';
        if (!groupName || !iconDataUrl.startsWith('data:image/')) {
            return;
        }
        normalized[groupName] = iconDataUrl;
    });
    return normalized;
}

function saveCustomGroups() {
    customGroups = normalizeCustomGroups(customGroups);
    chrome.storage.local.set({ customGroups: customGroups });
}

function saveCustomGroupIcons() {
    customGroupIcons = normalizeCustomGroupIcons(customGroupIcons);
    chrome.storage.local.set({ customGroupIcons: customGroupIcons });
}

function ensureCustomGroup(groupName) {
    const normalized = normalizeGroup(groupName);
    if (!customGroups.includes(normalized)) {
        customGroups.push(normalized);
        saveCustomGroups();
    }
}

function removeCustomGroup(groupName) {
    const normalized = normalizeGroup(groupName);
    const nextGroups = customGroups.filter((name) => name !== normalized);
    if (nextGroups.length === customGroups.length) {
        return;
    }
    customGroups = nextGroups;
    saveCustomGroups();
    if (customGroupIcons[normalized]) {
        delete customGroupIcons[normalized];
        saveCustomGroupIcons();
    }
}

function getCustomGroupIcon(groupName) {
    const normalized = normalizeGroup(groupName);
    return customGroupIcons[normalized] || '';
}

function setCustomGroupIcon(groupName, iconDataUrl) {
    const normalized = normalizeGroup(groupName);
    if (!normalized) {
        return;
    }

    const normalizedIcon = typeof iconDataUrl === 'string' ? iconDataUrl.trim() : '';
    if (!normalizedIcon.startsWith('data:image/')) {
        return;
    }

    customGroupIcons[normalized] = normalizedIcon;
    saveCustomGroupIcons();
}

function clearCustomGroupIcon(groupName) {
    const normalized = normalizeGroup(groupName);
    if (!customGroupIcons[normalized]) {
        return;
    }

    delete customGroupIcons[normalized];
    saveCustomGroupIcons();
}

function getExistingGroups() {
    const buttonGroups = buttons.map((button) => getGroupName(button));
    return Array.from(new Set([...buttonGroups, ...customGroups]))
        .sort((a, b) => a.localeCompare(b));
}

function syncControlsState() {
    const viewModeButton = document.getElementById('viewModeButton');
    const mainViewModeButton = document.getElementById('mainViewModeButton');
    const groupingToggle = document.getElementById('groupingToggle');
    if (viewModeButton) {
        viewModeButton.textContent = viewMode === 'list' ? 'Вигляд: список' : 'Вигляд: плитки';
    }
    if (mainViewModeButton) {
        mainViewModeButton.textContent = viewMode === 'list'
            ? 'Перемкнути на плитки'
            : 'Перемкнути на список';
    }
    if (groupingToggle) {
        groupingToggle.checked = isGrouped;
    }
}

function updateGroupFilterOptions() {
    const groupFilter = document.getElementById('groupFilter');
    groupFilter.innerHTML = '';

    if (isGrouped) {
        const currentSelection = selectedGroup;
        const groups = getExistingGroups();

        const allOption = document.createElement('option');
        allOption.value = '__all';
        allOption.textContent = 'Усі групи';
        groupFilter.appendChild(allOption);

        groups.forEach((groupName) => {
            const option = document.createElement('option');
            option.value = groupName;
            option.textContent = groupName;
            groupFilter.appendChild(option);
        });

        const hasSelected = currentSelection === '__all' || groups.includes(currentSelection);
        selectedGroup = hasSelected ? currentSelection : '__all';
        groupFilter.value = selectedGroup;
        return;
    }

    const sortOptions = [
        { value: 'name_asc', label: 'Сортування: назва А-Я' },
        { value: 'name_desc', label: 'Сортування: назва Я-А' },
        { value: 'url_asc', label: 'Сортування: URL А-Я' },
        { value: 'url_desc', label: 'Сортування: URL Я-А' },
        { value: 'newest', label: 'Сортування: нові спочатку' },
        { value: 'oldest', label: 'Сортування: старі спочатку' }
    ];

    sortOptions.forEach((entry) => {
        const option = document.createElement('option');
        option.value = entry.value;
        option.textContent = entry.label;
        groupFilter.appendChild(option);
    });

    selectedSort = normalizeSortValue(selectedSort);
    groupFilter.value = selectedSort;
}

function normalizeSortValue(value) {
    const allowed = new Set(['name_asc', 'name_desc', 'url_asc', 'url_desc', 'newest', 'oldest']);
    return allowed.has(value) ? value : 'name_asc';
}

function sortButtonsBySelectedMode(entries) {
    const mode = normalizeSortValue(selectedSort);
    const collator = new Intl.Collator('uk', { sensitivity: 'base', numeric: true });
    const nextEntries = [...entries];

    nextEntries.sort((left, right) => {
        const leftName = (left.button.name || '').trim();
        const rightName = (right.button.name || '').trim();
        const leftUrl = (left.button.url || '').trim();
        const rightUrl = (right.button.url || '').trim();

        if (mode === 'name_asc') {
            const compared = collator.compare(leftName, rightName);
            return compared || left.originalIndex - right.originalIndex;
        }
        if (mode === 'name_desc') {
            const compared = collator.compare(rightName, leftName);
            return compared || left.originalIndex - right.originalIndex;
        }
        if (mode === 'url_asc') {
            const compared = collator.compare(leftUrl, rightUrl);
            return compared || left.originalIndex - right.originalIndex;
        }
        if (mode === 'url_desc') {
            const compared = collator.compare(rightUrl, leftUrl);
            return compared || left.originalIndex - right.originalIndex;
        }
        if (mode === 'newest') {
            return right.originalIndex - left.originalIndex;
        }
        return left.originalIndex - right.originalIndex;
    });

    return nextEntries;
}

function updateModalGroupOptions() {
    const groupSelect = document.getElementById('buttonGroupSelect');
    const currentValue = groupSelect.value;
    const groups = getExistingGroups();

    groupSelect.innerHTML = '';

    groups.forEach((groupName) => {
        const option = document.createElement('option');
        option.value = groupName;
        option.textContent = groupName;
        groupSelect.appendChild(option);
    });

    const newOption = document.createElement('option');
    newOption.value = NEW_GROUP_VALUE;
    newOption.textContent = 'Нова група...';
    groupSelect.appendChild(newOption);

    const canKeepCurrent = currentValue && (groups.includes(currentValue) || currentValue === NEW_GROUP_VALUE);
    groupSelect.value = canKeepCurrent ? currentValue : groups[0] || NEW_GROUP_VALUE;
    syncModalGroupInputVisibility();
}

function setModalGroupValue(groupValue) {
    const groupSelect = document.getElementById('buttonGroupSelect');
    const customInput = document.getElementById('buttonGroupCustom');
    const normalized = normalizeGroup(groupValue);

    if (Array.from(groupSelect.options).some((option) => option.value === normalized)) {
        groupSelect.value = normalized;
        customInput.value = '';
    } else {
        groupSelect.value = NEW_GROUP_VALUE;
        customInput.value = groupValue || '';
    }

    syncModalGroupInputVisibility();
}

function syncModalGroupInputVisibility() {
    const groupSelect = document.getElementById('buttonGroupSelect');
    const customInput = document.getElementById('buttonGroupCustom');
    const isNewGroup = groupSelect.value === NEW_GROUP_VALUE;
    customInput.classList.toggle('hidden', !isNewGroup);
    customInput.disabled = !isNewGroup;
}

function getSelectedGroupFromModal() {
    const groupSelect = document.getElementById('buttonGroupSelect');
    const customInput = document.getElementById('buttonGroupCustom');
    if (groupSelect.value === NEW_GROUP_VALUE) {
        return customInput.value;
    }
    return groupSelect.value;
}

function getDefaultUiSettings() {
    return {
        popupWidth: 420,
        popupHeight: 560,
        iconSize: 48,
        listRowHeight: 62,
        tileSize: 148,
        columnsCount: 2,
        showAddTile: true,
        showTileIcon: true,
        showTileName: true,
        showTileUrl: true,
        showTileGroup: true,
        tileTextColor: '#1f2a56',
        tileTextHoverColor: '#1f2a56',
        tileBackgroundColor: '#d7ddff',
        tileBackgroundHoverColor: '#e4eaff',
        tileBackgroundStyle: 'glass',
        groupBackgroundColor: '#d7ddff',
        groupTitleColor: '#f2f6ff',
        groupBackgroundStyle: 'glass',
        bordersEnabled: false,
        tileBordersEnabled: true,
        groupBordersEnabled: true,
        panelBordersEnabled: true,
        controlBordersEnabled: true,
        menuBordersEnabled: true,
        borderWidth: 1,
        borderColor: '#c8d6ff'
    };
}

function normalizeUiSettings(settings) {
    const defaults = getDefaultUiSettings();
    const source = settings || {};
    const normalizedTextColor = normalizeColor(source.tileTextColor, defaults.tileTextColor);
    const migratedTextColor = normalizedTextColor === '#eef3ff' ? defaults.tileTextColor : normalizedTextColor;
    const normalizedTileSize = clampNumber(source.tileSize, defaults.tileSize, 80, 220);
    const migratedTileSize = normalizedTileSize === 122 ? defaults.tileSize : normalizedTileSize;
    const normalizedHoverBackgroundColor = normalizeColor(source.tileBackgroundHoverColor, defaults.tileBackgroundHoverColor);
    const migratedHoverBackgroundColor = normalizedHoverBackgroundColor === '#d7ddff'
        ? defaults.tileBackgroundHoverColor
        : normalizedHoverBackgroundColor;

    const normalizedVisibility = normalizeTileVisibilitySettings(source, defaults);

    return {
        popupWidth: clampNumber(source.popupWidth, defaults.popupWidth, 320, 1000),
        popupHeight: clampNumber(source.popupHeight, defaults.popupHeight, 400, CHROME_POPUP_MAX_HEIGHT_PX),
        iconSize: clampNumber(source.iconSize, defaults.iconSize, 20, 96),
        listRowHeight: clampNumber(source.listRowHeight, defaults.listRowHeight, 40, 140),
        tileSize: migratedTileSize,
        columnsCount: clampNumber(source.columnsCount, defaults.columnsCount, 1, 6),
        showAddTile: source.showAddTile !== false,
        showTileIcon: normalizedVisibility.showTileIcon,
        showTileName: normalizedVisibility.showTileName,
        showTileUrl: normalizedVisibility.showTileUrl,
        showTileGroup: normalizedVisibility.showTileGroup,
        tileTextColor: migratedTextColor,
        tileTextHoverColor: normalizeColor(source.tileTextHoverColor, defaults.tileTextHoverColor),
        tileBackgroundColor: normalizeColor(source.tileBackgroundColor, defaults.tileBackgroundColor),
        tileBackgroundHoverColor: migratedHoverBackgroundColor,
        tileBackgroundStyle: normalizeTileBackgroundStyle(source.tileBackgroundStyle, defaults.tileBackgroundStyle),
        groupBackgroundColor: normalizeColor(source.groupBackgroundColor, defaults.groupBackgroundColor),
        groupTitleColor: normalizeColor(source.groupTitleColor, defaults.groupTitleColor),
        groupBackgroundStyle: normalizeTileBackgroundStyle(source.groupBackgroundStyle, defaults.groupBackgroundStyle),
        bordersEnabled: source.bordersEnabled === true,
        tileBordersEnabled: source.tileBordersEnabled !== false,
        groupBordersEnabled: source.groupBordersEnabled !== false,
        panelBordersEnabled: source.panelBordersEnabled !== false,
        controlBordersEnabled: source.controlBordersEnabled !== false,
        menuBordersEnabled: source.menuBordersEnabled !== false,
        borderWidth: clampNumber(source.borderWidth, defaults.borderWidth, 0, 4),
        borderColor: normalizeColor(source.borderColor, defaults.borderColor)
    };
}

function setupSettingsControls() {
    const defaults = getDefaultUiSettings();
    const applyBackgroundStyleSetting = function(settingKey, rawValue, fallbackValue) {
        const nextStyle = normalizeTileBackgroundStyle(rawValue, fallbackValue);
        uiSettings[settingKey] = nextStyle;
        applyUiSettings();
        saveUiSettings();
        renderButtons();
    };
    const bindings = [
        { inputId: 'popupWidthInput', key: 'popupWidth', min: 320, max: 1000 },
        { inputId: 'popupHeightInput', key: 'popupHeight', min: 400, max: CHROME_POPUP_MAX_HEIGHT_PX },
        { inputId: 'iconSizeInput', key: 'iconSize', min: 20, max: 96 },
        { inputId: 'listRowHeightInput', key: 'listRowHeight', min: 40, max: 140 },
        { inputId: 'tileSizeInput', key: 'tileSize', min: 80, max: 220 },
        { inputId: 'columnsCountInput', key: 'columnsCount', min: 1, max: 6 }
    ];

    bindings.forEach(({ inputId, key, min, max }) => {
        const input = document.getElementById(inputId);
        if (!input) {
            return;
        }
        input.addEventListener('input', function(e) {
            const nextValue = clampNumber(Number(e.target.value), uiSettings[key], min, max);
            uiSettings[key] = nextValue;

            if (key === 'columnsCount' || key === 'tileSize') {
                ensurePopupWidthFitsGrid();
            }

            // Щоб popup не "стрибав", ширину застосовуємо після відпускання повзунка.
            if (key === 'popupWidth') {
                updateSettingsValueLabels();
                return;
            }

            // Висоту застосовуємо одразу (інакше Chrome часто не змінює розмір popup до повного оновлення CSS).
            if (key === 'popupHeight') {
                applyUiSettings();
                updateSettingsValueLabels();
                saveUiSettings();
                return;
            }

            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
            renderButtons();
        });

        if (key === 'popupWidth' || key === 'popupHeight') {
            input.addEventListener('change', function() {
                applyUiSettings();
                updateSettingsValueLabels();
                saveUiSettings();
            });
        }
    });

    const showAddTileToggle = document.getElementById('showAddTileToggle');
    if (showAddTileToggle) {
        showAddTileToggle.addEventListener('change', function(e) {
            uiSettings.showAddTile = Boolean(e.target.checked);
            saveUiSettings();
            renderButtons();
        });
    }

    const showTileIconToggle = document.getElementById('showTileIconToggle');
    if (showTileIconToggle) {
        showTileIconToggle.addEventListener('change', function(e) {
            if (!setTilePrimaryVisibility('showTileIcon', Boolean(e.target.checked))) {
                e.target.checked = uiSettings.showTileIcon;
                return;
            }
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const showTileNameToggle = document.getElementById('showTileNameToggle');
    if (showTileNameToggle) {
        showTileNameToggle.addEventListener('change', function(e) {
            if (!setTilePrimaryVisibility('showTileName', Boolean(e.target.checked))) {
                e.target.checked = uiSettings.showTileName;
                return;
            }
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const showTileUrlToggle = document.getElementById('showTileUrlToggle');
    if (showTileUrlToggle) {
        showTileUrlToggle.addEventListener('change', function(e) {
            if (!setTilePrimaryVisibility('showTileUrl', Boolean(e.target.checked))) {
                e.target.checked = uiSettings.showTileUrl;
                return;
            }
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const showTileGroupToggle = document.getElementById('showTileGroupToggle');
    if (showTileGroupToggle) {
        showTileGroupToggle.addEventListener('change', function(e) {
            if (!setTilePrimaryVisibility('showTileGroup', Boolean(e.target.checked))) {
                e.target.checked = uiSettings.showTileGroup;
                return;
            }
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const textColorInput = document.getElementById('textColorInput');
    if (textColorInput) {
        textColorInput.addEventListener('input', function(e) {
            uiSettings.tileTextColor = normalizeColor(e.target.value, uiSettings.tileTextColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
        });
    }

    const textHoverColorInput = document.getElementById('textHoverColorInput');
    if (textHoverColorInput) {
        textHoverColorInput.addEventListener('input', function(e) {
            uiSettings.tileTextHoverColor = normalizeColor(e.target.value, uiSettings.tileTextHoverColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
        });
    }

    const tileBackgroundColorInput = document.getElementById('tileBackgroundColorInput');
    if (tileBackgroundColorInput) {
        tileBackgroundColorInput.addEventListener('input', function(e) {
            uiSettings.tileBackgroundColor = normalizeColor(e.target.value, uiSettings.tileBackgroundColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
        });
    }

    const tileBackgroundHoverColorInput = document.getElementById('tileBackgroundHoverColorInput');
    if (tileBackgroundHoverColorInput) {
        tileBackgroundHoverColorInput.addEventListener('input', function(e) {
            uiSettings.tileBackgroundHoverColor = normalizeColor(e.target.value, uiSettings.tileBackgroundHoverColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
        });
    }

    const tileBackgroundStyleSelect = document.getElementById('tileBackgroundStyleSelect');
    if (tileBackgroundStyleSelect) {
        const onTileBackgroundStyleChange = function(e) {
            applyBackgroundStyleSetting('tileBackgroundStyle', e.target.value, uiSettings.tileBackgroundStyle);
        };
        tileBackgroundStyleSelect.addEventListener('change', onTileBackgroundStyleChange);
        tileBackgroundStyleSelect.addEventListener('input', onTileBackgroundStyleChange);
    }

    const groupBackgroundColorInput = document.getElementById('groupBackgroundColorInput');
    if (groupBackgroundColorInput) {
        groupBackgroundColorInput.addEventListener('input', function(e) {
            uiSettings.groupBackgroundColor = normalizeColor(e.target.value, uiSettings.groupBackgroundColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
        });
    }

    const groupTitleColorInput = document.getElementById('groupTitleColorInput');
    if (groupTitleColorInput) {
        groupTitleColorInput.addEventListener('input', function(e) {
            uiSettings.groupTitleColor = normalizeColor(e.target.value, uiSettings.groupTitleColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
        });
    }

    const groupBackgroundStyleSelect = document.getElementById('groupBackgroundStyleSelect');
    if (groupBackgroundStyleSelect) {
        const onGroupBackgroundStyleChange = function(e) {
            applyBackgroundStyleSetting('groupBackgroundStyle', e.target.value, uiSettings.groupBackgroundStyle);
        };
        groupBackgroundStyleSelect.addEventListener('change', onGroupBackgroundStyleChange);
        groupBackgroundStyleSelect.addEventListener('input', onGroupBackgroundStyleChange);
    }

    const bordersEnabledToggle = document.getElementById('bordersEnabledToggle');
    if (bordersEnabledToggle) {
        bordersEnabledToggle.addEventListener('change', function(e) {
            uiSettings.bordersEnabled = Boolean(e.target.checked);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
            renderButtons();
        });
    }

    const tileBordersEnabledToggle = document.getElementById('tileBordersEnabledToggle');
    if (tileBordersEnabledToggle) {
        tileBordersEnabledToggle.addEventListener('change', function(e) {
            uiSettings.tileBordersEnabled = Boolean(e.target.checked);
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const groupBordersEnabledToggle = document.getElementById('groupBordersEnabledToggle');
    if (groupBordersEnabledToggle) {
        groupBordersEnabledToggle.addEventListener('change', function(e) {
            uiSettings.groupBordersEnabled = Boolean(e.target.checked);
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const panelBordersEnabledToggle = document.getElementById('panelBordersEnabledToggle');
    if (panelBordersEnabledToggle) {
        panelBordersEnabledToggle.addEventListener('change', function(e) {
            uiSettings.panelBordersEnabled = Boolean(e.target.checked);
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const controlBordersEnabledToggle = document.getElementById('controlBordersEnabledToggle');
    if (controlBordersEnabledToggle) {
        controlBordersEnabledToggle.addEventListener('change', function(e) {
            uiSettings.controlBordersEnabled = Boolean(e.target.checked);
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const menuBordersEnabledToggle = document.getElementById('menuBordersEnabledToggle');
    if (menuBordersEnabledToggle) {
        menuBordersEnabledToggle.addEventListener('change', function(e) {
            uiSettings.menuBordersEnabled = Boolean(e.target.checked);
            applyUiSettings();
            saveUiSettings();
            renderButtons();
        });
    }

    const borderWidthInput = document.getElementById('borderWidthInput');
    if (borderWidthInput) {
        borderWidthInput.addEventListener('input', function(e) {
            uiSettings.borderWidth = clampNumber(Number(e.target.value), uiSettings.borderWidth, 0, 4);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
            renderButtons();
        });
    }

    const borderColorInput = document.getElementById('borderColorInput');
    if (borderColorInput) {
        borderColorInput.addEventListener('input', function(e) {
            uiSettings.borderColor = normalizeColor(e.target.value, uiSettings.borderColor);
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
            renderButtons();
        });
    }

    document.querySelectorAll('.setting-reset-button[data-setting-key]').forEach((button) => {
        button.addEventListener('click', function(e) {
            e.preventDefault();
            const settingKey = this.dataset.settingKey;
            if (!settingKey || !(settingKey in defaults)) {
                return;
            }

            uiSettings[settingKey] = defaults[settingKey];

            ensureAtLeastOneTileFieldEnabled(uiSettings);

            if (settingKey === 'columnsCount' || settingKey === 'tileSize') {
                ensurePopupWidthFitsGrid();
            }

            if (settingKey === 'tileBackgroundStyle') {
                uiSettings.tileBackgroundStyle = normalizeTileBackgroundStyle(uiSettings.tileBackgroundStyle, defaults.tileBackgroundStyle);
            }

            if (settingKey === 'groupBackgroundStyle') {
                uiSettings.groupBackgroundStyle = normalizeTileBackgroundStyle(uiSettings.groupBackgroundStyle, defaults.groupBackgroundStyle);
            }

            syncSettingsControlsValues();
            applyUiSettings();
            updateSettingsValueLabels();
            saveUiSettings();
            renderButtons();
        });
    });

    syncSettingsControlsValues();
    applyUiSettings();
    updateSettingsValueLabels();
}

function applyUiSettings() {
    const root = document.documentElement;
    root.style.setProperty('--popup-width', `${uiSettings.popupWidth}px`);
    root.style.setProperty('--popup-height', `${uiSettings.popupHeight}px`);
    root.style.setProperty('--icon-size', `${uiSettings.iconSize}px`);
    root.style.setProperty('--list-row-height', `${uiSettings.listRowHeight}px`);
    root.style.setProperty('--tile-size', `${uiSettings.tileSize}px`);
    root.style.setProperty('--columns-count', String(uiSettings.columnsCount));
    root.style.setProperty('--tile-text-color', uiSettings.tileTextColor);
    root.style.setProperty('--tile-text-hover-color', uiSettings.tileTextHoverColor);
    root.style.setProperty('--tile-bg-color', uiSettings.tileBackgroundColor);
    root.style.setProperty('--tile-bg-solid', hexToRgba(uiSettings.tileBackgroundColor, 0.92));
    root.style.setProperty('--tile-bg-solid-hover', hexToRgba(uiSettings.tileBackgroundHoverColor, 0.97));
    root.style.setProperty('--tile-bg-glass', hexToRgba(uiSettings.tileBackgroundColor, 0.34));
    root.style.setProperty('--tile-bg-glass-hover', hexToRgba(uiSettings.tileBackgroundHoverColor, 0.42));
    root.style.setProperty('--tile-bg-transparent', hexToRgba(uiSettings.tileBackgroundColor, 0.08));
    root.style.setProperty('--tile-bg-transparent-hover', hexToRgba(uiSettings.tileBackgroundHoverColor, 0.15));
    const borderWidth = uiSettings.bordersEnabled ? clampNumber(uiSettings.borderWidth, 1, 0, 4) : 0;
    const borderBaseColor = uiSettings.bordersEnabled ? normalizeColor(uiSettings.borderColor, '#c8d6ff') : '#000000';
    const borderAlphaScale = borderWidth > 0 ? borderWidth / 2 : 0;
    const tileBorderWidth = uiSettings.tileBordersEnabled ? borderWidth : 0;
    const groupBorderWidth = uiSettings.groupBordersEnabled ? borderWidth : 0;
    const panelBorderWidth = uiSettings.panelBordersEnabled ? borderWidth : 0;
    const controlBorderWidth = uiSettings.controlBordersEnabled ? borderWidth : 0;
    const menuBorderWidth = uiSettings.menuBordersEnabled ? borderWidth : 0;
    root.style.setProperty('--ui-border-width', `${borderWidth}px`);
    root.style.setProperty('--ui-border-width-tile', `${tileBorderWidth}px`);
    root.style.setProperty('--ui-border-width-group', `${groupBorderWidth}px`);
    root.style.setProperty('--ui-border-width-panel', `${panelBorderWidth}px`);
    root.style.setProperty('--ui-border-width-control', `${controlBorderWidth}px`);
    root.style.setProperty('--ui-border-width-menu', `${menuBorderWidth}px`);
    root.style.setProperty('--ui-border-color-soft', hexToRgba(borderBaseColor, 0.18 + 0.16 * borderAlphaScale));
    root.style.setProperty('--ui-border-color', hexToRgba(borderBaseColor, 0.28 + 0.2 * borderAlphaScale));
    root.style.setProperty('--ui-border-color-strong', hexToRgba(borderBaseColor, 0.4 + 0.2 * borderAlphaScale));
    root.style.setProperty('--group-title-color', uiSettings.groupTitleColor);
    root.style.setProperty('--group-bg-solid', hexToRgba(uiSettings.groupBackgroundColor, 0.88));
    root.style.setProperty('--group-bg-glass', hexToRgba(uiSettings.groupBackgroundColor, 0.22));
    root.style.setProperty('--group-bg-transparent', hexToRgba(uiSettings.groupBackgroundColor, 0.08));
    root.style.setProperty('--group-border-color', hexToRgba(uiSettings.groupBackgroundColor, 0.42));
    document.body.classList.toggle('tile-bg-style-solid', uiSettings.tileBackgroundStyle === 'solid');
    document.body.classList.toggle('tile-bg-style-glass', uiSettings.tileBackgroundStyle === 'glass');
    document.body.classList.toggle('tile-bg-style-transparent', uiSettings.tileBackgroundStyle === 'transparent');
    document.body.classList.toggle('group-bg-style-solid', uiSettings.groupBackgroundStyle === 'solid');
    document.body.classList.toggle('group-bg-style-glass', uiSettings.groupBackgroundStyle === 'glass');
    document.body.classList.toggle('group-bg-style-transparent', uiSettings.groupBackgroundStyle === 'transparent');
    document.body.classList.toggle('hide-tile-icons', !uiSettings.showTileIcon);
    document.body.classList.toggle('hide-tile-names', !uiSettings.showTileName);
    document.body.classList.toggle('hide-tile-urls', !uiSettings.showTileUrl);
    document.body.classList.toggle('hide-tile-groups', !uiSettings.showTileGroup);
    updateCompactTilesClass();
}

function updateSettingsValueLabels() {
    document.getElementById('popupWidthValue').textContent = `${uiSettings.popupWidth}px`;
    const popupHeightValueEl = document.getElementById('popupHeightValue');
    if (popupHeightValueEl) {
        popupHeightValueEl.textContent = `${uiSettings.popupHeight}px`;
    }
    document.getElementById('iconSizeValue').textContent = `${uiSettings.iconSize}px`;
    document.getElementById('listRowHeightValue').textContent = `${uiSettings.listRowHeight}px`;
    document.getElementById('tileSizeValue').textContent = `${uiSettings.tileSize}px`;
    document.getElementById('columnsCountValue').textContent = String(uiSettings.columnsCount);
    document.getElementById('textColorValue').textContent = uiSettings.tileTextColor;
    document.getElementById('textHoverColorValue').textContent = uiSettings.tileTextHoverColor;
    document.getElementById('tileBackgroundColorValue').textContent = uiSettings.tileBackgroundColor;
    document.getElementById('tileBackgroundHoverColorValue').textContent = uiSettings.tileBackgroundHoverColor;
    document.getElementById('groupBackgroundColorValue').textContent = uiSettings.groupBackgroundColor;
    document.getElementById('groupTitleColorValue').textContent = uiSettings.groupTitleColor;
    document.getElementById('borderWidthValue').textContent = `${uiSettings.borderWidth}px`;
    document.getElementById('borderColorValue').textContent = uiSettings.borderColor;
}

function clampNumber(value, fallback, min, max) {
    const num = Number.isFinite(value) ? value : fallback;
    return Math.min(max, Math.max(min, num));
}

function normalizeColor(value, fallback) {
    const color = (value || '').trim();
    if (/^#[0-9a-fA-F]{6}$/.test(color)) {
        return color.toLowerCase();
    }
    return fallback;
}

function normalizeTileBackgroundStyle(value, fallback) {
    const normalized = (value || '').trim().toLowerCase();
    if (normalized === 'solid' || normalized === 'glass' || normalized === 'transparent') {
        return normalized;
    }
    return fallback;
}

function hexToRgba(hexColor, alpha) {
    const validHex = normalizeColor(hexColor, '#d7ddff');
    const r = parseInt(validHex.slice(1, 3), 16);
    const g = parseInt(validHex.slice(3, 5), 16);
    const b = parseInt(validHex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function ensurePopupWidthFitsGrid() {
    const gridGap = 10;
    const bodyHorizontalPadding = 24;
    const extraSpace = 40;
    const minTileWidthByContent = Math.max(
        uiSettings.tileSize,
        uiSettings.iconSize + 24
    );
    const minRequiredWidth = (
        uiSettings.columnsCount * minTileWidthByContent +
        (uiSettings.columnsCount - 1) * gridGap +
        bodyHorizontalPadding +
        extraSpace
    );

    if (uiSettings.popupWidth >= minRequiredWidth) {
        return;
    }

    uiSettings.popupWidth = clampNumber(minRequiredWidth, uiSettings.popupWidth, 320, 1000);
    const popupWidthInput = document.getElementById('popupWidthInput');
    if (popupWidthInput) {
        popupWidthInput.value = String(uiSettings.popupWidth);
    }
}

function updateCompactTilesClass() {
    // Зберігаємо однаковий стиль карток для grid і list:
    // у будь-якому режимі перемикаємо лише розкладку, не візуальний стиль.
    document.body.classList.remove('compact-tiles');
    document.body.classList.remove('icon-only-tiles');
}

function syncSettingsControlsValues() {
    const popupWidthInput = document.getElementById('popupWidthInput');
    const popupHeightInput = document.getElementById('popupHeightInput');
    const iconSizeInput = document.getElementById('iconSizeInput');
    const listRowHeightInput = document.getElementById('listRowHeightInput');
    const tileSizeInput = document.getElementById('tileSizeInput');
    const columnsCountInput = document.getElementById('columnsCountInput');
    const showAddTileToggle = document.getElementById('showAddTileToggle');
    const showTileIconToggle = document.getElementById('showTileIconToggle');
    const showTileNameToggle = document.getElementById('showTileNameToggle');
    const showTileUrlToggle = document.getElementById('showTileUrlToggle');
    const showTileGroupToggle = document.getElementById('showTileGroupToggle');
    const textColorInput = document.getElementById('textColorInput');
    const textHoverColorInput = document.getElementById('textHoverColorInput');
    const tileBackgroundColorInput = document.getElementById('tileBackgroundColorInput');
    const tileBackgroundHoverColorInput = document.getElementById('tileBackgroundHoverColorInput');
    const tileBackgroundStyleSelect = document.getElementById('tileBackgroundStyleSelect');
    const groupBackgroundColorInput = document.getElementById('groupBackgroundColorInput');
    const groupTitleColorInput = document.getElementById('groupTitleColorInput');
    const groupBackgroundStyleSelect = document.getElementById('groupBackgroundStyleSelect');
    const bordersEnabledToggle = document.getElementById('bordersEnabledToggle');
    const tileBordersEnabledToggle = document.getElementById('tileBordersEnabledToggle');
    const groupBordersEnabledToggle = document.getElementById('groupBordersEnabledToggle');
    const panelBordersEnabledToggle = document.getElementById('panelBordersEnabledToggle');
    const controlBordersEnabledToggle = document.getElementById('controlBordersEnabledToggle');
    const menuBordersEnabledToggle = document.getElementById('menuBordersEnabledToggle');
    const borderWidthInput = document.getElementById('borderWidthInput');
    const borderColorInput = document.getElementById('borderColorInput');

    if (popupWidthInput) {
        popupWidthInput.value = String(uiSettings.popupWidth);
    }
    if (popupHeightInput) {
        popupHeightInput.value = String(uiSettings.popupHeight);
    }
    if (iconSizeInput) {
        iconSizeInput.value = String(uiSettings.iconSize);
    }
    if (listRowHeightInput) {
        listRowHeightInput.value = String(uiSettings.listRowHeight);
    }
    if (tileSizeInput) {
        tileSizeInput.value = String(uiSettings.tileSize);
    }
    if (columnsCountInput) {
        columnsCountInput.value = String(uiSettings.columnsCount);
    }
    if (showAddTileToggle) {
        showAddTileToggle.checked = Boolean(uiSettings.showAddTile);
    }
    if (showTileIconToggle) {
        showTileIconToggle.checked = Boolean(uiSettings.showTileIcon);
    }
    if (showTileNameToggle) {
        showTileNameToggle.checked = Boolean(uiSettings.showTileName);
    }
    if (showTileUrlToggle) {
        showTileUrlToggle.checked = Boolean(uiSettings.showTileUrl);
    }
    if (showTileGroupToggle) {
        showTileGroupToggle.checked = Boolean(uiSettings.showTileGroup);
    }
    if (textColorInput) {
        textColorInput.value = uiSettings.tileTextColor;
    }
    if (textHoverColorInput) {
        textHoverColorInput.value = uiSettings.tileTextHoverColor;
    }
    if (tileBackgroundColorInput) {
        tileBackgroundColorInput.value = uiSettings.tileBackgroundColor;
    }
    if (tileBackgroundHoverColorInput) {
        tileBackgroundHoverColorInput.value = uiSettings.tileBackgroundHoverColor;
    }
    if (tileBackgroundStyleSelect) {
        tileBackgroundStyleSelect.value = uiSettings.tileBackgroundStyle;
    }
    if (groupBackgroundColorInput) {
        groupBackgroundColorInput.value = uiSettings.groupBackgroundColor;
    }
    if (groupTitleColorInput) {
        groupTitleColorInput.value = uiSettings.groupTitleColor;
    }
    if (groupBackgroundStyleSelect) {
        groupBackgroundStyleSelect.value = uiSettings.groupBackgroundStyle;
    }
    if (bordersEnabledToggle) {
        bordersEnabledToggle.checked = Boolean(uiSettings.bordersEnabled);
    }
    if (tileBordersEnabledToggle) {
        tileBordersEnabledToggle.checked = Boolean(uiSettings.tileBordersEnabled);
    }
    if (groupBordersEnabledToggle) {
        groupBordersEnabledToggle.checked = Boolean(uiSettings.groupBordersEnabled);
    }
    if (panelBordersEnabledToggle) {
        panelBordersEnabledToggle.checked = Boolean(uiSettings.panelBordersEnabled);
    }
    if (controlBordersEnabledToggle) {
        controlBordersEnabledToggle.checked = Boolean(uiSettings.controlBordersEnabled);
    }
    if (menuBordersEnabledToggle) {
        menuBordersEnabledToggle.checked = Boolean(uiSettings.menuBordersEnabled);
    }
    if (borderWidthInput) {
        borderWidthInput.value = String(uiSettings.borderWidth);
    }
    if (borderColorInput) {
        borderColorInput.value = uiSettings.borderColor;
    }
}

function updateCollapsibleToggleButtonLabel(buttonElement, isCollapsed, label) {
    if (!buttonElement) {
        return;
    }
    buttonElement.textContent = isCollapsed ? `${label} ▸` : `${label} ▾`;
}

function normalizeTileVisibilitySettings(source, defaults) {
    const normalized = {
        showTileIcon: source.showTileIcon !== false,
        showTileName: source.showTileName !== false,
        showTileUrl: source.showTileUrl !== false,
        showTileGroup: source.showTileGroup !== false
    };

    // Fallback to defaults if all are explicitly missing.
    if (
        typeof source.showTileIcon === 'undefined' &&
        typeof source.showTileName === 'undefined' &&
        typeof source.showTileUrl === 'undefined' &&
        typeof source.showTileGroup === 'undefined'
    ) {
        normalized.showTileIcon = defaults.showTileIcon;
        normalized.showTileName = defaults.showTileName;
        normalized.showTileUrl = defaults.showTileUrl;
        normalized.showTileGroup = defaults.showTileGroup;
    }

    ensureAtLeastOneTileFieldEnabled(normalized);
    return normalized;
}

function ensureAtLeastOneTileFieldEnabled(targetSettings) {
    if (targetSettings.showTileIcon || targetSettings.showTileName || targetSettings.showTileUrl || targetSettings.showTileGroup) {
        return;
    }
    targetSettings.showTileIcon = true;
}

function setTilePrimaryVisibility(settingKey, nextValue) {
    const nextState = {
        showTileIcon: uiSettings.showTileIcon,
        showTileName: uiSettings.showTileName,
        showTileUrl: uiSettings.showTileUrl,
        showTileGroup: uiSettings.showTileGroup
    };
    nextState[settingKey] = nextValue;

    if (!nextState.showTileIcon && !nextState.showTileName && !nextState.showTileUrl && !nextState.showTileGroup) {
        openTileVisibilityGuardModal();
        return false;
    }

    uiSettings[settingKey] = nextValue;
    return true;
}

async function initializeGroupManagerModal() {
    try {
        const response = await fetch(chrome.runtime.getURL('group-modal.html'));
        if (!response.ok) {
            return;
        }
        const markup = await response.text();
        const wrapper = document.createElement('div');
        wrapper.innerHTML = markup.trim();
        const modal = wrapper.firstElementChild;
        if (!modal || document.getElementById('groupManagerModal')) {
            return;
        }
        document.body.appendChild(modal);
        bindGroupManagerModalEvents();
    } catch (error) {
        // No-op: popup continues working even without modal template.
    }
}

function bindGroupManagerModalEvents() {
    const closeButton = document.getElementById('groupManagerCloseButton');
    if (closeButton) {
        closeButton.addEventListener('click', closeGroupManagerModal);
    }

    const modal = document.getElementById('groupManagerModal');
    if (modal) {
        modal.addEventListener('click', function(e) {
            if (e.target === modal) {
                closeGroupManagerModal();
            }
        });
    }

    const confirmModal = document.getElementById('groupDeleteConfirmBox');
    if (confirmModal) {
        confirmModal.addEventListener('click', function(e) {
            if (e.target === confirmModal) {
                hideGroupDeleteConfirm();
            }
        });
    }

    const deleteWithTilesButton = document.getElementById('groupDeleteWithTilesButton');
    if (deleteWithTilesButton) {
        deleteWithTilesButton.addEventListener('click', function() {
            if (!pendingGroupDeleteName) {
                return;
            }
            deleteGroupWithTiles(pendingGroupDeleteName);
            hideGroupDeleteConfirm();
            renderGroupManagerList();
        });
    }

    const deleteKeepTilesButton = document.getElementById('groupDeleteKeepTilesButton');
    if (deleteKeepTilesButton) {
        deleteKeepTilesButton.addEventListener('click', function() {
            if (!pendingGroupDeleteName) {
                return;
            }
            deleteGroupKeepTiles(pendingGroupDeleteName);
            hideGroupDeleteConfirm();
            renderGroupManagerList();
        });
    }

    const deleteCancelButton = document.getElementById('groupDeleteCancelButton');
    if (deleteCancelButton) {
        deleteCancelButton.addEventListener('click', hideGroupDeleteConfirm);
    }
}

async function openGroupManagerModal(preselectGroupName = '') {
    if (!document.getElementById('groupManagerModal')) {
        await initializeGroupManagerModal();
    }

    const modal = document.getElementById('groupManagerModal');
    if (!modal) {
        alert('Не вдалося відкрити керування групами.');
        return;
    }

    renderGroupManagerList(preselectGroupName);
    hideGroupDeleteConfirm();
    modal.style.display = 'block';
}

function closeGroupManagerModal() {
    const modal = document.getElementById('groupManagerModal');
    if (!modal) {
        return;
    }
    hideGroupDeleteConfirm();
    modal.style.display = 'none';
}

function renderGroupManagerList(preselectGroupName = '') {
    const list = document.getElementById('groupManagerList');
    if (!list) {
        return;
    }

    const groups = getExistingGroups();
    list.innerHTML = '';

    if (!groups.length) {
        const empty = document.createElement('div');
        empty.className = 'group-manager-empty';
        empty.textContent = 'Груп поки що немає.';
        list.appendChild(empty);
        return;
    }

    groups.forEach((groupName) => {
        const count = buttons.filter((button) => getGroupName(button) === groupName).length;
        const isDefaultGroup = groupName === DEFAULT_GROUP_NAME;
        const groupIconDataUrl = getCustomGroupIcon(groupName);
        const row = document.createElement('div');
        row.className = 'group-manager-row';

        const input = document.createElement('input');
        input.className = 'group-manager-input';
        input.type = 'text';
        input.value = groupName;
        input.dataset.original = groupName;
        if (preselectGroupName && preselectGroupName === groupName) {
            input.focus();
            input.select();
        }

        const meta = document.createElement('div');
        meta.className = 'group-manager-meta';
        meta.textContent = `Плиток: ${count}`;

        const iconState = document.createElement('div');
        iconState.className = `group-manager-icon-state${groupIconDataUrl ? ' has-icon' : ''}`;

        const iconThumb = document.createElement('img');
        iconThumb.className = 'group-manager-icon-thumb';
        iconThumb.alt = '';
        if (groupIconDataUrl) {
            iconThumb.src = groupIconDataUrl;
        } else {
            iconThumb.classList.add('hidden');
        }

        const iconStateText = document.createElement('span');
        iconStateText.className = 'group-manager-icon-state-text';
        iconStateText.textContent = groupIconDataUrl ? 'Іконка вибрана' : 'Іконки немає';

        iconState.appendChild(iconThumb);
        iconState.appendChild(iconStateText);

        const iconButton = document.createElement('button');
        iconButton.type = 'button';
        iconButton.className = 'group-manager-action icon-action';
        iconButton.textContent = groupIconDataUrl ? 'Іконка: змінити' : 'Іконка: додати';

        const clearIconButton = document.createElement('button');
        clearIconButton.type = 'button';
        clearIconButton.className = 'group-manager-action icon-clear-action';
        clearIconButton.textContent = 'Без іконки';
        clearIconButton.disabled = !groupIconDataUrl;

        const iconInput = document.createElement('input');
        iconInput.type = 'file';
        iconInput.accept = 'image/*';
        iconInput.className = 'hidden';
        iconInput.addEventListener('change', function(e) {
            const file = e.target.files && e.target.files[0];
            if (!file) {
                return;
            }
            const reader = new FileReader();
            reader.onload = function(loadEvent) {
                const nextIconDataUrl = typeof loadEvent.target.result === 'string'
                    ? loadEvent.target.result
                    : '';
                if (!nextIconDataUrl.startsWith('data:image/')) {
                    alert('Потрібне зображення для іконки групи.');
                    return;
                }
                setCustomGroupIcon(groupName, nextIconDataUrl);
                renderButtons();
                renderGroupManagerList(groupName);
            };
            reader.onerror = function() {
                alert('Не вдалося прочитати файл іконки групи.');
            };
            reader.readAsDataURL(file);
        });

        iconButton.addEventListener('click', function() {
            iconInput.click();
        });

        clearIconButton.addEventListener('click', function() {
            clearCustomGroupIcon(groupName);
            renderButtons();
            renderGroupManagerList(groupName);
        });

        const saveButton = document.createElement('button');
        saveButton.type = 'button';
        saveButton.className = 'group-manager-action';
        saveButton.textContent = 'Зберегти';
        saveButton.addEventListener('click', function() {
            renameGroupFromManager(groupName, input.value);
        });

        const deleteButton = document.createElement('button');
        deleteButton.type = 'button';
        deleteButton.className = 'group-manager-action danger';
        deleteButton.textContent = isDefaultGroup ? 'Очистити' : 'Видалити';
        deleteButton.addEventListener('click', function() {
            requestDeleteGroup(groupName, count);
        });

        const actions = document.createElement('div');
        actions.className = 'group-manager-actions';
        actions.appendChild(iconButton);
        actions.appendChild(clearIconButton);
        actions.appendChild(saveButton);
        actions.appendChild(deleteButton);

        row.appendChild(input);
        row.appendChild(meta);
        row.appendChild(iconState);
        row.appendChild(actions);
        row.appendChild(iconInput);
        list.appendChild(row);
    });
}

function renameGroupFromManager(oldGroupName, nextGroupNameRaw) {
    const nextGroupName = normalizeGroup(nextGroupNameRaw);
    if (!nextGroupName || nextGroupName === oldGroupName) {
        renderGroupManagerList();
        return;
    }

    buttons = buttons.map((button) => {
        if (getGroupName(button) !== oldGroupName) {
            return button;
        }
        return {
            ...button,
            group: nextGroupName
        };
    });

    customGroups = customGroups.map((groupName) => (
        groupName === oldGroupName ? nextGroupName : groupName
    ));
    customGroups.push(nextGroupName);
    customGroups = normalizeCustomGroups(customGroups);
    saveCustomGroups();

    if (customGroupIcons[oldGroupName]) {
        customGroupIcons[nextGroupName] = customGroupIcons[oldGroupName];
        delete customGroupIcons[oldGroupName];
        saveCustomGroupIcons();
    }

    if (selectedGroup === oldGroupName) {
        selectedGroup = nextGroupName;
        saveViewSettings();
    }

    saveButtons();
    renderGroupManagerList(nextGroupName);
}

function requestDeleteGroup(groupName, tilesCount) {
    pendingGroupDeleteName = groupName;
    const confirmBox = document.getElementById('groupDeleteConfirmBox');
    const confirmText = document.getElementById('groupDeleteConfirmText');
    const deleteWithTilesButton = document.getElementById('groupDeleteWithTilesButton');
    const deleteKeepTilesButton = document.getElementById('groupDeleteKeepTilesButton');
    const deleteCancelButton = document.getElementById('groupDeleteCancelButton');

    if (!confirmBox || !confirmText || !deleteWithTilesButton || !deleteKeepTilesButton || !deleteCancelButton) {
        return;
    }

    if (groupName === DEFAULT_GROUP_NAME) {
        confirmText.textContent = tilesCount <= 0
            ? `Група «${DEFAULT_GROUP_NAME}» порожня. Нічого очищати.`
            : `Група «${DEFAULT_GROUP_NAME}» не видаляється. Очистити всі плитки в цій групі?`;
        deleteWithTilesButton.textContent = 'Очистити групу';
        deleteWithTilesButton.disabled = tilesCount <= 0;
        deleteKeepTilesButton.classList.add('hidden');
    } else if (tilesCount <= 0) {
        confirmText.textContent = `Група «${groupName}» порожня. Видалити її?`;
        deleteWithTilesButton.textContent = 'Видалити групу';
        deleteWithTilesButton.disabled = false;
        deleteKeepTilesButton.classList.add('hidden');
    } else {
        confirmText.textContent = `У групі «${groupName}» є плитки (${tilesCount}). Оберіть, як видаляти групу.`;
        deleteWithTilesButton.textContent = 'Видалити групу з усіма плитками';
        deleteWithTilesButton.disabled = false;
        deleteKeepTilesButton.classList.remove('hidden');
    }

    confirmBox.classList.remove('hidden');
    deleteCancelButton.focus();
}

function hideGroupDeleteConfirm() {
    const confirmBox = document.getElementById('groupDeleteConfirmBox');
    const deleteKeepTilesButton = document.getElementById('groupDeleteKeepTilesButton');
    const deleteWithTilesButton = document.getElementById('groupDeleteWithTilesButton');
    if (confirmBox) {
        confirmBox.classList.add('hidden');
    }
    if (deleteKeepTilesButton) {
        deleteKeepTilesButton.classList.remove('hidden');
    }
    if (deleteWithTilesButton) {
        deleteWithTilesButton.disabled = false;
    }
    pendingGroupDeleteName = null;
}

function deleteGroupWithTiles(groupName) {
    if (groupName === DEFAULT_GROUP_NAME) {
        clearDefaultGroupTiles();
        return;
    }

    const tilesCount = buttons.filter((button) => getGroupName(button) === groupName).length;
    if (tilesCount > 0) {
        buttons = buttons.filter((button) => getGroupName(button) !== groupName);
        saveButtons();
    }
    removeCustomGroup(groupName);

    if (selectedGroup === groupName) {
        selectedGroup = '__all';
        saveViewSettings();
    }
}

function deleteGroupKeepTiles(groupName) {
    if (groupName === DEFAULT_GROUP_NAME) {
        return;
    }

    const tilesCount = buttons.filter((button) => getGroupName(button) === groupName).length;
    if (tilesCount <= 0) {
        removeCustomGroup(groupName);
        if (selectedGroup === groupName) {
            selectedGroup = '__all';
            saveViewSettings();
        }
        return;
    }

    ensureCustomGroup(DEFAULT_GROUP_NAME);
    buttons = buttons.map((button) => {
        if (getGroupName(button) !== groupName) {
            return button;
        }
        return {
            ...button,
            group: DEFAULT_GROUP_NAME
        };
    });

    removeCustomGroup(groupName);
    if (selectedGroup === groupName) {
        selectedGroup = DEFAULT_GROUP_NAME;
        saveViewSettings();
    }
    saveButtons();
}

function clearDefaultGroupTiles() {
    const tilesCount = buttons.filter((button) => getGroupName(button) === DEFAULT_GROUP_NAME).length;
    if (tilesCount <= 0) {
        return;
    }
    buttons = buttons.filter((button) => getGroupName(button) !== DEFAULT_GROUP_NAME);
    saveButtons();
}

function renameGroup(oldGroupName) {
    openGroupManagerModal(oldGroupName);
}