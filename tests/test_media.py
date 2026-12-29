import hashlib,runpy,subprocess,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
m=runpy.run_path('scripts/prepare-media.py')
class Media(unittest.TestCase):
 def setUp(self):
  tmp=tempfile.TemporaryDirectory()
  self.addCleanup(tmp.cleanup)
  self.root=Path(tmp.name)
  self.key=self.root/'msys.gpg'
  self.pkg=self.root/m['QEMU']
  self.primary='A'*40
  for f in [self.key,self.pkg,self.root/(m['QEMU']+'.sig')]:f.write_bytes(b'fixture')
 def check(self,primary):
  status=('[GNUPG:] VALIDSIG F 2026-01-01 1 0 4 0 1 10 00 '+primary).encode()
  with patch.dict(m['archive'].__globals__,PIN=hashlib.sha256(b'fixture').hexdigest()),patch('subprocess.run',return_value=subprocess.CompletedProcess([],0,status)):
   return m['archive'](self.root,self.key,self.primary)
 def test_plan(self):
  with patch('subprocess.run') as run:
   result=m['plan']()
   run.assert_not_called()
   self.assertEqual(len(result['sources']),5)
   self.assertFalse(any(v is True for v in result.values()))
 def test_pin(self):
  with self.assertRaisesRegex(ValueError,'SHA-256'):m['archive'](self.root,self.key,self.primary)
 def test_signer(self):
  self.assertTrue(self.check(self.primary)['archiveVerified'])
  with self.assertRaises(ValueError):self.check('B'*40)
 def test_missing(self):
  self.pkg.unlink()
  with self.assertRaises(ValueError):self.check(self.primary)
if __name__=='__main__':unittest.main()
