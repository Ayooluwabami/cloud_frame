"""Check a staged kit or an exported, unmounted guest root without executing its contents."""
import argparse,hashlib,json,os,re,stat
from pathlib import Path
def regular(root,name):
    if not name or Path(name).is_absolute() or '..' in Path(name).parts:raise ValueError('Unsafe path')
    p=root
    for part in Path(name).parts:
        p=p/part
        if p.is_symlink():raise ValueError('Unexpected symlink '+name)
    if not p.is_file():raise ValueError('Missing '+name)
    return p
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()
def check_kit(root,pin):
    m=regular(root,'manifest.json')
    if digest(m)!=pin:raise ValueError('Manifest pin mismatch')
    files=json.loads(m.read_text())
    actual=set()
    for p in root.rglob('*'):
        if p.is_symlink() or not (p.is_dir() or p.is_file()):raise ValueError('Unexpected file type')
        if p.is_file() and p!=m:actual.add(str(p.relative_to(root)))
    if actual!=set(files):raise ValueError('Kit inventory mismatch')
    for name,h in files.items():
        if digest(regular(root,name))!=h:raise ValueError('Changed '+name)
    selection=json.loads((root/'selection.json').read_text())
    for p in selection['candidates']:
        if files.get('repo/'+p['Filename'])!=p['SHA256']:raise ValueError('Package mismatch')
    for p in (root/'templates/etc/initramfs-tools').rglob('cloudframe'):
        if not p.stat().st_mode & stat.S_IXUSR:raise ValueError('Non-executable hook')
    return files
def check_root(root,files):
    for name,h in files.items():
        if not name.startswith('templates/'):continue
        p=regular(root,name.removeprefix('templates/'))
        if digest(p)!=h or p.stat().st_mode & 0o022:raise ValueError('Unsafe template '+name)
        if name.endswith('/cloudframe') and not p.stat().st_mode & stat.S_IXUSR:raise ValueError('Disabled hook')
    for name in ['boot/vmlinuz-6.12.117+deb13-amd64','boot/initrd.img-6.12.117+deb13-amd64',
                 'usr/lib/systemd/systemd','usr/lib/systemd/systemd-shutdown']:
        if not regular(root,name).stat().st_size:raise ValueError('Empty '+name)
    cfg=regular(root,'boot/grub/grub.cfg').read_text()
    lines=[s.split() for s in cfg.splitlines() if s.strip() and not s.strip().startswith('#')]
    for expected in ['serial --unit=0 --speed=115200 --word=8 --parity=no --stop=1','terminal_input serial','terminal_output serial']:
        if expected.split() not in lines:raise ValueError('Missing serial configuration')
    entries=[s for s in lines if s[0] in ('linux','linuxefi','linux16','initrd','initrd16','initrdefi')]
    if not entries:raise ValueError('No kernel entry')
    if len(entries)%2:raise ValueError('Unpaired kernel or initrd')
    for i in range(0,len(entries),2):
        entry=entries[i]
        if entries[i+1]!=['initrd','/boot/initrd.img-6.12.117+deb13-amd64']:raise ValueError('Unexpected initrd')
        required={'ro','rootfstype=ext4','rootflags=noload','fsck.mode=skip','noresume','console=ttyS0,115200n8','panic=0'}
        roots=[x for x in entry if x.startswith('root=')]
        if (entry[0]!='linux' or len(entry)<3 or entry[1]!='/boot/vmlinuz-6.12.117+deb13-amd64'
            or len(roots)!=1 or not re.fullmatch(r'root=(/dev/sda1|UUID=[0-9a-fA-F]{8}(?:-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12})',roots[0])
            or len(entry)!=3+len(required) or not required<=set(entry) or any(x not in required|set(roots) for x in entry[2:])):
            raise ValueError('Unsafe boot options')
    for line in regular(root,'etc/fstab').read_text().splitlines():
        fields=line.split('#')[0].split()
        if fields and (len(fields)<4 or fields[2]!='tmpfs' or fields[1] not in ('/tmp','/var/tmp')):
            raise ValueError('Unexpected persistent mount')
    if os.path.lexists(root/'.cloudframe-write-probe'):raise ValueError('Reserved marker exists')
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pin')
    parser.add_argument('--root',type=Path)
    args=parser.parse_args()
    legacy=args.pin=='a239968981d1e345c682e2db378f341ec792c4f4a5e80022a789ef496e996806'
    files=check_kit(Path('.local/debian-build-kit' if legacy else '.local/debian-build-kit-v2'),args.pin)
    if args.root:
        if args.root.is_symlink() or os.path.ismount(args.root):raise ValueError('Use an unmounted export')
        check_root(args.root,files)
    print(json.dumps(dict(kitFiles=len(files),exportChecked=bool(args.root),bootAllowed=False)))
