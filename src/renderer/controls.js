'use strict';

(function initControlsPage() {
  if (typeof window === 'undefined' || !window.alphaBoard) return;
  if (new URLSearchParams(window.location.search).get('view') === 'flight') return;

  const HOLD_MAX_MS = 10000;
  const HOLD_SCROLL_PX = 12;
  let catalog = { source: 'snapshot', connected: false, canTrigger: false, groups: [], actions: [], shipLayout: null };
  let selectedGroup = 'player';
  let filter = '';
  let lastConnection = '';
  let lastLayoutKey = '';
  let lastTelemetry = null;
  let armedName = '';
  let armedTimer = null;
  let holdState = null;
  let customizeOpen = false;
  let shipLayout = null;
  let pickerName = '';
  let dragName = '';

  function $(id) { return document.getElementById(id); }

  function setStatus(text, kind) {
    const el = $('controls-status');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('error', kind === 'error');
    el.classList.toggle('ok', kind === 'ok');
  }

  function layoutApi() {
    return window.ShipControlsLayout || null;
  }

  function laidOutGroups() {
    const api = layoutApi();
    const groups = catalog.groups || [];
    if (!api) return groups;
    return api.applyShipLayout(groups, shipLayout);
  }

  function visibleActionCount() {
    return laidOutGroups().reduce((sum, group) => sum + (group.count || 0), 0);
  }

  function sourceText() {
    if (catalog.source === 'live') {
      return `Live list from the game: ${visibleActionCount()} controls shown from ${catalog.actions.length} listed actions.`;
    }
    if (catalog.source === 'demo') {
      return `Demo simulator list: ${visibleActionCount()} controls shown from ${catalog.actions.length} listed actions. Presses stay in the local demo.`;
    }
    if (catalog.liveError) {
      return `Showing the Alpha 5.0 snapshot so the layout can be reviewed. Live list failed: ${catalog.liveError}`;
    }
    return `Disconnected preview of the Alpha 5.0 snapshot: ${visibleActionCount()} controls shown from ${catalog.actions.length} listed actions. Connect to send a control.`;
  }

  function haystack(action, group, section) {
    return [action.label, action.name, action.category, group.title, section.title]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
  }

  function visibleGroups() {
    const needle = filter.trim().toLowerCase();
    return laidOutGroups().map((group) => {
      const sections = (group.sections || []).map((section) => {
        const actions = (section.actions || []).filter((action) => {
          if (!needle) return true;
          return haystack(action, group, section).includes(needle);
        });
        return { ...section, actions };
      }).filter((section) => section.actions.length);
      return {
        ...group,
        sections,
        count: sections.reduce((sum, section) => sum + section.actions.length, 0),
      };
    }).filter((group) => group.count);
  }

  function familyHeading(family) {
    if (family === 'ship') return 'Ship controls';
    if (family === 'other') return 'Other';
    return 'Player, voice, and emotes';
  }

  function renderNav(groups) {
    const nav = $('controls-groups');
    if (!nav) return;
    nav.innerHTML = '';
    let lastFamily = '';
    groups.forEach((group) => {
      const family = group.family || 'crew';
      if (family !== lastFamily) {
        const heading = document.createElement('div');
        heading.className = 'controls-nav-heading';
        heading.textContent = familyHeading(family);
        nav.appendChild(heading);
        lastFamily = family;
      }
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `controls-group${group.id === selectedGroup ? ' active' : ''}`;
      button.dataset.group = group.id;
      const title = document.createElement('span');
      title.textContent = group.title;
      const count = document.createElement('em');
      count.textContent = String(group.count);
      button.append(title, count);
      button.addEventListener('click', () => {
        selectedGroup = group.id;
        filter = '';
        if ($('controls-filter')) $('controls-filter').value = '';
        render();
      });
      nav.appendChild(button);
    });
  }

  function clearArm() {
    armedName = '';
    if (armedTimer) {
      clearTimeout(armedTimer);
      armedTimer = null;
    }
  }

  async function sendAction(action, holdMs) {
    if (!catalog.canTrigger) {
      setStatus('Connect to Game Telemetry, or turn on Demo simulator under Settings, before sending a control.', 'error');
      return;
    }
    setStatus(`Sending ${action.label}…`);
    const result = await window.alphaBoard.triggerGameAction({
      actionName: action.name,
      holdMs: holdMs || 0,
    });
    if (result && result.ok) {
      const held = result.holdMs ? ` for ${result.holdMs} ms` : '';
      setStatus(`${action.label} sent${held}.`, 'ok');
    } else {
      setStatus((result && result.message) || `${action.label} was not sent.`, 'error');
    }
  }

  function bindTap(button, action) {
    button.addEventListener('click', async () => {
      if (action.danger) {
        if (armedName !== action.name) {
          clearArm();
          armedName = action.name;
          button.classList.add('armed');
          button.querySelector('strong').textContent = `Confirm ${action.label}`;
          setStatus(`Press ${action.label} again to send it.`);
          armedTimer = setTimeout(() => {
            clearArm();
            render();
          }, 4000);
          return;
        }
        clearArm();
      }
      await sendAction(action, 0);
      if (action.danger) render();
    });
  }

  function currentHoldButton(name) {
    return document.querySelector(`.controls-btn[data-action="${name}"]`);
  }

  function clearHoldUi() {
    if (!holdState) return;
    if (holdState.timer) clearTimeout(holdState.timer);
    const button = currentHoldButton(holdState.name);
    if (button) button.classList.remove('holding');
  }

  function cancelHold(message) {
    if (!holdState) return;
    clearHoldUi();
    holdState = null;
    if (message) setStatus(message);
  }

  function finishHold(action) {
    if (!holdState || holdState.name !== action.name) return;
    const started = holdState.started;
    clearHoldUi();
    holdState = null;
    const held = Math.max(1, Math.min(HOLD_MAX_MS, Date.now() - started));
    sendAction(action, held);
  }

  function holdMovedTooFar(event) {
    if (!holdState) return false;
    if (holdState.pointerId != null && event.pointerId != null && event.pointerId !== holdState.pointerId) {
      return false;
    }
    const dx = (event.clientX || 0) - holdState.startX;
    const dy = (event.clientY || 0) - holdState.startY;
    return Math.hypot(dx, dy) >= HOLD_SCROLL_PX;
  }

  function bindHold(button, action) {
    const start = (event) => {
      if (button.disabled) return;
      if (event.button != null && event.pointerType === 'mouse' && event.button !== 0) return;
      if (holdState) return;
      button.classList.add('holding');
      setStatus(`Holding ${action.label}. Release to send, up to 10 seconds.`);
      holdState = {
        name: action.name,
        action,
        pointerId: event.pointerId,
        pointerType: event.pointerType || 'mouse',
        startX: event.clientX || 0,
        startY: event.clientY || 0,
        started: Date.now(),
        timer: setTimeout(() => finishHold(action), HOLD_MAX_MS),
      };
    };
    button.addEventListener('pointerdown', start);
    button.addEventListener('pointerup', (event) => {
      if (!holdState || holdState.name !== action.name) return;
      if (holdState.pointerId != null && event.pointerId != null && event.pointerId !== holdState.pointerId) return;
      finishHold(action);
    });
    button.addEventListener('pointercancel', () => {
      cancelHold(`${action.label} was not sent because the touch was cancelled.`);
    });
  }

  function readingFor(action) {
    if (!action || !action.toggle || !window.ControlStates) return null;
    return window.ControlStates.toggleState(action.name, lastTelemetry);
  }

  function applyLed(led, reading) {
    if (!led || !reading) return;
    led.className = `controls-led ${reading.status}`;
    led.title = reading.text;
    led.setAttribute('aria-label', reading.text);
  }

  function metaFor(action, reading) {
    if (armedName === action.name) return 'Press twice to confirm';
    if (action.holdable) return 'Hold, then release';
    if (action.danger) return 'Press twice to confirm';
    if (reading) return `${reading.text} · Press to toggle`;
    return 'Press';
  }

  function renderButton(action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'controls-btn';
    button.dataset.action = action.name;
    if (action.holdable) button.classList.add('holdable');
    if (action.danger) button.classList.add('danger');
    if (armedName === action.name) button.classList.add('armed');
    if (holdState && holdState.name === action.name) button.classList.add('holding');
    button.disabled = !catalog.canTrigger;
    const reading = readingFor(action);
    if (reading) {
      button.classList.add('toggle');
      button.dataset.toggle = '1';
      const led = document.createElement('i');
      led.setAttribute('aria-hidden', 'true');
      applyLed(led, reading);
      button.appendChild(led);
    }
    const title = document.createElement('strong');
    title.textContent = armedName === action.name ? `Confirm ${action.label}` : action.label;
    const meta = document.createElement('span');
    meta.className = 'controls-meta';
    meta.textContent = metaFor(action, reading);
    button.append(title, meta);
    if (action.holdable) bindHold(button, action);
    else bindTap(button, action);
    return button;
  }

  function updateToggleLeds() {
    document.querySelectorAll('.controls-btn[data-toggle="1"]').forEach((button) => {
      const reading = window.ControlStates
        ? window.ControlStates.toggleState(button.dataset.action, lastTelemetry)
        : null;
      if (!reading) return;
      applyLed(button.querySelector('.controls-led'), reading);
      const meta = button.querySelector('.controls-meta');
      if (meta && armedName !== button.dataset.action) meta.textContent = `${reading.text} · Press to toggle`;
    });
  }

  function renderBoard(groups) {
    const board = $('controls-board');
    if (!board) return;
    board.innerHTML = '';
    const searching = Boolean(filter.trim());
    const shown = searching ? groups : groups.filter((group) => group.id === selectedGroup);
    if (!shown.length) {
      const empty = document.createElement('p');
      empty.className = 'muted controls-empty';
      empty.textContent = searching ? 'No controls match that search.' : 'No controls in this group.';
      board.appendChild(empty);
      return;
    }
    shown.forEach((group) => {
      const card = document.createElement('article');
      card.className = 'card controls-card';
      if (group.family === 'ship') {
        const family = document.createElement('p');
        family.className = 'controls-family';
        family.textContent = 'Ship controls';
        card.appendChild(family);
        const legend = document.createElement('p');
        legend.className = 'controls-legend';
        legend.innerHTML = '<span><i class="controls-led on"></i>On</span><span><i class="controls-led off"></i>Off</span><span><i class="controls-led unknown"></i>State unknown</span>';
        card.appendChild(legend);
      }
      const heading = document.createElement('h2');
      heading.textContent = group.title;
      const blurb = document.createElement('p');
      blurb.className = 'muted controls-blurb';
      blurb.textContent = group.blurb || '';
      card.append(heading, blurb);
      group.sections.forEach((section) => {
        const wrap = document.createElement('div');
        wrap.className = 'controls-section';
        const title = document.createElement('h3');
        title.textContent = section.title;
        const grid = document.createElement('div');
        grid.className = 'controls-grid';
        section.actions.forEach((action) => grid.appendChild(renderButton(action)));
        wrap.append(title, grid);
        card.appendChild(wrap);
      });
      board.appendChild(card);
    });
  }

  function render() {
    const groups = visibleGroups();
    if (!groups.some((group) => group.id === selectedGroup) && groups[0]) {
      selectedGroup = groups[0].id;
    }
    if ($('controls-source')) $('controls-source').textContent = sourceText();
    if ($('controls-count')) {
      const shown = groups.reduce((sum, group) => sum + group.count, 0);
      const visible = laidOutGroups().reduce((sum, group) => sum + (group.count || 0), 0);
      $('controls-count').textContent = `${shown} of ${visible}`;
    }
    renderCustomize();
    renderNav(groups);
    renderBoard(groups);
  }

  function currentLayout() {
    const api = layoutApi();
    if (!api) return shipLayout;
    return api.normalizeShipLayout(shipLayout, catalog.groups || []);
  }

  async function saveShipLayout(next) {
    const api = layoutApi();
    let toSave = next;
    if (api && next) {
      const normalized = api.normalizeShipLayout(next, catalog.groups || []);
      toSave = api.isDefaultShipLayout(normalized, catalog.groups || []) ? null : normalized;
    }
    shipLayout = toSave;
    if (window.alphaBoard.saveShipControlsLayout) {
      const result = await window.alphaBoard.saveShipControlsLayout(toSave);
      if (result && Object.prototype.hasOwnProperty.call(result, 'shipLayout')) {
        shipLayout = result.shipLayout;
      }
    }
    render();
  }

  function sectionChoices() {
    const api = layoutApi();
    const layout = currentLayout();
    const choices = [];
    (layout.groups || []).forEach((group) => {
      const meta = (catalog.groups || []).find((item) => item.id === group.id);
      (group.sections || []).forEach((section) => {
        const sectionMeta = meta && (meta.sections || []).find((item) => item.id === section.id);
        choices.push({
          groupId: group.id,
          sectionId: section.id,
          label: `${meta ? meta.title : group.id} · ${sectionMeta ? sectionMeta.title : section.id}`,
        });
      });
    });
    return choices;
  }

  function dropOnTarget(name, target) {
    const api = layoutApi();
    if (!api || !name || !target) return;
    const layout = currentLayout();
    if (target.name && target.name !== name) {
      const place = api.findPlacement(layout, target.name);
      if (!place) return;
      saveShipLayout(api.moveName(layout, name, {
        groupId: place.groupId,
        sectionId: place.sectionId,
        index: place.index,
      }));
      return;
    }
    if (target.groupId && target.sectionId) {
      saveShipLayout(api.moveName(layout, name, {
        groupId: target.groupId,
        sectionId: target.sectionId,
      }));
    }
  }

  function bindCustomizeDrag(row, item) {
    const handle = row.querySelector('.controls-customize-handle');
    if (!handle) return;
    handle.addEventListener('pointerdown', (event) => {
      if (event.button != null && event.pointerType === 'mouse' && event.button !== 0) return;
      event.preventDefault();
      dragName = item.name;
      row.classList.add('dragging');
      handle.setPointerCapture(event.pointerId);
    });
    handle.addEventListener('pointermove', (event) => {
      if (!dragName) return;
      document.querySelectorAll('.controls-customize-row.drop-target, .controls-customize-section.drop-target').forEach((el) => {
        el.classList.remove('drop-target');
      });
      const over = document.elementFromPoint(event.clientX, event.clientY);
      const dropRow = over && over.closest('.controls-customize-row');
      const dropSection = over && over.closest('.controls-customize-section');
      if (dropRow) dropRow.classList.add('drop-target');
      else if (dropSection) dropSection.classList.add('drop-target');
    });
    const finish = (event) => {
      if (!dragName) return;
      const name = dragName;
      dragName = '';
      row.classList.remove('dragging');
      document.querySelectorAll('.controls-customize-row.drop-target, .controls-customize-section.drop-target').forEach((el) => {
        el.classList.remove('drop-target');
      });
      const over = document.elementFromPoint(event.clientX, event.clientY);
      const dropRow = over && over.closest('.controls-customize-row');
      const dropSection = over && over.closest('.controls-customize-section');
      if (dropRow && dropRow.dataset.name) {
        dropOnTarget(name, { name: dropRow.dataset.name });
      } else if (dropSection) {
        dropOnTarget(name, { groupId: dropSection.dataset.group, sectionId: dropSection.dataset.section });
      }
    };
    handle.addEventListener('pointerup', finish);
    handle.addEventListener('pointercancel', () => {
      dragName = '';
      row.classList.remove('dragging');
    });
  }

  function renderCustomize() {
    const button = $('controls-customize-btn');
    const panel = $('controls-customize');
    if (button) button.textContent = customizeOpen ? 'Done customizing' : 'Customize ship controls';
    if (!panel) return;
    panel.classList.toggle('hidden', !customizeOpen);
    if (!customizeOpen) {
      panel.innerHTML = '';
      return;
    }
    const api = layoutApi();
    if (!api) {
      panel.textContent = 'Ship control layout is not available.';
      return;
    }
    const layout = currentLayout();
    const items = api.listShipControls(catalog.groups || [], layout);
    if (!pickerName && items[0]) pickerName = items[0].name;
    const selected = items.find((item) => item.name === pickerName) || items[0];
    panel.innerHTML = '';

    const heading = document.createElement('h2');
    heading.textContent = 'Customize ship controls';
    const help = document.createElement('p');
    help.className = 'muted controls-customize-help';
    help.textContent = 'Show or hide a control, drag it to a new place, or pick it from the list and move it. The layout is saved on this computer and used on the tablet companion. Reset restores the default order, with docking grouped with ATC and landing.';
    panel.append(heading, help);

    const picker = document.createElement('div');
    picker.className = 'controls-customize-picker';
    const controlLabel = document.createElement('label');
    controlLabel.textContent = 'Pick a ship control';
    const controlSelect = document.createElement('select');
    controlSelect.id = 'controls-customize-pick';
    items.forEach((item) => {
      const option = document.createElement('option');
      option.value = item.name;
      option.textContent = `${item.label}${item.hidden ? ' (hidden)' : ''}`;
      if (selected && item.name === selected.name) option.selected = true;
      controlSelect.appendChild(option);
    });
    controlSelect.addEventListener('change', () => {
      pickerName = controlSelect.value;
      renderCustomize();
    });
    controlLabel.appendChild(controlSelect);

    const placeLabel = document.createElement('label');
    placeLabel.textContent = 'Place in';
    const placeSelect = document.createElement('select');
    placeSelect.id = 'controls-customize-place';
    sectionChoices().forEach((choice) => {
      const option = document.createElement('option');
      option.value = `${choice.groupId}::${choice.sectionId}`;
      option.textContent = choice.label;
      if (selected && choice.groupId === selected.groupId && choice.sectionId === selected.sectionId) option.selected = true;
      placeSelect.appendChild(option);
    });
    placeLabel.appendChild(placeSelect);

    const showButton = document.createElement('button');
    showButton.type = 'button';
    showButton.id = 'controls-customize-show';
    showButton.textContent = selected && selected.hidden ? 'Show' : 'Hide';
    showButton.addEventListener('click', () => {
      if (!selected) return;
      saveShipLayout(api.setHidden(layout, selected.name, !selected.hidden));
    });
    const upButton = document.createElement('button');
    upButton.type = 'button';
    upButton.textContent = 'Move up';
    upButton.addEventListener('click', () => {
      if (!selected) return;
      saveShipLayout(api.moveBy(layout, selected.name, -1));
    });
    const downButton = document.createElement('button');
    downButton.type = 'button';
    downButton.textContent = 'Move down';
    downButton.addEventListener('click', () => {
      if (!selected) return;
      saveShipLayout(api.moveBy(layout, selected.name, 1));
    });
    const placeButton = document.createElement('button');
    placeButton.type = 'button';
    placeButton.className = 'primary';
    placeButton.textContent = 'Place here';
    placeButton.addEventListener('click', () => {
      if (!selected) return;
      const [groupId, sectionId] = String(placeSelect.value || '').split('::');
      saveShipLayout(api.moveName(layout, selected.name, { groupId, sectionId }));
    });
    picker.append(controlLabel, placeLabel, showButton, upButton, downButton, placeButton);
    panel.appendChild(picker);

    const actions = document.createElement('div');
    actions.className = 'controls-customize-actions';
    const reset = document.createElement('button');
    reset.type = 'button';
    reset.id = 'controls-customize-reset';
    reset.textContent = 'Reset to default order';
    reset.addEventListener('click', () => saveShipLayout(null));
    const done = document.createElement('button');
    done.type = 'button';
    done.className = 'primary';
    done.textContent = 'Done';
    done.addEventListener('click', () => {
      customizeOpen = false;
      render();
    });
    actions.append(reset, done);
    panel.appendChild(actions);

    const list = document.createElement('div');
    list.className = 'controls-customize-list';
    (layout.groups || []).forEach((group) => {
      const meta = (catalog.groups || []).find((item) => item.id === group.id);
      const wrap = document.createElement('div');
      wrap.className = 'controls-customize-group';
      const title = document.createElement('h3');
      title.textContent = meta ? meta.title : group.id;
      wrap.appendChild(title);
      (group.sections || []).forEach((section) => {
        const sectionMeta = meta && (meta.sections || []).find((item) => item.id === section.id);
        const sectionWrap = document.createElement('div');
        sectionWrap.className = 'controls-customize-section';
        sectionWrap.dataset.group = group.id;
        sectionWrap.dataset.section = section.id;
        const sectionTitle = document.createElement('h4');
        sectionTitle.textContent = sectionMeta ? sectionMeta.title : section.id;
        sectionWrap.appendChild(sectionTitle);
        (section.names || []).forEach((name) => {
          const item = items.find((entry) => entry.name === name);
          if (!item) return;
          const row = document.createElement('div');
          row.className = `controls-customize-row${item.hidden ? ' hidden-control' : ''}`;
          row.dataset.name = item.name;
          const handle = document.createElement('div');
          handle.className = 'controls-customize-handle';
          handle.title = 'Drag to reorder';
          handle.setAttribute('aria-label', `Drag ${item.label}`);
          handle.textContent = '⋮⋮';
          const check = document.createElement('input');
          check.type = 'checkbox';
          check.checked = !item.hidden;
          check.setAttribute('aria-label', `Show ${item.label}`);
          check.addEventListener('change', () => {
            saveShipLayout(api.setHidden(currentLayout(), item.name, !check.checked));
          });
          const text = document.createElement('div');
          const strong = document.createElement('strong');
          strong.textContent = item.label;
          const metaLine = document.createElement('span');
          metaLine.textContent = item.hidden ? 'Hidden' : 'Shown';
          text.append(strong, metaLine);
          const move = document.createElement('div');
          move.className = 'controls-customize-move';
          const rowUp = document.createElement('button');
          rowUp.type = 'button';
          rowUp.textContent = 'Up';
          rowUp.addEventListener('click', () => saveShipLayout(api.moveBy(currentLayout(), item.name, -1)));
          const rowDown = document.createElement('button');
          rowDown.type = 'button';
          rowDown.textContent = 'Down';
          rowDown.addEventListener('click', () => saveShipLayout(api.moveBy(currentLayout(), item.name, 1)));
          move.append(rowUp, rowDown);
          row.append(handle, check, text, move);
          bindCustomizeDrag(row, item);
          sectionWrap.appendChild(row);
        });
        wrap.appendChild(sectionWrap);
      });
      list.appendChild(wrap);
    });
    panel.appendChild(list);
  }

  async function refresh() {
    catalog = await window.alphaBoard.listTriggerableActions();
    if (!catalog.groups || !catalog.groups.length) {
      catalog.groups = [];
      catalog.actions = catalog.actions || [];
    }
    shipLayout = catalog.shipLayout || null;
    lastLayoutKey = JSON.stringify(shipLayout);
    render();
  }

  function bind() {
    const filterInput = $('controls-filter');
    if (filterInput) {
      filterInput.addEventListener('input', (event) => {
        filter = event.target.value || '';
        render();
      });
    }
    document.querySelectorAll('.tab[data-tab="controls"]').forEach((tab) => {
      tab.addEventListener('click', () => refresh());
    });
    if ($('controls-customize-btn')) {
      $('controls-customize-btn').addEventListener('click', () => {
        customizeOpen = !customizeOpen;
        render();
      });
    }
    window.addEventListener('pointermove', (event) => {
      if (holdState && holdMovedTooFar(event)) {
        cancelHold(`${holdState.action.label} was not sent because the gesture scrolled.`);
      }
    });
    window.addEventListener('pointerup', (event) => {
      if (!holdState) return;
      if (holdState.pointerId != null && event.pointerId != null && event.pointerId !== holdState.pointerId) return;
      finishHold(holdState.action);
    });
    window.addEventListener('pointercancel', () => {
      if (holdState) cancelHold(`${holdState.action.label} was not sent because the touch was cancelled.`);
    });
  }

  bind();
  refresh();
  window.alphaBoard.onUpdate((state) => {
    lastTelemetry = state && state.snapshot ? state.snapshot.controlTelemetry || null : null;
    const next = state && state.connection ? state.connection.state : '';
    const demo = Boolean(state && state.settings && state.settings.demoMode);
    const layoutKey = JSON.stringify(
      (state && state.settings && state.settings.shipControlsLayout) || shipLayout || null
    );
    const key = `${next}|${demo}`;
    if (key !== lastConnection || layoutKey !== lastLayoutKey) {
      lastConnection = key;
      lastLayoutKey = layoutKey;
      refresh();
      return;
    }
    updateToggleLeds();
  });
})();
