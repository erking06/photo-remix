/* v17: preserve original background; crisp native pixel preview */
(function(){
'use strict';
// Browser-local graphic portrait treatments. TensorFlow.js computes the pixel
// representation, smoothing and edges; these presets are deterministic, not learned.
let avatarRuntime;
async function ensureAvatarRuntime(report=()=>{}){
 if(avatarRuntime)return avatarRuntime;
 avatarRuntime=(async()=>{
  const add=src=>new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=src;s.onload=resolve;s.onerror=()=>reject(Error('Could not load local image engine'));document.head.appendChild(s)});
  if(!window.tf){report('Loading local image engine…');await add('./vendor/tf-4.22.0.min.js')}
  if(!tf.wasm)await add('./vendor/tf-backend-wasm.min.js');
  if(tf.getBackend()!=='wasm'){tf.wasm.setWasmPaths('./vendor/');if(!await tf.setBackend('wasm'))throw Error('Could not start local image engine')}
  await tf.ready();return tf;
 })().catch(e=>{avatarRuntime=null;throw e});return avatarRuntime
}
const avatarCanvas=(w,h=w)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c}
const cap=(v,min=0,max=255)=>Math.max(min,Math.min(max,v));
const mix=(a,b,t)=>a+(b-a)*t;
function luminance(r,g,b){return r*.2126+g*.7152+b*.0722}
function cropTo(canvas,img,nearest=false){const w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,s=Math.max(canvas.width/w,canvas.height/h);const c=canvas.getContext('2d',{willReadFrequently:true});c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.imageSmoothingEnabled=!nearest;c.imageSmoothingQuality='high';c.drawImage(img,(canvas.width-w*s)/2,(canvas.height-h*s)/2,w*s,h*s)}
function connectedLight(data,n){
 const mark=new Uint8Array(n*n),queue=new Uint32Array(n*n);let h=0,t=0;const add=i=>{if(i<0||i>=mark.length||mark[i])return;let k=i*4,min=Math.min(data[k],data[k+1],data[k+2]),max=Math.max(data[k],data[k+1],data[k+2]);if(min<238||max-min>18)return;mark[i]=1;queue[t++]=i};
 for(let i=0;i<n;i++){add(i);add(n*(n-1)+i);add(i*n);add(i*n+n-1)}while(h<t){const i=queue[h++];if(i%n>0)add(i-1);if(i%n<n-1)add(i+1);add(i-n);add(i+n)}const corners=[0,n-1,(n-1)*n,n*n-1].reduce((sum,i)=>sum+mark[i],0);let borders=[0,0,0,0];for(let i=0;i<n;i++){borders[0]+=mark[i];borders[1]+=mark[(n-1)*n+i];borders[2]+=mark[i*n];borders[3]+=mark[i*n+n-1]}return corners>=3&&borders.filter(x=>x>n*.55).length>=3&&t>n*n*.08?mark:null;
}
let portraitMaskModel=null;
async function portraitMatte(source,n,report){
 // A compact pretrained MediaPipe segmentation model identifies the person.
 // It runs on the same local TensorFlow.js runtime. Skip replacement rather than
 // cut into a face or alter an unsuitable image when the mask is not confident.
 try{
  report('Finding portrait foreground…');
  if(!portraitMaskModel)portraitMaskModel=await tf.loadGraphModel('./avatar-models/model.json');
  const size=256,c=avatarCanvas(size);cropTo(c,source);
  const mask=tf.tidy(()=>{const t=tf.browser.fromPixels(c).toFloat().div(255).expandDims(0);return tf.slice(portraitMaskModel.predict(t),[0,0,0,1],[1,size,size,1]).reshape([size,size])});
  let p;try{p=await mask.data()}finally{mask.dispose()}
  let core=0,back=0,center=0,count=0,uncertain=0;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){const v=p[y*size+x];if(!Number.isFinite(v))return null;if(v>.93)core++;if(v<.06)back++;if(v>.18&&v<.82)uncertain++;if(x>96&&x<160&&y>72&&y<170){center+=v;count++}}
  if(core<p.length*.09||back<p.length*.05||center/count<.82||uncertain>p.length*.22)return null;
  const out=new Float32Array(n*n),scale=size/n;
  for(let y=0;y<n;y++){const sy=cap((y+.5)*scale-.5,0,size-1),iy=Math.floor(sy),iy2=Math.min(iy+1,size-1),dy=sy-iy;for(let x=0;x<n;x++){const sx=cap((x+.5)*scale-.5,0,size-1),ix=Math.floor(sx),ix2=Math.min(ix+1,size-1),dx=sx-ix;const v=mix(mix(p[iy*size+ix],p[iy*size+ix2],dx),mix(p[iy2*size+ix],p[iy2*size+ix2],dx),dy);let a=cap((v-.38)/.50,0,1);out[y*n+x]=a*a*(3-2*a)}}
  return out;
 }catch(e){console.warn('Portrait separation unavailable; preserving original scene.');return null}
}
function backdropAt(id,x,y,n){
 const dx=(x-n*.50)/n,dy=(y-n*.48)/n,dist=Math.sqrt(dx*dx+dy*dy);
 if(id==='pixel')return dist<.458?[112,202,188]:[49,89,119];
 const ring=dist>.408&&dist<.419,inside=dist<.408;
 const base=ring?[249,245,223]:inside?[250,220,147]:[26,71,89];
 const rays=Math.cos(Math.atan2(dy,dx)*18),dotX=(x%18)-9,dotY=(y%18)-9;
 let shade=inside?1-(dist/.408)*.045:1+(rays>0?.065:-.035);
 if(!ring&&dotX*dotX+dotY*dotY<(inside?3.3:7.0))shade*=inside?.935:.83;
 return base.map(c=>cap(c*shade));
}
function outputImage(c,data){c.getContext('2d').putImageData(data,0,0);return c}
async function makeGraphicAvatar(source,id,strength=1,report=()=>{},settings={}){
 await ensureAvatarRuntime(report);
 const pixel=id==='pixel',grid=[96,128,160].includes(Number(settings.pixelSize))?Number(settings.pixelSize):160;const n=pixel?grid:1024,input=avatarCanvas(n);cropTo(input,source,pixel);const ctx=input.getContext('2d',{willReadFrequently:true}),raw=ctx.getImageData(0,0,n,n),d=raw.data;const plain=connectedLight(d,n);const replace=settings.background==='graphic'||settings.background==='white';const bg=replace?plain:null;const matte=replace&&!bg?await portraitMatte(source,n,report):null;
 report('Creating your avatar…');
 // Compute local contrast, blurred colors and edge strengths directly from image tensors.
 const [soft,edges]=tf.tidy(()=>{
  const img=tf.browser.fromPixels(input).toFloat().div(255).expandDims();
  const blur=tf.avgPool(img,id==='pixel'?3:plain?5:11,1,'same').squeeze([0]);
  const lum=img.mul(tf.tensor1d([.2126,.7152,.0722])).sum(3).expandDims(3);
  const gx=tf.conv2d(lum,tf.tensor4d([-1,0,1,-2,0,2,-1,0,1],[3,3,1,1]),1,'same');
  const gy=tf.conv2d(lum,tf.tensor4d([-1,-2,-1,0,0,0,1,2,1],[3,3,1,1]),1,'same');
  return [blur,tf.sqrt(gx.square().add(gy.square())).squeeze()];
 });
 try{
  const colors=await soft.data(),edge=await edges.data(), out=ctx.createImageData(n,n),o=out.data;
  for(let i=0;i<n*n;i++){
   const k=i*4,x=i%n,y=Math.floor(i/n),j=i*3;
   const e=(x<3||x>=n-3||y<3||y>=n-3)?0:edge[i];
   // Preserve details at strong edges, smooth only the flat interior of regions.
   const sm=id==='pixel'?0:(bg?.[i]?0:(plain ? .64 : .88)*(1-cap(e*1.3,0,1)));
   const r=mix(d[k],colors[j]*255,sm),g=mix(d[k+1],colors[j+1]*255,sm),b=mix(d[k+2],colors[j+2]*255,sm);
   let l=luminance(r,g,b)/255,v;
   if(id==='pixel'){
    // 160x160 grid, about 20% finer than the prior 128 grid.
    const lc=cap((l-.035)*1.10,0,1),s=1.17;
    // No antialias blur or averaged source samples. Reduce colors into distinct bands.
    v=[r,g,b].map(c=>cap(Math.round(cap((c-l*255)*s+lc*255)/24)*24));

   }else{
    // Sharper comic ink, rich but natural colors, and subtle cel-style shading.
    // Already illustrated faces have no extra dot texture and retain their line work.
    const t=cap((l-.035)*1.07,0,1),steps=plain?10:9,q=Math.round(t*steps)/steps;
    const lum0=l*255,contrast=mix(t,q,plain ? .58 : .76)*248+3;
    v=[r,g,b].map(c=>cap((c-lum0)*1.20+contrast));
    const outlines=cap((e-.22)*1.05,0,.58);
    v=v.map((c,k)=>mix(c,[24,24,36][k],outlines));
   }
   // Replace only confident background pixels and avoid white matte fringes.
   let a=bg?.[i]?0:matte?matte[i]:1;
   if(bg&&!bg[i]&&a===1){const isEdge=(x>0&&bg[i-1])||(x<n-1&&bg[i+1])||(y>0&&bg[i-n])||(y<n-1&&bg[i+n]);if(isEdge&&Math.min(d[k],d[k+1],d[k+2])>165){a=cap((255-Math.min(d[k],d[k+1],d[k+2]))/90,0,1);}}
   if(!replace&&plain?.[i])v=[d[k],d[k+1],d[k+2]];
   if(a<1){
    let b=settings.background==='white'?[255,255,255]:backdropAt(id,x,y,n);
    if(id==='comic'&&settings.background==='graphic'&&(bg||matte)){
      const fg=(xx,yy)=>{if(xx<0||xx>=n||yy<0||yy>=n)return 0;const q=yy*n+xx;return bg?1-bg[q]:matte[q]};
      // A narrow illustrated silhouette stroke and offset deep-blue print shadow.
      const stroke=Math.max(fg(x-3,y),fg(x+3,y),fg(x,y-3),fg(x,y+3),fg(x-2,y-2),fg(x+2,y+2));
      const shadow=fg(x-11,y-13);
      if(shadow>.6)b=b.map((c,j)=>mix(c,[34,52,60][j],.52*shadow));
      if(stroke>.65)b=b.map((c,j)=>mix(c,[32,35,43][j],.70*stroke));
    }
    v=v.map((c,j)=>mix(b[j],c,a))
   }
   const amount=strength;
   for(let c=0;c<3;c++)o[k+c]=cap(mix(d[k+c],v[c],amount));o[k+3]=255;
  }
  outputImage(input,out);const final=avatarCanvas(1024),gx=final.getContext('2d');gx.imageSmoothingEnabled=id!=='pixel';gx.imageSmoothingQuality='high';gx.drawImage(input,0,0,1024,1024);if(pixel)final.pixelPreview=input;final.backgroundRetained=replace&&!bg&&!matte;return final;
 }finally{soft.dispose();edges.dispose()}
}
window.makeGraphicAvatar=makeGraphicAvatar;

})();
window.MOSAIC_CATALOG={"tileSize":96,"columns":20,"works":[{"id":91415},{"id":4717},{"id":269223},{"id":192263},{"id":222711},{"id":222697},{"id":222710},{"id":222712},{"id":68769},{"id":138},{"id":27992},{"id":16568},{"id":66042},{"id":87088},{"id":14655},{"id":100829},{"id":81557},{"id":495},{"id":16776},{"id":16791},{"id":81540},{"id":16794},{"id":180711},{"id":16831},{"id":44017},{"id":28146},{"id":109926},{"id":53058},{"id":95993},{"id":11},{"id":181453},{"id":4770},{"id":9},{"id":57048},{"id":57051},{"id":65509},{"id":156538},{"id":57050},{"id":57049},{"id":64001},{"id":156596},{"id":44892},{"id":16549},{"id":120154},{"id":94126},{"id":94841},{"id":64724},{"id":22857},{"id":84709},{"id":23333},{"id":62042},{"id":59847},{"id":146701},{"id":898},{"id":97910},{"id":97907},{"id":111377},{"id":91765},{"id":18845},{"id":20278},{"id":91279},{"id":18841},{"id":87117},{"id":86148},{"id":20684},{"id":16584},{"id":81551},{"id":97681},{"id":55621},{"id":27954},{"id":30361},{"id":65427},{"id":246},{"id":181},{"id":158},{"id":164},{"id":166},{"id":253},{"id":614},{"id":4783},{"id":20579},{"id":76571},{"id":81546},{"id":883},{"id":81505},{"id":27027},{"id":1584},{"id":9415},{"id":76816},{"id":129318},{"id":157117},{"id":87008},{"id":67306},{"id":196336},{"id":20529},{"id":110767},{"id":14687},{"id":143682},{"id":14488},{"id":632},{"id":180921},{"id":11106},{"id":18307},{"id":76077},{"id":6488},{"id":144340},{"id":23119},{"id":189152},{"id":6655},{"id":38930},{"id":23773},{"id":1588},{"id":61494},{"id":1955},{"id":18298},{"id":1890},{"id":191},{"id":196352},{"id":16733},{"id":6652},{"id":34116},{"id":49452},{"id":1943},{"id":54125},{"id":75957},{"id":191961},{"id":16629},{"id":25183},{"id":1908},{"id":161},{"id":196393},{"id":874},{"id":6658},{"id":43060},{"id":86236},{"id":1580},{"id":189715},{"id":628},{"id":140594},{"id":89524},{"id":185},{"id":196375},{"id":4},{"id":21085},{"id":109310},{"id":80089},{"id":185828},{"id":1897},{"id":14490},{"id":185905},{"id":29253},{"id":24800},{"id":21313},{"id":245},{"id":104408},{"id":90048},{"id":65},{"id":110507},{"id":5519},{"id":77732},{"id":224215},{"id":1601},{"id":3665},{"id":80510},{"id":157123},{"id":87005},{"id":6323},{"id":196348},{"id":795},{"id":14586},{"id":191599},{"id":77816},{"id":159744},{"id":1587},{"id":105105},{"id":213882},{"id":189775},{"id":182381},{"id":77328},{"id":172},{"id":196356},{"id":68792},{"id":4796},{"id":133456},{"id":150828},{"id":41974},{"id":5006},{"id":6901},{"id":99426},{"id":52679},{"id":155},{"id":196346},{"id":120163},{"id":16370},{"id":133447},{"id":4877},{"id":41907},{"id":760},{"id":16052},{"id":109313},{"id":157118},{"id":131407},{"id":26577},{"id":184672},{"id":183},{"id":196328},{"id":19924},{"id":96617},{"id":7500},{"id":38927},{"id":196906},{"id":76395},{"id":8983},{"id":18645},{"id":157124},{"id":111059},{"id":26615},{"id":196323},{"id":64715},{"id":152015},{"id":153798},{"id":6002},{"id":4736},{"id":81194},{"id":5025},{"id":140588},{"id":45327},{"id":86985},{"id":100741},{"id":196332},{"id":57163},{"id":16343},{"id":151512},{"id":121679},{"id":127874},{"id":141439},{"id":180206},{"id":81564},{"id":39157},{"id":15803},{"id":136093},{"id":21426},{"id":7624},{"id":1833},{"id":277},{"id":90689},{"id":145453},{"id":15860},{"id":84367},{"id":1885},{"id":1871},{"id":630},{"id":156442},{"id":4371},{"id":44063},{"id":63533},{"id":90695},{"id":255},{"id":49033},{"id":186784},{"id":58410},{"id":25975},{"id":9021},{"id":181720},{"id":220320},{"id":24001},{"id":100351},{"id":24601},{"id":69763},{"id":196324},{"id":68388},{"id":25865},{"id":13094},{"id":9685},{"id":268333},{"id":62995},{"id":51719},{"id":50886},{"id":97442},{"id":191962},{"id":88463},{"id":21220},{"id":196359},{"id":2144},{"id":27984},{"id":111081},{"id":70442},{"id":268334},{"id":1941},{"id":97912},{"id":14493},{"id":102295},{"id":156887},{"id":14721},{"id":86993},{"id":103887},{"id":205},{"id":190647},{"id":863},{"id":16788},{"id":92321},{"id":44446},{"id":7324},{"id":39146},{"id":62104},{"id":65008},{"id":68853},{"id":113078},{"id":15152},{"id":45358},{"id":72183},{"id":86996},{"id":25093},{"id":9119},{"id":215760},{"id":893},{"id":16439},{"id":27772},{"id":11695},{"id":181737},{"id":115889},{"id":2457},{"id":109458},{"id":23506},{"id":45884},{"id":77629},{"id":86754},{"id":212967},{"id":65811},{"id":4368},{"id":188952},{"id":242},{"id":196349},{"id":2122},{"id":92315},{"id":77617},{"id":35464},{"id":79248},{"id":80336},{"id":39143},{"id":14511},{"id":18635},{"id":45352},{"id":18279},{"id":25201},{"id":135},{"id":113762},{"id":105101},{"id":14837},{"id":68049},{"id":29096},{"id":197714},{"id":268326},{"id":210511},{"id":198337},{"id":18642},{"id":3237},{"id":151358},{"id":22935},{"id":180489},{"id":201},{"id":196335},{"id":30701},{"id":130211},{"id":4714},{"id":94578},{"id":52412},{"id":85882},{"id":195560},{"id":22938},{"id":90483},{"id":17229},{"id":110982},{"id":121724}]};

