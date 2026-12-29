"""Cross-check both kit generations, source ISO, package plan and guest boot inputs."""
import gzip,json,runpy,shlex,subprocess
from pathlib import Path
from debian.deb822 import Packages
from debian.debfile import DebFile
base=Path(__file__).parent
tree=runpy.run_path(str(base/'check-guest-tree.py'))
guest=runpy.run_path(str(base/'validate-guest.py'))
pins={'debian-build-kit':'a239968981d1e345c682e2db378f341ec792c4f4a5e80022a789ef496e996806',
      'debian-build-kit-v2':'6035853cb4f1f5fa2d6b5cde0b2ac6f4f8ff08555efe3afef31c2555e717278e'}

def require(ok,reason):
    if not ok:raise ValueError(reason)

def pre_layers(rows):
    # Check precedence only. Real configuration and unpack ordering still require APT.
    todo=set(rows)
    ready={}
    layers=[]
    while todo:
        batch=[]
        for name in sorted(todo):
            probe={'Version':rows[name]['Version'],'Pre-Depends':rows[name].get('Pre-Depends','')}
            if not guest['relations']({**ready,name:probe})[1]:batch.append(name)
        require(batch,'Blocked Pre-Depends: '+str(sorted(todo)))
        for name in batch:
            ready[name]={k:rows[name][k] for k in ('Version','Provides') if k in rows[name]}
        todo.difference_update(batch)
        layers.append(batch)
    return layers

def check():
    previous,current=[Path('.local')/name for name in pins]
    old,new=[tree['check_kit'](Path('.local')/name,pin) for name,pin in pins.items()]
    require(old.keys()==new.keys(),'Inventory changed')
    changed=sorted(k for k in old if old[k]!=new[k])
    require(all(k.startswith('templates/') for k in changed),'Unexpected non-template changes')
    for k,h in new.items():
        if k.startswith('templates/'):
            require(tree['digest'](Path('infra/guest')/k.removeprefix('templates/'))==h,'Source drift')
    selected=json.loads((current/'selection.json').read_text())
    require(guest['audit']()==selected,'ISO audit mismatch')
    validation=guest['validate']()
    require(validation==json.loads((current/'validation.json').read_text()) and validation['metadataPassed']
            and all(validation['bootInputs'].values()),'Control data mismatch')
    repo=current/'repo'
    with gzip.open(repo/'Packages.gz','rb') as f:
        records=list(Packages.iter_paragraphs(f,use_apt_pkg=False))
    rows={p['Package']:p for p in records}
    require(len(rows)==len(records)==len(selected['candidates']),'Index count mismatch')
    for candidate in selected['candidates']:
        row=rows[candidate['Package']]
        require(all(row[k]==v for k,v in candidate.items()),'Index mismatch')
        require((repo/row['Filename']).stat().st_size==int(row['Size']),'Size mismatch')
    counts,errors=guest['relations'](rows)
    require(not errors and counts==validation['relationGroups'],'Package relations mismatch')
    def content(name,path):
        pkg=DebFile(str(repo/rows[name]['Filename']))
        try:return pkg.data.tgz().extractfile('./'+path).read().decode()
        finally:pkg.close()
    init=content('initramfs-tools-core','usr/share/initramfs-tools/init')
    require(init.index('\nmount_premount\n')<init.index('\nmountroot\n')<init.index('\nmount_bottom\n')<
            init.index('run_scripts /scripts/init-bottom'),'Unexpected init order')
    linux=content('grub-common','etc/grub.d/10_linux')
    require('root=${linux_root_device_thisversion} ro ${args}' in linux,'Review kernel options')
    cfg=current/'templates/etc/default/grub.d/90-cloudframe.cfg'
    settings=dict(line.split('=',1) for line in shlex.split(cfg.read_text()))
    require(settings['GRUB_TERMINAL']=='serial' and settings['GRUB_DISABLE_RECOVERY']=='true' and
            settings['GRUB_DISABLE_OS_PROBER']=='true' and settings['GRUB_CMDLINE_LINUX_DEFAULT']=='' and
            settings['GRUB_SERIAL_COMMAND']=='serial --unit=0 --speed=115200 --word=8 --parity=no --stop=1',
            'Unexpected GRUB defaults')
    args='ro '+settings['GRUB_CMDLINE_LINUX']
    require(args=='ro rootfstype=ext4 rootflags=noload fsck.mode=skip noresume console=ttyS0,115200n8 panic=0','Kernel defaults')
    for path in (current/'templates/etc').rglob('*'):
        if path.is_file():subprocess.run(['/bin/sh','-n',str(path)],check=True)
    return dict(mode='static validation only',kitPins=pins,filesPerManifest=len(new),changed=changed,
                packages=len(rows),relations=counts,preDependsLayers=pre_layers(rows),kernelOptions=args,
                aptTransactionVerified=False,grubGenerated=False,initramfsGenerated=False,bootAllowed=False)
if __name__=='__main__':print(json.dumps(check(),indent=2))
