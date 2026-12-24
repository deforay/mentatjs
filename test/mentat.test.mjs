import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const wait = () => new Promise((resolve) => setTimeout(resolve, 20));

// Mentat reads the key, and Select2 its number, which jsdom leaves out.
function press(window, key, number) {
  const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  Object.defineProperty(event, 'which', { value: number });
  window.document.activeElement.dispatchEvent(event);
  return event.defaultPrevented;
}

function page(jquery, body) {
  const { window } = new JSDOM(`<!DOCTYPE html><body>${body}`, { runScripts: 'outside-only', pretendToBeVisual: true });
  window.eval(read(`node_modules/${jquery}/dist/jquery.js`));
  window.eval(read('dist/mentat.min.js'));
  const $ = window.$;
  return {
    window, $,
    shown: (id) => $(id).next().find('.select2-selection__rendered').text().replace('×', '').trim(),
    rows: () => Array.from($('.select2-results__option').toArray(), (row) => row.textContent),
    pick: (text) => $('.select2-results__option').filter((_, row) => row.textContent === text).trigger('mouseup'),
  };
}

const FORM = `<form>
  <select id="one" name="one"><option value="">-- Select --</option><option value="a">Apple</option><option value="b" selected>Banana</option></select>
  <select id="many" name="many[]" multiple><option value="1">One</option><option value="2">Two</option><option value="3" selected>Three</option></select>
</form>`;

