from pathlib import Path
import runpy,unittest
stage=runpy.run_path('scripts/stage-portable.py')
verify=runpy.run_path('scripts/verify-portable.py')
class Portable(unittest.TestCase):
 def test_paths(self):
  for name in ['../etc','ucrt64/bin/con.dll','abc\\bad','evil:stream','x/y.','a//b','/absolute']:
   self.assertFalse(stage['safe'](name))
  self.assertTrue(stage['safe'](stage['EXE']))
  self.assertFalse(stage['include']('ucrt64/bin/qemu-img.exe'))
  self.assertTrue(stage['include']('ucrt64/bin/helper.dll'))
 def test_graph(self):
  root=verify['ROOT']
  graph={root:dict(depends=['virtual','library=2'],provides=[]),
         'library':dict(version='2',depends=[],provides=['virtual'])}
  verify['closure'](graph)
  graph['library']['version']='1'
  with self.assertRaises(ValueError):verify['closure'](graph)
  graph.pop('library')
  with self.assertRaises(ValueError):verify['closure'](graph)
if __name__=='__main__':unittest.main()
