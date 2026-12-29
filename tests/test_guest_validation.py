import runpy,unittest
relations=runpy.run_path('scripts/validate-guest.py')['relations']
class Relations(unittest.TestCase):
 def test_constraints(self):
  rows={'x':{'Version':'1','Depends':'virtual (>= 1:2.0) | alt','Pre-Depends':'y (>> 2.0~rc1)'},
        'y':{'Version':'2.0','Provides':'virtual (= 1:2.0)'}}
  self.assertFalse(relations(rows)[1])
  rows['y']['Provides']='virtual'
  self.assertEqual(relations(rows)[1][0]['field'],'Depends')
 def test_breaks_and_conflicts(self):
  rows={'a':{'Version':'1','Provides':'alias','Conflicts':'alias, b','Breaks':'b (<< 2)'},'b':{'Version':'1'}}
  self.assertEqual(len(relations(rows)[1]),2)
if __name__=='__main__':unittest.main()
