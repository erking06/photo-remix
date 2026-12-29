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
