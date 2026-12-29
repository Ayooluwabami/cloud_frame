"""Read only. Inspect a pinned netinst ISO with bsdtar, never mount or install."""
import gzip,hashlib,json,re,subprocess
from pathlib import Path
ISO=Path('.local/media-1229/debian-13.8.0-amd64-netinst.iso')
PIN='825d85a068532854f81c2d99a1890d8dfa969beeafd2ace976d86fb22ca5a3b0e4012f8b681682e668db3b883bd5f4e3dcdbdb2685f945a27aef0230558eaadb'
SEEDS='linux-image-amd64 grub-pc systemd-sysv initramfs-tools busybox kmod udev e2fsprogs login util-linux apt debian-archive-keyring'.split()

def read(name):
    return subprocess.check_output(['bsdtar','-xOf',ISO,name])

def resolve(pkgs,seeds):
    providers={}
    for name,p in pkgs.items():
        for alias in p.get('Provides','').split(','):
            if alias.strip():providers.setdefault(alias.strip().split()[0],[]).append(name)
    chosen=set(seeds)
    pending=sorted(chosen)
    unresolved=[]
    while pending:
        parent=pending.pop()
        for field in ('Pre-Depends','Depends'):
            for group in pkgs[parent].get(field,'').split(','):
                if not group.strip():continue
                names=[part.strip().split()[0].split(':')[0] for part in group.split('|')]
                choices=[n for n in names if n in pkgs]
                choices.extend(p for n in names for p in providers.get(n,[]))
                if not choices:
                    unresolved.append([parent,group.strip()])
                    continue
                target=next((p for p in choices if p in chosen),choices[0])
                if target not in chosen:
                    chosen.add(target)
                    pending.append(target)
    return sorted(chosen),unresolved

def audit(inspect=None):
    with ISO.open('rb') as f:
        if hashlib.file_digest(f,'sha512').hexdigest()!=PIN:raise ValueError('ISO changed')
    raw=read('dists/trixie/main/binary-amd64/Packages.gz')
    expected=hashlib.sha256(raw).hexdigest()
    if not re.search(r'^ '+expected+r' +'+str(len(raw))+r' main/binary-amd64/Packages.gz$',read('dists/trixie/Release').decode(),re.M):
        raise ValueError('Unexpected index')
    pkgs={}
    for paragraph in gzip.decompress(raw).decode().strip().split('\n\n'):
        row=dict(line.split(': ',1) for line in paragraph.splitlines() if not line.startswith(' ') and ': ' in line)
        if row['Architecture'] not in ('all','amd64') or row['Package'] in pkgs:raise ValueError('Architecture or duplicate')
        pkgs[row['Package']]=row
    selected,missing=resolve(pkgs,SEEDS+[n for n,p in pkgs.items() if p.get('Priority')=='required' or p.get('Essential')=='yes'])
    index={p['Filename']:p for p in pkgs.values()}
    order=subprocess.check_output(['bsdtar','-tf',ISO],text=True).splitlines()
    # ISO hard links have no payload at their secondary path in bsdtar streams.
    listing=subprocess.check_output(['bsdtar','-tvf',ISO],text=True)
    for alias,target in re.findall(r' (pool/main/[^ ]+?\.deb) link to (firmware/\S+)',listing):
        if alias in index:
            if target in index or Path(alias).name!=Path(target).name:raise ValueError('Invalid link')
            index[target]=index.pop(alias)
    paths=[s for s in order if s in index]
    if len(paths)!=len(index) or set(paths)!=set(index):raise ValueError('Missing packages')
    with subprocess.Popen(['bsdtar','-xOf',ISO,*paths],stdout=subprocess.PIPE) as proc:
        for path in paths:
            row=index[path]
            data=proc.stdout.read(int(row['Size']))
            if hashlib.sha256(data).hexdigest()!=row['SHA256']:raise ValueError('Package mismatch '+path)
            if inspect and row["Package"] in selected:inspect(row,data)
        if proc.stdout.read(1) or proc.wait()!=0:raise ValueError('Unexpected archive stream')
    return dict(iso=ISO.name,isoSha512=PIN,mainPackagesVerified=len(paths),seedPackages=SEEDS,
      candidateCount=len(selected),unresolvedNames=missing,installedEstimateKiB=sum(int(pkgs[n]['Installed-Size']) for n in selected),
      aptTransactionVerified=False,diskCreated=False,bootAllowed=False,
      candidates=[{k:pkgs[n][k] for k in ('Package','Version','Filename','SHA256')} for n in selected])

if __name__=='__main__':print(json.dumps(audit(),indent=2))
