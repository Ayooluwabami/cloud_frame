import {open,lstat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {basename} from 'node:path';

// Compare a local candidate against an independently authenticated pin. Never execute it.
export async function verifyQemu(path:string,pin:string){
 if(!/^[0-9a-f]{64}$/i.test(pin)||basename(path)!=='qemu-system-x86_64.exe'||!(await lstat(path)).isFile())
  throw Error('Expected regular QEMU executable and SHA-256 pin');
 const file=await open(path,'r');
 try{
  const st=await file.stat();
  if(!st.isFile()||st.size<88||st.size>512*1024**2)throw Error('Unsupported file');
  const header=Buffer.alloc(64);
  if((await file.read(header,0,64,0)).bytesRead!==64||header.readUInt16LE(0)!==0x5a4d)
   throw Error('Expected DOS header');
  const at=header.readUInt32LE(60);
  if(at<64||at+26>st.size||(await file.read(header,0,26,at)).bytesRead!==26||
     header.readUInt32LE(0)!==0x4550||header.readUInt16LE(4)!==0x8664||
     header.readUInt16LE(24)!==0x20b||(header.readUInt16LE(22)&0x2002)!==2)
   throw Error('Expected AMD64 PE32+ executable');
  const hash=createHash('sha256');
  for await(const block of file.createReadStream({start:0,autoClose:false}))hash.update(block);
  const actual=hash.digest('hex');
  const end=await file.stat();
  if(actual!==pin.toLowerCase()||st.size!==end.size||st.ctimeMs!==end.ctimeMs)throw Error('Executable digest mismatch or file changed');
  return actual;
 }finally{await file.close();}
}
