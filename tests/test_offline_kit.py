import runpy,unittest,subprocess
from pathlib import Path
check=runpy.run_path('scripts/validate-offline-kit.py')
class OfflineKit(unittest.TestCase):
 def test_precedence(self):
  rows={'shell':{'Version':'1','Provides':'sh'},'app':{'Version':'1','Pre-Depends':'sh | missing'}}
  self.assertEqual(check['pre_layers'](rows),[['shell'],['app']])
  rows['shell']['Pre-Depends']='app'
  with self.assertRaises(ValueError):check['pre_layers'](rows)
 def test_build_hook(self):
  hook=Path('infra/guest/etc/initramfs-tools/hooks/cloudframe').read_text()
  hook=hook.replace('. /usr/share/initramfs-tools/hook-functions','force_load(){ echo "$1"; }; copy_exec(){ echo "$1 $2"; }')
  result=subprocess.run(['/bin/sh','-c',hook],env={'PATH':'/nonexistent'},check=True,capture_output=True,text=True)
  self.assertEqual(result.stdout.splitlines(),['ata_piix','sd_mod','ext4','overlay',
   '/usr/bin/busybox /usr/lib/cloudframe/busybox','/usr/bin/mount /usr/lib/cloudframe/mount'])
if __name__=='__main__':unittest.main()
