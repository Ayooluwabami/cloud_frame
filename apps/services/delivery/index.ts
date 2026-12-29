import {read} from '../report-utils.js';
export const report=async()=>({items:(await read('docs/backlog/IMPLEMENTATION.md')).split('\n')
  .filter(s=>s.startsWith('| CF-')).map(s=>s.split('|').slice(1,4).map(v=>v.trim()))});
