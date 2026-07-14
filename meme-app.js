(function(){
const $=id=>document.getElementById(id);
const uzone=$('uzone'),finput=$('finput'),egrid=$('egrid'),sgrid=$('sgrid'),tbar=$('tbar');
const genbtn=$('genbtn'),phint=$('phint'),pcanvas=$('pcanvas'),pwrap=$('pwrap'),pover=$('pover');
const ebadge=$('ebadge'),sbadge=$('sbadge'),toast=$('toast'),dhint=$('dhint');
const ctx=pcanvas.getContext('2d',{willReadFrequently:true});

let uploadedImage=null,selectedEffects=[],selectedSound=null,selectedSoundName='',isGenerating=false;
let activeTab=EMBEDDED_CATS[0]||'';
// 实时预览状态
let previewRAF=null,previewFR=null,isPreviewRunning=false,previewStartTime=0;
const PREVIEW_CYCLE_MS=2000;
let playingAudio=null; // 音效预览播放器(互斥)
let effectSpeed=1.0,soundSpeed=1.0; // 特效/音效倍速
// 使用次数追踪(localStorage)
const USE_KEY='meme_use_count',DONATE_KEY='meme_donate_shown';
let useCount=parseInt(localStorage.getItem(USE_KEY)||'0');
const sdur={};
const TRY_MIMES=['video/mp4;codecs=avc1','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];

const cicons={};
EMBEDDED_CATS.forEach((c,i)=>cicons[c]=['🎭','🔔','🔥','💬','🎵','🎶','💥','⭐','🎯','📢'][i%10]);
function cicon(c){return cicons[c]||'🔊'}

// ★ 可靠的音效时长获取: dataUrl → blob → objectURL → Audio
async function getRealDuration(dataUrl){
  try{
    const resp=await fetch(dataUrl);
    if(!resp.ok)return null;
    const blob=await resp.blob();
    const blobUrl=URL.createObjectURL(blob);
    const a=new Audio(blobUrl);a.volume=0;
    const dur=await new Promise(resolve=>{
      const cleanup=()=>{URL.revokeObjectURL(blobUrl);};
      a.addEventListener('loadedmetadata',()=>{const d=a.duration;cleanup();resolve(isFinite(d)&&d>0.05?d:null);},{once:true});
      a.addEventListener('error',()=>{cleanup();resolve(null);},{once:true});
      // 给 8 秒超时（有些文件较大需要时间解码）
      setTimeout(()=>{cleanup();resolve(null);},8000);
    });
    return dur;
  }catch(e){return null;}
}

// ============ 音效 UI ============
function buildTabs(){
  tbar.innerHTML='';
  EMBEDDED_CATS.forEach(c=>{
    const b=document.createElement('button');b.className='tbtn'+(c===activeTab?' act':'');
    b.innerHTML=cicon(c)+' '+c+' <span class="cnt">('+(EMBEDDED_SOUNDS[c]||[]).length+')</span>';
    b.addEventListener('click',()=>{activeTab=c;buildTabs();renderSounds();});
    tbar.appendChild(b);
  });
}
function renderSounds(){
  sgrid.innerHTML='';
  (EMBEDDED_SOUNDS[activeTab]||[]).forEach(s=>{
    const d=sdur[s.name];
    let ds='';
    if(d===null||d===undefined)ds='⏳'; // 还在加载中
    else if(d>0)ds=(d>=1?d.toFixed(1)+'s':(d*1000).toFixed(0)+'ms');
    else ds='?'; // 加载失败
    const el=document.createElement('div');el.className='scard';
    el.innerHTML='<div class="sicon">🔊</div><div class="slabel">'+s.name+'</div><div class="sdur">'+ds+'</div>';
    el.addEventListener('click',()=>selectSound(s.name,s.data,el));
    if(selectedSoundName===s.name)el.classList.add('sel');
    sgrid.appendChild(el);
  });
}
async function selectSound(name,dataUrl,el){
  if(isGenerating)return;
  selectedSound=dataUrl;selectedSoundName=name;
  sgrid.querySelectorAll('.scard').forEach(c=>c.classList.remove('sel'));
  if(el)el.classList.add('sel');
  sbadge.textContent='已选: '+name;sbadge.style.background='#4ECDC4';
  // 打断正在播放的音效,播放完整音效
  if(playingAudio){try{playingAudio.pause();playingAudio.currentTime=0;}catch(e){}playingAudio=null;}
  try{
    const a=new Audio(dataUrl);a.volume=0.7;a.playbackRate=soundSpeed;playingAudio=a;
    a.play().catch(()=>{});
    a.addEventListener('ended',()=>{if(playingAudio===a)playingAudio=null;});
    a.addEventListener('error',()=>{if(playingAudio===a)playingAudio=null;});
  }catch(e){playingAudio=null;}
  // 获取时长
  if(sdur[name]===null||sdur[name]===undefined){
    sdur[name]=null;
    renderSounds();
    const dur=await getRealDuration(dataUrl);
    sdur[name]=dur||0;
    renderSounds();
  }
  updateDhint();
}
function updateDhint(){
  const d=sdur[selectedSoundName];
  if(d&&d>0)dhint.textContent='⏱ 音效时长 '+d.toFixed(1)+' 秒，视频将匹配该时长';
  else if(d===null||d===undefined)dhint.textContent='⏱ 正在获取音效时长…';
  else dhint.textContent='⚠️ 未能获取音效时长，将使用默认3秒';
}

// ============ 特效 UI ============
const effects=[
  {k:'bw',i:'⬛',l:'黑白'},{k:'negative',i:'🔄',l:'负片'},{k:'warm',i:'☀️',l:'暖阳'},
  {k:'cyberpunk',i:'🌆',l:'赛博朋克'},{k:'vintage',i:'📽️',l:'复古胶片'},{k:'wave',i:'〰️',l:'波浪扭曲'},
  {k:'fisheye',i:'🔍',l:'鱼眼放大'},{k:'swirl',i:'🌀',l:'漩涡扭曲'},{k:'pixelate',i:'🧱',l:'像素化'},
  {k:'mosaic',i:'🟫',l:'马赛克流动'},{k:'blur',i:'💨',l:'毛玻璃'},{k:'zoomIn',i:'💥',l:'突入'},
  {k:'edgeGlow',i:'✨',l:'突出'},{k:'shake',i:'📳',l:'抖动'},{k:'flipH',i:'🪞',l:'水平翻转'},
  {k:'flipV',i:'🔃',l:'垂直翻转'},{k:'chromatic',i:'🌈',l:'RGB分离'},{k:'emboss',i:'🗿',l:'浮雕'},
  {k:'oilPaint',i:'🖼️',l:'油画'},{k:'rotate',i:'🔄',l:'旋转'},
];
function buildEffects(){
  egrid.innerHTML='';
  effects.forEach(e=>{
    const c=document.createElement('div');c.className='ecard';c.dataset.k=e.k;
    c.innerHTML='<div class="eicon">'+e.i+'</div><div class="elabel">'+e.l+'</div>';
    c.addEventListener('click',()=>selectEffect(e.k,c));egrid.appendChild(c);
  });
}
function selectEffect(k,el){
  if(isGenerating)return;
  // 单击=预览(替换), 双击=叠加
  if(el._clicked){
    // 双击: 叠加到当前列表
    clearTimeout(el._timer);el._clicked=false;
    el.classList.remove('pending');
    if(selectedEffects.includes(k)){toastMsg('该特效已在列表中',true);return;}
    selectedEffects.push(k);
    el.classList.add('sel');setTimeout(()=>el.classList.remove('sel'),300);
    ebadge.textContent='已叠加: '+selectedEffects.length+'个';
    ebadge.style.background='#4ECDC4';vibrate([20,10,20]);
    renderStackBar();
    if(uploadedImage)startLivePreview();
    return;
  }
  // 第一击: 立刻高亮卡片, 等250ms判断是否双击
  el._clicked=true;
  el.classList.add('pending');
  el._timer=setTimeout(()=>{
    el._clicked=false;el.classList.remove('pending');
    selectedEffects=[k];
    ebadge.textContent='预览: '+(effects.find(e=>e.k===k)||{}).l||'';
    ebadge.style.background='#4ECDC4';vibrate(15);
    renderStackBar();
    if(uploadedImage)startLivePreview();
    else phint.textContent='📷 请先上传图片以预览特效';
  },250);
}
function removeStackedEffect(index){
  selectedEffects.splice(index,1);
  ebadge.textContent=selectedEffects.length?'已叠加: '+selectedEffects.length+'个':'未选';
  if(!selectedEffects.length)ebadge.style.background='var(--y)';
  renderStackBar();
  if(uploadedImage)startLivePreview();
}
function clearAllEffects(){
  selectedEffects=[];
  ebadge.textContent='未选';ebadge.style.background='var(--y)';
  renderStackBar();
  if(uploadedImage)startLivePreview();
  toastMsg('已清空全部特效');
}
function renderStackBar(){
  let bar=document.getElementById('stackbar');
  if(!bar){
    bar=document.createElement('div');bar.id='stackbar';
    bar.style.cssText='display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;background:var(--c);border-radius:12px;margin:0 0 8px;align-items:center';
    egrid.parentNode.insertBefore(bar,egrid);
    const hint=document.createElement('div');hint.id='fxhint';
    hint.style.cssText='text-align:center;font-size:10px;color:#666;margin-bottom:6px';
    hint.textContent='💡 单击预览 · 双击叠加';
    egrid.parentNode.insertBefore(hint,egrid);
  }
  if(!selectedEffects.length){
    bar.innerHTML='<span style="color:#666;font-size:12px;font-weight:600;width:100%;text-align:center">👆 单击预览 / 双击叠加 · 双击下方特效卡片添加</span>';
    return;
  }
  bar.innerHTML=selectedEffects.map((k,i)=>{
    const ef=effects.find(e=>e.k===k)||{i:'?',l:k};
    return '<span style="display:inline-flex;align-items:center;gap:4px;background:#3a3a3a;padding:4px 6px 4px 10px;border-radius:20px;font-size:12px;font-weight:700;color:#e0e0e0;border:1px solid #555">'+ef.i+' '+ef.l+'<button data-ri="'+i+'" style="width:20px;height:20px;border-radius:50%;border:none;background:#555;color:#ccc;cursor:pointer;font-size:12px;line-height:1;padding:0;transition:all .15s" onmouseover="this.style.background=\'#FF6B6B\';this.style.color=\'#fff\'" onmouseout="this.style.background=\'#555\';this.style.color=\'#ccc\'">✕</button></span>';
  }).join('')+'<button id="clear-all-fx" style="margin-left:auto;padding:5px 12px;border-radius:14px;border:1.5px dashed #FF6B6B;background:transparent;color:#FF6B6B;font-size:11px;font-weight:700;cursor:pointer;transition:all .15s;white-space:nowrap" onmouseover="this.style.background=\'#FF6B6B\';this.style.color=\'#fff\'" onmouseout="this.style.background=\'transparent\';this.style.color=\'#FF6B6B\'">🗑 清空</button>';
  bar.querySelectorAll('button[data-ri]').forEach(b=>{
    b.addEventListener('click',e=>{e.stopPropagation();removeStackedEffect(parseInt(b.dataset.ri));});
  });
  const clr=bar.querySelector('#clear-all-fx');
  if(clr)clr.addEventListener('click',e=>{e.stopPropagation();clearAllEffects();});
}

// ============ 图片 ============
uzone.addEventListener('click',e=>{if(isGenerating)return;if(uploadedImage&&e.target.tagName==='IMG')return;finput.click();});
finput.addEventListener('change',()=>{const f=finput.files[0];if(f)loadImage(f);finput.value='';});
uzone.addEventListener('dragover',e=>{e.preventDefault();if(!isGenerating)uzone.classList.add('drag-over');});
uzone.addEventListener('dragleave',()=>uzone.classList.remove('drag-over'));
uzone.addEventListener('drop',e=>{e.preventDefault();uzone.classList.remove('drag-over');if(isGenerating)return;const f=e.dataTransfer.files[0];if(f)loadImage(f);});

function loadImage(file){
  if(!file.type.match(/image\/(jpeg|png)/)){toastMsg('请上传 JPG 或 PNG 图片',true);return;}
  const r=new FileReader();
  r.onload=e=>{
    const img=new Image();
    img.onload=()=>{uploadedImage=img;uzone.innerHTML='';uzone.classList.add('has-image');
      const t=document.createElement('img');t.src=e.target.result;uzone.appendChild(t);
      const tip=document.createElement('div');tip.className='ctip';tip.textContent='点击更换';uzone.appendChild(tip);
      setupCanvas();ctx.drawImage(img,0,0,pcanvas.width,pcanvas.height);
      pwrap.classList.add('on');pover.classList.add('off');updateGenBtn();toastMsg('图片已就绪 ✅');
	      if(selectedEffects.length)startLivePreview();
    };img.src=e.target.result;
  };r.readAsDataURL(file);
}
function resetUzone(){
  uzone.classList.remove('has-image');
  uzone.innerHTML='<div class="uicon">📷</div><div class="utext">点这里上传图片</div><div class="uhint">或拖拽图片到这里 · JPG/PNG</div><input type="file" accept="image/jpeg,image/png" style="display:none">';
  const ni=uzone.querySelector('input');ni.addEventListener('change',()=>{const f=ni.files[0];if(f)loadImage(f);ni.value='';});
  uploadedImage=null;updateGenBtn();
}
let lpt;uzone.addEventListener('touchstart',()=>{if(!uploadedImage||isGenerating)return;lpt=setTimeout(()=>{if(confirm('换一张图片？'))resetUzone();},800);});
uzone.addEventListener('touchend',()=>clearTimeout(lpt));uzone.addEventListener('touchmove',()=>clearTimeout(lpt));
uzone.addEventListener('contextmenu',e=>{if(uploadedImage){e.preventDefault();if(confirm('换一张图片？'))resetUzone();}});

function setupCanvas(){
  if(!uploadedImage)return;const max=600;
  let w=uploadedImage.naturalWidth,h=uploadedImage.naturalHeight;
  if(w>max||h>max){const r=Math.min(max/w,max/h);w=Math.floor(w*r);h=Math.floor(h*r);}
  pcanvas.width=w;pcanvas.height=h;
}

// ============ 实时预览 ============
function stopLivePreview(){
  isPreviewRunning=false;
  if(previewRAF){cancelAnimationFrame(previewRAF);previewRAF=null;}
  previewFR=null;
}
function startLivePreview(){
  if(!uploadedImage||isGenerating)return;
  stopLivePreview();
  setupCanvas();
  previewFR=new FR(uploadedImage,selectedEffects,pcanvas,ctx);
  previewStartTime=performance.now();
  isPreviewRunning=true;
  pwrap.classList.add('on');pover.classList.add('off');
  const cycle=PREVIEW_CYCLE_MS/effectSpeed;
  phint.textContent='\u{1F441} 实时预览中 ('+(effectSpeed).toFixed(1)+'x)';
  function frame(now){
    if(!isPreviewRunning||isGenerating)return;
    const p=((now-previewStartTime)%cycle)/cycle;
    previewFR.cc();previewFR.r(p);
    previewRAF=requestAnimationFrame(frame);
  }
  previewRAF=requestAnimationFrame(frame);
}

// ============ 帧渲染器 (20种特效) ============
class FR{
  constructor(img,eks,canvas,ctx){
    this.img=img;this.eks=Array.isArray(eks)?eks:(eks?[eks]:[]);
    this.c=canvas;this.ctx=ctx;this.w=canvas.width;this.h=canvas.height;
    this.cx=this.w/2;this.cy=this.h/2;this.mr=Math.sqrt(this.cx*this.cx+this.cy*this.cy);
    this.oid=null;this.pc=null;this.pctx=null;this._cap=null;this._cctx=null;
  }
  gd(){if(!this.oid){this.ctx.clearRect(0,0,this.w,this.h);this.ctx.drawImage(this.img,0,0,this.w,this.h);this.oid=this.ctx.getImageData(0,0,this.w,this.h);}return new ImageData(new Uint8ClampedArray(this.oid.data),this.oid.width,this.oid.height);}
  _applyOne(ek,t){
    const c=this.ctx;
    switch(ek){
    case null:case undefined:c.drawImage(this.img,0,0,this.w,this.h);break;
    case'bw':this._bw();break;case'negative':this._neg();break;case'warm':this._warm();break;case'cyberpunk':this._cy();break;case'vintage':this._vin();break;
    case'wave':this._wv(t);break;case'fisheye':this._fe(t);break;case'swirl':this._sw(t);break;case'pixelate':this._px();break;case'mosaic':this._ms(t);break;case'blur':this._bl(t);break;
    case'zoomIn':this._zi(t);break;case'edgeGlow':this._eg(t);break;case'shake':this._sh();break;case'flipH':this._fh(t);break;case'flipV':this._fv(t);break;
    case'chromatic':this._ch(t);break;case'emboss':this._em();break;case'oilPaint':this._op();break;case'rotate':this._rt(t);break;
    default:c.drawImage(this.img,0,0,this.w,this.h);}
  }
  r(p){
    const c=this.ctx,t=Math.min(1,p),origImg=this.img;
    c.clearRect(0,0,this.w,this.h);
    if(!this.eks.length){c.drawImage(origImg,0,0,this.w,this.h);return;}
    c.drawImage(origImg,0,0,this.w,this.h);
    for(let i=0;i<this.eks.length;i++){
      if(i>0){
        if(!this._cap){this._cap=document.createElement('canvas');this._cctx=this._cap.getContext('2d');}
        this._cap.width=this.w;this._cap.height=this.h;
        this._cctx.drawImage(this.c,0,0);
        this.img=this._cap;
      }
      this.oid=null;
      this._applyOne(this.eks[i],t);
    }
    this.img=origImg;
  }
  _bw(){const d=this.gd().data,o=this.ctx.createImageData(this.w,this.h);for(let i=0;i<d.length;i+=4){const g=d[i]*.299+d[i+1]*.587+d[i+2]*.114;o.data[i]=o.data[i+1]=o.data[i+2]=g;o.data[i+3]=d[i+3];}this.ctx.putImageData(o,0,0);}
  _neg(){const d=this.gd().data,o=this.ctx.createImageData(this.w,this.h);for(let i=0;i<d.length;i+=4){o.data[i]=255-d[i];o.data[i+1]=255-d[i+1];o.data[i+2]=255-d[i+2];o.data[i+3]=d[i+3];}this.ctx.putImageData(o,0,0);}
  _warm(){const d=this.gd().data,o=this.ctx.createImageData(this.w,this.h);for(let i=0;i<d.length;i+=4){const r=d[i],g=d[i+1],b=d[i+2],gy=r*.299+g*.587+b*.114,s=1.6;o.data[i]=Math.min(255,gy+(r-gy)*s+25);o.data[i+1]=Math.min(255,gy+(g-gy)*s+5);o.data[i+2]=Math.min(255,gy+(b-gy)*s-15);o.data[i+3]=d[i+3];}this.ctx.putImageData(o,0,0);}
  _cy(){const d=this.gd().data,o=this.ctx.createImageData(this.w,this.h);for(let i=0;i<d.length;i+=4){o.data[i]=Math.min(255,d[i]*1.3);o.data[i+1]=Math.min(255,d[i+1]*.5);o.data[i+2]=Math.min(255,d[i+2]*1.4);o.data[i+3]=d[i+3];}this.ctx.putImageData(o,0,0);this.ctx.fillStyle='rgba(80,0,180,.15)';this.ctx.fillRect(0,0,this.w,this.h);}
  _vin(){this.ctx.drawImage(this.img,0,0,this.w,this.h);const d=this.ctx.getImageData(0,0,this.w,this.h).data,o=this.ctx.createImageData(this.w,this.h);for(let i=0;i<d.length;i+=4){for(let j=0;j<3;j++){let v=d[i+j]/255;v=(v-.5)*1.8+.5;o.data[i+j]=Math.round(Math.min(1,Math.max(0,v))*255);}o.data[i+3]=d[i+3];}this.ctx.putImageData(o,0,0);const g=this.ctx.createRadialGradient(this.cx,this.cy,this.mr*.35,this.cx,this.cy,this.mr*.75);g.addColorStop(0,'rgba(0,0,0,0)');g.addColorStop(1,'rgba(0,0,0,.75)');this.ctx.fillStyle=g;this.ctx.fillRect(0,0,this.w,this.h);const n=this.ctx.createImageData(this.w,this.h);for(let i=0;i<n.data.length;i+=4){const ns=(Math.random()-.5)*30;n.data[i]=128+ns;n.data[i+1]=100+ns*.8;n.data[i+2]=50+ns*.5;n.data[i+3]=25;}if(!this.pc){this.pc=document.createElement('canvas');this.pctx=this.pc.getContext('2d');}this.pc.width=this.w;this.pc.height=this.h;this.pctx.putImageData(n,0,0);this.ctx.drawImage(this.pc,0,0);}
  _wv(t){const s=this.gd(),o=this.ctx.createImageData(this.w,this.h),a=8,f=.04,ph=t*Math.PI*2*3;for(let y=0;y<this.h;y++){const dx=Math.sin(y*f+ph)*a;for(let x=0;x<this.w;x++){const sx=Math.round(x+dx),si=(Math.min(this.h-1,Math.max(0,y))*this.w+Math.min(this.w-1,Math.max(0,sx)))*4,di=(y*this.w+x)*4;if(si>=0&&si<s.data.length-3){o.data[di]=s.data[si];o.data[di+1]=s.data[si+1];o.data[di+2]=s.data[si+2];o.data[di+3]=s.data[si+3];}}}this.ctx.putImageData(o,0,0);}
  _fe(t){const s=this.gd(),o=this.ctx.createImageData(this.w,this.h),ti=t!=null?Math.min(1,t):1;for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++){const dx=(x-this.cx)/this.mr,dy=(y-this.cy)/this.mr,r=Math.sqrt(dx*dx+dy*dy);let nr=r<.01?0:Math.min(1,Math.sqrt(r)*.8+r*.2);nr=r+(nr-r)*ti;const sx=Math.round(this.cx+(r>0?(dx/r)*nr*this.mr:0)),sy=Math.round(this.cy+(r>0?(dy/r)*nr*this.mr:0)),si=(Math.min(this.h-1,Math.max(0,sy))*this.w+Math.min(this.w-1,Math.max(0,sx)))*4,di=(y*this.w+x)*4;if(si>=0&&si<s.data.length-3){o.data[di]=s.data[si];o.data[di+1]=s.data[si+1];o.data[di+2]=s.data[si+2];o.data[di+3]=s.data[si+3];}}this.ctx.putImageData(o,0,0);}
  _sw(t){const s=this.gd(),o=this.ctx.createImageData(this.w,this.h),st=t!=null?1+3*Math.min(1,t):4;for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++){const dx=x-this.cx,dy=y-this.cy,r=Math.sqrt(dx*dx+dy*dy),ang=Math.atan2(dy,dx)+((1-r/this.mr)*st),sx=Math.round(this.cx+Math.cos(ang)*r),sy=Math.round(this.cy+Math.sin(ang)*r),si=(Math.min(this.h-1,Math.max(0,sy))*this.w+Math.min(this.w-1,Math.max(0,sx)))*4,di=(y*this.w+x)*4;if(si>=0&&si<s.data.length-3){o.data[di]=s.data[si];o.data[di+1]=s.data[si+1];o.data[di+2]=s.data[si+2];o.data[di+3]=s.data[si+3];}}this.ctx.putImageData(o,0,0);}
  _px(){const bs=10,sw=Math.ceil(this.w/bs),sh=Math.ceil(this.h/bs);if(!this.pc){this.pc=document.createElement('canvas');this.pctx=this.pc.getContext('2d');}this.pc.width=sw;this.pc.height=sh;this.pctx.imageSmoothingEnabled=true;this.pctx.drawImage(this.img,0,0,sw,sh);this.ctx.imageSmoothingEnabled=false;this.ctx.drawImage(this.pc,0,0,this.w,this.h);this.ctx.imageSmoothingEnabled=true;}
  _ms(t){const bs=Math.max(2,Math.round(10-7*Math.sin(t*Math.PI*2))),sw=Math.ceil(this.w/bs),sh=Math.ceil(this.h/bs);if(!this.pc){this.pc=document.createElement('canvas');this.pctx=this.pc.getContext('2d');}this.pc.width=sw;this.pc.height=sh;this.pctx.imageSmoothingEnabled=true;this.pctx.drawImage(this.img,0,0,sw,sh);this.ctx.imageSmoothingEnabled=false;this.ctx.drawImage(this.pc,0,0,this.w,this.h);this.ctx.imageSmoothingEnabled=true;}
  _bl(t){const s=this.gd(),br=Math.round(2+3*Math.sin(t*Math.PI));let d=s.data;for(let p=0;p<3;p++){const o=new Uint8ClampedArray(d.length);for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++){let rs=0,gs=0,bs=0,as=0,cnt=0;for(let dy=-br;dy<=br;dy++)for(let dx=-br;dx<=br;dx++){const i=(Math.min(this.h-1,Math.max(0,y+dy))*this.w+Math.min(this.w-1,Math.max(0,x+dx)))*4;rs+=d[i];gs+=d[i+1];bs+=d[i+2];as+=d[i+3];cnt++;}const di=(y*this.w+x)*4;o[di]=rs/cnt;o[di+1]=gs/cnt;o[di+2]=bs/cnt;o[di+3]=as/cnt;}d=o;}this.ctx.putImageData(new ImageData(new Uint8ClampedArray(d),this.w,this.h),0,0);}
  _zi(t){const ix=this.img.naturalWidth||this.img.width,iy=this.img.naturalHeight||this.img.height,icx=ix/2,icy=iy/2;let s;if(t<.7)s=1.6-t*.85;else{const tt=(t-.7)/.3;s=1+Math.sin(tt*Math.PI*2)*.08*(1-tt);}s=Math.max(.8,s);const sw=ix/s,sh=iy/s;this.ctx.save();this.ctx.fillStyle='#000';this.ctx.fillRect(0,0,this.w,this.h);this.ctx.drawImage(this.img,icx-sw/2,icy-sh/2,sw,sh,0,0,this.w,this.h);this.ctx.restore();}
  _eg(t){this.ctx.drawImage(this.img,0,0,this.w,this.h);const d=this.ctx.getImageData(0,0,this.w,this.h),gy=new Float32Array(this.w*this.h);for(let i=0;i<this.w*this.h;i++)gy[i]=d.data[i*4]*.299+d.data[i*4+1]*.587+d.data[i*4+2]*.114;const em=new Float32Array(this.w*this.h);let me=0;for(let y=1;y<this.h-1;y++)for(let x=1;x<this.w-1;x++){const idx=y*this.w+x,gx=gy[idx-1]-gy[idx+1],gy2=gy[idx-this.w]-gy[idx+this.w],mg=Math.sqrt(gx*gx+gy2*gy2);em[idx]=mg;if(mg>me)me=mg;}const gi=.4+Math.sin(t*Math.PI*4)*.3,o=this.ctx.createImageData(this.w,this.h);for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++){const idx=y*this.w+x,di=idx*4;let e=me>0?em[idx]/me:0;if(e<.1&&x>0&&y>0&&x<this.w-1&&y<this.h-1)e=Math.max(em[idx-1]||0,em[idx+1]||0,em[idx-this.w]||0,em[idx+this.w]||0)/me*.5;const g=e*gi;o.data[di]=Math.min(255,d.data[di]+g*255);o.data[di+1]=Math.min(255,d.data[di+1]+g*200);o.data[di+2]=Math.min(255,d.data[di+2]+g*100);o.data[di+3]=d.data[di+3];}this.ctx.putImageData(o,0,0);}
  _sh(){const I=5,dx=(Math.random()-.5)*2*I,dy=(Math.random()-.5)*2*I;this.ctx.save();this.ctx.fillStyle='#000';this.ctx.fillRect(0,0,this.w,this.h);this.ctx.translate(dx,dy);this.ctx.drawImage(this.img,0,0,this.w,this.h);this.ctx.restore();}
  _fh(t){const sx=1-t*2;this.ctx.save();this.ctx.fillStyle='#000';this.ctx.fillRect(0,0,this.w,this.h);this.ctx.translate(this.w/2,this.h/2);if(Math.abs(sx)<.01)this.ctx.scale(.01,1);else this.ctx.scale(sx,1);this.ctx.drawImage(this.img,-this.w/2,-this.h/2,this.w,this.h);this.ctx.restore();}
  _fv(t){const sy=1-t*2;this.ctx.save();this.ctx.fillStyle='#000';this.ctx.fillRect(0,0,this.w,this.h);this.ctx.translate(this.w/2,this.h/2);if(Math.abs(sy)<.01)this.ctx.scale(1,.01);else this.ctx.scale(1,sy);this.ctx.drawImage(this.img,-this.w/2,-this.h/2,this.w,this.h);this.ctx.restore();}
  _ch(t){const s=this.gd(),o=this.ctx.createImageData(this.w,this.h),sh=3+Math.sin(t*Math.PI)*4;for(let y=0;y<this.h;y++)for(let x=0;x<this.w;x++){const di=(y*this.w+x)*4,rx=Math.min(this.w-1,Math.max(0,x+sh)),bx=Math.min(this.w-1,Math.max(0,x-sh)),gi=(y*this.w+x)*4;o.data[di]=s.data[(y*this.w+rx)*4];o.data[di+1]=s.data[gi+1];o.data[di+2]=s.data[(y*this.w+bx)*4+2];o.data[di+3]=s.data[gi+3];}this.ctx.putImageData(o,0,0);}
  _em(){const s=this.gd(),o=this.ctx.createImageData(this.w,this.h);for(let y=1;y<this.h-1;y++)for(let x=1;x<this.w-1;x++){const tl=((y-1)*this.w+(x-1))*4,tr=((y-1)*this.w+(x+1))*4,bl=((y+1)*this.w+(x-1))*4,br=((y+1)*this.w+(x+1))*4,di=(y*this.w+x)*4;for(let ch=0;ch<3;ch++){const v=128+(s.data[tl+ch]*-1+s.data[tr+ch]*1+s.data[bl+ch]*-1+s.data[br+ch]*1);o.data[di+ch]=Math.min(255,Math.max(0,v));}o.data[di+3]=255;}this.ctx.putImageData(o,0,0);}
  _op(){const s=this.gd(),o=this.ctx.createImageData(this.w,this.h),R=2,L=6,LL=L*L*L;for(let y=R;y<this.h-R;y++)for(let x=R;x<this.w-R;x++){const h=new Uint32Array(LL);let mc=0,mi=-1;for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){const ii=((y+dy)*this.w+(x+dx))*4,ir=Math.floor(s.data[ii]/255*(L-1)),ig=Math.floor(s.data[ii+1]/255*(L-1)),ib=Math.floor(s.data[ii+2]/255*(L-1)),idx=(ir*L+ig)*L+ib;h[idx]++;if(h[idx]>mc){mc=h[idx];mi=ii;}}const di=(y*this.w+x)*4;if(mi>=0){o.data[di]=s.data[mi];o.data[di+1]=s.data[mi+1];o.data[di+2]=s.data[mi+2];}o.data[di+3]=255;}this.ctx.putImageData(o,0,0);}
  _rt(t){this.ctx.save();this.ctx.fillStyle='#000';this.ctx.fillRect(0,0,this.w,this.h);this.ctx.translate(this.cx,this.cy);this.ctx.rotate(t*Math.PI*2);this.ctx.drawImage(this.img,-this.w/2,-this.h/2,this.w,this.h);this.ctx.restore();}
  cc(){this.oid=null;}
}