'use strict';
// Photo mosaic: a deterministic, local color-matching algorithm, not generative AI.
let mosaicLibraryPromise;
async function loadMosaicLibrary(){
  if(!mosaicLibraryPromise)mosaicLibraryPromise=(async()=>{
    const meta=window.MOSAIC_CATALOG; if(!meta||!meta.works)throw Error('Tile catalog could not load; reload the page.'); const atlas=await loadImage('./mosaic-atlas.jpg');
    const tileSize=meta.tileSize,cols=meta.columns,c=document.createElement('canvas');
    c.width=c.height=tileSize;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    return meta.works.map((work,i)=>{
      ctx.drawImage(atlas,(i%cols)*tileSize,Math.floor(i/cols)*tileSize,tileSize,tileSize,0,0,tileSize,tileSize);
      const pixels=ctx.getImageData(0,0,tileSize,tileSize).data;
      const mean=[0,0,0];
      for(let k=0;k<pixels.length;k+=4)for(let j=0;j<3;j++)mean[j]+=pixels[k+j];
      for(let j=0;j<3;j++)mean[j]/=tileSize*tileSize;
      return {pixels,mean,size:tileSize,work};
    });
  })().catch(e=>{mosaicLibraryPromise=null;throw e});
  return mosaicLibraryPromise;
}
function mosaicTileScore(mean,target,usage){
  const r=mean[0]-target[0],g=mean[1]-target[1],b=mean[2]-target[2];
  return (.30*r*r+.55*g*g+.15*b*b)*.15+usage*420;
}
async function renderMosaic(canvas,source,current,report){
  report('Loading the curated tile collection…');
  const tiles=await loadMosaicLibrary();
  if(!current())return 0;
  if(tiles.length<28)throw Error('Incomplete tile collection');
  const n=canvas.width,grid=64;
  const sample=document.createElement('canvas');sample.width=sample.height=grid;
  const sc=sample.getContext('2d',{willReadFrequently:true});sc.imageSmoothingQuality='high';sc.drawImage(source,0,0,grid,grid);
  const target=sc.getImageData(0,0,grid,grid).data;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(n,n),dest=image.data;
  const used=new Uint16Array(tiles.length),chosen=new Int32Array(grid*grid).fill(-1),paleUses=new Set();let paleCount=0;
  report('Assembling '+(grid*grid).toLocaleString()+' miniature images…');
  for(let y=0;y<grid;y++)for(let x=0;x<grid;x++){
    const i=y*grid+x,k=i*4,p=[target[k],target[k+1],target[k+2]];
    const nearby=new Set();for(let dy=-4;dy<=0;dy++)for(let dx=-4;dx<=4;dx++){const xx=x+dx,yy=y+dy;if(xx>=0&&xx<grid&&yy>=0&&(dy<0||dx<0)){const id=chosen[yy*grid+xx];if(id>=0)nearby.add(id)}}
    const pale=Math.min(...p)>221;const targetColor=pale?p.map(v=>Math.min(246,v)):p;
    let best=-1,score=Infinity;
    for(let id=0;id<tiles.length;id++){
      if(nearby.has(id))continue;
      const s=mosaicTileScore(tiles[id].mean,targetColor,used[id])+(pale&&paleUses.has(id)?120:0);if(s<score){score=s;best=id}
    }
    chosen[i]=best;used[best]++;if(pale){paleCount++;paleUses.add(best)}
    const t=tiles[best],x0=Math.round(x*n/grid),x1=Math.round((x+1)*n/grid),y0=Math.round(y*n/grid),y1=Math.round((y+1)*n/grid);
    for(let Y=y0;Y<y1;Y++)for(let X=x0;X<x1;X++){
      const u=Math.min(t.size-1,Math.floor((X-x0)*t.size/(x1-x0))),v=Math.min(t.size-1,Math.floor((Y-y0)*t.size/(y1-y0))),a=(v*t.size+u)*4,d=(Y*n+X)*4;
      // Color-grade each actual artwork tile to the corresponding portrait patch.
      // No overlay of the source photograph; the thumbnail supplies all tile texture.
      for(let j=0;j<3;j++){
        const deviation=t.pixels[a+j]-t.mean[j];
        // Keep shadows/highlights recognizable while retaining miniature image contrast.
        const strength=pale?.80:.61;
        dest[d+j]=targetColor[j]+deviation*strength;
      }
      dest[d+3]=255;
    }
  }
  if(!current())return 0;
  ctx.putImageData(image,0,0);
  window.MOSAIC_LAST_STATS={tiles:grid*grid,collection:tiles.length,distinct:used.filter(v=>v>0).length,maxReuse:Math.max(...used),paleCount,paleDistinct:paleUses.size};
  return grid*grid;
}

