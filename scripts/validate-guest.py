"""Static validation of the pinned Debian guest selection. Never mount or install."""
import io,json,operator,runpy
from pathlib import Path
from debian.debfile import DebFile
from debian.deb822 import PkgRelation
from debian.debian_support import Version
audit=runpy.run_path(str(Path(__file__).with_name('audit-guest-media.py')))['audit']
OPS={'<<':operator.lt,'<=':operator.le,'=':operator.eq,'>=':operator.ge,'>>':operator.gt}

def groups(row,key):
    return PkgRelation.parse_relations(row[key]) if row.get(key) else []

def relations(rows):
    providers={}
    for name,row in rows.items():
        providers.setdefault(name,[]).append((name,row['Version']))
        for group in groups(row,'Provides'):
            for item in group:
                version=item['version']
                providers.setdefault(item['name'],[]).append((name,version[1] if version else None))
    def matches(item,exclude=None):
        if item['arch'] or item['restrictions'] or item['archqual'] not in (None,'any','native','amd64'):
            raise ValueError('Unsupported qualifier '+str(item))
        for name,version in providers.get(item['name'],[]):
            if name==exclude:continue
            if not item['version']:return True
            op,wanted=item['version']
            if version and OPS[op](Version(version),Version(wanted)):return True
        return False
    failures=[]
    counts={}
    for name,row in rows.items():
        for key in ('Depends','Pre-Depends','Conflicts','Breaks'):
            positive=key in ('Depends','Pre-Depends')
            for group in groups(row,key):
                counts[key]=counts.get(key,0)+1
                if any(matches(item,None if positive else name) for item in group)!=positive:
                    failures.append(dict(package=name,field=key,relation=PkgRelation.str([group])))
    return counts,failures

def validate():
    rows={}
    files=set()
    config=set()
    hooks=[]
    def inspect(row,data):
        deb=DebFile(fileobj=io.BytesIO(data))
        try:
            ctrl=deb.debcontrol()
            if any(row[k]!=ctrl[k] for k in ('Package','Version','Architecture')):
                raise ValueError('Package identity mismatch')
            rows[row['Package']]=ctrl
            payload=deb.data.tgz()
            for member in payload:
                path=member.name.removeprefix('./')
                if not (member.isfile() or member.islnk()):continue
                files.add(path)
                if path.startswith('boot/config-'):config.update(payload.extractfile(member).read().decode().splitlines())
                if 'initramfs-tools/' in path and ('scripts/' in path or 'hooks/' in path) and member.isfile():
                    if b'overlay' in payload.extractfile(member).read().lower():hooks.append(path)
        finally:deb.close()
    report=audit(inspect)
    if len(rows)!=report['candidateCount']:raise ValueError('Incomplete candidate set')
    counts,errors=relations(rows)
    required=['/ata_piix.ko.xz','/sd_mod.ko.xz','/ext4.ko.xz','/overlay.ko.xz','/i386-pc/normal.mod',
              '/serial-getty@.service','/systemd-shutdown','/update-initramfs','/systemctl']
    checks={suffix:any(p.endswith(suffix) for p in files) for suffix in required}
    for flag in ('CONFIG_SERIAL_8250_CONSOLE=y','CONFIG_TMPFS=y','CONFIG_OVERLAY_FS=m','CONFIG_EXT4_FS=m','CONFIG_ACPI=y'):
        checks[flag]=flag in config
    return dict(packages=len(rows),relationGroups=counts,violations=errors,bootInputs=checks,
        overlayReferences=sorted(hooks),metadataPassed=not errors and not report['unresolvedNames'],
        aptTransactionVerified=False,overlayMounted=False,shutdownVerified=False,bootAllowed=False)

if __name__=='__main__':
    result=validate()
    print(json.dumps(result,indent=2))
    if not result['metadataPassed'] or not all(result['bootInputs'].values()):raise SystemExit(1)