// ============ 生成 ============
async function generateVideo(){
  if(!uploadedImage){toastMsg('请先上传一张图片',true);return;}
  if(isGenerating)return;

  // ★ 读取真实音效时长
  let dur=3.0;
  if(selectedSoundName){
    const d=sdur[selectedSoundName];
    if(d&&d>0.1)dur=d;
    else console.warn('音效时长未知，使用默认3秒');
  }
  if(dur<0.3)dur=0.5;if(dur>30)dur=30;

  stopLivePreview();
  isGenerating=true;genbtn.classList.add('go');genbtn.innerHTML='<span class="spin"></span> 生成中…';
  // 视频时长跟随音效倍速: 音效2x → 视频时长减半
  const effectiveDur=dur/soundSpeed,ms=effectiveDur*1000;
  phint.textContent='⏳ 合成 '+effectiveDur.toFixed(1)+' 秒视频 ('+soundSpeed.toFixed(1)+'x音效)…';

  setupCanvas();const w=pcanvas.width,h=pcanvas.height;
  ctx.drawImage(uploadedImage,0,0,w,h);
  pwrap.classList.add('on');pover.classList.add('off');pwrap.scrollIntoView({behavior:'smooth',block:'center'});

  const ac=new(window.AudioContext||window.webkitAudioContext)();
  if(ac.state==='suspended')await ac.resume();
  const dest=ac.createMediaStreamDestination();
  const videoStream=pcanvas.captureStream(30);

  let audioEl=null,srcNode=null,hasAudio=false;
  if(selectedSound){
    // ★ 用 fetch+blob 来播放 (比直接 dataUrl 更可靠)
    try{
      const resp=await fetch(selectedSound);
      const blob=await resp.blob();
      const blobUrl=URL.createObjectURL(blob);
      audioEl=new Audio(blobUrl);audioEl.loop=false;audioEl.playbackRate=soundSpeed;
      await new Promise((res,rej)=>{
        audioEl.addEventListener('loadedmetadata',res,{once:true});
        audioEl.addEventListener('error',()=>{console.warn('加载失败');res();},{once:true});
        setTimeout(res,5000);
      });
      srcNode=ac.createMediaElementSource(audioEl);
      srcNode.connect(dest); // 只连录制，不连扬声器
      hasAudio=true;
    }catch(e){console.warn('音频准备失败:',e.message);hasAudio=false;}
  }

  const combined=new MediaStream();
  videoStream.getVideoTracks().forEach(t=>combined.addTrack(t));
  if(hasAudio){
    let at=null;
    for(let i=0;i<30;i++){const ts=dest.stream.getAudioTracks();if(ts.length>0){at=ts[0];break;}await new Promise(r=>setTimeout(r,20));}
    if(at)combined.addTrack(at);
  }

  let mt='';for(const m of TRY_MIMES){if(MediaRecorder.isTypeSupported(m)){mt=m;break;}}
  const chunks=[],rec=new MediaRecorder(combined,{mimeType:mt,videoBitsPerSecond:4000000});
  rec.ondataavailable=e=>{if(e.data.size>0)chunks.push(e.data);};
  const done=new Promise(r=>{rec.onstop=()=>r(new Blob(chunks,{type:mt||'video/mp4'}));});

  const fr=new FR(uploadedImage,selectedEffects,pcanvas,ctx);
  rec.start();
  if(audioEl)try{audioEl.play();}catch(e){}

  const st=performance.now();
  await new Promise(r=>{function f(ts){const e=ts-st,p=Math.min(1,e/ms*effectSpeed);fr.cc();fr.r(p);if(e<ms)requestAnimationFrame(f);else r();}requestAnimationFrame(f);});
  await new Promise(r=>setTimeout(r,250));

  rec.stop();
  if(audioEl){try{audioEl.pause();audioEl.currentTime=0;}catch(e){};try{URL.revokeObjectURL(audioEl.src);}catch(e){}}
  if(srcNode)try{srcNode.disconnect();}catch(e){}

  const blob=await done,url=URL.createObjectURL(blob);
  const a=document.createElement('a');a.href=url;a.download='meme_'+Date.now()+'.mp4';
  document.body.appendChild(a);a.click();document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url),5000);

  isGenerating=false;genbtn.classList.remove('go');genbtn.innerHTML='<span class="spin"></span>🚀 生成视频';
  phint.textContent='✅ 视频已保存 ('+effectiveDur.toFixed(1)+'秒)';pover.classList.remove('off');
  if(navigator.vibrate)navigator.vibrate([50,30,50]);
  if('Notification'in window&&Notification.permission==='granted')new Notification('Meme生成器',{body:'视频已保存！'});
  else if('Notification'in window&&Notification.permission!=='denied'){const p=await Notification.requestPermission();if(p==='granted')new Notification('Meme生成器',{body:'视频已保存！'});}
  toastMsg('🎉 视频已保存 ('+effectiveDur.toFixed(1)+'秒)');
  setTimeout(()=>{if(phint.textContent.includes('✅'))phint.textContent='';},4000);
  maybeShowSupport();
  fr.cc();
  if(selectedEffects.length&&uploadedImage)setTimeout(()=>startLivePreview(),600);
}

