'use strict';
const $=id=>document.getElementById(id);
const src=$('content-canvas'),out=$('mosaic-canvas');
const state={busy:false,ready:false,hasResult:false,demo:true,error:false};
function notify(){window.dispatchEvent(new Event('portrait:state'))}
function status(msg,error=false){state.error=error;$('run-status').textContent=msg;$('run-status').classList.toggle('error',error);notify()}
function setBusy(v){state.busy=v;$('content-file').disabled=v;$('use-demo').disabled=v;$('export').disabled=v||!state.hasResult;notify()}
function loadImage(url){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('Image could not be decoded. Check its format and try again.'));img.src=url})}
function drawCover(canvas,img){const g=canvas.getContext('2d',{willReadFrequently:true}),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height,s=Math.max(canvas.width/w,canvas.height/h),dw=w*s,dh=h*s;g.fillStyle='#fff';g.fillRect(0,0,canvas.width,canvas.height);g.imageSmoothingQuality='high';g.drawImage(img,(canvas.width-dw)/2,(canvas.height-dh)/2,dw,dh)}
async function render(img,demo){
 const source=document.createElement('canvas');source.width=source.height=1024;drawCover(source,img);drawCover(src,source);state.ready=true;state.demo=demo;state.hasResult=false;out.hidden=true;$('result-empty').hidden=false;
 $('content-label').textContent=demo?'Demo photo · or choose your own':'Your photo · processed locally';status('Matching miniature artworks…');
 const n=await renderMosaic(out,source,()=>true,msg=>status(msg));if(!n)throw Error('Mosaic could not be created.');
 const s=window.MOSAIC_LAST_STATS;state.hasResult=true;out.hidden=false;$('result-empty').hidden=true;$('tile-count').textContent=s.tiles.toLocaleString();$('unique-count').textContent=s.distinct.toLocaleString();$('max-repeat').textContent=s.maxReuse.toLocaleString();$('pale-stat').textContent=s.paleCount?'Light areas used '+s.paleDistinct+' distinct artworks across '+s.paleCount.toLocaleString()+' tiles.':'';status('Mosaic ready · '+s.distinct+' distinct artworks used · '+s.tiles.toLocaleString()+' tiles');
}
async function loadFile(file){
 if(state.busy)throw Error('Wait for the current operation.');
 setBusy(true);
 let u;
 try{if(!file||file.size>10*1024*1024)throw Error('Choose one image under 10 MB.');if(!['image/jpeg','image/png','image/webp'].includes(file.type)&&!(file.type===''&&/\.(jpe?g|png|webp)$/i.test(file.name)))throw Error('Choose a JPG, PNG, or WebP.');u=URL.createObjectURL(file);const im=await loadImage(u);if(im.width*im.height>65e6)throw Error('Choose a smaller resolution image.');if(im.decode)await im.decode().catch(()=>{});await render(im,false)}
 catch(e){status(e.message,true);throw e}finally{if(u)URL.revokeObjectURL(u);setBusy(false)}
}
async function demo(){if(state.busy)return;setBusy(true);try{await render(await loadImage('sample.svg'),true)}catch(e){status(e.message,true)}finally{setBusy(false)}}
$('export').addEventListener('click',()=>{if(!state.hasResult||state.busy)return;out.toBlob(b=>{if(!b){status('Download failed. Retry.',true);return}const u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download='portrait-remix-mosaic.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),5000)},'image/png')});
$('content-file').addEventListener('change',async e=>{try{if(e.target.files[0])await loadFile(e.target.files[0])}catch{}finally{e.target.value=''}});$('use-demo').addEventListener('click',demo);
$('collection-tag').textContent=(window.MOSAIC_CATALOG?.works?.length||0)+' public-domain artworks';
window.PortraitLab={loadFile,getState:()=>({...state,status:$('run-status').textContent})};
demo();