'use strict';
const $=id=>document.getElementById(id);
const content=$('content-canvas'),reference=$('style-canvas'),result=$('quick-result');
const presets={comic:'Comic book',pixel:'Pixel art',mosaic:'Photo mosaic'};
const state={photo:null,style:null,ref:'comic',busy:false,hasResult:false,demo:false,error:false,comparing:false,rendered:null};
function notify(){window.dispatchEvent(new Event('portrait:state'))}
function status(msg,error=false){state.error=error;$('run-status').textContent=msg;$('run-status').classList.toggle('error',error);$('apply').hidden=!error||!state.photo;notify()}
function makeCanvas(n,h=n){const c=document.createElement('canvas');c.width=n;c.height=h;return c}
function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Image could not be decoded'));img.src=url})}
async function readFile(file){
 if(!file)throw Error('No file selected');
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp)$/i.test(file.name)))throw Error('Choose a JPG, PNG or WebP image.');
 if(file.size>10*1024*1024)throw Error('Choose an image under 10 MB.');
 const url=URL.createObjectURL(file);try{const im=await loadImage(url);if(im.width*im.height>65e6)throw Error('Choose a smaller resolution image.');if(im.decode)await im.decode().catch(()=>{});if(im.width*im.height<=16e6)return im;const scale=Math.min(1,2048/Math.max(im.width,im.height));const decoded=makeCanvas(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));decoded.getContext('2d').drawImage(im,0,0,decoded.width,decoded.height);return decoded}finally{URL.revokeObjectURL(url)}
}
function cover(canvas,img){const ctx=canvas.getContext('2d',{willReadFrequently:true}),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,scale=Math.max(canvas.width/w,canvas.height/h),dw=w*scale,dh=h*scale;ctx.fillStyle='#ded8ca';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.imageSmoothingQuality='high';ctx.drawImage(img,(canvas.width-dw)/2,(canvas.height-dh)/2,dw,dh)}
function preprocess(canvas){return tf.browser.fromPixels(canvas).toFloat().div(255).expandDims(0)}
function arrayShape(s){return '['+s.join(', ')+']'}
function qualityProbe(a,b){
 const size=32,ca=makeCanvas(size),cb=makeCanvas(size);const x=ca.getContext('2d',{willReadFrequently:true}),y=cb.getContext('2d',{willReadFrequently:true});x.drawImage(a,0,0,size,size);y.drawImage(b,0,0,size,size);
 const p=x.getImageData(0,0,size,size).data,q=y.getImageData(0,0,size,size).data;let mad=0,sa=0,sb=0,saa=0,sbb=0,sab=0,n=0;
 for(let i=0;i<p.length;i+=4){for(let c=0;c<3;c++)mad+=Math.abs(p[i+c]-q[i+c]);let u=.2126*p[i]+.7152*p[i+1]+.0722*p[i+2],v=.2126*q[i]+.7152*q[i+1]+.0722*q[i+2];sa+=u;sb+=v;saa+=u*u;sbb+=v*v;sab+=u*v;n++}
 let va=Math.max(0,saa-sa*sa/n),vb=Math.max(0,sbb-sb*sb/n),den=Math.sqrt(va*vb);let corr=den>1?(sab-sa*sb/n)/den:0;
 // A coarse check for obvious broken output, not an artistic quality score.
 if(va/n>20&&(vb/n<1||corr<.10))throw Error('Model output failed a basic image integrity check. Try a different reference or smaller input.');
 return mad/(n*3);
}
function finishPortrait(rendered,source){
 // Optional image-processing finish: keep crisp details and preserve connected near-white
 // plain backgrounds. It is not a second model or a claim of semantic face segmentation.
 const n=rendered.width,ctx=rendered.getContext('2d',{willReadFrequently:true}),sc=source.getContext('2d',{willReadFrequently:true});
 const result=ctx.getImageData(0,0,n,n),original=sc.getImageData(0,0,n,n),a=result.data,b=original.data;
 const seen=new Uint8Array(n*n),queue=new Int32Array(n*n);let head=0,tail=0;
 function add(i){if(i<0||i>=seen.length||seen[i])return;const k=i*4,r=b[k],g=b[k+1],bl=b[k+2];if(Math.min(r,g,bl)<235||Math.max(r,g,bl)-Math.min(r,g,bl)>20)return;seen[i]=1;queue[tail++]=i}
 for(let x=0;x<n;x++){add(x);add((n-1)*n+x)}for(let y=0;y<n;y++){add(y*n);add(y*n+n-1)}
 while(head<tail){const i=queue[head++],x=i%n;if(x)add(i-1);if(x<n-1)add(i+1);add(i-n);add(i+n)}
 const preserveBackground=tail>n*n*.08;
 for(let i=0;i<n*n;i++){const k=i*4,weight=preserveBackground&&seen[i]?1:.33;for(let j=0;j<3;j++)a[k+j]=a[k+j]*(1-weight)+b[k+j]*weight;a[k+3]=255}
 ctx.putImageData(result,0,0);
}

