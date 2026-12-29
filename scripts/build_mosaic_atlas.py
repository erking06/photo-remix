"""Build an offline atlas from the Art Institute of Chicago's CC0 collection.
The site never contacts the collection API. All images are saved as cropped thumbnails."""
import json, io, concurrent.futures, pathlib, time, urllib.request, urllib.parse, subprocess
from PIL import Image, ImageOps
def get(url):
    return subprocess.check_output(['curl','-fsSL','--max-time','12',url])
out=pathlib.Path("dist")
terms=['landscape painting','flowers painting','seascape painting','forest painting','architecture painting','fruit still life','birds painting','animal painting','abstract painting','city street painting','ceramics','mountain painting']
entries={}
for term in terms:
    try:
        j=json.loads(get('https://api.artic.edu/api/v1/artworks/search?'+urllib.parse.urlencode({'q':term,'query[term][is_public_domain]':'true','limit':8,'fields':'id,title,artist_title,image_id,is_public_domain,artwork_type_title,date_display'})))
        for e in j.get('data',[]):
            if e.get('is_public_domain') is True and e.get('image_id') and e.get('id') not in entries:
                entries[e['id']]=e
    except Exception as err: print(term,err,flush=True)
print('Verified public-domain candidates:',len(entries),flush=True)
def dl(e):
    try:
        u='https://www.artic.edu/iiif/2/'+e['image_id']+'/full/112,/0/default.jpg'
        r=get(u)
        im=Image.open(io.BytesIO(r)).convert('RGB')
        if min(im.size)<25:return None
        im=ImageOps.fit(im,(96,96),method=Image.Resampling.LANCZOS)
        e['image_url']=u;e['source_url']='https://www.artic.edu/artworks/'+str(e['id']);e['license']='CC0 / Art Institute of Chicago public domain';return e,im
    except Exception as err: print(e['id'],str(err)[:100],flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
    images=[x for x in ex.map(dl,entries.values()) if x]
if len(images)<28:raise RuntimeError('Too few verified collection images')
cols=12; n=len(images); atlas=Image.new('RGB',(cols*96,((n+cols-1)//cols)*96))
for i,(e,im) in enumerate(images):atlas.paste(im,((i%cols)*96,(i//cols)*96));e['atlas_index']=i
atlas.save(out/'mosaic-atlas.jpg',quality=89,optimize=True)
(out/'mosaic-credits.json').write_text(json.dumps({'source':'Art Institute of Chicago','policy':'https://www.artic.edu/open-access/open-access-images','license':'CC0 1.0 / public domain','tileSize':96,'columns':cols,'count':n,'works':[e for e,_ in images]},indent=2))
print('Atlas complete:',n,'images',flush=True)
