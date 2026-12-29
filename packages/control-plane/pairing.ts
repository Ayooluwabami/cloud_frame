import {X509Certificate,createPrivateKey,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync,statSync} from 'node:fs';
import {checkClientProfile,checkLeafWindow,checkRequestKey} from './offline-policy.js';
import {join} from 'node:path';

export const maxSkewMs=5000, freshnessMs=300000;
export type ClockEvidence={hostId:string;startUtc:string;endUtc:string;windowsUtc:string;elapsedMs:number};
function utc(value:string){
 const ms=Date.parse(value);
 if(!Number.isFinite(ms)||new Date(ms).toISOString()!==value)throw Error('Expected UTC with milliseconds and Z');
 return ms;
}
export function compareClocks(data:ClockEvidence,id:string,now=Date.now()){
 if(data.hostId!==id)throw Error('Clock evidence belongs to another host');
 const start=utc(data.startUtc),end=utc(data.endUtc),windows=utc(data.windowsUtc);
 const span=end-start;
 if(!Number.isFinite(data.elapsedMs)||data.elapsedMs<0||span<0||Math.abs(span-data.elapsedMs)>100)
  throw Error('Invalid capture interval or Mac clock changed during capture');
 const ageMs=now-end;
 const minMs=windows-end,maxMs=windows-start;
 const worstMs=Math.max(Math.abs(minMs),Math.abs(maxMs));
 return {minMs,maxMs,worstMs,ageMs,withinTarget:worstMs<maxSkewMs,fresh:ageMs>=0&&ageMs<freshnessMs};
}
export function sshIdentity(file:string,expected:string){
 const parts=readFileSync(file,'utf8').trim().split(/\s+/);
 if(parts[0]!=='ssh-ed25519')throw Error('Expected an ED25519 SSH host key');
 const actual=execFileSync('/usr/bin/ssh-keygen',['-E','sha256','-lf',file],{encoding:'utf8'}).trim().split(/\s+/)[1];
 if(!expected||actual!==expected)throw Error('SSH host key differs from independent pin');
 return {fingerprint:actual,publicKey:parts.slice(0,2).join(' ')};
}
export function checkCertificate(dir:string,id:string,role:'client'|'server',label:string){
 const client=role==='client';
 const path=join(dir,role+'.pem');
 const leaf=new X509Certificate(readFileSync(path));
 const purpose=client?'1.3.6.1.5.5.7.3.2':'1.3.6.1.5.5.7.3.1';
 if(leaf.ca||leaf.keyUsage?.length!==1||leaf.keyUsage[0]!==purpose)throw Error('Expected a role-specific leaf certificate');
 const {rotationDue}=checkLeafWindow(Date.parse(leaf.validFrom),Date.parse(leaf.validTo));
 const curve=leaf.publicKey.asymmetricKeyDetails?.namedCurve;
 if(leaf.publicKey.asymmetricKeyType!=='ec'||curve!=='prime256v1')throw Error('Expected P-256 public key');
 const describe=(...options:string[])=>execFileSync('openssl',['x509','-noout',...options],
  {input:leaf.toString(),encoding:'utf8'});
 if(!/^\s*Signature Algorithm: ecdsa-with-SHA256\s*$/m.test(describe('-text')))
  throw Error('Expected ECDSA SHA-256 issuer signature');
 if(describe('-ext','keyUsage').trim().split('\n').at(-1)?.trim()!=='Digital Signature')
  throw Error('Expected Digital Signature only');
 if(!/CA:FALSE/.test(describe('-ext','basicConstraints')))throw Error('Expected explicit non-CA leaf');
 if(client){
  checkClientProfile(id,label,{subject:leaf.subject,san:leaf.subjectAltName??'',
   algorithm:leaf.publicKey.asymmetricKeyType,bits:256,curve,digest:'sha256',usage:'Digital Signature',eku:purpose});
  const evidence=join('.local/pairing',id);
  const receipt=JSON.parse(readFileSync(join(evidence,'csr-review.json'),'utf8'));
  const request=JSON.parse(execFileSync('python3',['scripts/verify-csr.py',join(evidence,'replacement.der'),
    receipt.sha256,id,label],{encoding:'utf8'}));
  checkRequestKey(receipt.spkiSha256,request.spkiSha256);
  checkRequestKey(request.spkiSha256,createHash('sha256').update(leaf.publicKey.export({type:'spki',format:'der'})).digest('hex'));
 }else{
  if(leaf.subjectAltName!=='IP Address:127.0.0.1'||!leaf.checkIP('127.0.0.1'))throw Error('Server needs only IP SAN 127.0.0.1');
  const key=join(dir,'server-key.pem');
  if(statSync(key).mode&0o077)throw Error('Restrict server private key permissions');
  if(!leaf.checkPrivateKey(createPrivateKey(readFileSync(key))))throw Error('Server key mismatch');
 }
 const root=join(dir,role+'-ca.pem');
 const anchor=readFileSync(root,'utf8');
 if((anchor.match(/-----BEGIN /g)??[]).length!==1)throw Error('Expected one dedicated CA');
 const authority=new X509Certificate(anchor);
 if(authority.publicKey.asymmetricKeyType!=='ec'||authority.publicKey.asymmetricKeyDetails?.namedCurve!=='prime256v1'||
    authority.keyUsage?.length!==1||authority.keyUsage[0]!==purpose)throw Error('Wrong CA key or role');
 const caText=execFileSync('openssl',['x509','-noout','-text'],{input:authority.toString(),encoding:'utf8'});
 if(!/CA:TRUE, pathlen:0/.test(caText)||!/^\s*Signature Algorithm: ecdsa-with-SHA256\s*$/m.test(caText))
  throw Error('Expected a direct ECDSA SHA-256 issuer');
 const records=JSON.parse(readFileSync('.local/ca-public/keys.json','utf8'));
 const prepared=records.filter((entry:{role:string})=>entry.role===role);
 if(prepared.length!==1||prepared[0].spkiSha256!==createHash('sha256')
   .update(authority.publicKey.export({type:'spki',format:'der'})).digest('hex'))
  throw Error('Issuer public key differs from prepared role key');
 const pin=readFileSync(join(dir,role+'-ca.sha256'),'utf8').trim().toLowerCase();
 if(!authority.ca||pin!==createHash('sha256').update(authority.raw).digest('hex')||
    !authority.checkIssued(authority)||!authority.verify(authority.publicKey)||
    !leaf.checkIssued(authority)||!leaf.verify(authority.publicKey))throw Error('Untrusted role CA');
 // Supply only the pinned root, never the system trust store or extra bundled anchors.
 execFileSync('openssl',['verify','-x509_strict','-no-CAfile','-no-CApath','-no-CAstore',
   '-trusted',root,'-verify_depth','0','-purpose',client?'sslclient':'sslserver',
   '-crl_check','-CRLfile',join(dir,role+'-crl.pem'),path],{stdio:'pipe'});
 return {fingerprint:leaf.fingerprint256,expires:leaf.validTo,rotationDue};

}