function busy(v){state.busy=v;for(const id of ['content-file','style-file','strength','detail','use-demo','apply','background-choice','pixel-size'])if($(id))$(id).disabled=v;for(const b of document.querySelectorAll('[data-ref]'))b.disabled=v;$('export').disabled=v||!state.hasResult;$('compare').disabled=v||!state.hasResult;notify()}
function invalidate(){state.hasResult=false;state.rendered=null;state.comparing=false;result.hidden=true;$('result-empty').hidden=false;$('compare').textContent='Original';$('compare').disabled=true;$('export').disabled=true;notify()}
function showPhoto(){if($('native-upload-label'))$('native-upload-label').textContent='Replace photo';content.width=content.height=384;cover(content,state.photo);$('source-wrap').hidden=false;[['compare','Original']].forEach(([id,v])=>$(id).textContent=v)}
function drawOutput(canvas){const pixel=state.ref==='pixel'&&!state.comparing&&!!canvas.pixelPreview;const display=pixel?canvas.pixelPreview:canvas,n=pixel?display.width:1024;result.width=result.height=n;const g=result.getContext('2d');g.clearRect(0,0,n,n);g.imageSmoothingEnabled=!pixel;g.imageSmoothingQuality='high';result.style.imageRendering=pixel?'pixelated':'auto';g.drawImage(display,0,0,n,n);result.hidden=false;$('result-empty').hidden=true}
function trackPhotoRemix(event,props={}){window.PhotoRemixAnalytics?.capture(event,{look:state.ref,source:state.demo?'example':'photo',...props})}
async function render(){if(!state.photo||(state.ref==='custom'&&!state.style))return;invalidate();status('Preparing image…');
 let input,refTensor,refVec,contentVec,blend,out;
 try{
 if(state.ref==='mosaic'){
  const source=makeCanvas(1024),g=source.getContext('2d',{willReadFrequently:true}),img=state.photo,w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,f=Math.max(1024/w,1024/h);g.fillStyle='#fff';g.fillRect(0,0,1024,1024);g.imageSmoothingQuality='high';g.drawImage(img,(1024-w*f)/2,(1024-h*f)/2,w*f,h*f);
  state.rendered=makeCanvas(1024);const n=await renderMosaic(state.rendered,source,()=>true,msg=>status(msg));if(!n)throw Error('Mosaic could not be created.');
  drawOutput(state.rendered);state.hasResult=true;state.comparing=false;status('Ready to download.');trackPhotoRemix('look rendered');return;
 }
 if(state.ref!=='custom'){
  state.rendered=await window.makeGraphicAvatar(state.photo,state.ref,+$('strength').value/100,msg=>status(msg),{background:$('background-choice')?.value||'original',pixelSize:Number($('pixel-size')?.value||160)});
  drawOutput(state.rendered);state.hasResult=true;state.comparing=false;status(state.rendered.backgroundRetained?'Ready to download. Original background preserved.':'Ready to download.');trackPhotoRemix('look rendered');return;
 }
 const {styleNet,transformNet}=await loadNeuralModels(msg=>{status(msg.includes('Loading')?'Loading styles for the first time…':'Styling your photo…')});status('Styling your photo…');await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const alpha=+$('strength').value/100;
 input=tf.tidy(()=>preprocess(content));refTensor=tf.tidy(()=>preprocess(reference));refVec=tf.tidy(()=>styleNet.predict(refTensor));contentVec=tf.tidy(()=>styleNet.predict(input));blend=tf.tidy(()=>refVec.mul(alpha).add(contentVec.mul(1-alpha)));out=tf.tidy(()=>transformNet.predict([input,blend]).squeeze().clipByValue(0,1));
 const img=makeCanvas(content.width);await tf.browser.toPixels(out,img);qualityProbe(content,img);if($('detail').checked)finishPortrait(img,content);qualityProbe(content,img);state.rendered=makeCanvas(1024);const g=state.rendered.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(img,0,0,1024,1024);drawOutput(state.rendered);state.hasResult=true;state.comparing=false;status('Ready to download.');trackPhotoRemix('look rendered');
 }catch(e){trackPhotoRemix('render failed',{stage:'render'});invalidate();status('Could not style this photo. '+(e.message||'Try another photo.'),true);throw e}
 finally{for(const t of [input,refTensor,refVec,contentVec,blend,out])t?.dispose()}
}
async function choosePreset(id){if(state.busy)return;busy(true);try{state.style=null;state.ref=id;const options=$('photo-options');if(options)options.hidden=id==='mosaic';if($('background-wrap'))$('background-wrap').hidden=id==='mosaic';if($('pixel-size-wrap'))$('pixel-size-wrap').hidden=id!=='pixel';$('strength').value=100;$('strength-value').textContent='100%';$('detail-wrap').hidden=true;$('style-label').textContent=presets[id];for(const b of document.querySelectorAll('[data-ref]'))b.setAttribute('aria-pressed',String(b.dataset.ref===id));if(state.photo)await render();else status('No photo selected.')}catch(e){if(!state.error)status(e.message,true)}finally{busy(false)}}
async function loadFile(file,type='content'){if(state.busy)throw Error('Wait for the current image.');busy(true);try{let img;try{img=await readFile(file)}catch(e){trackPhotoRemix('photo rejected',{stage:'input',source:type==='content'?'photo':'custom_style'});throw e}if(type==='content'){state.photo=img;state.demo=false;trackPhotoRemix('photo selected');$('content-label').textContent=file.name||'Your photo';$('content-label').title=file.name||'Your photo';showPhoto()}else{state.style=img;state.ref='custom';if($('photo-options'))$('photo-options').hidden=false;if($('background-wrap'))$('background-wrap').hidden=true;if($('pixel-size-wrap'))$('pixel-size-wrap').hidden=true;$('strength').value=75;$('strength-value').textContent='75%';$('detail-wrap').hidden=false;cover(reference,img);$('style-label').textContent='Your style';for(const b of document.querySelectorAll('[data-ref]'))b.setAttribute('aria-pressed','false')}if(state.photo&&(state.ref!=='custom'||state.style))await render();else status('Choose a portrait to begin.')}
 catch(e){if(!state.error)status(e.message,true);throw e}finally{busy(false)}}
