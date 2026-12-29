"""Expand the local mosaic atlas using only collection records marked public domain.
Uses the museum's documented low-resolution IIIF thumbnail sizes at build time.
No API calls run on the published site."""
import json, pathlib, subprocess, urllib.parse, concurrent.futures, io
from PIL import Image, ImageOps
out=pathlib.Path('dist')
old=json.loads((out/'mosaic-credits.json').read_text())
atlas=Image.open(out/'mosaic-atlas.jpg').convert('RGB')
size=old['tileSize'];cols=old['columns']
images=[(e,atlas.crop(((i%cols)*size,(i//cols)*size,(i%cols+1)*size,(i//cols+1)*size))) for i,e in enumerate(old['works'])]
terms=['botanical illustration flowers','butterflies print','birds watercolor','insect illustration','shell drawing','fruit watercolor','Japanese woodblock landscape','flower and bird print','ornamental ceramic vessel','architecture drawing','landscape watercolor','fish print','garden print','seashell print','plant drawing','botanical print','mountain landscape','watercolor flowers','bird illustration','animal drawing']
def get(url):
 return subprocess.check_output(['curl','-fsSL','--max-time','14',url],stderr=subprocess.DEVNULL)
def search(term):
 try:
  url='https://api.artic.edu/api/v1/artworks/search?'+urllib.parse.urlencode({'q':term,'query[term][is_public_domain]':'true','limit':22,'fields':'id,title,artist_title,image_id,is_public_domain,artwork_type_title,date_display'})
  j=json.loads(get(url));return [e for e in j.get('data',[]) if e.get('is_public_domain') is True and e.get('image_id')]
 except Exception as e: print('search skipped',term,str(e)[:80],flush=True);return []
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as ex: results=list(ex.map(search,terms))
existing={e['id'] for e,_ in images};seen=set(existing);candidates=[]
# Round robin to retain subject variety.
for i in range(max(map(len,results))):
 for result in results:
  if i>=len(result):continue
  e=result[i]
  if e['id'] in seen:continue
  seen.add(e['id']);candidates.append(e)
candidates=candidates[:350];print('Additional public-domain candidates',len(candidates),flush=True)
def dl(e):
 try:
  u='https://www.artic.edu/iiif/2/'+e['image_id']+'/full/112,/0/default.jpg'
  im=Image.open(io.BytesIO(get(u))).convert('RGB')
  if min(im.size)<24:return None
  im=ImageOps.fit(im,(size,size),method=Image.Resampling.LANCZOS)
  e.update(image_url=u,source_url='https://www.artic.edu/artworks/'+str(e['id']),license='CC0 / Art Institute of Chicago public domain')
  return e,im
 except Exception:return None
with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
 for i,item in enumerate(ex.map(dl,candidates)):
  if item:images.append(item)
  if (i+1)%50==0:print('Checked',i+1,'new total',len(images),flush=True)
if len(images)<220:raise RuntimeError('Insufficient new collection images; old atlas retained.')
cols=20;atlas=Image.new('RGB',(cols*size,((len(images)+cols-1)//cols)*size))
for i,(e,im) in enumerate(images):atlas.paste(im,((i%cols)*size,(i//cols)*size));e['atlas_index']=i
atlas.save(out/'mosaic-atlas.jpg',quality=89,optimize=True)
credits={'source':'Art Institute of Chicago','policy':'https://api.artic.edu/docs/','license':'CC0 1.0 / public domain','tileSize':size,'columns':cols,'count':len(images),'works':[e for e,_ in images]}
(out/'mosaic-credits.json').write_text(json.dumps(credits,indent=2))
(out/'mosaic-index.js').write_text('window.MOSAIC_CATALOG='+json.dumps({'tileSize':size,'columns':cols,'works':[{'id':e['id']} for e,_ in images]},separators=(',',':'))+';\n')
print('Atlas complete',len(images),'unique works',flush=True)
