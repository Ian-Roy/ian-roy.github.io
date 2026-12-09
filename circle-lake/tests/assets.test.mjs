import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
test('HTML requests the exact current bundle and stylesheet',async()=>{
  const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
  for (const file of ['app.js','styles.css']) {
    const contents=await readFile(new URL(`../${file}`,import.meta.url));
    const hash=createHash('sha256').update(contents).digest('hex').slice(0,12);
    assert.ok(html.includes(`./${file}?v=${hash}`),`${file} URL needs an updated fingerprint; run npm run build`);
  }
});
