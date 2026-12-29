"""Offline Debian installation media integrity check. No download or execution."""
import argparse
import hashlib
import json
import re
import subprocess
from pathlib import Path

# Debian CD keys published at https://www.debian.org/CD/verify
KEYS = {'DF9B9C49EAA9298432589D76DA87E80D6294BE9B',
        '10460DAD76165AD81FBC0CE9988021A964E6EA7D'}


def signer(status):
    tags = [line.split()[1:] for line in status.splitlines()
            if line.startswith('[GNUPG:] ')]
    if any(t and t[0] in {'BADSIG','ERRSIG','REVKEYSIG','EXPSIG','EXPKEYSIG',
                          'KEYEXPIRED','SIGEXPIRED','KEYREVOKED'} for t in tags):
        raise ValueError('Invalid or expired signature')
    for t in tags:
        if len(t) == 11 and t[0] == 'VALIDSIG' and t[-1] in KEYS and t[8] in {'8','9','10'}:
            return t[-1]
    raise ValueError('No pinned Debian CD signature')


def verify(image, keyring):
    if not re.fullmatch(r'debian-[0-9]+(?:\.[0-9]+){1,2}-amd64-netinst\.iso', image.name):
        raise ValueError('Expected a versioned Debian amd64 netinst ISO')
    manifest = image.with_name('SHA512SUMS')
    signature = image.with_name('SHA512SUMS.sign')
    for path in (image, keyring, manifest, signature):
        if path.is_symlink() or not path.is_file() or not path.stat().st_size:
            raise ValueError('Expected nonempty regular files')
    if manifest.stat().st_size > 4194304:
        raise ValueError('Manifest too large')
    data = manifest.read_bytes()
    result = subprocess.run(['gpgv','--status-fd','1','--keyring',str(keyring.resolve()),
                             str(signature.resolve()),'-'], input=data, capture_output=True,
                            check=True, timeout=30)
    fingerprint = signer(result.stdout.decode('utf-8','replace'))
    matches = re.findall(rb'^([a-fA-F0-9]{128}) [ *]'+re.escape(image.name.encode())+rb'$',
                         data, re.MULTILINE)
    if len(matches) != 1:
        raise ValueError('Expected exactly one matching image')
    with image.open('rb') as stream:
        digest = hashlib.sha512()
        for block in iter(lambda: stream.read(1048576), b''):
            digest.update(block)
    if digest.hexdigest() != matches[0].decode().lower():
        raise ValueError('SHA512 mismatch')
    return dict(image=image.name,sha512=digest.hexdigest(),primaryKey=fingerprint,
                integrityVerified=True,bootVerified=False,provisioningAllowed=False)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('image', type=Path)
    parser.add_argument('keyring', type=Path)
    args = parser.parse_args()
    try:
        print(json.dumps(verify(args.image, args.keyring),indent=2))
    except (OSError, ValueError, subprocess.SubprocessError) as error:
        parser.exit(1, 'Verification failed: '+str(error)+'\n')
