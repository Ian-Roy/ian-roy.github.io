// Give static assets content-based URLs so old scripts cannot be reused with new HTML.
import {createHash} from 'node:crypto';
import {readFile, writeFile} from 'node:fs/promises';
const fingerprint=async path=>createHash('sha256').update(await readFile(path)).digest('hex').slice(0,12);
let html=await readFile('index.html','utf8');
for (const file of ['styles.css','app.js']) {
  const hash=await fingerprint(file);
  const pattern=new RegExp(`(["']\\./${file.replace('.', '\\.')})(?:\\?v=[a-f0-9]+)?(["'])`,'g');
  const next=html.replace(pattern,`$1?v=${hash}$2`);
  if(next===html && !html.includes(`./${file}?v=${hash}`)) throw new Error(`Could not version ${file} in index.html`);
  html=next;
}
await writeFile('index.html',html);
