// The current release has no approved live admission path.
export function enforceOffline(action:string|undefined){
 if(action==='pair'||action==='listen')throw Error('Offline preparation only. Pairing and receiving are disabled.');
}

export function readinessStates(host:{paired:boolean;online:boolean},automatic:boolean,comparison:boolean){
 return {registered:true,clockVerified:automatic,comparisonFresh:comparison,
  sshReady:false,certificateReady:false,paired:host.paired,
  online:host.paired&&host.online,schedulable:false};
}

// Compare decoded fields only. This cannot authenticate a CSR or approve issuance.
export function checkClientProfile(id:string,label:string,fields:{
 subject:string;san:string;algorithm:string;bits:number;curve?:string;digest:string;usage:string;eku:string
}){
 if(fields.subject!=='CN='+label||fields.san!=='URI:urn:cloud-frame:host:'+id)
  throw Error('Client subject or unique URI SAN mismatch');
 const matches=fields.algorithm==='ec'&&fields.bits===256&&fields.curve==='prime256v1';
 if(!matches||fields.digest!=='sha256'||
    fields.usage!=='Digital Signature'||fields.eku!=='1.3.6.1.5.5.7.3.2')
  throw Error('Client key, digest or usage mismatch');
}

export function checkLeafWindow(start:number,end:number,now=Date.now()){
 if(!Number.isFinite(start)||!Number.isFinite(end)||start>now||end<=now||end<=start||end-start>30*86400000)
  throw Error('Expected a current leaf with a maximum lifetime of 30 days');
 return {rotationDue:end-now<=7*86400000};
}
export function checkRequestKey(expected:string,actual:string){
 if(!/^[a-f0-9]{64}$/.test(expected)||expected!==actual)throw Error('Client public key differs from verified request');
}
