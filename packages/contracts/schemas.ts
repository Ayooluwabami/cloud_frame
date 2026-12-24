export const projectInput = {
 type: 'object', additionalProperties: false, required: ['name'],
 properties: { name: { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9 ._-]*$' } },
} as const;
export const instanceInput = {
 type: 'object', additionalProperties: false, required: ['name','imageId','flavourId'],
 properties: {
  name: projectInput.properties.name,
  imageId: { type: 'string', enum: ['sim-linux'] },
  flavourId: { type: 'string', enum: ['sim-tiny'] },
  volumePolicy: { type: 'string', enum: ['retain-on-stop'] },
 },
} as const;
export const actionInput = {type:'object',additionalProperties:false,required:['action'],properties:{action:{type:'string',enum:['start','stop','restart']}}} as const;
export const deleteInput = {type:'object',additionalProperties:false,properties:{volumePolicy:{type:'string',enum:['retain']}}} as const;
export const emptyInput = {type:'object',additionalProperties:false,properties:{}} as const;
export const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Synthetic fixture sizes, NOT Dell capacity or approved service quotas.
export const flavour = {id:'sim-tiny',cpu:1,memoryMiB:512,diskMiB:2048};
export const OPERATOR = '00000000-0000-4000-8000-000000000001';
export const OTHER = '00000000-0000-4000-8000-000000000002';
export const NODE = '00000000-0000-4000-8000-000000000010';