export type PhotoEvidence={method:'photo';hostId:string;macUtc:string;windowsUtc:string};
export function comparePhoto(data:PhotoEvidence,id:string,now=Date.now()){
 if(data.hostId!==id)throw Error('Clock evidence belongs to another host');
 const mac=utc(data.macUtc),offsetMs=utc(data.windowsUtc)-mac,ageMs=now-mac;
 // Allow for display refresh and camera timing. This margin is an estimate, not a measured bound.
 const marginMs=1000;
 return {method:'photo',offsetMs,marginMs,ageMs,withinTarget:Math.abs(offsetMs)+marginMs<maxSkewMs,
  fresh:ageMs>=0&&ageMs<freshnessMs,diagnosticOnly:true};
}

// Only the complete request/response window brackets the remote sample.
// A polling interval around delivery cannot establish when Windows ran the command.
export type RelayEvidence={hostId:string;sentUtc:string;windowsUtc:string;receivedUtc:string};
export function compareRelay(data:RelayEvidence,id:string,now=Date.now()){
 if(data.hostId!==id)throw Error('Host mismatch');
 const sent=utc(data.sentUtc),received=utc(data.receivedUtc),windows=utc(data.windowsUtc);
 if(received<sent)throw Error('Response precedes request');
 const minMs=windows-received,maxMs=windows-sent,ageMs=now-received;
 const verdict=minMs>=maxSkewMs||maxMs<=-maxSkewMs?'outside':
  minMs> -maxSkewMs&&maxMs<maxSkewMs?'inside':'inconclusive';
 return {method:'relay',roundTripMs:received-sent,minMs,maxMs,verdict,ageMs,
  fresh:ageMs>=0&&ageMs<freshnessMs,diagnosticOnly:true};
}
export function requestTemplate(id:string,label:string){
 if(!/^[a-z0-9-]{1,40}$/.test(label)||!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id))
  throw Error('Invalid host identity');
 return [
 '; BLOCKED on dell-01. Review only. Do not generate keys or submit.',
 '[Version]','Signature="$Windows NT$"','[NewRequest]','Subject = "CN='+label+'"',
 'RequestType = PKCS10','KeyAlgorithm = ECDSA_P256','HashAlgorithm = sha256',
 'MachineKeySet = FALSE','Exportable = FALSE','ProviderName = "Microsoft Platform Crypto Provider"',
 'KeyUsage = 0x80','[Extensions]','2.5.29.17 = "{text}"',
 '_continue_ = "URL=urn:cloud-frame:host:'+id+'"',
 '[EnhancedKeyUsageExtension]','OID = 1.3.6.1.5.5.7.3.2'
 ].join('\r\n');
}