for (const jquery of ['jquery3', 'jquery4']) {
  const check = (name, body, run) => test(`${jquery}: ${name}`, async () => run(page(jquery, body)));

  check('drawing changes nothing that the form sends', FORM, ({ $, shown }) => {
    const before = $('form').serialize();
    $('select').select2({ placeholder: 'Pick', allowClear: true });
    assert.equal($('form').serialize(), before);
    assert.equal(shown('#one'), 'Banana');
  });

  check('a pick is sent, with one change event', FORM, async ({ $, pick }) => {
    let changes = 0;
    $('#one').mentat().on('change', () => changes++).mentat('open');
    await wait();
    pick('Apple');
    assert.equal($('#one').val(), 'a');
    assert.equal(changes, 1);
  });

  check('the search box has the focus as soon as the list opens', FORM, ({ $, window }) => {
    for (const id of ['#one', '#many']) {
      $(id).select2().select2('open');
      assert.ok(window.document.activeElement.classList.contains('select2-search__field'), id);
      $(id).select2('close');
    }
  });

  const LONG = `<select id="one"><option value=""></option>${Array.from({ length: 5000 }, (_, i) => `<option value="${i}">Site ${i}</option>`).join('')}</select>`;

  check('a long list draws page by page, and opens at the choice', LONG, async ({ $, rows }) => {
    // The test page has no heights, so this puts the end of the list out of sight.
    const { offset } = $.fn;
    $.fn.offset = function (...values) {
      return this.is('.select2-results__option--load-more') ? { top: 9999, left: 0 } : offset.apply(this, values);
    };
    $('#one').select2({ placeholder: 'Pick' }).select2('open');
    await wait();
    assert.ok(rows().length < 110);
    $('#one').select2('close').val('700').trigger('change').select2('open');
    await wait();
    assert.ok(rows().includes('Site 700'));
    $('.select2-search--dropdown input').val('4999').trigger('input');
    await wait();
    assert.deepEqual(rows(), ['Site 4999']);
  });

  check('groups, a matcher of the page and disabled options still work', `<select id="one"><optgroup label="Fruit"><option value="a">Apple</option>
    <option value="b" disabled>Banana</option></optgroup><option value="c">Carrot</option></select>`, async ({ $, rows, pick }) => {
    $('#one').select2().select2('open');
    await wait();
    assert.equal($('.select2-results__group').text(), 'Fruit');
    pick('Banana');
    assert.equal($('#one').val(), 'a');
    pick('Carrot');
    assert.equal($('#one').val(), 'c');
    $('#one').select2({ matcher: (params, data) => (data.text === 'Carrot' ? data : null) }).select2('open');
    await wait();
    assert.deepEqual(rows(), ['Carrot']);
  });

  check('typeFirst shows the list from the first letter', FORM, async ({ $, window, rows, pick }) => {
    $('#one').select2({ placeholder: 'Pick', typeFirst: true }).select2('open');
    await wait();
    assert.ok($('.select2-dropdown').hasClass('mentat-waiting'));
    const search = window.document.activeElement;
    assert.equal(search.placeholder, 'Banana');
    search.value = 'app';
    search.dispatchEvent(new window.Event('input', { bubbles: true }));
    await wait();
    assert.ok(!$('.select2-dropdown').hasClass('mentat-waiting'));
    assert.deepEqual(rows(), ['Apple']);
    pick('Apple');
    assert.equal($('#one').val(), 'a');
  });

  check('a multiple list keeps the order of its options', FORM, async ({ $, pick }) => {
    $('#many').select2().select2('open');
    await wait();
    pick('One');
    assert.equal($('#many').serialize(), 'many%5B%5D=1&many%5B%5D=3');
  });

  check('a cross removes every choice, with one change event', FORM, ({ $, window }) => {
    let changes = 0;
    $('#many').val(['1', '2', '3']).select2({ placeholder: 'Pick', allowClear: true }).on('change', () => changes++);
    const cross = $('#many').next().find('.select2-selection__clear')[0];
    cross.dispatchEvent(new window.MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    assert.deepEqual(Array.from($('#many').val()), []);
    assert.equal(changes, 1);
    assert.equal($('#many').next().find('.select2-selection__clear').length, 0);
  });

  for (const way of ['the cross', 'the Delete key']) {
    check(`${way} never chooses the blank option of a multiple list`, FORM, ({ $, window }) => {
      let changes = 0;
      $('#many').prepend('<option value="">-- Select --</option>').val(['1', '2']);
      $('#many').select2({ placeholder: 'Pick', allowClear: true }).on('change', () => changes++);
      const $box = $('#many').next();
      if (way === 'the cross') {
        const press = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true });
        $box.find('.select2-selection__clear')[0].dispatchEvent(press);
      } else {
        const key = new window.KeyboardEvent('keydown', { key: 'Delete', keyCode: 46, which: 46, bubbles: true, cancelable: true });
        $box.find('.select2-search__field')[0].dispatchEvent(key);
      }
      assert.deepEqual(Array.from($('#many').val()), []);
      assert.equal(changes, 1);
    });
  }

  const RESULT = `<form><input id="result" name="result" list="results" value="">
    <datalist id="results"><option value="">-- Select --</option><option value="Target Not Detected">Target Not Detected</option><option value="&lt; 40">&lt; 40</option><option value="HPV 16">HPV 16</option></datalist></form>`;
  const box = ({ $, window }) => {
    const field = $('#result').mentat({ placeholder: 'Type or select' })[0];
    const seen = [];
    field.addEventListener('change', () => seen.push(field.value));
    return {
      field,
      seen,
      type(text) {
        field.focus();
        field.value = text;
        field.dispatchEvent(new window.Event('input', { bubbles: true }));
      },
      key(key) {
        const event = new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        field.dispatchEvent(event);
        return event.defaultPrevented;
      },
      rows: () => Array.from(window.document.querySelectorAll('.mentat-row'), (row) => row.textContent),
      marked: () => window.document.querySelector('.mentat-row[aria-selected]')?.textContent,
    };
  };

  check('editable: a typed number stays as typed', RESULT, (page) => {
    const { field, type, key, rows, marked } = box(page);
    for (const text of ['40', '< 4', '.5', '1250']) {
      type(text);
      assert.equal(marked(), `Use ${text}`);
      assert.equal(key('Enter'), true);
      assert.equal(field.value, text);
      assert.deepEqual(rows(), []);
    }
    assert.equal(page.$('form').serialize(), 'result=1250');
  });

  check('editable: the start of a word picks its preset, with one change event', RESULT, (page) => {
    const { field, seen, type, key, rows, marked } = box(page);
    type('tar');
    assert.deepEqual(rows(), ['Use tar', 'Target Not Detected']);
    assert.equal(marked(), 'Target Not Detected');
    key('Enter');
    assert.equal(field.value, 'Target Not Detected');
    assert.deepEqual(seen, ['Target Not Detected']);
    assert.deepEqual(rows(), []);
  });

  check('editable: Enter on typed text sends its change event at once, and only one', RESULT, (page) => {
    const { field, seen, type, key } = box(page);
    for (const text of ['40', 'Target Not Detected']) {
      type(text);
      key('Enter');
      assert.equal(field.value, text);
      assert.equal(seen.pop(), text);
      assert.equal(seen.length, 0);
    }
    // Opened and closed again with nothing typed.
    key('ArrowDown');
    key('Enter');
    assert.equal(seen.length, 0);
  });

  const SELECT = `<form><div><label for="r">Result</label><select id="r" name="r" class="form-control needed" title="Enter the result" data-value="1250">
    <option value="">-- Select --</option><option value="Failed">Failed</option><option value="&lt; 40">&lt; 40</option></select></div></form>`;
  const open = ({ $, window }) => {
    $('#r').mentat('open');
    return Array.from(window.document.querySelectorAll('.mentat-row'), (row) => row.textContent);
  };

  check('editable select: a text field takes its place, with its value and its handlers', SELECT, (page) => {
    const { $, window } = page;
    const seen = [];
    $('#r').on('change.mine', () => seen.push('before'));
    const field = $('#r').mentat().mentat({ editable: true }).on('change', () => seen.push('after'));
    assert.equal($('.select2-container').length, 0);
    assert.equal(field[0], window.document.getElementById('r'));
    assert.equal(field[0].tagName, 'INPUT');
    assert.equal(field.attr('title'), 'Enter the result');
    assert.equal(field.attr('placeholder'), '-- Select --');
    assert.ok(field.hasClass('needed'));
    assert.equal($('form').serialize(), 'r=1250');
    assert.deepEqual(open(page), ['Failed', '< 40']);
    field.trigger('change');
    assert.deepEqual(seen, ['before', 'after']);
    $('#r').off('change.mine').trigger('change');
    assert.deepEqual(seen, ['before', 'after', 'after']);
  });

  check('editable select: a script sets any value, and new presets keep it', SELECT, (page) => {
    const { $ } = page;
    $('#r').mentat({ editable: true });
    $('#r').val('85000').mentat('presets', '<option value="">x</option><option value="Invalid">Invalid</option><img src=x onerror="window.bad=1">');
    assert.equal($('form').serialize(), 'r=85000');
    assert.deepEqual(open(page), ['Invalid']);
    $('#r').mentat('close').mentat('presets', ['A', 'B']);
    assert.deepEqual(open(page), ['A', 'B']);
    assert.equal(page.window.bad, undefined);
  });

  check('editable select: a copied row has the same presets', SELECT, (page) => {
    const { $, window } = page;
    $('#r').mentat({ editable: true });
    $('#r').clone().attr('id', 'copy').appendTo('form').mentat({ editable: true }).mentat('open');
    assert.equal(window.document.querySelectorAll('.mentat-row').length, 2);
  });

  check('editable select: destroy brings the select back with the typed value', SELECT, ({ $ }) => {
    let changes = 0;
    $('#r').mentat({ editable: true }).on('change', () => changes++).val('77').mentat('destroy');
    assert.equal($('#r')[0].tagName, 'SELECT');
    assert.equal($('form').serialize(), 'r=77');
    $('#r').trigger('change');
    assert.equal(changes, 1);
  });

  check('editable multiple list: the user adds a choice of their own', FORM, async ({ $, window }) => {
    $('#many').mentat({ editable: true }).mentat('open');
    const search = window.document.activeElement;
    search.value = 'Four';
    $(search).trigger('input');
    await wait();
    $('.select2-results__option').first().trigger('mouseup');
    assert.deepEqual([...$('#many').val()], ['3', 'Four']);
  });

  const FIVE = `<form><select id="five" name="five[]" multiple>${['A', 'B', 'C', 'D', '&lt;b&gt;E'].map((name) => `<option>${name}</option>`).join('')}</select></form>`;
  const count = ({ $ }) => $('.mentat-count').toArray().map((element) => element.textContent).join();

  check('more than three choices show as a number, and the form still sends them all', FIVE, (page) => {
    const { $ } = page;
    $('#five').val(['A', 'B', 'C']).mentat();
    assert.equal(count(page), '');
    $('#five').val(['A', 'B', 'C', '<b>E']).trigger('change');
    assert.equal(count(page), '4 selected');
    assert.equal($('.mentat-count').attr('title'), 'A\nB\nC\n<b>E');
    assert.equal(new URLSearchParams($('form').serialize()).getAll('five[]').length, 4);
    $('#five').val(['A']).trigger('change.select2');
    assert.equal(count(page), '');
    assert.equal($('.mentat-counted').length, 0);
  });

  check('countAfter works per project, per call and per list', FIVE, (page) => {
    const { $ } = page;
    const five = () => $('#five').val(['A', 'B', 'C', 'D', '<b>E']);
    five().mentat({ countAfter: 0 });
    assert.equal(count(page), '');
    five().mentat({ countAfter: 4 });
    assert.equal(count(page), '5 selected');
    $.fn.mentat.defaults.set('countAfter', 5);
    $.fn.mentat.texts({ selected: '%s choisis' });
    five().mentat();
    assert.equal(count(page), '');
    five().attr('data-count-after', '2').mentat();
    assert.equal(count(page), '5 choisis');
  });

  check('editable: text inside a preset does not pick it', RESULT, (page) => {
    const { field, type, key, marked } = box(page);
    type('detected');
    assert.equal(marked(), 'Use detected');
    key('Enter');
    assert.equal(field.value, 'detected');
  });

  check('editable: Enter does not guess between two presets', RESULT, (page) => {
    page.$('#results').append(['HPV 18', 'Anti-C', 'Anti-c'].map((name) => `<option value="${name}">${name}</option>`));
    const { field, type, key, marked } = box(page);
    type('hpv 1');
    assert.equal(marked(), 'Use hpv 1');
    key('Enter');
    assert.equal(field.value, 'hpv 1');
    type('hpv 18');
    key('Enter');
    assert.equal(field.value, 'HPV 18');
    for (const text of ['Anti-C', 'Anti-c', 'ANTI-C']) {
      type(text);
      key('Enter');
      assert.equal(field.value, text);
    }
  });

  check('editable: Enter on an empty or closed field picks nothing', RESULT, (page) => {
    const { field, key } = box(page);
    field.focus();
    assert.equal(key('Enter'), false);
    key('ArrowDown');
    key('Enter');
    assert.equal(field.value, '');
  });

  check('editable: leaving the field keeps the typed text', RESULT, (page) => {
    const { field, type, rows } = box(page);
    type('tar');
    field.blur();
    assert.equal(field.value, 'tar');
    assert.deepEqual(rows(), []);
  });

  check('editable: the arrow keys show every preset and pick one', RESULT, (page) => {
    const { field, type, key, rows, marked } = box(page);
    type('HPV 16');
    assert.deepEqual(rows(), ['HPV 16']);
    key('Escape');
    key('ArrowDown');
    assert.deepEqual(rows(), ['Target Not Detected', '< 40', 'HPV 16']);
    assert.equal(marked(), 'HPV 16');
    key('ArrowDown');
    key('ArrowDown');
    key('Enter');
    assert.equal(field.value, '< 40');
  });

  check('editable: a refilled list shows its new presets, never as markup', RESULT, (page) => {
    const { type, rows } = box(page);
    page.$('#results').empty().append(page.$('<option>').val('<img src=x>').text('<img src=x>'));
    type('<img');
    assert.deepEqual(rows(), ['Use <img', '<img src=x>']);
    assert.equal(page.window.document.querySelectorAll('.mentat-list img').length, 0);
  });

  check('editable: a disabled or read-only field opens no list', RESULT, (page) => {
    const { field, key, rows } = box(page);
    for (const state of ['disabled', 'readOnly']) {
      field[state] = true;
      key('ArrowDown');
      page.$(field).mentat('open');
      assert.deepEqual(rows(), []);
      field[state] = false;
    }
  });

  check('editable: a copied field works, and destroy gives the field back', RESULT, (page) => {
    const { field } = box(page);
    const copy = page.$(field).clone().attr('id', 'copy').appendTo('form').mentat();
    copy.mentat('open');
    assert.equal(page.$('.mentat-row').length, 3);
    copy.mentat('destroy');
    assert.equal(copy.attr('list'), 'results');
    assert.equal(copy.is('.mentat-editable, [role]'), false);
    assert.equal(page.$('.mentat-row').length, 0);
  });

  check('editable: the page sets its two texts, and other fields stay alone', RESULT, (page) => {
    page.$.fn.mentat.texts({ useTyped: 'Utiliser %s', orSelect: 'Ou choisir', noResults: 'Rien' });
    const { type, rows } = box(page);
    type('4');
    assert.deepEqual(rows(), ['Utiliser 4', '< 40']);
    assert.equal(page.$('.mentat-note').text(), 'Ou choisir');
    const plain = page.$('<input type="text">').appendTo('form').mentat();
    assert.equal(plain.is('.mentat-editable'), false);
  });

  check('a multiple list has no such cross without allowClear', FORM, ({ $ }) => {
    $('#many').select2({ placeholder: 'Pick' });
    assert.equal($('#many').next().find('.select2-selection__clear').length, 0);
  });

  check('a value set by code, and a refilled list, are shown', FORM, ({ $, shown }) => {
    $('#one').select2();
    $('#one').val('a').trigger('change');
    assert.equal(shown('#one'), 'Apple');
    $('#one').html('<option value="z" selected>Zed</option>').trigger('change');
    assert.equal(shown('#one'), 'Zed');
    assert.equal($('#one').select2('val'), 'z');
  });

  check('names from the server show as typed and never as markup', '<select id="far"></select>', async ({ $, rows, window }) => {
    const names = ['Tom &amp; Jerry', '&lt;img src=x&gt;', '<img src=x>'];
    const ajax = { transport: (_, done) => done({ results: names.map((text, id) => ({ id: id + 1, text })) }) };
    $('#far').select2({ ajax, decodeText: true }).select2('open');
    await wait();
    assert.deepEqual(rows(), ['Tom & Jerry', '<img src=x>', '<img src=x>']);
    assert.equal(window.document.querySelectorAll('img').length, 0);
  });

  check('names are escaped without decodeText too', '<select id="far"></select>', async ({ $, window }) => {
    const ajax = { transport: (_, done) => done({ results: [{ id: 1, text: '<img src=x>' }] }) };
    $('#far').select2({ ajax }).select2('open');
    await wait();
    assert.equal(window.document.querySelectorAll('img').length, 0);
  });

  check('a placeholder never becomes markup', '<select id="one"><option value=""></option></select>', ({ $, shown, window }) => {
    const text = '<img src=x>';
    for (const options of [{ placeholder: text }, { placeholder: { id: '', text } }, { placeholder: text, decodeText: true }, {}]) {
      $('#one').attr('data-placeholder', options.placeholder ? null : text).removeData('placeholder').select2(options);
      assert.equal(shown('#one'), text);
      assert.equal(window.document.querySelectorAll('img').length, 0);
      $('#one').select2('destroy');
    }
  });

  check('a placeholder that is a list of texts never becomes markup', '<select id="one"><option value=""></option></select>', ({ $, window }) => {
    $('#one').select2({ placeholder: { id: '', text: ['<img src=x>'] } });
    assert.equal(window.document.querySelectorAll('img').length, 0);
  });

  check('a template can draw the placeholder with an element', '<select id="one"><option value=""></option></select>', ({ $ }) => {
    $('#one').select2({ placeholder: 'Pick', templateSelection: (item) => $('<b>').text(item.text) });
    assert.equal($('#one').next().find('b').first().text(), 'Pick');
  });

  check('the loading text never becomes markup', '<select id="far"></select>', async ({ $, rows, window }) => {
    $.fn.mentat.texts({ loadingMore: '<img src=x>' });
    // Only the first page answers, so the text stays on the screen.
    let asked = 0;
    const answer = { results: [{ id: 1, text: 'One' }], pagination: { more: true } };
    const ajax = { transport: (_, done) => { if (asked++ === 0) done(answer); } };
    $('#far').select2({ ajax }).select2('open');
    await wait();
    assert.ok(rows().includes('<img src=x>'));
    assert.equal(window.document.querySelectorAll('img').length, 0);
  });

  check('a template of the page still draws the choice', FORM, ({ $ }) => {
    $('#one').select2({ templateSelection: (item) => $('<b>').text(item.text) });
    assert.equal($('#one').next().find('b').first().text(), 'Banana');
  });

  check('the list opens inside the pop-up that holds it', `<div role="dialog" id="box">${FORM}</div>`, async ({ $ }) => {
    $('#one').select2().select2('open');
    await wait();
    assert.equal($('#box > .select2-container--open').length, 1);
  });

  check('checkboxes are for multiple lists, which then stay open', FORM, async ({ $, pick, window }) => {
    const ticks = () => $('.select2-dropdown.mentat-checkboxes').length;
    $('#one').mentat({ checkboxes: true }).mentat('open');
    assert.equal(ticks(), 0);
    $('#one').mentat('close');
    $('#many').mentat({ checkboxes: true }).mentat('open');
    await wait();
    assert.equal(ticks(), 1);
    pick('One');
    pick('Two');
    assert.deepEqual(Array.from($('#many').val()), ['1', '2', '3']);
    assert.ok($('#many').data('select2').isOpen());
    const enter = () => window.document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', which: 13, keyCode: 13, bubbles: true, cancelable: true }));
    window.document.activeElement.blur();
    pick('Two');
    assert.ok(window.document.activeElement.matches('.select2-search__field'), 'the keys still work after a click');
    const row = $('.select2-results__option').filter((_, element) => element.textContent === 'One').trigger('mouseenter');
    enter();
    assert.deepEqual(Array.from($('#many').val()), ['3']);
    enter();
    assert.deepEqual(Array.from($('#many').val()), ['1', '3']);
    assert.ok(row[0].isConnected);
    $('#many').mentat('close').mentat({ checkboxes: true, closeOnSelect: true }).mentat('open');
    await wait();
    pick('One');
    assert.ok(!$('#many').data('select2').isOpen());
    $('#many').attr('data-checkboxes', 'true').mentat().mentat('open');
    assert.equal(ticks(), 1);
    $('#many').mentat('close').removeAttr('data-checkboxes').removeData().mentat('destroy').mentat().mentat('open');
    assert.equal(ticks(), 0);
  });

  check('selectAll chooses every option with one change, and none the second time', FIVE, async ({ $, rows, pick, window }) => {
    $.fn.mentat.texts({ selectAll: 'All of <them>' });
    const five = $('#five').val([]).append('<option disabled value="9">Closed</option>').mentat({ selectAll: true, checkboxes: true });
    const ticked = () => String($('.mentat-select-all').hasClass('select2-results__option--selected'));
    let changes = 0;
    five.on('change', () => { changes += 1; }).mentat('open');
    await wait();
    assert.equal(rows()[0], 'All of <them>');
    assert.equal(ticked(), 'false');
    assert.ok(!$('.mentat-select-all').hasClass('select2-results__option--highlighted'));
    window.document.activeElement.blur();
    pick('All of <them>');
    assert.equal(five.val().length, 5);
    assert.equal(changes, 1);
    assert.ok(window.document.activeElement.matches('.select2-search__field'));
    assert.equal(ticked(), 'true');
    assert.ok(five.data('select2').isOpen());
    pick(rows()[1]);
    assert.equal(five.val().length, 4);
    assert.equal(ticked(), 'false');
    pick('All of <them>');
    assert.equal(five.val().length, 5);
    pick('All of <them>');
    assert.equal(five.val().length, 0);
    assert.equal(changes, 4);
    $(window.document.activeElement).val('e').trigger('input');
    await wait();
    assert.ok(!rows().includes('All of <them>'));
    five.mentat('close').mentat('destroy').mentat().mentat('open');
    await wait();
    assert.ok(!rows().includes('All of <them>'));
  });

  check('Tab closes the list and chooses nothing, and Enter chooses', FORM, async ({ $, window }) => {
    const search = async (id, text) => {
      $(id).mentat('open');
      await wait();
      $(window.document.activeElement).val(text).trigger('input');
      await wait();
    };
    for (const [id, text, before, after] of [['#one', 'app', 'b'], ['#many', 'two', '3', '2,3']]) {
      $(id).mentat();
      await search(id, text);
      assert.equal(press(window, 'Tab', 9), false, `${id}: the focus moves on`);
      assert.ok(!$(id).data('select2').isOpen());
      assert.equal(String($(id).val()), before);
      if (!after) { continue; } // jsdom does not run Enter on a single list. Browsers do.
      await search(id, text);
      press(window, 'Enter', 13);
      assert.equal(String($(id).val()), after);
      $(id).mentat('close');
    }
  });

  check('Tab adds typed text where the user can add values', FORM, async ({ $, window }) => {
    $('#many').mentat({ tags: true }).mentat('open');
    await wait();
    press(window, 'Tab', 9);
    assert.deepEqual(Array.from($('#many').val()), ['3']);
    $('#many').mentat('open');
    await wait();
    $(window.document.activeElement).val('Four').trigger('input');
    await wait();
    press(window, 'Tab', 9);
    assert.deepEqual(Array.from($('#many').val()), ['3', 'Four']);
  });

  check('a copied row gets a dropdown of its own', `<div class="row">${FORM}</div>`, ({ $, shown }) => {
    $('#one').select2();
    const copy = $('.row').clone().appendTo('body');
    const select = copy.find('#one').attr('id', 'copy');
    select.select2();
    assert.equal(copy.find('#copy ~ .select2-container').length, 1);
    select.val('a').trigger('change');
    assert.equal(shown('#copy'), 'Apple');
    assert.equal(shown('#one'), 'Banana');
  });

  check('a page can draw everything with the class select2 twice', FORM, ({ $, shown }) => {
    $('select').addClass('select2');
    $('.select2').select2();
    $('.select2').select2({ placeholder: 'Pick' });
    assert.equal($('.select2-container').length, 2);
    assert.equal(shown('#one'), 'Banana');
  });

  check('a filled dropdown is marked', FORM, ({ $ }) => {
    $('#one').select2();
    assert.ok($('#one').next().hasClass('mentat-filled'));
    $('#one').val('').trigger('change');
    assert.ok(!$('#one').next().hasClass('mentat-filled'));
  });

  check('texts are set once for the page', FORM, async ({ $, rows }) => {
    $.fn.mentat.texts({ noResults: 'Aucun résultat' });
    $('#one').select2().select2('open');
    await wait();
    $('.select2-search--dropdown input').val('qqq').trigger('input');
    await wait();
    assert.deepEqual(rows(), ['Aucun résultat']);
  });

  check('a page can ask for the version', FORM, ({ $ }) => {
    assert.equal($.fn.mentat.version, JSON.parse(read('package.json')).version);
  });

  check('destroy brings the plain list back', FORM, ({ $ }) => {
    $('#one').select2().select2('destroy');
    assert.equal($('.select2-container').length, 0);
    assert.ok(!$('#one').hasClass('select2-hidden-accessible'));
  });
}
