# Mentat

Mentat draws searchable dropdowns on jQuery pages. It contains the official [Select2](https://github.com/select2/select2), unchanged, and a small file of additions. It works on jQuery 3 and jQuery 4.

## Use

```html
<link rel="stylesheet" href="mentat.css">
<script src="jquery.min.js"></script>
<script src="mentat.min.js"></script>
<script>
  $('#facility').mentat({ placeholder: 'Select facility', allowClear: true });
</script>
```

Every [Select2 option, command and event](https://select2.org/configuration/options-api) works. A page that calls `.select2()` needs no change.

Try each feature in the [live demo](https://deforay.github.io/mentatjs/demo/). The same page is at `demo/index.html`.

If a short `dialog` cuts the list off, give the dialog the style `overflow: visible`. If a dropdown is drawn while it is hidden, set `width: '100%'`.

## Editable box

```html
<input id="result" name="result" list="results">
<datalist id="results">
  <option value="Target Not Detected">Target Not Detected</option>
  <option value="&lt; 40">&lt; 40</option>
</datalist>
<script>
  $('#result').mentat({ placeholder: 'Type or select' });
</script>
```

A `<select>` can be the source as well:

```html
<select id="result" name="result" data-value="1250">
  <option value="">Type or select</option>
  <option value="Failed">Failed</option>
</select>
<script>
  $('#result').mentat({ editable: true });
</script>
```

A text field takes the place of the `<select>`, with the same name, ID, attributes and jQuery handlers. The blank option gives the hint. `data-value` gives a value that is not in the list. The field shows and sends the value of an option, not its text. Keep no variable with the old `<select>`: `mentat()` returns the new field.

On a multiple list, `editable: true` lets the user add choices.

The user types a value or selects a preset. The arrow in its own button marks the box as editable. The field stays an ordinary text field.

| Key | What it does |
|---|---|
| Enter | Takes the marked row. A number stays as typed, so `40` never becomes `< 40`. The start of a preset marks it, if no other preset starts the same way. |
| Tab | Keeps the typed text. |
| Up, Down | Show every preset and move between them. |
| Escape | Closes the list and keeps the typed text. |

| Option | Type | Description | Default |
|---|---|---|---|
| `placeholder` | string | The hint in the empty field. | The `placeholder` of the field |
| `editable` | boolean | Lets the user type in a `<select>`. | `false` |
| `presets` | array or function | The presets, in place of a `datalist`. | The `datalist` of the field |

Mentat reads the presets at each opening, so a page can refill the `datalist`. `$('#result').mentat('presets', list)` sets other presets and keeps the value. The list is an array, a function, or the HTML of options. `$('#result').mentat('open')`, `'close'` and `'destroy'` work as on a dropdown. `$.fn.mentat.texts({ useTyped: 'Use %s', orSelect: 'Or select' })` sets the two texts of the list.

## Additions

| Addition | What it does |
|---|---|
| `decodeText: true` | Shows a stored name such as `Tom &amp; Jerry` as it was typed. The name never becomes markup. |
| `$.fn.mentat.texts({...})` | Sets the texts of every dropdown on the page, such as `noResults` and `searching`. |
| `checkboxes: true` | Each row of a multiple list starts with a tick box, and the list stays open while the user ticks. `closeOnSelect: true` closes it after each choice. In the HTML, use `data-checkboxes="true"`. |
| `selectAll: true` | A multiple list starts with a row that chooses every option, or none when all are chosen. It sends one `change`. The row leaves while the user searches. In the HTML, use `data-select-all="true"`. `$.fn.mentat.texts({ selectAll: 'Select all' })` sets the text. |
| Tab | Tab closes the list and chooses nothing. Enter chooses the marked row. Where the user can add values, Tab adds the typed text. |
| Search | The user types in the box itself. The list has no search field of its own. |
| `typeFirst: true` | No list shows before the first letter. For single lists. |
| Letters | A letter typed on a closed single list opens it and starts the search. |
| Clear all | With `allowClear: true` and a `placeholder`, a cross removes every choice of a multiple list. |
| `countAfter: 3` | With more choices than this, a multiple list shows `4 selected` in place of the names. The names stay in the tooltip, and the open list ticks them. The default is 3, and `0` always shows the names. Set it for one list with `data-count-after`, or for every list with `$.fn.mentat.defaults.set('countAfter', 5)`. `$.fn.mentat.texts({ selected: '%s selected' })` sets the text. |
| Long lists | The list draws 100 options at a time and adds more as the user scrolls. |
| Pop-ups | The list opens inside the `dialog`, `[role="dialog"]` or `.modal` that holds the dropdown. |
| Focus | The search box has the focus as soon as the list opens. |
| Copied rows | A dropdown in a cloned row gets its own box. |
| `.mentat-filled` | The box has this class while the dropdown has a value. |

## Look

`mentat.css` holds the whole look. Set these variables after it to match a project:

```css
:root {
  --mentat-accent: #0f766e;
  --mentat-height: 38px;
  --mentat-radius: 0px;
}
```

The top of `src/mentat.css` lists every variable.

## Build and test

```sh
npm install
npm test
```

To take a new Select2 release, change its version in `package.json` and run both commands again.

## Versions

Each release has a tag, such as `v1.0.0`. Copy `dist/mentat.min.js` and `dist/mentat.css` from a tag into the project. `$.fn.mentat.version` tells which version a page runs.

| Number | When it goes up |
|---|---|
| First | A page must change its code. |
| Second | Mentat gets a new feature or a new Select2. |
| Third | Mentat gets a fix. |

## License

[MIT](LICENSE). Mentat includes Select2, which has its own [MIT license](LICENSE-select2.md).
