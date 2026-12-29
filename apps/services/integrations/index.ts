import {read} from '../report-utils.js';
export const report=async()=>({openapi:await read('OpenAPI.yaml'),postman:await read('Postman.yaml')});
