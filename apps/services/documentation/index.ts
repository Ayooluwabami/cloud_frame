import {inventory} from '../report-utils.js';
export const report=async()=>({guides:await inventory('docs','.md'),designs:await inventory('docs/design','.md')});
