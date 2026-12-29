import {inventory} from '../report-utils.js';
export const report=async()=>({migrations:await inventory('db/migrations','.sql'),ci:await inventory('.github/workflows','.yml')});
