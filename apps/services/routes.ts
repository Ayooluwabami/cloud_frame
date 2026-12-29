export const top = {
 hosts:'platform',academy:'academy',me:'identity',accounts:'identity',
 status:'sre',catalogue:'product',projects:'backend',operations:'observability'
} as const;
export const project = {
 data:'data',secrets:'data',applications:'containers',instances:'compute',library:'compute',
 launch:'compute',networks:'networking',infrastructure:'networking',members:'identity',
 usage:'finops',quota:'finops','cleanup-preview':'recovery',operations:'observability',
 audit:'observability',volumes:'storage'
} as const;
export const domains=[...new Set(['frontend',...Object.values(top),...Object.values(project)])];
export function route(path:string){
 const [,version,resource,,sub]=path.split('/');
 if(version!=='v1')return path==='/healthz'?'backend':'frontend';
 if(resource==='projects'&&sub&&Object.hasOwn(project,sub))return project[sub as keyof typeof project];
 return resource&&Object.hasOwn(top,resource)?top[resource as keyof typeof top]:'backend';
}