function updateGenBtn(){genbtn.disabled=!uploadedImage;}

// ============ 支持弹窗 (第3次使用触发) ============
function showSupportModal(){
  const overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.75);z-index:9999;display:flex;align-items:center;justify-content:center;animation:fadeIn .3s ease';
  const card=document.createElement('div');
  card.style.cssText='background:#2d2d2d;border-radius:20px;padding:32px 28px 24px;max-width:380px;width:90%;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.6);animation:popIn .35s ease';
  card.innerHTML='<div style="font-size:48px;margin-bottom:12px">🍋</div>'+
    '<div style="font-size:20px;font-weight:900;color:#f0f0f0;margin-bottom:8px">您已经使用 MEME 制作器 <span style="color:#FFD700">三次</span>了</div>'+
    '<div style="font-size:14px;color:#b0b0b0;margin-bottom:24px;line-height:1.6">觉得好用的话，不妨支持一下我 ♥</div>'+
    '<a href="https://ifdian.net/a/VIPmrgj" target="_blank" rel="noopener" style="display:block;padding:14px;background:linear-gradient(135deg,#FF6B6B,#FF8E53);color:#fff;border-radius:14px;font-size:16px;font-weight:700;text-decoration:none;margin-bottom:10px;transition:transform .15s" onmousedown="this.style.transform=\'scale(.96)\'" onmouseup="this.style.transform=\'\'">💝 支持</a>'+
    '<button style="display:block;width:100%;padding:12px;background:transparent;border:2px solid #555;color:#999;border-radius:14px;font-size:14px;font-weight:700;cursor:pointer;transition:all .2s" onmouseover="this.style.borderColor=\'#888\';this.style.color=\'#ccc\'" onmouseout="this.style.borderColor=\'#555\';this.style.color=\'#999\'" id="donate-reject">😢 残忍拒绝</button>';
  overlay.appendChild(card);
  document.body.appendChild(overlay);

  const close=()=>{
    overlay.style.opacity='0';overlay.style.transition='opacity .25s';
    setTimeout(()=>overlay.remove(),250);
    localStorage.setItem(DONATE_KEY,'1');
  };
  card.querySelector('#donate-reject').addEventListener('click',close);
  overlay.addEventListener('click',e=>{if(e.target===overlay)close();});

  const style=document.createElement('style');
  style.textContent='@keyframes fadeIn{from{opacity:0}to{opacity:1}}@keyframes popIn{from{transform:scale(.85);opacity:0}to{transform:scale(1);opacity:1}}';
  document.head.appendChild(style);
}

