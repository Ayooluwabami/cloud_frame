"""Create a private, non-installed Windows runtime ZIP from verified packages only."""
import hashlib, io, json, re, runpy, tarfile, zipfile
from pathlib import Path
from compression import zstd
import sys

verify=runpy.run_path(str(Path(__file__).with_name('verify-portable.py')))['verify']
EXE='ucrt64/bin/qemu-system-x86_64.exe'

def include(name):
    return (name==EXE or name.startswith(('ucrt64/share/qemu/','ucrt64/share/licenses/',
            'ucrt64/lib/qemu/','ucrt64/share/seabios/','ucrt64/share/edk2/'))
            or (name.startswith('ucrt64/bin/') and name.lower().endswith('.dll')))

def safe(name):
    return all(re.fullmatch(r'[A-Za-z0-9_+.,@() ~-]+',part) and not part.endswith((' ','.'))
               and part.split('.')[0].upper() not in {'AUX','CON','PRN','NUL',
                 *('COM'+str(i) for i in range(10)),*('LPT'+str(i) for i in range(10))}
               for part in name.split('/'))

def stage(root):
    report=verify(root)
    records={}
    out=root/'CloudFrame-QEMU-UCRT64.zip'
    partial=out.with_suffix('.partial.zip')
    if out.exists():raise FileExistsError(out)
    with zipfile.ZipFile(partial,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=4) as bundle:
        for name,pkg in report['packages'].items():
            blob=(root/pkg['file']).read_bytes()
            if hashlib.sha256(blob).hexdigest()!=pkg['sha256']:raise ValueError('Archive changed')
            with zstd.open(io.BytesIO(blob),'rb') as stream,tarfile.open(fileobj=stream,mode='r|') as tar:
                for member in tar:
                    f=member.name
                    if member.isdir() or not include(f):continue
                    if not member.isfile() or not safe(f) or f.casefold() in records or member.size>256*1024**2:
                        raise ValueError('Unsafe or duplicate runtime entry '+f)
                    data=tar.extractfile(member).read()
                    if f==EXE and (data[:2]!=b'MZ' or data[int.from_bytes(data[60:64],'little'):][:6]!=b'PE\0\0d\x86'):
                        raise ValueError('Expected an AMD64 PE header')
                    records[f.casefold()]=dict(path=f,package=name,sha256=hashlib.sha256(data).hexdigest())
                    bundle.writestr(f,data)
    if EXE not in records or 'ucrt64/bin/libncursesw6.dll' not in records or not any(k.endswith('/bios-256k.bin') for k in records):
        raise ValueError('Missing QEMU or PC firmware')
    with zipfile.ZipFile(partial) as check:
        for row in records.values():
            if hashlib.sha256(check.read(row['path'])).hexdigest()!=row['sha256']:raise ValueError(row['path'])
    partial.rename(out)
    with out.open('rb') as f:report['zipSha256']=hashlib.file_digest(f,'sha256').hexdigest()
    report.update(runtimeFiles=list(records.values()),exeSha256=records[EXE]['sha256'],
                  firmwarePresent=True,executionAllowed=False)
    (root/'portable-receipt.json').write_text(json.dumps(report,indent=2))
    print('Verified packages:',report['packagesChecked'],'ZIP entries:',len(records),'ZIP SHA256:',report['zipSha256'])

if __name__=='__main__':stage(Path(sys.argv[1]))
