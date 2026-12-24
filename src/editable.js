/* The editable box: a text field with a list of presets. The field stays an ordinary field. */
const editable = (function () {
  'use strict';

  const ROWS = 1000;
  const ARROW = 34;
  const texts = { useTyped: 'Use %s', orSelect: 'Or select' };
  const boxes = new WeakMap();
  let panel = null;
  let field = null;
  let rows = [];
  let marked = -1;
  let count = 0;
  let picking = false;

  const isNumber = (text) => /^[\s<>=≤≥.,+-]*\d/.test(text);
  const isOff = (input) => input.disabled || input.readOnly;
  const onArrow = (input, event) => event.clientX > input.getBoundingClientRect().right - ARROW;

  // Read at each opening, so a list that was refilled is right.
  function presetsOf(input) {
    const { options, listId } = boxes.get(input);
    const source = options.presets ?? document.getElementById(listId)?.options ?? [];
    const presets = Array.from(typeof source === 'function' ? source() : source, (preset) => (
      preset instanceof HTMLOptionElement
        ? { value: preset.value.trim(), text: (preset.text || preset.label || preset.value).trim() }
        : { value: String(preset), text: String(preset) }
    ));
    return presets.filter(({ value }) => value !== '');
  }

  // The preset that the typed text names. The first rule that fits decides:
  //   1. the same text
  //   2. the same text in other capitals
  //   3. a preset that starts with the text, unless the text is a number: 40 is not "< 40"
  // Rules 2 and 3 need exactly one preset. "Anti-C" is not "Anti-c", and "hpv 1" can be two presets.
  // A preset that only contains the text never counts: "detected" is not "Not Detected".
  function named(text, presets) {
    const only = (fits) => {
      const found = presets.filter(fits);
      return new Set(found.map(({ value }) => value)).size === 1 ? found[0] : undefined;
    };
    const wanted = text.toLowerCase();
    const isSame = ({ value }) => value.toLowerCase() === wanted;
    const exact = presets.find(({ value }) => value === text);
    if (exact || presets.some(isSame) || isNumber(text)) {
      return exact ?? only(isSame);
    }
    return only((preset) => preset.text.toLowerCase().startsWith(wanted));
  }

  // Which rows to show, and which one the Enter key takes.
  function choose(typed, presets, showAll) {
    const text = typed.trim();
    if (showAll || text === '') {
      return { found: presets, own: false, mark: presets.find(({ value }) => value === text) };
    }
    const wanted = text.toLowerCase();
    const found = presets.filter((preset) => `${preset.text}\n${preset.value}`.toLowerCase().includes(wanted));
    const mark = named(text, presets);
    return { found, own: mark?.value.toLowerCase() !== wanted, mark };
  }

  function mark(index) {
    rows[marked]?.element.removeAttribute('aria-selected');
    marked = index;
    const row = rows[index]?.element;
    if (row) {
      row.setAttribute('aria-selected', 'true');
      row.scrollIntoView?.({ block: 'nearest' });
      field.setAttribute('aria-activedescendant', row.id);
    } else {
      field.removeAttribute('aria-activedescendant');
    }
  }

  function place() {
    const box = field.getBoundingClientRect();
    const height = panel.offsetHeight;
    const above = window.innerHeight - box.bottom < height + 4 && box.top > window.innerHeight - box.bottom;
    panel.style.minWidth = `${box.width}px`;
    const left = Math.min(box.left, document.documentElement.clientWidth - panel.offsetWidth);
    panel.style.left = `${Math.max(0, left)}px`;
    panel.style.top = `${Math.max(0, above ? box.top - height - 3 : box.bottom + 3)}px`;
  }

  function close() {
    if (!field) {
      return;
    }
    field.setAttribute('aria-expanded', 'false');
    field.removeAttribute('aria-activedescendant');
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    panel.remove();
    panel = null;
    field = null;
    rows = [];
    marked = -1;
  }

  function take(index) {
    const input = field;
    const box = boxes.get(input);
    const value = rows[index].value ?? input.value;
    close();
    if (value !== input.value) {
      input.value = value;
      picking = true;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      picking = false;
    } else if (!box.typed) {
      return;
    }
    // Typed text counts as entered here too, as with the Enter key in a plain field.
    box.typed = false;
    box.picked = value;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function draw(className, text) {
    const element = document.createElement('div');
    element.className = className;
    element.textContent = text;
    panel.append(element);
    return element;
  }

  function addRow(value, text) {
    const element = draw('mentat-row', text);
    element.id = `mentat-row-${++count}`;
    element.setAttribute('role', 'option');
    rows.push({ value, element });
    return element;
  }

  function open(input, showAll) {
    close();
    if (isOff(input)) {
      return;
    }
    const { found, own, mark: first } = choose(input.value, presetsOf(input), showAll);
    if (found.length === 0 && !own) {
      return;
    }
    field = input;
    panel = document.createElement('div');
    panel.className = 'mentat-list';
    panel.id = 'mentat-list';
    panel.setAttribute('role', 'listbox');
    // The field keeps the focus while the user clicks or scrolls the list.
    panel.addEventListener('mousedown', (event) => event.preventDefault());
    panel.addEventListener('click', (event) => {
      const index = rows.findIndex(({ element }) => element.contains(event.target));
      if (index >= 0) {
        take(index);
      }
    });
    if (own) {
      const [before, after = ''] = texts.useTyped.split('%s');
      const typed = document.createElement('b');
      typed.textContent = input.value.trim();
      addRow(null, '').append(before, typed, after);
      if (found.length > 0) {
        draw('mentat-note', texts.orSelect).setAttribute('role', 'presentation');
      }
    }
    let chosen = own ? 0 : -1;
    for (const preset of found.slice(0, Math.max(ROWS, found.indexOf(first) + 1))) {
      if (preset === first) {
        chosen = rows.length;
      }
      addRow(preset.value, preset.text);
    }
    (input.closest('dialog, [role="dialog"], .modal') ?? document.body).append(panel);
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', panel.id);
    place();
    mark(chosen);
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
  }

  function onKey(event) {
    const input = event.currentTarget;
    const isOpen = field === input;
    if (event.isComposing) {
      return;
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        open(input, true);
      } else {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        mark(marked < 0 && step < 0 ? rows.length - 1 : (marked + step + rows.length) % rows.length);
      }
    } else if (isOpen && (event.key === 'Enter' || event.key === 'Escape')) {
      // The key belongs to the list, so it sends no form and closes no pop-up.
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Enter' && marked >= 0) {
        take(marked);
      } else {
        close();
      }
    }
  }

  const listeners = {
    input: (event) => {
      if (!picking) {
        Object.assign(boxes.get(event.currentTarget), { picked: null, typed: true });
        open(event.currentTarget, false);
      }
    },
    keydown: onKey,
    blur: close,
    // After a pick the browser sends the change event a second time, for the text typed before it.
    change: (event) => {
      const box = boxes.get(event.currentTarget);
      if (event.isTrusted && box.picked === event.currentTarget.value) {
        event.stopImmediatePropagation();
      }
      if (event.isTrusted) {
        Object.assign(box, { picked: null, typed: false });
      }
    },
    mousemove: (event) => {
      const input = event.currentTarget;
      input.classList.toggle('mentat-on-arrow', !isOff(input) && onArrow(input, event));
    },
    mousedown: (event) => {
      const input = event.currentTarget;
      if (event.button !== 0 || isOff(input) || !onArrow(input, event)) {
        return;
      }
      event.preventDefault();
      const wasOpen = field === input;
      input.focus();
      if (wasOpen) {
        close();
      } else {
        open(input, true);
      }
    },
  };

  function destroy(input) {
    const box = boxes.get(input);
    if (!box) {
      return;
    }
    if (field === input) {
      close();
    }
    for (const [type, listener] of Object.entries(listeners)) {
      input.removeEventListener(type, listener, type === 'change');
    }
    input.classList.remove('mentat-editable', 'mentat-on-arrow');
    for (const name of ['role', 'aria-expanded', 'aria-autocomplete', 'aria-controls', 'data-mentat-list']) {
      input.removeAttribute(name);
    }
    if (box.listId) {
      input.setAttribute('list', box.listId);
    }
    boxes.delete(input);
  }

  function attach(input, options = {}) {
    // A copied row brings the name of the list, because the attribute "list" is gone.
    const listId = input.getAttribute('list') || input.dataset.mentatList;
    if (!listId && !options.presets) {
      return;
    }
    destroy(input);
    boxes.set(input, { options, listId });
    input.classList.add('mentat-editable');
    // Without this the browser shows its own list as well.
    input.removeAttribute('list');
    if (listId) {
      input.dataset.mentatList = listId;
    }
    input.autocomplete = 'off';
    if (options.placeholder) {
      input.placeholder = options.placeholder;
    }
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-expanded', 'false');
    for (const [type, listener] of Object.entries(listeners)) {
      input.addEventListener(type, listener, type === 'change');
    }
  }

  function command(input, name) {
    if (!boxes.has(input)) {
      return;
    }
    if (name === 'open') {
      open(input, true);
    } else if (name === 'close' && field === input) {
      close();
    } else if (name === 'destroy') {
      destroy(input);
    }
  }

  return { attach, command, texts };
}());
