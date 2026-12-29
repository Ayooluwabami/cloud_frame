import {read,inventory} from '../report-utils.js';
export const report=async()=>({assets:await inventory('apps/console','.css'),
  palette:[...new Set((await read('apps/console/styles.css')).match(/#[a-fA-F0-9]{3,8}\b/g)??[])]});
