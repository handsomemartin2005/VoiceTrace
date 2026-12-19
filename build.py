from pathlib import Path
import json,sys,base64
p=Path(__file__).parent
def read(k):return (p/k).read_text(encoding='utf-8')
def dump(j):return json.dumps(j,ensure_ascii=False,separators=(',',':')).replace('</','<\\/')
def build(personal=None):
 template = (read('app.html')
             .replace('/*PERSONAL_BUILD*/', dump(personal is not None))
             .replace('/*ARCHIVE_CSS*/', read('archive.css'))
             .replace('/*ARCHIVE_JS*/', read('archive.js')))
 return template.replace('/*CSS*/',read('style.css')).replace('/*LEX*/',dump(json.loads(read('labels.json')))).replace('/*PERSONAL*/',dump(personal)).replace('/*WORKER*/','\n;\n'.join(map(read,['dsp.js','enhance.js','align.js','phrases.js','tech.js','high.js','learning/predict.js','coach.js','vocal_review.js','section.js','worker.js']))).replace('/*ENGINE*/','\n;\n'.join(map(read,['align.js','phrases.js','tech.js','high.js','learning/predict.js','learning/browser_train.js','coach.js','vocal_review.js','section.js','studio.js','section_ui.js']))).replace('/*APP*/',read('app.js'))
if __name__=='__main__':
 (p/'index.html').write_text(build(),encoding='utf-8')
 if len(sys.argv)>1:
  d=Path(sys.argv[1]);w=json.loads((d/'timings.json').read_text(encoding='utf-8'))
  (d/'VoiceTrace.html').write_text(build({'a':base64.b64encode((d/'demo.mp3').read_bytes()).decode(),'w':w}),encoding='utf-8')
