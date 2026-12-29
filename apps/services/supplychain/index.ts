import {digest} from '../report-utils.js';
import {readFile} from 'node:fs/promises';
export const report=async()=>{
  const dir='.local/debian-build-kit-v2/';
  const manifest=await readFile(dir+'manifest.json');
  if(digest(manifest)!=='6035853cb4f1f5fa2d6b5cde0b2ac6f4f8ff08555efe3afef31c2555e717278e')throw Error();
  const entries=Object.entries(JSON.parse(manifest.toString()));
  for(const [file,pin] of entries)if(digest(await readFile(dir+file))!==pin)throw Error();
  return {verified:entries.length,sha256:digest(manifest)};
 };
