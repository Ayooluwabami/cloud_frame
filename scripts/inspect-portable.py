"""Static import inventory only. Requires objdump and prior verified ZIP receipt."""
import sys,zipfile,subprocess,tempfile,re,json,hashlib
from pathlib import Path
root=Path(sys.argv[1])
p=root/'CloudFrame-QEMU-UCRT64.zip'
receipt=json.load(open(root/'portable-receipt.json'))
with p.open('rb') as f:
 if hashlib.file_digest(f,'sha256').hexdigest()!=receipt['zipSha256']:raise ValueError('Unexpected ZIP digest')
with zipfile.ZipFile(p) as z, tempfile.TemporaryDirectory(dir=root) as td:
 files={s.lower().split('/')[-1]:s for s in z.namelist() if s.lower().startswith('ucrt64/bin/')}
 todo=['qemu-system-x86_64.exe']
 visited={}
 external=set()
 while todo:
  k=todo.pop()
  if k in visited:continue
  if k not in files:
   external.add(k)
   continue
  obj=Path(td)/'object.bin'
  obj.write_bytes(z.read(files[k]))
  deps=re.findall(r'DLL Name:\s*(\S+)',subprocess.check_output(['objdump','-p',str(obj)],text=True,errors='replace'))
  visited[k]=[s.lower() for s in deps]
  todo.extend(visited[k])
 print(len(visited),'binaries inspected')
 print(sorted(s for s in external if not s.startswith('api-ms-win-')))
 (root/'static-imports.json').write_text(json.dumps(dict(bundled=visited,external=sorted(external),executed=False),indent=2))
