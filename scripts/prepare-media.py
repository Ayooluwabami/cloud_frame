"""Print the acquisition plan or verify already staged files. No fetching or extraction."""
import argparse
import hashlib
import json
import re
import runpy
import subprocess
from pathlib import Path

QEMU='mingw-w64-ucrt-x86_64-qemu-11.2.0-1-any.pkg.tar.zst'
PIN='caee131308d9d18c943088ba883c34a86aadd06414e96c1ffc27c1c0dc4af885'
ISO='debian-13.8.0-amd64-netinst.iso'
MSYS='https://repo.msys2.org/mingw/ucrt64/'
DEBIAN='https://cdimage.debian.org/debian-cd/current/amd64/iso-cd/'
VERIFY=runpy.run_path(str(Path(__file__).with_name('verify-debian.py')))['verify']


def plan():
    return dict(mode='offline preparation',sources=[MSYS+QEMU,MSYS+QEMU+'.sig',
                DEBIAN+ISO,DEBIAN+'SHA512SUMS',DEBIAN+'SHA512SUMS.sign'],
                archiveSha256=PIN,portableBundleVerified=False,guestDiskVerified=False,
                provisioningAllowed=False,executionAllowed=False,livePairingAllowed=False)


def archive(folder,keyring,primary):
    if not re.fullmatch('[A-F0-9]{40}',primary):
        raise ValueError('Supply the independently authenticated MSYS2 primary fingerprint')
    pkg=folder/QEMU
    sig=folder/(QEMU+'.sig')
    for path in (pkg,sig,keyring):
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise ValueError('Expected nonempty regular files')
    digest=hashlib.sha256()
    with pkg.open('rb') as source:
        for part in iter(lambda:source.read(1048576),b''):
            digest.update(part)
        if digest.hexdigest()!=PIN:
            raise ValueError('QEMU package SHA-256 mismatch')
        source.seek(0)
        result=subprocess.run(['gpgv','--status-fd','1','--keyring',str(keyring.resolve()),
                               str(sig.resolve()),'-'],stdin=source,capture_output=True,
                              timeout=120,check=True)
    tags=[line.split()[1:] for line in result.stdout.decode('utf8','replace').splitlines()
          if line.startswith('[GNUPG:] ')]
    if any(t and t[0] in {'BADSIG','ERRSIG','REVKEYSIG','EXPSIG','EXPKEYSIG',
                         'KEYEXPIRED','SIGEXPIRED','KEYREVOKED'} for t in tags):
        raise ValueError('Invalid package signature')
    if not any(len(t)==11 and t[0]=='VALIDSIG' and t[-1]==primary
               and t[8] in {'8','9','10'} for t in tags):
        raise ValueError('Unrecognized MSYS2 signer')
    return dict(archive=QEMU,primaryKey=primary,archiveVerified=True)


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--verify',nargs=4,metavar=('DIRECTORY','MSYS_KEYRING','PRIMARY_FINGERPRINT','DEBIAN_KEYRING'))
    args=p.parse_args()
    output=plan()
    if args.verify:
        root,msys,signer,debian=args.verify
        try:
            output['package']=archive(Path(root),Path(msys),signer)
            output['installer']=VERIFY(Path(root)/ISO,Path(debian))
        except (OSError,ValueError,subprocess.SubprocessError) as error:
            p.exit(1,'Media held: '+str(error)+'\n')
    print(json.dumps(output,indent=2))
