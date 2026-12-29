import {createHash,X509Certificate} from 'node:crypto';
import {createSecureContext,rootCertificates} from 'node:tls';
import {checkClientProfile} from './offline-policy.js';

// No listener, trust-store changes, credential generation or network access.
export function p256Review(){
 let tlsContext=false,signatureVerified=false;
 try{
  createSecureContext({minVersion:'TLSv1.2',sigalgs:'ecdsa_secp256r1_sha256'});
  tlsContext=true;
 }catch{/* unsupported configuration */}
 for(const pem of rootCertificates){
  try{
   const cert=new X509Certificate(pem);
   if(cert.publicKey.asymmetricKeyType==='ec'&&cert.publicKey.asymmetricKeyDetails?.namedCurve==='prime256v1'&&
      'signatureAlgorithmOid' in cert&&cert.signatureAlgorithmOid==='1.2.840.10045.4.3.2'&&cert.verify(cert.publicKey)){
    signatureVerified=true;
    break;
   }
  }catch{/* Skip unsupported public fixtures. */}
 }
 return {candidate:'ECDSA P-256 / SHA-256',tlsContext,signatureVerified,
  macPrimitivesVerified:tlsContext&&signatureVerified,windowsClientAuth:'unverified',
  handshakeTested:false,activeProfile:'ECDSA-P256-SHA256',csrAuthorized:false};
}

// Decoded metadata only. No production admission path uses this review.
export function reviewCandidate(id:string,label:string,fields:Parameters<typeof checkClientProfile>[2]){
 checkClientProfile(id,label,fields);
 return {metadataMatches:true,csrAuthorized:false};
}

import {readFileSync} from 'node:fs';
import {uuidPattern} from '../contracts/schemas.js';

export function windowsEvidence(id:string,record:any,now=Date.now()){
 const pending={observedUtc:null,tpmParameters:false,providerAdvertised:false,agentReviewed:false,agentBuild:'unknown',agentCheck:null};
 if(!uuidPattern.test(id)||record?.hostId!==id||typeof record.observedUtc!=='string')return pending;
 const at=Date.parse(record.observedUtc);
 if(!Number.isFinite(at)||at>now||new Date(at).toISOString()!==record.observedUtc)return pending;
 const {tpmParameters,providerAdvertised,agentReviewed}=record;
 if(![tpmParameters,providerAdvertised,agentReviewed].every(v=>typeof v==='boolean'))return pending;
 let agentBuild='unknown';
 if(typeof record.agentSha256==='string'&&/^[a-f0-9]{64}$/i.test(record.agentSha256)){
  try{
   const expected=createHash('sha256').update(readFileSync('apps/host-agent/CloudFrame-Agent.ps1')).digest('hex');
   agentBuild=expected===record.agentSha256.toLowerCase()?'matched':'different';
  }catch{/* Mac source unavailable */}
 }
 const agentCheck=agentEvidence(record.agentCheck,agentBuild,record.agentSha256,now,at);
 return {observedUtc:record.observedUtc,tpmParameters,providerAdvertised,agentReviewed,agentBuild,agentCheck};
}

// Accept only observed outcomes. An updated script digest invalidates the whole check.
function agentEvidence(check:any,build:string,digest:string,now:number,reviewedAt:number){
 if(build!=='matched'||check?.sha256!==digest.toLowerCase()||typeof check?.verifiedUtc!=='string')return null;
 const at=Date.parse(check.verifiedUtc);
 if(!Number.isFinite(at)||new Date(at).toISOString()!==check.verifiedUtc||at<reviewedAt||at>now)return null;
 const {syntax,preview,backup,accepted}=check;
 if(![syntax,preview,backup].every(v=>typeof v==='boolean'))return null;
 const cases=['true','false','stringTrue','one','null','missing'];
 if(!accepted||Object.keys(accepted).length!==cases.length||
    !cases.every(k=>typeof accepted[k]==='boolean'))return null;
 const passed=cases.filter(k=>accepted[k]===(k==='true')).length;
 return {verifiedUtc:check.verifiedUtc,syntax,preview,backup,passed,
  verified:syntax&&preview&&backup&&passed===cases.length};

}

let mac:ReturnType<typeof p256Review>|undefined;
export function reviewedRequest(id:string,label:string,receipt:any,der:Buffer){
 const at=Date.parse(receipt?.verifiedUtc);
 if(receipt?.hostId!==id||receipt.label!==label||receipt.signatureVerified!==true||
    receipt.profile!=='ECDSA-P256-SHA256'||receipt.certificateSigningAuthorized!==false||
    !Number.isFinite(at)||at>Date.now()||new Date(at).toISOString()!==receipt.verifiedUtc||
    !der.length||der.length>65536||receipt.sha256!==createHash('sha256').update(der).digest('hex'))
  return 'invalid';
 return 'verified';
}
function requestStatus(id:string,label:string){
 if(!uuidPattern.test(id))return 'invalid';
 const dir='.local/pairing/'+id;
 try{
  const raw=readFileSync(dir+'/csr-review.json','utf8');
  try{return reviewedRequest(id,label,JSON.parse(raw),readFileSync(dir+'/replacement.der'));}
  catch{return 'invalid';}
 }catch(e){return (e as NodeJS.ErrnoException).code==='ENOENT'?'pending':'invalid';}
}
export function compatibility(id:string,label:string){
 let evidence:unknown;
 if(uuidPattern.test(id)){
  try{evidence=JSON.parse(readFileSync('.local/pairing/'+id+'/p256-windows.json','utf8'));}catch{/* unverified */}
 }
 return {...(mac??=p256Review()),windows:windowsEvidence(id,evidence),request:requestStatus(id,label),certificateSigningAuthorized:false};
}
