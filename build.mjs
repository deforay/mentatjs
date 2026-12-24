// Builds dist/ from the official Select2 (unchanged, from node_modules) and src/.
//   dist/mentat.js      Select2 and Mentat in one script
//   dist/mentat.css     the styles of both
//   dist/mentat.min.js  the minified script
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { minify } from 'terser';

const read = (path) => readFileSync(path, 'utf8');
const { version } = JSON.parse(read('package.json'));
const base = JSON.parse(read('node_modules/select2/package.json')).version;
const notice = `/*!
 * Mentat ${version} | MIT License | https://github.com/deforay/mentatjs
 * Includes Select2 ${base} | MIT License | https://github.com/select2/select2
 * Copyright (c) 2012-2017 Kevin Brown, Igor Vaynberg, and Select2 contributors
 */
`;
const own = read('src/mentat.js').replaceAll('__MENTAT_VERSION__', version);
const script = `${read('node_modules/select2/dist/js/select2.js')}\n(function () {\n${read('src/editable.js')}${own}}());\n`;

mkdirSync('dist', { recursive: true });
writeFileSync('dist/mentat.js', notice + script);
writeFileSync('dist/mentat.css', notice + read('node_modules/select2/dist/css/select2.css') + read('src/mentat.css'));
const { code } = await minify(script, { format: { comments: false } });
writeFileSync('dist/mentat.min.js', `${notice}${code}\n`);
console.log(`Built Mentat ${version} on Select2 ${base}`);
