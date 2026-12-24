(function ($) {
  'use strict';

  const select2 = $.fn.select2;
  const PAGE = 100;
  const COUNT_AFTER = 3;
  const texts = { selected: '%s selected' };
  const POP_UP = 'dialog, [role="dialog"], .modal';

  // Stored names can hold < > & as entities. A textarea reads them and builds no element.
  function decode(text) {
    const reader = document.createElement('textarea');
    reader.innerHTML = text;
    return reader.value;
  }

  function escape(text) {
    return text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
  }

  // A copied row brings the drawing of the row it was copied from, but not its data.
  function forgetCopy(select) {
    if (!select.classList.contains('select2-hidden-accessible') || $(select).data('select2')) {
      return;
    }
    if (select.nextElementSibling?.matches('.select2-container')) {
      select.nextElementSibling.remove();
    }
    select.classList.remove('select2-hidden-accessible');
    for (const element of [select, ...select.querySelectorAll('[data-select2-id]')]) {
      element.removeAttribute('data-select2-id');
    }
    select.removeAttribute('aria-hidden');
    select.removeAttribute('tabindex');
  }

  function markFilled(select) {
    const filled = Array.from(select.selectedOptions).some((option) => option.value.trim() !== '');
    $(select).data('select2')?.$container.toggleClass('mentat-filled', filled);
  }

  // With more choices than the limit, a multiple list shows their number in place of their names.
  // The names stay in the tooltip, and the open list ticks them.
  function countChoices(select, limit) {
    const { $selection } = $(select).data('select2');
    const box = $selection[0];
    const names = Array.from(box.querySelectorAll('.select2-selection__choice__display'), (name) => name.textContent);
    const isCounted = limit > 0 && names.length > limit;
    box.querySelector('.mentat-count')?.remove();
    box.classList.toggle('mentat-counted', isCounted);
    if (isCounted) {
      const count = document.createElement('li');
      count.className = 'mentat-count';
      count.textContent = texts.selected.replace('%s', names.length);
      count.title = names.join('\n');
      box.querySelector('.select2-selection__rendered').append(count);
    }
  }

  // Select2 draws every option when it opens, which is slow for thousands of them.
  // It draws server results page by page, so this serves the options as such pages.
  // The options are read again at each opening, so a list that was refilled is right.
  function pagesOf(select, options) {
    let left = [];
    return {
      processResults: (answer) => answer,
      transport({ data: params }, done) {
        const adapter = $(select).data('select2').dataAdapter;
        if ((params.page || 1) === 1) {
          left = Array.from(select.children).filter((child) => {
            if (child instanceof HTMLOptionElement && !options.matcher) {
              return select2.defaults.defaults.matcher(params, { text: child.text }) !== null;
            }
            return child.matches('option, optgroup') && adapter.matches(params, adapter.item($(child))) !== null;
          });
        }
        // The first page reaches past the chosen option, so the list opens there.
        const chosen = left.findIndex((child) => child.selected && child.value !== '');
        const page = left.splice(0, Math.max(PAGE, chosen + PAGE / 2));
        done({
          results: page.map((child) => adapter.matches(params, adapter.item($(child)))),
          pagination: { more: left.length > 0 },
        });
      },
    };
  }

  // Select2 moves the focus a moment after it opens, and loses a key typed before that.
  function focusSearch(select) {
    const drawn = $(select).data('select2');
    (drawn.dropdown.$search || drawn.selection.$search)?.[0].focus({ preventScroll: true });
  }

  // The user types in the box itself: the search field lies on the text of the box.
  // With typeFirst no list shows before the first letter.
  function typeInBox(select, typeFirst) {
    const { dropdown, $selection } = $(select).data('select2');
    const text = $selection.find('.select2-selection__rendered')[0];
    const panel = dropdown.$dropdown[0];
    const search = dropdown.$search?.[0];
    if (!search || dropdown.$searchContainer[0].classList.contains('select2-search--hide')) {
      return;
    }
    search.placeholder = $(text).text().replace('×', '').trim();
    panel.style.setProperty('--mentat-box-height', `${$selection[0].offsetHeight - 2}px`);
    panel.style.setProperty('--mentat-text-width', `${text.offsetWidth}px`);
    if (!typeFirst) {
      return;
    }
    const showList = () => panel.classList.toggle('mentat-waiting', search.value === '');
    if (!search.mentatReady) {
      search.mentatReady = true;
      // Before Select2 hears it, because it measures the list to place it.
      search.addEventListener('input', showList, true);
    }
    showList();
  }

  // A letter typed on a closed single list opens it, and lands in the search box.
  function openOnLetter(select, event) {
    if (event.key?.length === 1 && event.key !== ' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const drawn = $(select).data('select2');
      if (!select.multiple && !drawn.isOpen()) {
        drawn.open();
      }
    }
  }

  // Select2 chooses the marked row on Tab, so a user who only leaves the list changes its value.
  // Here Tab closes the list. It keeps typed text only where the user can add values.
  function closeOnTab(select, event) {
    const drawn = $(select).data('select2');
    if (event.key !== 'Tab' || !drawn?.isOpen()) {
      return;
    }
    const search = (drawn.dropdown.$search || drawn.selection.$search)?.[0];
    if (drawn.options.get('tags') && search?.value.trim()) {
      return;
    }
    event.stopImmediatePropagation();
    drawn.close();
  }

  // Select2 sends one change event per choice when it clears a multiple list, and then
  // chooses the blank option. This sends one event and leaves nothing chosen.
  function clearAll(select, event) {
    const cross = event.currentTarget.querySelector('.select2-selection__clear');
    const wanted = event.type === 'keydown'
      ? event.key === 'Delete' && event.target.value === '' && !$(select).data('select2').isOpen()
      : event.button === 0 && cross?.contains(event.target);
    if (!wanted || !cross || select.disabled) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const clearing = $.Event('select2:clearing');
    $(select).trigger(clearing);
    if (!clearing.isDefaultPrevented()) {
      $(select).val([]).trigger('input').trigger('change').trigger('select2:clear');
    }
  }

  // Select2 escapes every option but builds the placeholder of a single list as HTML.
  // It passes no container for a placeholder, which tells the two apart.
  function escapePlaceholder(options) {
    const { templateSelection, escapeMarkup } = { ...select2.defaults.defaults, ...options };
    return (item, container) => {
      const content = templateSelection(item, container);
      const isElement = content instanceof Node || content instanceof $;
      return container !== undefined || isElement ? content : escapeMarkup(String(content ?? ''));
    };
  }

  function draw(select, given) {
    const options = { ...given };
    if (options.decodeText) {
      options.escapeMarkup = (markup) => (typeof markup === 'string' ? escape(decode(markup)) : markup);
    }
    const typeFirst = options.typeFirst && !select.multiple;
    const countAfter = Number(select.dataset.countAfter ?? options.countAfter ?? select2.defaults.defaults.countAfter ?? COUNT_AFTER);
    const checkboxes = select.multiple && (options.checkboxes ?? select.dataset.checkboxes === 'true');
    if (checkboxes) {
      options.closeOnSelect ??= false;
    }
    delete options.checkboxes;
    delete options.countAfter;
    delete options.decodeText;
    delete options.typeFirst;
    if (typeFirst) {
      options.minimumInputLength ??= 1;
      options.minimumResultsForSearch = 0;
    }
    options.templateSelection = escapePlaceholder(options);
    if (!options.dropdownParent && !select.dataset.dropdownParent) {
      const popUp = select.closest(POP_UP);
      if (popUp) {
        options.dropdownParent = $(popUp);
      }
    }
    if (!options.ajax && !options.data && !options.dataAdapter && !select.dataset.ajaxUrl) {
      options.ajax = pagesOf(select, options);
    }
    forgetCopy(select);
    select2.call($(select), options);
    $(select).off('.mentat')
      .on('change.mentat', () => markFilled(select))
      .on('select2:open.mentat', () => {
        if (!select.multiple) {
          typeInBox(select, typeFirst);
        }
        focusSearch(select);
      });
    const { $selection, dropdown } = $(select).data('select2');
    dropdown.$dropdown.toggleClass('mentat-checkboxes', checkboxes);
    // The search box of a single list is in the dropdown, and that of a multiple list in the box.
    for (const part of [$selection[0], dropdown.$dropdown[0]]) {
      part.addEventListener('keydown', (event) => closeOnTab(select, event), true);
    }
    $selection.on('keydown', (event) => openOnLetter(select, event));
    if (select.multiple) {
      $(select).data('select2').on('selection:update', () => countChoices(select, countAfter));
      countChoices(select, countAfter);
      for (const type of ['mousedown', 'keydown']) {
        $selection[0].addEventListener(type, (event) => clearAll(select, event), true);
      }
    }
    markFilled(select);
  }

  function mentat(options, ...values) {
    if (typeof options === 'string') {
      if (options === 'destroy') {
        this.off('.mentat');
      }
      const fields = this.filter('input');
      fields.each((_, input) => editable.command(input, options, ...values));
      const selects = this.not(fields);
      return fields.length > 0 && selects.length === 0 ? this : select2.call(selects, options, ...values);
    }
    // The drawn box has the class "select2", so $('.select2') finds it as well.
    // An editable select becomes a text field, so the answer holds the field.
    return this.pushStack(this.toArray().map((element) => {
      const { editable: isEditable, ...rest } = options ?? {};
      if (element instanceof HTMLInputElement) {
        editable.attach(element, rest);
      } else if (element instanceof HTMLSelectElement) {
        if (isEditable && !element.multiple) {
          return editable.fromSelect(element, rest);
        }
        draw(element, isEditable ? { tags: true, ...rest } : rest);
      }
      return element;
    }));
  }

  // Sets the texts of every dropdown on the page: noResults, searching, and so on.
  mentat.texts = function ({ useTyped, orSelect, selected, ...others }) {
    Object.assign(editable.texts, useTyped && { useTyped }, orSelect && { orSelect });
    Object.assign(texts, selected && { selected });
    const language = {};
    for (const [name, text] of Object.entries(others)) {
      language[name] = typeof text === 'function' ? text : () => text;
    }
    if (typeof others.loadingMore === 'string') {
      // The one text that Select2 does not escape.
      language.loadingMore = () => escape(others.loadingMore);
    }
    select2.defaults.set('language', language);
  };

  mentat.version = '__MENTAT_VERSION__';
  $.fn.mentat = $.fn.select2 = Object.assign(mentat, select2);
}(jQuery));
