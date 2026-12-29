import hashlib,runpy,unittest,tempfile,subprocess
from pathlib import Path
from unittest.mock import patch
mod=runpy.run_path('scripts/verify-debian.py')
class Verify(unittest.TestCase):
 def setUp(self):
  tmp=tempfile.TemporaryDirectory()
  self.addCleanup(tmp.cleanup)
  d=Path(tmp.name)
  self.iso=d/'debian-13.1.0-amd64-netinst.iso'
  self.key=d/'key.gpg'
  self.man=d/'SHA512SUMS'
  for f in [self.iso,self.key,d/'SHA512SUMS.sign']: f.write_bytes(b'fixture')
  self.man.write_text(hashlib.sha512(b'fixture').hexdigest()+'  '+self.iso.name+'\n')
  self.status='[GNUPG:] VALIDSIG F 2026-01-01 1 0 4 0 1 10 00 '+sorted(mod['KEYS'])[0]
 def verify(self):
  with patch('subprocess.run',return_value=subprocess.CompletedProcess([],0,self.status.encode())):
   return mod['verify'](self.iso,self.key)
 def test_digest(self):
  self.assertFalse(self.verify()['provisioningAllowed'])
  self.iso.write_bytes(b'changed')
  with self.assertRaises(ValueError):self.verify()
 def test_duplicate(self):
  self.man.write_bytes(self.man.read_bytes()*2)
  with self.assertRaises(ValueError):self.verify()
 def test_real_gpgv_rejects_invalid(self):
  with self.assertRaises(subprocess.CalledProcessError):mod['verify'](self.iso,self.key)
 def test_untrusted(self):
  self.status=self.status.rsplit(' ',1)[0]+' F41D30342F3546695F65C66942468F4009EA8AC3'
  with self.assertRaises(ValueError):self.verify()
if __name__=='__main__':unittest.main()
