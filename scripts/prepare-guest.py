"""Build a local package repository and guest templates only. Never create devices or a guest."""
import gzip,hashlib,json,os,runpy,shutil,sys,tempfile
from pathlib import Path
lib=runpy.run_path(str(Path(__file__).with_name('validate-guest.py')))
SOURCE=Path('infra/guest')
OUTPUT=Path('.local/debian-build-kit-v2')
def digest(p):
    with p.open('rb') as f:return hashlib.file_digest(f,'sha256').hexdigest()

def prepare():
    if OUTPUT.exists() or OUTPUT.is_symlink():raise ValueError('Use a new output directory')
    os.umask(0o077)
    report=lib['validate']()
    if not report['metadataPassed'] or not all(report['bootInputs'].values()):raise ValueError('Media validation failed')
    with tempfile.TemporaryDirectory(dir=OUTPUT.parent) as tmp:
        kit=Path(tmp)/'kit'
        repo=kit/'repo'
        repo.mkdir(parents=True)
        names=[]
        def stage(row,data):
            target=repo/row['Filename']
            if '..' in target.parts or not target.is_relative_to(repo) or not target.name.endswith('.deb'):raise ValueError('Package path')
            target.parent.mkdir(parents=True,exist_ok=True)
            with target.open('xb') as f:f.write(data)
            if digest(target)!=row['SHA256']:raise ValueError('Staging mismatch')
            names.append(row['Package'])
        record=lib['audit'](stage)
        if record['unresolvedNames'] or len(names)!=report['packages']:raise ValueError('Incomplete selection')
        index=lib['audit'].__globals__['read']('dists/trixie/main/binary-amd64/Packages.gz')
        blocks=[block for block in gzip.decompress(index).split(b'\n\n') if
                block.split(b'\n')[0] in {('Package: '+n).encode() for n in names}]
        if len(blocks)!=len(names):raise ValueError('Index mismatch')
        (repo/'Packages.gz').write_bytes(gzip.compress(b'\n\n'.join(blocks)+b'\n\n',mtime=0))
        (kit/'selection.json').write_text(json.dumps(record,indent=2))
        (kit/'validation.json').write_text(json.dumps(report,indent=2))
        shutil.copytree(SOURCE,kit/'templates')
        files={str(p.relative_to(kit)):digest(p) for p in sorted(kit.rglob('*')) if p.is_file()}
        (kit/'manifest.json').write_text(json.dumps(files,indent=2)+'\n')
        print('Manifest SHA256',digest(kit/'manifest.json'))
        kit.rename(OUTPUT)
        print(len(names),'staged Debian packages. No guest created.')
if __name__=='__main__':prepare()
