import {operations} from '../report-utils.js';
import {route} from '../routes.js';
export const report=async()=>{
  const api=await operations('OpenAPI.yaml'),client=await operations('Postman.yaml');
  return {matches:JSON.stringify(api)===JSON.stringify(client),operations:api.map(op=>({op,owner:route(op.split(' ')[1]!)}))};
 };
