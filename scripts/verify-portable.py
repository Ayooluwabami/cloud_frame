"""Offline MSYS2 UCRT64 package-set verification. Python 3.14+, gpgv. No install."""
import argparse, hashlib, json, re, subprocess, tarfile
from pathlib import Path
from compression import zstd

ROOT='mingw-w64-ucrt-x86_64-qemu'
RING='812888b88f6424bab5718993eac7f7672dc20f2c31680da80ca5f604c8e998ef'
SIGNERS={'5F944B027F7FE2091985AA2EFA11531AA0AA7F57'}
QEMU_HASH='caee131308d9d18c943088ba883c34a86aadd06414e96c1ffc27c1c0dc4af885'

def require(ok,why):
    if not ok:
        raise ValueError(why)

def sha(path):
    require(path.is_file() and not path.is_symlink(), 'Expected regular file '+path.name)
    with path.open('rb') as f:
        return hashlib.file_digest(f,'sha256').hexdigest()

def check_signature(package,keyring):
    sig=package.with_name(package.name+'.sig')
    require(sig.is_file() and not sig.is_symlink(),'Missing signature')
    result=subprocess.run(['gpgv','--status-fd','1','--keyring',str(keyring.resolve()),
        str(sig.resolve()),str(package.resolve())],capture_output=True,timeout=120)
    tags=[s.split()[1:] for s in result.stdout.decode(errors='replace').splitlines() if s.startswith('[GNUPG:] ')]
    valid=[t for t in tags if len(t)==11 and t[0]=='VALIDSIG' and t[8] in {'8','9','10'}]
    require(result.returncode==0 and len(valid)==1 and valid[0][-1] in SIGNERS
        and not any(t[0] in ('EXPKEYSIG','EXPSIG','REVKEYSIG','KEYEXPIRED','SIGEXPIRED','KEYREVOKED')
                    for t in tags if t),'Signature rejected '+package.name)
    return valid[0][-1]

def metadata(package):
    with zstd.open(package,'rb') as stream,tarfile.open(fileobj=stream,mode='r|') as tar:
        for member in tar:
            if member.name=='.PKGINFO':
                require(member.isfile() and member.size<1048576,'Invalid metadata')
                fields={}
                for line in tar.extractfile(member).read().decode().splitlines():
                    key,sep,value=line.partition(' = ')
                    if sep:fields.setdefault(key,[]).append(value)
                return fields
    raise ValueError('No package metadata')

def closure(records,extra=()):
    providers={}
    for name,row in records.items():
        for alias in row['provides']:
            providers.setdefault(alias.split('=')[0],set()).add(name)
    pending=[ROOT,*extra]
    seen=set()
    while pending:
        name=pending.pop()
        if name in seen:continue
        seen.add(name)
        for dep in records[name]['depends']:
            base,sep,version=dep.partition('=')
            options={base} if base in records else providers.get(base,set())
            require(len(options)==1,'Missing or ambiguous dependency '+dep)
            target=next(iter(options))
            if sep:
                require((target==base and records[target]['version']==version)
                        or dep in records[target]['provides'],'Version mismatch '+dep)
            pending.append(target)
    require(seen==set(records),'Unexpected packages')

def verify(root):
    entries=json.loads((root/'lock.json').read_text())
    require(entries[ROOT]['sha256']==QEMU_HASH,'Unexpected QEMU version')
    require(sha(root/'msys2.gpg')==RING,'Keyring reference mismatch')
    require(subprocess.check_output(['gpg','--batch','--dearmor'],input=(root/'msys2.gpg').read_bytes())
            ==(root/'msys-bin.gpg').read_bytes(),'Keyring conversion mismatch')
    records={}
    for name,row in entries.items():
        f=row['file']
        require(re.fullmatch(r'mingw-w64-ucrt-x86_64-[a-zA-Z0-9.+_@~-]+\.pkg\.tar\.zst',f),'Invalid basename')
        path=root/f
        require(sha(path)==row['sha256'] and path.stat().st_size==row['size'],'Digest or size mismatch '+f)
        signer=check_signature(path,root/'msys-bin.gpg')
        info=metadata(path)
        require(info['pkgname']==[name] and sorted(info.get('depend',[]))==sorted(row['deps']),'Metadata mismatch '+f)
        records[name]=dict(file=f,sha256=row['sha256'],primary=signer,version=info['pkgver'][0],
            depends=info.get('depend',[]),provides=info.get('provides',[]))
    # qemu-system-x86_64.exe directly imports libncursesw6.dll outside the declared dependency graph.
    closure(records,("mingw-w64-ucrt-x86_64-ncurses",))
    return dict(packagesChecked=len(records),requiredDependencies=len(records)-1,packages=records,
                runtimeTested=False,provisioningAllowed=False)

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory',type=Path)
    print(json.dumps(verify(parser.parse_args().directory),indent=2))
