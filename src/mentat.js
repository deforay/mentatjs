(function ($) {
  'use strict';

  const select2 = $.fn.select2;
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

  // Select2 moves the focus a moment after it opens, and loses a key typed before that.
  function focusSearch(select) {
    const drawn = $(select).data('select2');
    (drawn.dropdown.$search || drawn.selection.$search)?.[0].focus({ preventScroll: true });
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
    delete options.decodeText;
    options.templateSelection = escapePlaceholder(options);
    if (!options.dropdownParent && !select.dataset.dropdownParent) {
      const popUp = select.closest(POP_UP);
      if (popUp) {
        options.dropdownParent = $(popUp);
      }
    }
    forgetCopy(select);
    select2.call($(select), options);
    $(select).off('.mentat')
      .on('change.mentat', () => markFilled(select))
      .on('select2:open.mentat', () => focusSearch(select));
    markFilled(select);
  }

  function mentat(options, ...values) {
    if (typeof options === 'string') {
      if (options === 'destroy') {
        this.off('.mentat');
      }
      return select2.call(this, options, ...values);
    }
    // The drawn box has the class "select2", so $('.select2') finds it as well.
    return this.each(function () {
      if (this instanceof HTMLSelectElement) {
        draw(this, options);
      }
    });
  }

  // Sets the texts of every dropdown on the page: noResults, searching, and so on.
  mentat.texts = function (texts) {
    const language = {};
    for (const [name, text] of Object.entries(texts)) {
      language[name] = typeof text === 'function' ? text : () => text;
    }
    if (typeof texts.loadingMore === 'string') {
      // The one text that Select2 does not escape.
      language.loadingMore = () => escape(texts.loadingMore);
    }
    select2.defaults.set('language', language);
  };

  mentat.version = '__MENTAT_VERSION__';
  $.fn.mentat = $.fn.select2 = Object.assign(mentat, select2);
}(jQuery));
