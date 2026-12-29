import runpy,unittest
resolve=runpy.run_path('scripts/audit-guest-media.py')['resolve']
class GuestMedia(unittest.TestCase):
 def test_virtual_cycle_and_alternative(self):
  p={'base':{'Pre-Depends':'shell | other, init:any (>= 1)'},'init':{'Depends':'base'},'dash':{'Provides':'shell'}}
  self.assertEqual(resolve(p,['base']),(['base','dash','init'],[]))
 def test_missing(self):
  self.assertEqual(resolve({'a':{'Depends':'missing | absent'}},['a'])[1],[['a','missing | absent']])
if __name__=='__main__':unittest.main()
