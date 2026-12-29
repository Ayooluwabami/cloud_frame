"""Mac fixture tests. Mount commands are never invoked."""
import hashlib,json,os,runpy,shutil,subprocess,tempfile,unittest
from pathlib import Path
check=runpy.run_path('scripts/check-guest-tree.py')
templates=Path('infra/guest')
scripts=templates/'etc/initramfs-tools/scripts'
class GuestKit(unittest.TestCase):
 def setUp(self):
  td=tempfile.TemporaryDirectory()
  self.addCleanup(td.cleanup)
  self.root=Path(td.name)
 def test_syntax(self):
  for p in templates.rglob('*'):
   if not p.is_file():continue
   subprocess.run(['sh','-n',p],check=True)
   if p.name=='cloudframe':subprocess.run(['sh',p,'prereqs'],check=True)
 def test_overlay_logic(self):
  # Run the hook with only shell builtins and fixture-backed awk. No root paths are touched.
  source=(scripts/'local-bottom/cloudframe').read_text()
  source=source.replace('while :; do sleep 60; done','exit 86')
  source=source.replace('/usr/lib/cloudframe/busybox "$@"','stub "$@"').replace('/usr/lib/cloudframe/mount','stub mount')
  source=source.replace('/proc/self/mountinfo','mountinfo').replace('/root/','./root/').replace('base=/run/cloudframe','base=run/cloudframe')
  (self.root/'root').mkdir()
  (self.root/'run/cloudframe/ram/upper').mkdir(parents=True)
  stub="""
rootmnt=/root
stub() {
 case "$1" in
 awk) shift; /usr/bin/awk "$@";;
 mount)
   case "$*" in
    *move*) echo '3 1 8:1 / run/cloudframe/lower ro - ext4 /dev/sda1 ro' > mountinfo;;
    *tmpfs*) echo '4 1 0:3 / run/cloudframe/ram rw - tmpfs tmpfs rw' >> mountinfo;;
    *overlay*) [ "$MODE" != mountfail ] || return 1
     echo '5 1 0:4 / /root rw - overlay overlay rw' >> mountinfo;;
   esac;;
 touch) if [ "$MODE" != misplaced ]; then : > run/cloudframe/ram/upper/.cloudframe-write-probe; fi;;
 mkdir|rm) return 0;;
 *) exit 99;;
 esac
}
"""
  for mode in ['misplaced','mountfail','writable','ok']:
   flags='rw' if mode=='writable' else 'ro'
   (self.root/'mountinfo').write_text(f'1 0 8:1 / /root {flags} - ext4 /dev/sda1 ro\n2 0 0:2 / /run rw - tmpfs tmpfs rw\n')
   result=subprocess.run(['/bin/sh','-c',stub+source],cwd=self.root,env={'PATH':'/nonexistent','MODE':mode},capture_output=True,timeout=3)
   self.assertEqual(result.returncode,0 if mode=='ok' else 86,(mode,result.stderr))
   self.assertEqual(b'OVERLAY_READY' in result.stdout,mode=='ok')
 def test_premount(self):
  p=(scripts/'local-premount/cloudframe').read_text().replace('/sys/class/block/','./').replace('while :; do sleep 60; done','exit 86')
  for name in ['sda','sda1']:
   (self.root/name).mkdir()
   (self.root/name/'ro').write_text('1\n')
  env=dict(ROOT='/dev/sda1',rootmnt='/root',readonly='y',ROOTFLAGS='-o noload',fastboot='y',ROOTFSTYPE='ext4',PATH='/nonexistent')
  for patch in [{},{'ROOT':'/dev/sdb1'},{'readonly':'n'},{'ROOTFLAGS':''},{'fastboot':'n'}]:
   r=subprocess.run(['/bin/sh','-c',p],cwd=self.root,env={**env,**patch},capture_output=True,timeout=3)
   self.assertEqual(r.returncode,86 if patch else 0,r.stderr)
  uuid='UUID=12345678-abcd-abcd-abcd-123456789abc'
  for device in ['/dev/sda1','/dev/sdb1','']:
   stub='blkid(){ echo "' + device + '"; }' + chr(10)
   r=subprocess.run(['/bin/sh','-c',stub+p],cwd=self.root,env={**env,'ROOT':uuid},capture_output=True,timeout=3)
   self.assertEqual(r.returncode,0 if device=='/dev/sda1' else 86,r.stderr)
  (self.root/'sda'/'ro').write_text('0\n')
  self.assertEqual(subprocess.run(['/bin/sh','-c',p],cwd=self.root,env=env,capture_output=True,timeout=3).returncode,86)
 def test_tree(self):
  files={}
  for p in templates.rglob('*'):
   if p.is_file():
    rel=p.relative_to(templates)
    files['templates/'+str(rel)]=check['digest'](p)
    (self.root/rel).parent.mkdir(parents=True,exist_ok=True)
    shutil.copy(p,self.root/rel)
  for name in ['boot/vmlinuz-6.12.117+deb13-amd64','boot/initrd.img-6.12.117+deb13-amd64','usr/lib/systemd/systemd','usr/lib/systemd/systemd-shutdown','boot/grub/grub.cfg','etc/fstab']:
   p=self.root/name;p.parent.mkdir(exist_ok=True,parents=True);p.write_text('# fixture')
  cfg=self.root/'boot/grub/grub.cfg'
  cfg.write_text('serial --unit=0 --speed=115200 --word=8 --parity=no --stop=1\nterminal_input serial\nterminal_output serial\nlinux /boot/vmlinuz-6.12.117+deb13-amd64 root=/dev/sda1 ro rootfstype=ext4 rootflags=noload fsck.mode=skip noresume console=ttyS0,115200n8 panic=0\ninitrd /boot/initrd.img-6.12.117+deb13-amd64')
  check['check_root'](self.root,files)
  good=cfg.read_text()
  for bad in [good+'\nlinux /unpaired',good.replace('terminal_input serial','terminal_input console'),good.replace(' ro ',' ro ro '),good.replace('root=/dev/sda1','root=UUID='+'-'*36)]:
   cfg.write_text(bad)
   with self.assertRaises(ValueError):check['check_root'](self.root,files)
  cfg.write_text(good)
  (self.root/'etc/fstab').write_text('UUID=x / ext4 rw 0 1')
  with self.assertRaises(ValueError):check['check_root'](self.root,files)
  (self.root/'etc/fstab').write_text('')
  cfg.write_text(cfg.read_text().replace(' ro ', ' ro rw '))
  with self.assertRaises(ValueError):check['check_root'](self.root,files)
 def test_tamper(self):
  (self.root/'selection.json').write_text('{"candidates":[]}')
  manifest=self.root/'manifest.json'
  manifest.write_text(json.dumps({'selection.json':check['digest'](self.root/'selection.json')}))
  pin=check['digest'](manifest)
  (self.root/'selection.json').write_text('changed')
  with self.assertRaises(ValueError):check['check_kit'](self.root,pin)
if __name__=='__main__':unittest.main()
