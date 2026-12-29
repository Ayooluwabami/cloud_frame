import type {Action} from './providers.js';
import {transaction,type DB} from '../control-plane/database.js';
export type Command = {resourceId:string;generation:string;action:Action;desiredState:"running"|"stopped"|"deleted"};
export interface RuntimeAdapter { apply(command:Command):Promise<{state:string}>; }
export class SimulatedAdapter implements RuntimeAdapter {
 constructor(private db:DB){}
 async apply(command:Command){return transaction(this.db,async c=>{
  const row=(await c.query('SELECT * FROM simulated_vms WHERE resource_id=$1',[command.resourceId])).rows[0];
  if(row && BigInt(row.generation)>BigInt(command.generation))throw new Error('STALE_COMMAND');
  if(row && row.generation===command.generation){
   if(row.command_action!==command.action || row.state!==command.desiredState)throw new Error('GENERATION_CONFLICT');
   return {state:row.state};
  }
  await c.query('INSERT INTO simulated_vms(resource_id,generation,state,command_action) VALUES($1,$2,$3,$4) ON CONFLICT(resource_id) DO UPDATE SET generation=EXCLUDED.generation,state=EXCLUDED.state,command_action=EXCLUDED.command_action,updated_at=now()',[command.resourceId,command.generation,command.desiredState,command.action]);
  return {state:command.desiredState};
 });}
}
