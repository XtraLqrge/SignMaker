// Floating dropdown for a native <select>, shared with SignalMaker (GPL-3.0).
// The select stays the source of truth: it keeps its value and change events.
(() => {
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]
  ));
  let sequence = 0;
  // Every picker, so callers can resync after setting select values in code.
  window.nativeSelectPickers = new Set();
  // customColors ({ add(value), remove(value) }) adds a "Custom…" row that
  // opens the system color chooser, and remove buttons on options marked
  // data-custom-color.
  window.createNativeSelectPicker = (select, label, { colorForValue, textStyleForValue, minMenuWidth = 180, customColors } = {}) => {
    if (pickersBySelect.has(select)) return pickersBySelect.get(select);
    if (window.SignMakerAlignmentButtons?.matches(select)) {
      const picker = window.SignMakerAlignmentButtons.create(select, label);
      const destroy = picker.destroy;
      picker.destroy = () => { destroy(); pickersBySelect.delete(select); };
      pickersBySelect.set(select, picker);
      return picker;
    }
    const headerFooter = ['mergeAddHeader', 'mergeAddFooter'].includes(select.id);
    const id = `native-select-${++sequence}`;
    const wrapper = document.createElement('div');
    wrapper.className = 'symbolPicker dimensionInputs'+(colorForValue?' smColorPicker':'');
    if (headerFooter) wrapper.classList.add('headerFooterPicker');
    const trigger = document.createElement('button');
    trigger.id = `${select.id || id}-button`;
    trigger.type = 'button';
    trigger.className = 'nativeSelectTrigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-controls', id);
    trigger.setAttribute('aria-expanded', 'false');
    const swatchMarkup = colorForValue ? '<span class="colorPickerSwatch" aria-hidden="true"></span>' : '';
    trigger.innerHTML = (headerFooter ? '' : swatchMarkup) + '<span class="symbolPickerLabel"></span><svg class="symbolPickerCaret" viewBox="4 4 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.25 9.25l4.75 4.75 4.75-4.75"/></svg>';
    wrapper.append(trigger);
    select.classList.add('nativeSelectSource');
    select.insertAdjacentElement('afterend', wrapper);
    // The trigger shows and hides with its select.
    const syncVisibility = () => {
      wrapper.hidden = select.hidden || select.classList.contains('hidden') ||
        select.style.display === 'none';
    };
    // Pickers are created for every select, often (the block list rebuilds its
    // type menus on each refresh), so the menu is built on first open and the
    // document and window listeners exist only while it is open.
    const openListeners = [];
    const listen = (target, type, handler, options) => {
      target.addEventListener(type, handler, options);
      openListeners.push([target, type, handler, options]);
    };
    const unlisten = () => {
      openListeners.splice(0).forEach(([target, type, handler, options]) =>
        target.removeEventListener(type, handler, options));
    };
    const attributeObserver = new MutationObserver(() => { syncVisibility(); sync(); });
    attributeObserver.observe(select, { attributes: true, attributeFilter: ['hidden', 'class', 'style', 'disabled'] });
    let menu = null;
    let menuRows = [];
    let open = false;
    let active = 0;
    let pointer = null;
    let pointerClick = false;
    let colorInput = null;
    let typeahead;
    const mobileKind = colorForValue ? 'color' : textStyleForValue && /font/i.test(select.id) ? 'font' : null;
    const mobileMode = () => [...select.options].some(option => option.value === 'Highway Gothic') ? 'family' : 'allFontsGrouped';
    const mobileOptions = () => ({ mode: mobileMode() });
    const entries = () => {
      const available = window.SignMakerHighwayVar?.allows;
      const options = [...select.options].filter(option =>
        !option.hidden && (!headerFooter || option.value) && (!available || available(option.value))
      );
      return mobileKind && window.SignMakerMobileDropdowns
        ? window.SignMakerMobileDropdowns.entries(select, mobileKind, options, mobileOptions()) : options;
    };
    const customAllowed = () => customColors && !window.SignMakerMobileDropdowns?.view(select, mobileKind, mobileOptions()).simple;
    function updateLabel(element, option) {
      element.textContent = option?.textContent ?? '';
      if (textStyleForValue) Object.assign(element.style, textStyleForValue(option?.value));
    }
    // SignMaker's square swatches, including its checkerboard/slash for
    // transparent colors. Keep palette colors unchanged in either theme.
    function updateSwatch(element, value) {
      if (!colorForValue) return;
      const color = colorForValue(value);
      element.style.background = color || '';
      element.classList.toggle('specialColorSwatch', !color);
    }

    function close(restoreFocus = false) {
      typeahead?.clear();
      open = false;
      pointer = null;
      unlisten();
      wrapper.classList.remove('open');
      menu?.classList.remove('open');
      menu?.setAttribute('aria-hidden', 'true');
      if (menu) menu.inert = true;
      trigger.setAttribute('aria-expanded', 'false');
      trigger.removeAttribute('aria-activedescendant');
      if (mobileKind && window.SignMakerMobileDropdowns?.closed(select)) {
        syncedState = '';
        sync();
      }
      if (restoreFocus && trigger.isConnected && !trigger.disabled) trigger.focus({ preventScroll: true });
    }
    function position(event){
 if(!open)return;
 if(event?.target?.nodeType&&menu?.contains(event.target))return;
 if(!trigger.isConnected||!trigger.getClientRects().length){close();return;}
 const rem=parseFloat(getComputedStyle(document.documentElement).fontSize)||20;
 window.SignMakerDropdowns.positionMenu(menu,trigger,{minWidth:headerFooter?Math.max(8.5,minMenuWidth/rem):minMenuWidth/rem,maxWidth:24});
}
    function highlight(index) {
      const options = entries();
      const count = menuRows.length || options.length;
      active = count ? (index + count) % count : 0;
      const row = menuRows[active];
      if (!row) return;
      menuRows.forEach((item, itemIndex) => item.classList.toggle('active', itemIndex === active));
      trigger.setAttribute('aria-activedescendant', row.id);
      if (row.offsetTop < menu.scrollTop) menu.scrollTop = row.offsetTop;
      else if (row.offsetTop + row.offsetHeight > menu.scrollTop + menu.clientHeight) menu.scrollTop = row.offsetTop + row.offsetHeight - menu.clientHeight;
    }
    // Skip the work when nothing the trigger shows has changed.
    let syncedState = '';
    function sync() {
      const state = `${select.value}\u0000${select.disabled}\u0000${select.options.length}\u0000${select.selectedOptions[0]?.textContent ?? ''}\u0000${window.SignMakerMobileDropdowns?.revision ?? 0}`;
      if (!open && state === syncedState) return;
      syncedState = state;
      const options = entries();
      const option = options.find(item => item.value === select.value) ?? select.selectedOptions[0];
      if (headerFooter) trigger.querySelector('.symbolPickerLabel').textContent = select.id === 'mergeAddHeader' ? 'Add Header' : 'Add Footer';
      else updateLabel(trigger.querySelector('.symbolPickerLabel'), option);
      if (colorForValue && !headerFooter) updateSwatch(trigger.querySelector('.colorPickerSwatch'), select.value);
      trigger.setAttribute('aria-label', headerFooter ? trigger.querySelector('.symbolPickerLabel').textContent : `${label}: ${option?.textContent ?? ''}`);
      trigger.disabled = select.disabled;
      if (trigger.disabled) close();
      if (open) {
        syncRows(options);
        position();
      }
    }
    function syncRows(options) {
      [...menu.querySelectorAll('[data-native-index]')].forEach((row, index) => {
        updateLabel(row.querySelector('.symbolPickerLabel'), options[index]);
        const selected = options[index]?.value === select.value;
        row.classList.toggle('selected', selected);
        row.setAttribute('aria-selected', String(selected));
        row.querySelector('.symbolPickerCheck').textContent = selected ? '✓' : '';
        if (colorForValue) updateSwatch(row.querySelector('.colorPickerSwatch'), options[index]?.value);
      });
    }
    const hit = event => document.elementFromPoint(event.clientX, event.clientY) || event.target;
    function ensureMenu() {
      if (menu) return;
      menu = document.createElement('div');
      menu.id = id;
      menu.className = 'symbolPickerMenu';
      if (headerFooter) menu.classList.add('headerFooterMenu');
      menu.setAttribute('role', 'listbox');
      menu.setAttribute('aria-label', label);
      menu.setAttribute('aria-hidden', 'true');
      menu.inert = true;
      // A menu for a select inside a modal dialog must sit in that dialog to
      // show above it.
      (select.closest('dialog') || document.body).append(menu);
      menu.addEventListener('pointerdown', event => {
        if (event.button !== 0 || event.pointerType === 'touch' || !event.target.closest('[data-native-index]')) return;
        event.preventDefault();
        pointer = { id: event.pointerId };
      });
      menu.addEventListener('pointermove', event => {
        const row = event.target.closest('[data-native-index]');
        if (open && row && event.pointerType !== 'touch') highlight(Number(row.dataset.nativeIndex));
      });
      menu.addEventListener('click', event => {
        event.stopPropagation();
        if (open && runAction(event.target)) return;
        const row = event.target.closest('[data-native-index]');
        if (open && row) choose(Number(row.dataset.nativeIndex));
      });
    }
    function listenWhileOpen() {
      listen(document, 'pointermove', event => {
        if (!pointer || pointer.id !== event.pointerId) return;
        const row = hit(event)?.closest('[data-native-index]');
        if (row && menu.contains(row)) highlight(Number(row.dataset.nativeIndex));
      }, true);
      listen(document, 'pointerup', event => {
        if (!pointer || pointer.id !== event.pointerId) return;
        const { startX, startY } = pointer;
        pointer = null;
        // Opening can scroll the trigger into view under a stationary pointer.
        if (startX === event.clientX && startY === event.clientY) return;
        const target = hit(event);
        if (menu.contains(target) && (target.closest('[data-picker-remove], [data-picker-custom], [data-mobile-dropdown-advanced]'))) {
          event.preventDefault();
          runAction(target);
          return;
        }
        const row = target?.closest('[data-native-index]');
        if (row && menu.contains(row)) { event.preventDefault(); choose(Number(row.dataset.nativeIndex)); }
        else if (!trigger.contains(target)) close(true);
      }, true);
      listen(document, 'pointercancel', event => {
        if (!pointer || pointer.id !== event.pointerId) return;
        pointerClick = false;
        close(true);
      }, true);
      listen(document, 'pointerdown', event => {
        if (event.target.closest?.('#mobileAdvancedDropdownPrompt')) return;
        if (open && !wrapper.contains(event.target) && !menu.contains(event.target)) close();
      }, true);
      listen(window, 'resize', position);
      listen(window, 'scroll', position, true);
    }
    function renderItems(options) {
      const removeMarkup = (option, index) => customColors && option.dataset.customColor
        ? `<span class="symbolPickerRemove" role="button" title="Remove ${escape(option.textContent)}" data-picker-remove="${index}">×</span>`
        : '';
      menu.innerHTML = options.map((option, index) => {
        const group = option.parentElement;
        const grouped = group.tagName === 'OPTGROUP';
        const heading = grouped && group !== options[index - 1]?.parentElement
          ? `<div class="symbolPickerGroupLabel" aria-hidden="true">${escape(group.label)}</div>`
          : '';
        return heading + `<button type="button" id="${id}-${index}" class="symbolPickerItem${option.value === select.value ? ' selected' : ''}" role="option" aria-selected="${option.value === select.value}" tabindex="-1" data-native-index="${index}" ${grouped ? 'data-grouped-option' : ''} ${option.disabled ? 'disabled' : ''}>${swatchMarkup}<span class="symbolPickerLabel">${escape(option.textContent)}</span>${removeMarkup(option, index)}<span class="symbolPickerCheck" aria-hidden="true">${option.value === select.value ? '✓' : ''}</span></button>`;
      }).join('') +
        (customAllowed() ? `<button type="button" id="${id}-custom" class="symbolPickerItem symbolPickerCustom" role="option" tabindex="-1" data-picker-custom>Custom…</button>` : '');
      menu._mobileDropdownTrigger = trigger;
      if (mobileKind) window.SignMakerMobileDropdowns?.appendAdvanced(menu, select, mobileKind, show, mobileOptions());
      menuRows = menu.querySelectorAll('[role="option"]');
    }
    function show() {
      if (headerFooter && typeof formHandler !== 'undefined' &&
          formHandler.blockHighwayOnlyFeature?.('Adding a header or footer')) return;
      if (trigger.disabled) return;
      ensureMenu();
      if (!open) {
        typeahead?.clear();
        listenWhileOpen();
      }
      const options = entries();
      renderItems(options);
      window.SignMakerDropdowns.prepareMenu(menu);
      open = true;
      wrapper.classList.add('open');
      trigger.setAttribute('aria-expanded', 'true');
      menu.setAttribute('aria-hidden', 'false');
      menu.inert = false;
      sync();
      void menu.offsetHeight;
      menu.classList.add('open');
      window.SignMakerDropdowns.refresh(menu);
      position();
      highlight(Math.max(0, options.findIndex(option => option.value === select.value)));
      trigger.focus({ preventScroll: true });
    }
    // Picker actions run on pointerup (a drag-release) or click, before row choice.
    function runAction(target) {
      const advanced = target?.closest('[data-mobile-dropdown-advanced]');
      if (advanced) { advanced.click(); return true; }
      const remove = target?.closest('[data-picker-remove]');
      if (remove) {
        const option = entries()[Number(remove.dataset.pickerRemove)];
        if (option) customColors.remove(option.value);
        sync();
        show();
        return true;
      }
      if (target?.closest('[data-picker-custom]')) {
        close(true);
        const input = colorInput || document.createElement('input');
        if (!colorInput) {
          colorInput = input;
          input.type = 'color';
          input.tabIndex = -1;
          input.setAttribute('aria-label', 'Custom colour');
          Object.assign(input.style, { position: 'absolute', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' });
          wrapper.append(input);
        }
        input.value = /^#[0-9a-f]{6}$/i.test(colorForValue?.(select.value) || '') ? colorForValue(select.value) : '#000000';
        input.oninput = input.onchange = () => {
          customColors.add(input.value);
          select.value = input.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          sync();
        };
        input.click();
        return true;
      }
      return false;
    }
    // The change runs at once, so the sign redraws in the same frame as the
    // new label. The form refresh it triggers waits until after that paint
    // (see form.js), which keeps this within a frame.
    function choose(index) {
      const option = entries()[index];
      if (!option || option.disabled || option.parentElement?.disabled || trigger.disabled) return;
      if (open) close(true);
      if (select.value === option.value) return;
      if (mobileKind === 'font' && ![...select.options].some(entry => entry.value === option.value)) select.add(new Option(option.textContent, option.value));
      select.value = option.value;
      sync();
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
    }
    // Build the (hidden) menu once the pointer or focus reaches the trigger,
    // in its own task, so the first open doesn't pay for it. Rows can show
    // their own fonts or colours, which the browser prepares on first use.
    let prepared = false;
    const prepare = () => {
      if (prepared || menu) return;
      prepared = true;
      setTimeout(() => {
        if (menu || !trigger.isConnected) return;
        ensureMenu();
        const options = entries();
        renderItems(options);
        syncRows(options);
      }, 0);
    };
    trigger.addEventListener('pointerenter', prepare);
    trigger.addEventListener('focus', prepare);
    trigger.addEventListener('blur', () => typeahead?.clear());
    trigger.addEventListener('pointerdown', event => {
      if (event.button !== 0 || event.pointerType === 'touch' || trigger.disabled) return;
      event.preventDefault();
      if (open) close();
      else { show(); pointer = { id: event.pointerId, startX: event.clientX, startY: event.clientY }; }
      pointerClick = true;
    });
    trigger.addEventListener('click', event => {
      event.preventDefault();
      event.stopPropagation();
      if (pointerClick && event.detail !== 0) { pointerClick = false; return; }
      pointerClick = false;
      if (open) close(); else show();
    });
    trigger.addEventListener('keydown', event => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || trigger.disabled) return;
      if (event.key === 'Tab') { close(); return; }
      if (event.key === 'Escape') {
        typeahead?.clear();
        if (open) { event.preventDefault(); event.stopPropagation(); close(true); }
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
        typeahead?.clear();
        event.preventDefault();
        if (!open) { show(); return; }
        highlight(event.key === 'Home' ? 0 : event.key === 'End' ? menuRows.length - 1 : active + (event.key === 'ArrowDown' ? 1 : -1));
      } else if (event.key === 'Enter' || (event.key === ' ' && !typeahead?.continues(event))) {
        typeahead?.clear();
        event.preventDefault();
        if (open && active >= entries().length) runAction(menuRows[active]);
        else if (open) choose(active); else show();
      } else if (window.SignMakerDropdowns.textKey(event.key)) {
        typeahead ??= window.SignMakerDropdowns.createTypeahead();
        const index = typeahead.find(event, entries(), option =>
          option.disabled || option.parentElement?.disabled ? '' : option.textContent);
        event.preventDefault();
        event.stopPropagation();
        if (index < 0) return;
        if (open) highlight(index); else choose(index);
      }
    });
    for (const element of select.labels ?? []) element.addEventListener('click', event => { event.preventDefault(); trigger.focus(); });
    select.addEventListener('change', sync);
    syncVisibility();
    sync();
    const destroy = () => {
      close();
      attributeObserver.disconnect();
      menu?.remove();
      wrapper.remove();
      select.classList.remove('nativeSelectSource');
      window.nativeSelectPickers.delete(picker);
      pickersBySelect.delete(select);
      unregisterMobile?.();
    };
    const picker = { sync, close, destroy, select, wrapper };
    const unregisterMobile = mobileKind ? window.SignMakerMobileDropdowns?.register(select, wrapper, sync) : null;
    window.nativeSelectPickers.add(picker);
    pickersBySelect.set(select, picker);
    return picker;
  };

  // Converts every select already on the page and any added later with
  // convert(select), and destroys the pickers of selects that are removed.
  const pickersBySelect = new Map();
  window.getNativeSelectPicker = select => pickersBySelect.get(select);
  window.observeNativeSelects = (convert) => {
    const tryConvert = (select) => {
      if (!pickersBySelect.has(select) && !select.classList.contains('nativeSelectSource')) convert(select);
    };
    document.querySelectorAll('select').forEach(tryConvert);
    const observer = new MutationObserver((mutations) => {
      let removed = false;
      for (const mutation of mutations) {
        if (mutation.type === 'attributes') {
          if (mutation.target.tagName === 'SELECT') tryConvert(mutation.target);
          continue;
        }
        if (mutation.removedNodes.length) removed = true;
        for (const node of mutation.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.tagName === 'SELECT') tryConvert(node);
          else if (node.firstElementChild) node.querySelectorAll('select').forEach(tryConvert);
        }
      }
      if (removed) {
        pickersBySelect.forEach((picker, select) => { if (!select.isConnected) picker.destroy(); });
      }
    });
    const roots = [...document.querySelectorAll('.modals, #panelSelect, #sMConfigBar, dialog')];
    roots.filter(root => !roots.some(other => other !== root && other.contains(root))).forEach(root => observer.observe(root, {childList:true, subtree:true, attributes:true, attributeFilter:['hidden','class','style']}));
  };
})();