async function useDemo(){if(state.busy)return;busy(true);try{state.photo=await loadImage('sample-abstract.svg');state.demo=true;trackPhotoRemix('example selected');$('content-label').textContent='Example graphic';$('content-label').title='Example graphic';showPhoto();await render()}catch(e){if(!state.error)status(e.message,true)}finally{busy(false)}}
async function rerender(){if(state.busy||!state.photo)return;busy(true);try{await render()}catch{}finally{busy(false)}}
$('content-file').addEventListener('change',async e=>{try{if(e.target.files[0])await loadFile(e.target.files[0])}catch{}finally{e.target.value=''}});
$('style-file').addEventListener('change',async e=>{try{if(e.target.files[0])await loadFile(e.target.files[0],'style')}catch{}finally{e.target.value=''}});
$('use-demo').addEventListener('click',useDemo);$('apply').addEventListener('click',rerender);
document.querySelectorAll('[data-ref]').forEach(b=>b.addEventListener('click',()=>choosePreset(b.dataset.ref)));
$('strength').addEventListener('input',()=>$('strength-value').textContent=$('strength').value+'%');$('strength').addEventListener('change',rerender);$('detail').addEventListener('change',rerender);$('background-choice')?.addEventListener('change',rerender);$('pixel-size')?.addEventListener('change',rerender);
$('compare').addEventListener('click',()=>{if(!state.hasResult||state.busy)return;state.comparing=!state.comparing;drawOutput(state.comparing?content:state.rendered);$('compare').textContent=state.comparing?'Styled':'Original'});
$('export').addEventListener('click',()=>{if(!state.hasResult||state.busy)return;state.rendered.toBlob(b=>{if(!b){trackPhotoRemix('download failed',{stage:'export'});status('Download failed. Try again.',true);return}const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='photo-remix-'+state.ref+'.png';document.body.append(a);a.click();a.remove();trackPhotoRemix('download started');setTimeout(()=>URL.revokeObjectURL(u),5000)},'image/png')});
window.PortraitLab={loadFile,getState:()=>({busy:state.busy,ready:!!state.photo&&(state.ref!=='custom'||!!state.style),hasResult:state.hasResult,demo:state.demo,timing:null,status:$('run-status').textContent,error:state.error})};
document.querySelectorAll('[data-ref]').forEach(b=>{if(!presets[b.dataset.ref])b.hidden=true});
const initialLook=new URLSearchParams(location.search).get('look');
choosePreset(presets[initialLook]?initialLook:'comic');