function maybeShowSupport(){
  useCount++;
  localStorage.setItem(USE_KEY,useCount);
  if(useCount===3&&!localStorage.getItem(DONATE_KEY)){
    setTimeout(()=>showSupportModal(),800);
  }
}
function vibrate(ms){if(navigator.vibrate)navigator.vibrate(ms);}
function toastMsg(msg,err){toast.textContent=msg;toast.className='toast'+(err?' err':'');requestAnimationFrame(()=>toast.classList.add('on'));clearTimeout(toast._t);toast._t=setTimeout(()=>toast.classList.remove('on'),2200);}

genbtn.addEventListener('click',generateVideo);
if('Notification'in window&&Notification.permission==='default')document.addEventListener('click',function rn(){Notification.requestPermission();document.removeEventListener('click',rn);},{once:true});

// ============ 启动 ============
buildEffects();buildTabs();renderSounds();updateGenBtn();

// ============ 倍速控制 ============
function makeSpeedCtrl(label,getVal,setVal,onChange){
  const wrap=document.createElement('div');
  wrap.style.cssText='display:inline-flex;align-items:center;gap:4px;background:var(--c);padding:4px 10px;border-radius:20px';
  const lbl=document.createElement('span');
  lbl.style.cssText='font-size:11px;font-weight:700;color:var(--t2);margin-right:4px;white-space:nowrap';
  lbl.textContent=label;
  const minus=document.createElement('button');
  minus.textContent='−';minus.style.cssText='width:24px;height:24px;border-radius:50%;border:1.5px solid #555;background:transparent;color:var(--t);font-size:16px;font-weight:700;cursor:pointer;line-height:1;padding:0;transition:all .12s';
  minus.addEventListener('mouseenter',()=>{minus.style.background='#555';});
  minus.addEventListener('mouseleave',()=>{minus.style.background='transparent';});
  const input=document.createElement('input');
  input.type='text';input.style.cssText='width:42px;text-align:center;background:var(--d);border:1px solid #555;border-radius:8px;color:var(--y);font-size:13px;font-weight:700;padding:3px 0;outline:none';
  input.value=getVal().toFixed(1);
  const plus=document.createElement('button');
  plus.textContent='+';plus.style.cssText=minus.style.cssText;
  plus.addEventListener('mouseenter',()=>{plus.style.background='#555';});
  plus.addEventListener('mouseleave',()=>{plus.style.background='transparent';});

  function apply(v){
    v=Math.max(0.1,Math.min(5,Math.round(v*10)/10));
    setVal(v);input.value=v.toFixed(1);
    onChange(v);
  }
  minus.addEventListener('click',()=>apply(getVal()-0.1));
  plus.addEventListener('click',()=>apply(getVal()+0.1));
  input.addEventListener('change',()=>{
    const v=parseFloat(input.value);
    if(!isNaN(v))apply(v);else input.value=getVal().toFixed(1);
  });
  input.addEventListener('keydown',e=>{if(e.key==='Enter')input.blur();});
  input.addEventListener('blur',()=>{input.value=getVal().toFixed(1);});

  wrap.appendChild(lbl);wrap.appendChild(minus);wrap.appendChild(input);wrap.appendChild(plus);
  return wrap;
}
(function buildSpeedRow(){
  const row=document.createElement('div');
  row.style.cssText='display:flex;align-items:center;gap:10px;margin:4px 0 0;justify-content:center;flex-wrap:wrap';
  const efCtrl=makeSpeedCtrl('🎨 特效倍速',()=>effectSpeed,v=>{effectSpeed=v;},v=>{if(uploadedImage&&selectedEffects.length)startLivePreview();});
  const sfCtrl=makeSpeedCtrl('🔊 音效倍速',()=>soundSpeed,v=>{soundSpeed=v;},v=>{if(playingAudio){playingAudio.playbackRate=v;}});
  row.appendChild(efCtrl);row.appendChild(sfCtrl);
  // 插入到特效grid和音效标题之间
  const soundsTitle=tbar.parentNode.querySelector('.stitle');
  if(soundsTitle&&soundsTitle.textContent.includes('音效')){
    soundsTitle.parentNode.insertBefore(row,soundsTitle);
  }else{
    egrid.parentNode.insertBefore(row,egrid.nextSibling);
  }
})();
sbadge.textContent=EMBEDDED_N+'个已就绪';sbadge.style.background='#4ECDC4';

// ★ 后台预加载所有音效时长
(async function preloadAll(){
  let loaded=0, total=0;
  for(const cat of EMBEDDED_CATS) total+=(EMBEDDED_SOUNDS[cat]||[]).length;

  for(const cat of EMBEDDED_CATS){
    for(const s of (EMBEDDED_SOUNDS[cat]||[])){
      if(sdur[s.name]){loaded++;continue;}
      const dur=await getRealDuration(s.data);
      sdur[s.name]=dur||0;
      loaded++;
      if(loaded%10===0)console.log('预加载时长: '+loaded+'/'+total);
    }
  }
  renderSounds();
  if(selectedSoundName)updateDhint();
  console.log('✅ 所有音效时长预加载完成 ('+loaded+'/'+total+')');
})();

// 双击/单击样式
const st=document.createElement('style');
st.textContent='.ecard.pending{border-color:var(--y)!important;box-shadow:0 0 10px rgba(255,215,0,.4);transform:scale(1.04)}';
document.head.appendChild(st);
console.log('🎬 Meme生成器已就绪 — '+EMBEDDED_N+'个音效, 20种特效 ✅');
})();
