import {inventory} from '../report-utils.js';
import {top,project} from '../routes.js';
export const report=async()=>({top,project,adrs:await inventory('docs/adr','.md')});
