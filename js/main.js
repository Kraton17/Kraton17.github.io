import * as THREE from '../vendor/three.module.min.js';
import Lenis from '../vendor/lenis-1.3.4.min.js';
/* three.js r128 had no colour management: material colours, the clear colour and the fog colour went to the
   framebuffer exactly as written. From r152 colours are treated as linear and converted to sRGB on output,
   which would wash every station palette out. Switching both off reproduces the r128 output byte for byte. */
THREE.ColorManagement.enabled=false;
(function(){
var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function $(s,r){return (r||document).querySelector(s)}
function $$(s,r){return [].slice.call((r||document).querySelectorAll(s))}
function el(t,c,h){var e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e}
function clamp(x){return x<0?0:x>1?1:x}
function ease(x){return x*x*(3-2*x)}
var BOOT=reduce?0:700,fine=matchMedia('(hover:hover) and (pointer:fine)').matches;
/* Smooth scroll. A mouse wheel moves the page in ~100px notches; the camera already eased between them, the DOM did not,
   so text stepped while the tunnel glided. Lenis eases the real scroll position, so both move on the same curve.
   Touch keeps native scrolling, reduced motion keeps everything native. Driven manually from the render loop. */
var lenis=null;
if(!reduce){try{lenis=new Lenis({autoRaf:false,lerp:.125,wheelMultiplier:1,smoothWheel:true,anchors:{offset:0,duration:1.1}})}catch(e){lenis=null}}
window.__lenis=lenis;

/* ---------- stations ---------- */
var K=[10,10,10],P=[242,239,230],O=[255,77,31],B=[29,43,240],Y=[255,213,0];
var Z=[{bg:K,fg:P,acc:O,shape:'sphere'},{bg:Y,fg:K,acc:B,shape:'term'},{bg:O,fg:K,acc:P,shape:'key'},{bg:P,fg:K,acc:B,shape:'doc'},{bg:B,fg:P,acc:Y,shape:'arrow'},{bg:P,fg:K,acc:O,shape:'crown'},{bg:K,fg:P,acc:Y,shape:'root'},{bg:P,fg:K,acc:O,shape:'shield'},{bg:B,fg:P,acc:Y,shape:'down'},{bg:O,fg:K,acc:P,shape:'k17'}];
Z.forEach(function(z,i){z.el=document.getElementById('s'+i);var a=el('a');a.href='#s'+i;a.setAttribute('aria-label',z.el.dataset.word);$('#rail').appendChild(a);z.dot=a});
var NZ=Z.length,root=document.documentElement,vh=innerHeight,lastShown=-1,gl=true;
var state={i:0,ck:0,tk:0,bg:[10,10,10],fg:[242,239,230],acc:[255,77,31]};
var hud=$('.hud'),rail=$('#rail'),phn=$('#phn'),phl=$('#phl'),hk=[-1,-1,-1];
Z.forEach(function(z){z.panel=$('.panel',z.el);z.top=0;z.h=0;z.o=-1;z.y=-1;z.live=null;z.seen=false});
function css(c){return 'rgb('+Math.round(c[0])+','+Math.round(c[1])+','+Math.round(c[2])+')'}
function mixTo(o,a,b,k){o[0]=a[0]+(b[0]-a[0])*k;o[1]=a[1]+(b[1]-a[1])*k;o[2]=a[2]+(b[2]-a[2])*k}
/* Geometry is read once per layout change and cached. The scroll loop below then runs on scrollY and plain
   arithmetic: no getBoundingClientRect, no forced layout, nothing for the browser to recalculate per frame. */
function measure(){var sy=pageYOffset;vh=innerHeight;Z.forEach(function(z){var r=z.el.getBoundingClientRect();z.top=r.top+sy;z.h=r.height})}
function edge(j,sy){return (Z[j+1].top-sy)/vh}
function ramp(x){return ease(clamp(x))}
var G='ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/%$',HASH='########################',DOTS='........................';
var pv=$('#pv'),pv1=$('#pv1'),pv2=$('#pv2'),pv3=$('#pv3'),pv4=$('#pv4'),scan=$('#scan'),pvB=-1,pvK=-1,pvO=0,pvY=-999;
/* short decode on small mono labels: fixed-width type, so nothing reflows */
function scr(node,txt){if(reduce){node.textContent=txt;return}var n=0,st=Math.max(2,Math.ceil(txt.length/10));clearInterval(node._t);node._t=setInterval(function(){n++;var r='';for(var q=0;q<txt.length;q++)r+=q<n*st||txt[q]===' '?txt[q]:G[Math.floor(Math.random()*G.length)];node.textContent=r;if(n*st>=txt.length)clearInterval(node._t)},35)}
/* operator console: a tiny fixed log that only writes on events, never per frame */
var ttyEl=document.getElementById('tty'),ttyQ=[],ttyBusy=false;
function stamp(){var d=new Date();return ('0'+d.getHours()).slice(-2)+':'+('0'+d.getMinutes()).slice(-2)+':'+('0'+d.getSeconds()).slice(-2)}
function tty(msg){if(!ttyEl)return;ttyQ.push(msg);if(!ttyBusy)ttyNext()}
window.__tty=tty;
var ttyHide=0;
function ttyNext(){var m=ttyQ.shift();if(m==null){ttyBusy=false;clearTimeout(ttyHide);ttyHide=setTimeout(function(){ttyEl.classList.remove('on')},1700);return}ttyBusy=true;ttyEl.classList.add('on');var line=el('p');line.textContent=stamp()+' '+m;ttyEl.appendChild(line);
  while(ttyEl.children.length>2)ttyEl.removeChild(ttyEl.firstChild);setTimeout(ttyNext,reduce?0:180)}
/* labels inside a station decode in reading order when it arrives */
function decodeIn(k){if(reduce)return;$$('.cid,.tag,.ltg,.wmeta,.rtag,.labh,.lane2>p,.wr>p.mono',Z[k].el).forEach(function(n,j){if(!n.dataset.txt)n.dataset.txt=n.textContent;setTimeout(function(){scr(n,n.dataset.txt)},150+Math.min(j,6)*70)})}
var said={};
function chatter(k){if(said[k])return;said[k]=1;var lab=$$('.cid,.tag,.ltg,.wmeta,.rtag',Z[k].el).slice(0,3).map(function(n){return (n.dataset.txt||n.textContent).toLowerCase().replace(/\s+/g,' ').trim()});
  lab.forEach(function(t){tty('[*] decrypting '+t+' ... ok')})}
/* a station has just come into view: sweep a scan line down the screen */
function arrive(k){if(reduce||!scan.animate||performance.now()<2600)return;scan.style.color=css(Z[k].acc);
  scan.animate([{transform:'translate3d(0,-4px,0)',opacity:1},{transform:'translate3d(0,'+vh+'px,0)',opacity:.3}],{duration:620,easing:'cubic-bezier(.45,0,.2,1)'})}
function track(){
  var sy=pageYOffset,i=0,k;
  for(k=1;k<NZ;k++){if(Z[k].top-sy<=vh*.55)i=k}
  var d=i<NZ-1?Z[i+1].top-sy-vh*.55:1e9;
  /* the camera holds its station while you read and makes the whole flight inside the gap between two stations */
  state.i=i;state.tk=ease(clamp(1-d/Math.min(vh*.7,Math.max(vh*.25,Z[i].h-vh*.62))));
  /* colour field: blend across each boundary while the content on both sides is faded out */
  var base=0,ck=0;
  if(gl){for(k=0;k<NZ-1;k++){var c=ramp((.70-edge(k,sy))/.34);if(c>=1)base=k+1;else{ck=c;break}}}
  else{for(k=1;k<NZ;k++){if(Z[k].top-sy<=40)base=k}}
  var a=Z[base],b=Z[Math.min(base+1,NZ-1)];state.ck=ck;
  mixTo(state.bg,a.bg,b.bg,ck);mixTo(state.fg,a.fg,b.fg,ck);mixTo(state.acc,a.acc,b.acc,ck);
  /* fixed chrome is tiny, so it is the only DOM that follows the blend */
  var r0=Math.round(state.bg[0])*65536+Math.round(state.bg[1])*256+Math.round(state.bg[2]),r1=Math.round(state.fg[0])*65536+Math.round(state.fg[1])*256+Math.round(state.fg[2]);
  if(r0!==hk[0]||r1!==hk[1]){hk[0]=r0;hk[1]=r1;var cb=css(state.bg),cf=css(state.fg),ca=css(state.acc);
    hud.style.setProperty('--bg',cb);hud.style.setProperty('--fg',cf);hud.style.setProperty('--acc',ca);rail.style.setProperty('--fg',cf);rail.style.setProperty('--acc',ca);
    pv.style.setProperty('--fg',cf);pv.style.setProperty('--acc',ca);
    if(ttyEl){ttyEl.style.setProperty('--bg',cb);ttyEl.style.setProperty('--fg',cf);ttyEl.style.setProperty('--acc',ca)}}
  var shown=ck>.5?base+1:base;
  if(shown!==lastShown){var first=lastShown<0;lastShown=shown;if(!first)tty('[+] station 0'+shown+' / '+Z[shown].el.dataset.word.toLowerCase()+' reached');phn.textContent='0'+shown;if(first)phl.textContent=Z[shown].el.dataset.word;else scr(phl,Z[shown].el.dataset.word);Z.forEach(function(z,n){z.dot.classList.toggle('on',n===shown)})}
  /* the gap between two stations: a pivot readout scrubbed by the scroll itself. It only writes text when
     a bar cell, a decoded letter or the 70 ms scramble tick changes, and it lives in its own small fixed layer. */
  if(gl&&!reduce){var po=0,eb=0;
    if(base<NZ-1){eb=edge(base,sy);po=clamp((.66-eb)/.05)*clamp((eb-.38)/.05)}
    if(po>0){var pg=clamp((.66-eb)/.28),nx=base+1,word='0'+nx+' '+Z[nx].el.dataset.word,cells=Math.round(pg*24),res=Math.floor(word.length*clamp(pg*1.3));
      if(pvB!==base){pvB=base;pvK=-1;pv1.textContent='[*] leaving 0'+base+' / '+Z[base].el.dataset.word}
      var pk=cells*1e6+res*1e3+(res<word.length?Math.floor(performance.now()/70)%1000:0);
      if(pk!==pvK){pvK=pk;pv2.textContent='[~] pivoting ['+HASH.slice(0,cells)+DOTS.slice(0,24-cells)+'] '+('  '+Math.round(pg*100)).slice(-3)+'%';
        var rnd='';for(var q=res;q<word.length;q++)rnd+=word[q]===' '?' ':G[Math.floor(Math.random()*G.length)];
        pv3.innerHTML=word.slice(0,res)+'<em>'+rnd+'</em>';
        pv4.textContent=pg>.84?'[+] station 0'+nx+' reached':' '}
      var po2=Math.round(po*40)/40,py=Math.round((.5-pg)*70);
      if(po2!==pvO){if(!pvO)pv.style.visibility='visible';pvO=po2;pv.style.opacity=po2}
      if(py!==pvY){pvY=py;pv.style.transform='translate3d(0,'+py+'px,0)'}
    }else if(pvO!==0){pvO=0;pv.style.opacity=0;pv.style.visibility='hidden'}
  }
  /* stations: the outgoing one flies past the camera and fades before the field changes, the incoming one
     comes up out of the tunnel after it. At rest a panel carries no transform at all, so text is rasterised crisp. */
  for(k=0;k<NZ;k++){var z=Z[k],live=z.top-sy<vh&&z.top+z.h-sy>0;
    if(live!==z.live){z.live=live;z.el.classList.toggle('live',live)}
    var p=z.panel.style;
    if(!live){if(z.o!==-1){p.opacity='';p.transform='';p.willChange='';p.pointerEvents='';z.o=z.y=-1}
      if(z.seen&&!reduce){z.seen=false;z.el.classList.add('pre')}continue}
    var fo=k<NZ-1?ramp((edge(k,sy)-.64)/.16):1,fi=k>0?ramp((.40-edge(k-1,sy))/.16):1,vis=gl?fo*fi:fi;
    if(!z.seen&&vis>.12){z.seen=true;z.el.classList.remove('pre');arrive(k);decodeIn(k);chatter(k)}
    else if(z.seen&&vis<=0&&!reduce){z.seen=false;z.el.classList.add('pre')}
    if(!gl)continue;
    var o=Math.round(vis*200)/200,ai=reduce?0:Math.round((1-fi)*200),bo=reduce?0:Math.round((1-fo)*200),y=ai*1000+bo;
    if(o!==z.o||y!==z.y){
      if(o>=1&&y===0){p.opacity='';p.transform='';p.willChange='';p.pointerEvents=''}
      else{p.willChange='transform,opacity';p.opacity=o;p.pointerEvents=o<.3?'none':'';
        if(ai){p.transformOrigin='50% 0%';p.transform='perspective(1100px) translate3d(0,'+(ai*.35)+'px,'+(-ai*2.1)+'px) rotateX('+(ai*.08)+'deg)'}
        else if(bo){p.transformOrigin='50% 100%';p.transform='perspective(1100px) translate3d(0,'+(-bo*.3)+'px,'+(bo*.95)+'px) rotateX('+(-bo*.06)+'deg)'}
        else p.transform=''}
      z.o=o;z.y=y}
  }
}
if(!reduce)Z.forEach(function(z,k){if(k)z.el.classList.add('pre')});
/* every block inside a station materialises in reading order */
Z.forEach(function(z,k){if(!k)return;var n=0;$$('.lead,.steps>div,.case,.strip,.box,.wr>p,.post,.game>svg,.game>div,.next,.off,.rows,.teaser,.twin,.dz,.lane2,.fine,.loot,.wuh,.wfeat,.wlist>li,.wu>.more,.shelfh,.repo,.labcol,.labnote,.tri',z.el).forEach(function(x){x.classList.add('r');x.style.setProperty('--i',n++)})});
measure();

/* ---------- the flight ---------- */
var flying=false;
(function(){
  var cv=$('#fx');
  /* opaque canvas: it paints the colour field itself, so the compositor never blends it against the page.
     Multisampling only where pixels are big enough to need it. */
  var DPR=Math.min(devicePixelRatio||1,2),pxr=DPR,renderer;
  try{renderer=new THREE.WebGLRenderer({canvas:cv,antialias:DPR<2,alpha:false,stencil:false,powerPreference:'high-performance'})}catch(e){return}
  renderer.outputColorSpace=THREE.LinearSRGBColorSpace;renderer.setPixelRatio(pxr);renderer.setClearColor(0x0a0a0a,1);
  var V=THREE.Vector3,small=innerWidth<820,scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(58,1,.1,400);
  scene.fog=new THREE.Fog(0x0a0a0a,24,170);
  var fgM=[],accM=[];
  function fm(m){fgM.push(m);return m}function am(m){accM.push(m);return m}
  var n=Z.length,WP=[];for(var i=0;i<n;i++)WP.push(new V(Math.sin(i*1.25)*18,Math.cos(i*.9)*8-2,-i*85));
  var curve=new THREE.CatmullRomCurve3([WP[0].clone().add(new V(-6,3,60))].concat(WP,[WP[n-1].clone().add(new V(8,2,-60))]),false,'catmullrom',.5),L=curve.getLength();
  function nearU(p){var b=0,bd=1e9;for(var s=0;s<=800;s++){var d=curve.getPointAt(s/800).distanceToSquared(p);if(d<bd){bd=d;b=s/800}}return b}
  var su=WP.map(nearU),camU=su.map(function(u){return Math.max(0,u-20/L)});
  var UP=new V(0,1,0);
  function frameAt(u){var T=curve.getTangentAt(clamp(u)).normalize(),R=new V().crossVectors(T,UP).normalize(),U=new V().crossVectors(R,T).normalize();return {C:curve.getPointAt(clamp(u)),T:T,R:R,U:U}}
  /* tunnel */
  var tv=[];for(var s=0;s<L;s+=7){var f=frameAt(s/L),big=(Math.round(s/7)%5===0),rad=big?15:10,sides=big?8:6,a0=s*.045;
    for(var k=0;k<sides;k++){for(var e=0;e<2;e++){var a=a0+(k+e)/sides*6.2832,p=f.C.clone().addScaledVector(f.R,Math.cos(a)*rad).addScaledVector(f.U,Math.sin(a)*rad);tv.push(p.x,p.y,p.z)}}}
  var tg=new THREE.BufferGeometry();tg.setAttribute('position',new THREE.Float32BufferAttribute(tv,3));
  var tun=new THREE.LineSegments(tg,fm(new THREE.LineBasicMaterial({transparent:true,opacity:.2})));scene.add(tun);
  /* speed streaks */
  var SN=small?140:300,sb=new Float32Array(SN*3),sd=new Float32Array(SN*3),sp=new Float32Array(SN*6);
  for(var j=0;j<SN;j++){var f2=frameAt(Math.random()),a2=Math.random()*6.2832,r2=4+Math.random()*20,c2=f2.C.addScaledVector(f2.R,Math.cos(a2)*r2).addScaledVector(f2.U,Math.sin(a2)*r2);sb.set([c2.x,c2.y,c2.z],j*3);sd.set([f2.T.x,f2.T.y,f2.T.z],j*3)}
  var sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.BufferAttribute(sp,3));
  var streak=new THREE.LineSegments(sg,am(new THREE.LineBasicMaterial({transparent:true,opacity:.5})));streak.frustumCulled=false;scene.add(streak);
  /* motes */
  var tc=document.createElement('canvas');tc.width=tc.height=32;var tx=tc.getContext('2d');tx.fillStyle='#fff';tx.beginPath();tx.arc(16,16,14,0,7);tx.fill();var dot=new THREE.CanvasTexture(tc);dot.colorSpace=THREE.NoColorSpace;
  var MN=small?1400:3600,mp=new Float32Array(MN*3);for(var m=0;m<MN;m++){var c3=curve.getPointAt(Math.random()),r3=5+Math.random()*45,th=Math.random()*6.2832,ph=Math.acos(2*Math.random()-1);mp.set([c3.x+r3*Math.sin(ph)*Math.cos(th),c3.y+r3*Math.cos(ph),c3.z+r3*Math.sin(ph)*Math.sin(th)],m*3)}
  var mg=new THREE.BufferGeometry();mg.setAttribute('position',new THREE.BufferAttribute(mp,3));
  function capSize(m,px){m.onBeforeCompile=function(sh){sh.vertexShader=sh.vertexShader.replace('#include <fog_vertex>','gl_PointSize=min(gl_PointSize,'+(px*DPR).toFixed(1)+');\n#include <fog_vertex>')};return m}
  var moteMat=capSize(fm(new THREE.PointsMaterial({size:.22,map:dot,transparent:true,alphaTest:.05,opacity:.7})),5);scene.add(new THREE.Points(mg,moteMat));
  /* station glyphs */
  var GN=small?1500:3200,GR=3.6;
  function sample(draw,depth){var S=220,c=document.createElement('canvas');c.width=c.height=S;var x=c.getContext('2d');x.fillStyle='#fff';x.strokeStyle='#fff';x.lineCap='round';x.lineJoin='round';draw(x,S);
    var d=x.getImageData(0,0,S,S).data,pix=[];for(var j=0;j<S;j++)for(var i=0;i<S;i++)if(d[(j*S+i)*4+3]>128)pix.push(i,j);
    var out=new Float32Array(GN*3);for(var q=0;q<GN;q++){var p=Math.floor(Math.random()*(pix.length/2))*2;out[q*3]=(pix[p]/S-.5)*2*GR;out[q*3+1]=-(pix[p+1]/S-.5)*2*GR;out[q*3+2]=(Math.random()-.5)*depth}return out}
  var SH={
   sphere:(function(){var o=new Float32Array(GN*3);for(var q=0;q<GN;q++){var t=Math.acos(1-2*(q+.5)/GN),p=Math.PI*(1+Math.sqrt(5))*q,r=GR*(q%9===0?1.2:1);o[q*3]=r*Math.sin(t)*Math.cos(p);o[q*3+1]=r*Math.cos(t);o[q*3+2]=r*Math.sin(t)*Math.sin(p)}return o})(),
   key:sample(function(x,S){x.beginPath();x.arc(S/2,S*.34,S*.2,0,7);x.fill();x.beginPath();x.moveTo(S*.42,S*.42);x.lineTo(S*.58,S*.42);x.lineTo(S*.68,S*.9);x.lineTo(S*.32,S*.9);x.closePath();x.fill();x.lineWidth=5;x.beginPath();x.arc(S/2,S/2,S*.47,0,7);x.stroke()},1.4),
   arrow:sample(function(x,S){x.beginPath();x.moveTo(S*.5,S*.04);x.lineTo(S*.9,S*.46);x.lineTo(S*.66,S*.46);x.lineTo(S*.66,S*.62);x.lineTo(S*.34,S*.62);x.lineTo(S*.34,S*.46);x.lineTo(S*.1,S*.46);x.closePath();x.fill();x.fillRect(S*.34,S*.68,S*.32,S*.09);x.fillRect(S*.34,S*.82,S*.32,S*.06);x.fillRect(S*.34,S*.92,S*.32,S*.03)},1.4),
   crown:sample(function(x,S){x.beginPath();x.moveTo(S*.1,S*.72);x.lineTo(S*.04,S*.26);x.lineTo(S*.28,S*.48);x.lineTo(S*.5,S*.12);x.lineTo(S*.72,S*.48);x.lineTo(S*.96,S*.26);x.lineTo(S*.9,S*.72);x.closePath();x.fill();x.fillRect(S*.1,S*.78,S*.8,S*.1);[[.04,.2],[.5,.07],[.96,.2]].forEach(function(p){x.beginPath();x.arc(p[0]*S,p[1]*S,8,0,7);x.fill()})},1.4),
   shield:sample(function(x,S){x.beginPath();x.moveTo(S*.5,S*.03);x.lineTo(S*.9,S*.17);x.lineTo(S*.9,S*.5);x.quadraticCurveTo(S*.86,S*.82,S*.5,S*.98);x.quadraticCurveTo(S*.14,S*.82,S*.1,S*.5);x.lineTo(S*.1,S*.17);x.closePath();x.fill();x.globalCompositeOperation='destination-out';x.lineWidth=20;x.beginPath();x.moveTo(S*.3,S*.5);x.lineTo(S*.45,S*.66);x.lineTo(S*.72,S*.34);x.stroke()},1.4),
   term:sample(function(x,S){x.lineWidth=S*.075;x.strokeRect(S*.08,S*.14,S*.84,S*.72);x.fillRect(S*.08,S*.14,S*.84,S*.1);x.lineWidth=S*.08;x.beginPath();x.moveTo(S*.22,S*.38);x.lineTo(S*.4,S*.52);x.lineTo(S*.22,S*.66);x.stroke();x.fillRect(S*.48,S*.6,S*.28,S*.07)},1.4),
   down:sample(function(x,S){x.beginPath();x.moveTo(S*.42,S*.06);x.lineTo(S*.58,S*.06);x.lineTo(S*.58,S*.44);x.lineTo(S*.76,S*.44);x.lineTo(S*.5,S*.72);x.lineTo(S*.24,S*.44);x.lineTo(S*.42,S*.44);x.closePath();x.fill();x.lineWidth=S*.08;x.beginPath();x.moveTo(S*.1,S*.62);x.lineTo(S*.1,S*.9);x.lineTo(S*.9,S*.9);x.lineTo(S*.9,S*.62);x.stroke()},1.4),
   doc:sample(function(x,S){x.lineWidth=S*.055;x.beginPath();x.moveTo(S*.18,S*.08);x.lineTo(S*.62,S*.08);x.lineTo(S*.82,S*.28);x.lineTo(S*.82,S*.92);x.lineTo(S*.18,S*.92);x.closePath();x.stroke();x.beginPath();x.moveTo(S*.62,S*.08);x.lineTo(S*.62,S*.28);x.lineTo(S*.82,S*.28);x.stroke();x.lineWidth=S*.05;[.44,.56,.68,.8].forEach(function(f,i){x.beginPath();x.moveTo(S*.28,S*f);x.lineTo(S*(i===3?.58:.72),S*f);x.stroke()})},1.4),
   root:sample(function(x,S){x.font='900 '+(S*.56)+'px Consolas,"DejaVu Sans Mono",monospace';x.textAlign='center';x.textBaseline='middle';x.fillText('#',S*.38,S*.48);x.fillRect(S*.62,S*.36,S*.2,S*.26)},1.2),
   k17:sample(function(x,S){x.font='900 '+(S*.5)+'px Impact, "Arial Black", sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('K17',S/2,S*.52)},1.2)
  };
  var spinners=[],glyphMat=capSize(fm(new THREE.PointsMaterial({size:.085,map:dot,transparent:true,alphaTest:.05})),4),wireMat=am(new THREE.LineBasicMaterial({transparent:true,opacity:small?.22:.55})),ringMat=fm(new THREE.LineBasicMaterial({transparent:true,opacity:.5}));
  function ring(r,seg){var a=[];for(var k=0;k<seg;k++){var x0=k/seg*6.2832,x1=(k+1)/seg*6.2832;a.push(Math.cos(x0)*r,Math.sin(x0)*r,0,Math.cos(x1)*r,Math.sin(x1)*r,0)}var g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(a,3));return g}
  Z.forEach(function(z,i){var f=frameAt(su[i]),g=new THREE.Group();
    g.position.copy(f.C).addScaledVector(f.R,small?0:6.2).addScaledVector(f.U,small?4.2:.4).addScaledVector(f.T,3);
    g.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(f.R,f.U,f.T.clone().negate()));
    var inner=new THREE.Group();g.add(inner);
    var pg=new THREE.BufferGeometry();pg.setAttribute('position',new THREE.BufferAttribute(SH[z.shape],3));inner.add(new THREE.Points(pg,glyphMat));
    var ico=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.IcosahedronGeometry(6.4,1)),wireMat);g.add(ico);
    var r1=new THREE.LineSegments(ring(5.2,64),ringMat),r2=new THREE.LineSegments(ring(7.6,6),ringMat);g.add(r1);g.add(r2);
    if(small)g.scale.setScalar(.6);
    scene.add(g);spinners.push({inner:inner,ico:ico,r1:r1,r2:r2,flat:z.shape!=='sphere'})});
  /* exit portal */
  var pf=frameAt(.985),portal=new THREE.Group();portal.position.copy(pf.C);portal.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(pf.R,pf.U,pf.T.clone().negate()));
  for(var pr=0;pr<7;pr++){var rr=new THREE.LineSegments(ring(3+pr*2.4,pr%2?6:48),pr%2?wireMat:ringMat);rr.position.z=-pr*2.5;portal.add(rr)}scene.add(portal);

  /* gates: one between each pair of stations. The camera punches through the middle of it mid-flight. */
  var gates=[];for(var gi=0;gi<n-1;gi++){var gf=frameAt((su[gi]+su[gi+1])/2),gt=new THREE.Group();gt.position.copy(gf.C);gt.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(gf.R,gf.U,gf.T.clone().negate()));
    [[5,6],[8.5,6],[12.5,48]].forEach(function(rs,ri){var rg=new THREE.LineSegments(ring(rs[0],rs[1]),ri===1?wireMat:ringMat);rg.position.z=-ri*1.6;gt.add(rg)});
    scene.add(gt);gates.push(gt)}
  var mx=0,my=0;addEventListener('pointermove',function(e){mx=e.clientX/innerWidth-.5;my=e.clientY/innerHeight-.5},{passive:true});
  function size(){var w=innerWidth,h=innerHeight;renderer.setPixelRatio(pxr);renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}
  addEventListener('resize',size);size();
  /* scratch objects: the loop allocates nothing, so there is no garbage collection pause in the middle of a scroll */
  var fC=new V(),fT=new V(),fR=new V(),fU=new V(),fA=new V(),look=new V(),bgCol=new THREE.Color(0x0a0a0a);
  var cu=0,cu1=0,vs=0,bank=0,cmx=0,cmy=0,t0=performance.now(),last=t0,lastC=-1,lastLen=-1,lastDep=-1,dep=$('#dep');
  var ema=16.7,nextCheck=0,floor=Math.min(1,DPR)*.7,nS=spinners.length,nP=portal.children.length;
  function frame(now){
    var raw=now-last;last=now;var dt=raw/1000;if(dt>.05)dt=.05;if(dt<.001)dt=.001;
    if(lenis)lenis.raf(now);
    track();
    var t=(now-t0)/1000,i=state.i,target=camU[i]+(camU[Math.min(i+1,n-1)]-camU[i])*state.tk;
    if(t<1.2&&!reduce)target=0;
    /* two chained time-based filters: the camera eases into and out of every move, and travels
       identically on a 60, 120 or 144 Hz display instead of a fixed fraction per frame */
    var before=cu;
    if(reduce){cu1=cu=target}else{var s=1-Math.exp(-dt*7.5);cu1+=(target-cu1)*s;cu+=(cu1-cu)*s}
    var v=Math.abs(cu-before)*L/(dt*60);vs+=(v-vs)*(1-Math.exp(-dt*10));var vel=reduce?0:vs;
    var u=clamp(cu);curve.getPointAt(u,fC);curve.getTangentAt(u,fT).normalize();fR.crossVectors(fT,UP).normalize();fU.crossVectors(fR,fT).normalize();
    var km=1-Math.exp(-dt*4);cmx+=(mx-cmx)*km;cmy+=(my-cmy)*km;
    cam.position.copy(fC).addScaledVector(fR,cmx*2.2).addScaledVector(fU,-cmy*1.6);
    curve.getPointAt(clamp(cu+14/L),look);look.addScaledVector(fR,cmx*4).addScaledVector(fU,-cmy*3);
    /* bank into the bend ahead, rather than snapping roll direction at each station */
    curve.getTangentAt(clamp(cu+24/L),fA);var turn=fA.dot(fR)*1.3;if(turn>.42)turn=.42;if(turn<-.42)turn=-.42;
    bank+=(turn*Math.min(1,vel*.6)-bank)*(1-Math.exp(-dt*5));
    cam.up.copy(fU).addScaledVector(fR,cmx*.25+bank).normalize();cam.lookAt(look);
    var fov=58+Math.min(22,vel*8);if(Math.abs(fov-cam.fov)>.02){cam.fov+=(fov-cam.fov)*(1-Math.exp(-dt*9));cam.updateProjectionMatrix()}
    var len=.5+Math.min(16,vel*12);
    if(Math.abs(len-lastLen)>.02){lastLen=len;for(var j=0;j<SN;j++){var a=j*3,b=j*6;sp[b]=sb[a]-sd[a]*len;sp[b+1]=sb[a+1]-sd[a+1]*len;sp[b+2]=sb[a+2]-sd[a+2]*len;sp[b+3]=sb[a]+sd[a]*len;sp[b+4]=sb[a+1]+sd[a+1]*len;sp[b+5]=sb[a+2]+sd[a+2]*len}
      sg.attributes.position.needsUpdate=true}
    /* the world quietens while you read and comes alive while you travel */
    tun.material.opacity=.1+Math.min(.5,vel*.5);streak.material.opacity=.18+Math.min(.7,vel*.7);moteMat.opacity=.4+Math.min(.4,vel*.45);
    for(var q=0;q<nS;q++){var sn=spinners[q];sn.inner.rotation.y=sn.flat?Math.sin(t*.6+q)*.45:t*.3;sn.ico.rotation.x=t*.12+q;sn.ico.rotation.y=t*.17;sn.r1.rotation.x=1.2+Math.sin(t*.5+q)*.5;sn.r1.rotation.y=t*.4;sn.r2.rotation.z=-t*.25}
    for(q=0;q<nP;q++)portal.children[q].rotation.z=t*(q%2?.3:-.2);
    for(q=0;q<gates.length;q++){var gc=gates[q].children;gc[0].rotation.z=t*.5;gc[1].rotation.z=-t*.35}
    var key=state.bg[0]*65536+state.bg[1]*256+state.bg[2];
    if(key!==lastC){lastC=key;bgCol.setRGB(state.bg[0]/255,state.bg[1]/255,state.bg[2]/255);renderer.setClearColor(bgCol,1);scene.fog.color.copy(bgCol);
      for(q=0;q<fgM.length;q++)fgM[q].color.setRGB(state.fg[0]/255,state.fg[1]/255,state.fg[2]/255);
      for(q=0;q<accM.length;q++)accM[q].color.setRGB(state.acc[0]/255,state.acc[1]/255,state.acc[2]/255)}
    var dm=Math.round(cu*L*4);if(dm!==lastDep){lastDep=dm;dep.textContent=('000'+dm).slice(-4)+' M'}
    renderer.render(scene,cam);
    /* if this machine cannot hold the frame rate, give up canvas resolution before giving up smoothness.
       Text is DOM, so it stays sharp either way. */
    if(raw<200&&!reduce){ema+=(raw-ema)*.06;if(t>3&&now>nextCheck){nextCheck=now+900;if(ema>21&&pxr>floor+.01){pxr=Math.max(floor,pxr*.82);size();ema=16.7}}}
    if(!reduce)requestAnimationFrame(frame);
  }
  flying=true;
  if(reduce){frame(performance.now());addEventListener('scroll',function(){frame(performance.now())},{passive:true})}
  else requestAnimationFrame(frame);
})();
if(!flying){gl=false;root.classList.add('nogl');addEventListener('scroll',track,{passive:true});if(lenis)(function t(n){lenis.raf(n);requestAnimationFrame(t)})(performance.now())}
(function(){
  function again(){measure();if(!flying||reduce)track()}
  addEventListener('resize',again);addEventListener('load',again);
  if(window.ResizeObserver){var ro=new ResizeObserver(again);Z.forEach(function(z){ro.observe(z.el)})}
  again();
})();

/* ---------- type and small motion ---------- */
(function(){
  function fit(){$$('[data-fit]').forEach(function(n){var w=n.parentNode.clientWidth,m=document.createElement('span');m.style.cssText='display:inline-block;white-space:nowrap;font-size:100px;position:absolute;visibility:hidden;font-family:inherit';m.textContent=n.dataset.t;n.appendChild(m);var mw=m.getBoundingClientRect().width;n.removeChild(m);if(mw>0)n.style.fontSize=Math.floor(100*w/mw*.985)+'px'})}
  $$('.name .ln').forEach(function(n,li){var t=n.textContent;n.dataset.t=t;n.textContent='';t.split('').forEach(function(c,i){var sp=el('span','ch1');sp.textContent=c;sp.style.animationDelay=(BOOT+li*95+i*24)+'ms';n.appendChild(sp)})});
  fit();addEventListener('resize',fit);if(document.fonts&&document.fonts.ready)document.fonts.ready.then(fit);
  var bt=$('#boot');if(reduce)bt.remove();else{setTimeout(function(){bt.classList.add('go')},BOOT);setTimeout(function(){bt.remove()},BOOT+1100)}
  if('IntersectionObserver' in window&&!reduce){
    var io=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;io.unobserve(e.target);var n=e.target,to=+n.dataset.count,s=performance.now()+BOOT*.55;(function f(now){var p=clamp((now-s)/820);n.textContent=Math.round(to*(1-Math.pow(1-p,4)));if(p<1)requestAnimationFrame(f)})(s)})});$$('[data-count]').forEach(function(n){io.observe(n)});
  }
  /* headlines: split into words once, then the reveal is pure transform and opacity. The old per-frame
     character scramble rewrote the text every frame, which re-ran line layout on the largest type on the page. */
  $$('.say,.hire').forEach(function(h){h.setAttribute('aria-label',h.textContent.replace(/\s+/g,' ').trim());var n=0;(function w(x){[].slice.call(x.childNodes).forEach(function(c){
    if(c.nodeType===3){var f=document.createDocumentFragment();c.textContent.split(/(\s+)/).forEach(function(tk){if(!tk)return;
      if(/^\s+$/.test(tk))f.appendChild(document.createTextNode(' '));else{var s=el('span','w'),t=el('span','wt');t.textContent=tk;s.appendChild(t);s.style.setProperty('--i',n++);f.appendChild(s)}});x.replaceChild(f,c)}
    else if(c.nodeType===1&&c.tagName!=='BR')w(c)})})(h)});
  /* grain tile, drawn once */
  (function(){var g=$('.grain');if(!g)return;try{var c=document.createElement('canvas');c.width=c.height=128;var x=c.getContext('2d'),d=x.createImageData(128,128);
    for(var i=0;i<d.data.length;i+=4){var v=Math.random()<.5?0:255;d.data[i]=d.data[i+1]=d.data[i+2]=v;d.data[i+3]=Math.random()*18}
    x.putImageData(d,0,0);g.style.backgroundImage='url('+c.toDataURL()+')'}catch(e){}})();
  if(fine&&!reduce){
    /* pointer follower: one style write per frame at most, moved with a compositor-only transform */
    var c=$('#cur'),cx=0,cy=0,cq=false,cbig=false;c.style.display='block';
    addEventListener('pointermove',function(e){cx=e.clientX;cy=e.clientY;cbig=!!(e.target.closest&&e.target.closest('a,button,summary,.hit,input'));
      if(!cq){cq=true;requestAnimationFrame(function(){cq=false;c.style.transform='translate3d('+cx+'px,'+cy+'px,0)';c.classList.add('on');c.classList.toggle('big',cbig)})}},{passive:true});
  }
})();

/* ---------- PrivBot ranking demo ---------- */
(function(){
  var F=[
    {t:'Kernel is two years behind on patches',r:5,w:'Possible, but it risks crashing the host. Last resort on a client system.'},
    {t:'A root owned scheduled task runs a script this user can edit',r:1,w:'Reliable, quiet and needs no exploit. It will run again on its own schedule.'},
    {t:'Backup copy of a config file is world readable',r:4,w:'Worth a read for secrets. Value depends on what is inside.'},
    {t:'Setuid helper binary with a documented escape',r:2,w:'Known technique in the knowledge base. Direct route, low risk.'},
    {t:'Interpreter binary carries an unusual capability',r:3,w:'Strong if the capability is the right one. Needs a check before committing.'},
    {t:'214 other findings',r:6,w:'Noise. Reported once in an appendix, not in the way of the operator.'}
  ];
  var box=$('#pbList'),btn=$('#pbBtn'),ranked=false;
  function draw(){
    var order=ranked?F.slice().sort(function(a,b){return a.r-b.r}):F,old={};
    $$('.find',box).forEach(function(n){old[n.dataset.k]=n.getBoundingClientRect().top});
    box.innerHTML='';$('#pb').classList.toggle('ranked',ranked);
    order.forEach(function(f){var d=el('div','find','<span class="n">'+(ranked?f.r:'?')+'</span><div><div class="t">'+f.t+'</div><div class="why">'+f.w+'</div></div>');d.dataset.k=f.t;d.dataset.r=f.r;box.appendChild(d)});
    if(!reduce)$$('.find',box).forEach(function(n){var o=old[n.dataset.k];if(o==null)return;var dy=o-n.getBoundingClientRect().top;if(dy){n.style.transition='none';n.style.transform='translateY('+dy+'px)';requestAnimationFrame(function(){requestAnimationFrame(function(){n.style.transition='';n.style.transform=''})})}});
    btn.textContent=ranked?'Show raw output':'Rank these';
  }
  btn.addEventListener('click',function(){ranked=!ranked;draw();tty(ranked?'[+] privbot: 6 routes ranked, 214 findings demoted':'[*] privbot: raw output restored')});draw();
})();

/* ---------- loothound identifier ---------- */
(function(){
  var R=[
    [/^\$2[aby]\$\d\d\$/, 'bcrypt','The $2 prefix is self describing. Slow by design, so it tells you the developers took storage seriously.'],
    [/^\$6\$/, 'sha512crypt','$6$ is the marker. This is what a modern Linux shadow file holds.'],
    [/^\$5\$/, 'sha256crypt','$5$ is the marker. Linux crypt format.'],
    [/^\$1\$/, 'md5crypt','$1$ is the marker. Old Linux and network gear. Weak by current standards.'],
    [/^\$y\$/, 'yescrypt','$y$ is the marker. Default on recent Debian and Ubuntu releases.'],
    [/^\$krb5tgs\$/i, 'Kerberos service ticket','$krb5tgs$ means a service ticket requested for an account with an SPN.'],
    [/^\$krb5asrep\$/i, 'Kerberos AS-REP','$krb5asrep$ means an account that does not require pre-authentication.'],
    [/^eyJ[\w-]+\.[\w-]+\.[\w-]*$/, 'JSON Web Token','Not a hash. Three base64url parts, and eyJ is what a JSON header looks like once encoded.'],
    [/^[^:\s]+:\d+:[a-f0-9]{32}:[a-f0-9]{32}:::$/i, 'Windows account dump line','user:rid:lm:nt layout. The fourth field is the NTLM hash, the third is usually the empty LM placeholder.'],
    [/^[a-f0-9]{32}$/i, 'MD5 or NTLM','32 hex characters. Length alone cannot separate them, context decides: a Windows dump means NTLM, a web app database usually means MD5.'],
    [/^[a-f0-9]{40}$/i, 'SHA-1','40 hex characters with no prefix. Most likely SHA-1.'],
    [/^[a-f0-9]{64}$/i, 'SHA-256','64 hex characters with no prefix. Most likely SHA-256.'],
    [/^[a-f0-9]{128}$/i, 'SHA-512','128 hex characters with no prefix. Most likely SHA-512.']
  ];
  var S=[['hex32','5f4dcc3b5aa765d61d8327deb882cf99'],['shadow','$6$rounds=5000$saltsalt$examplehashbodygoeshere'],['bcrypt','$2b$12$abcdefghijklmnopqrstuuExampleHashBodyOnly'],['token','eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vIn0.c2ln'],['dump','demo:1001:aad3b435b51404eeaad3b435b51404ee:5f4dcc3b5aa765d61d8327deb882cf99:::']];
  var inp=$('#hashIn'),out=$('#hashOut'),sm=$('#hashSamples');
  function run(){var v=inp.value.trim();if(!v){out.innerHTML='Waiting for input.';return}
    for(var i=0;i<R.length;i++)if(R[i][0].test(v)){out.innerHTML='<b>'+R[i][1]+'</b>why: '+R[i][2];clearTimeout(run._t);var nm=R[i][1].toLowerCase();if(run._live)run._t=setTimeout(function(){tty('[+] loothound: '+nm)},500);return}
    out.innerHTML='<b>No confident match</b>why: no known prefix and the length does not fit a common digest. An honest "not sure" beats a wrong guess.'}
  S.forEach(function(s){var b=el('button','btn line',s[0]);b.type='button';b.addEventListener('click',function(){inp.value=s[1];run()});sm.appendChild(b)});
  inp.addEventListener('input',run);run();run._live=1;
})();


/* ---------- game: break the path ---------- */
(function(){
  var N={S:[70,190,'Workstation','s'],A:[225,80,'Helpdesk'],B:[225,300,'File share'],C:[385,190,'Service acct'],D:[535,80,'Backup group'],E:[535,300,'Cert authority'],T:[655,190,'Domain ctrl','t']};
  var E=[
    ['S','A','Reused password','Helpdesk account shares a password with the workstation user','Unique passwords and MFA for helpdesk staff'],
    ['S','B','Open share','File share is readable by every user','Restrict the share to the team that needs it'],
    ['B','C','Secret in script','Service account password is saved in a script on the share','Move the secret to a vault and rotate it'],
    ['A','C','Reset rights','Helpdesk can reset the service account password','Remove reset rights over service accounts'],
    ['C','D','Group membership','Service account sits in the backup operators group','Take the service account out of the group'],
    ['C','E','Editable template','Service account can edit a certificate template','Lock template permissions to PKI admins'],
    ['D','T','Backup rights','Backup operators can copy the directory database','Tier the group and alert on its use'],
    ['E','T','Admin certificate','The authority will issue a certificate that signs in as an admin','Require approval for privileged certificates'],
    ['A','D','Nested group','Helpdesk is nested inside the backup group','Remove the nested membership']
  ];
  var BUDGET=2,cut={},svg=$('#g'),ns='http://www.w3.org/2000/svg',lines=[],btns=[];
  function mk(t,a){var e=document.createElementNS(ns,t);for(var k in a)e.setAttribute(k,a[k]);return e}
  E.forEach(function(e,i){var a=N[e[0]],b=N[e[1]];
    var l=mk('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],'class':'edge'});svg.appendChild(l);lines.push(l);
    var f=i>=6?.38:.5,tx=mk('text',{x:a[0]+(b[0]-a[0])*f,y:a[1]+(b[1]-a[1])*f-8,'class':'elab'});tx.textContent=e[2];svg.appendChild(tx);
    var h=mk('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],'class':'hit'});h.addEventListener('click',function(){toggle(i)});svg.appendChild(h)});
  Object.keys(N).forEach(function(k){var n=N[k],big=k==='S'||k==='T',g=mk('g',{'class':'gn '+(n[3]||'')});g.appendChild(mk('circle',{cx:n[0],cy:n[1],r:big?24:17}));var t=mk('text',{x:n[0],y:n[1]+(n[1]<150?-26:big?44:36)});t.textContent=n[2];g.appendChild(t);svg.appendChild(g)});
  var fx=$('#gf');
  E.forEach(function(e,i){var b=el('button','fx','<i></i><span>'+e[4]+'<small>'+e[3]+'</small></span>');b.type='button';b.setAttribute('aria-pressed','false');b.addEventListener('click',function(){toggle(i)});fx.appendChild(b);btns.push(b)});
  function used(){return Object.keys(cut).length}
  function route(){var prev={S:-1},q=['S'];while(q.length){var u=q.shift();if(u==='T')break;E.forEach(function(e,i){if(cut[i]||e[0]!==u||prev[e[1]]!==undefined)return;prev[e[1]]=i;q.push(e[1])})}
    if(prev.T===undefined)return null;var p=[],n='T';while(n!=='S'){var i=prev[n];p.push(i);n=E[i][0]}return p}
  function toggle(i){if(cut[i])delete cut[i];else{if(used()>=BUDGET)return;cut[i]=1}draw()}
  function draw(){
    var p=route(),st=$('#gs');
    lines.forEach(function(l,i){l.setAttribute('class','edge'+(cut[i]?' cut':p&&p.indexOf(i)>=0?' hotp':''))});
    btns.forEach(function(b,i){b.setAttribute('aria-pressed',cut[i]?'true':'false');b.disabled=!cut[i]&&used()>=BUDGET});
    if(!p){var k=Object.keys(cut).sort().join('');
      if(!draw._won){draw._won=1;tty('[!] path to domain controller closed')}
      st.innerHTML='<b>Path closed.</b>No route to the domain controller remains. '+(k==='67'?'You cut at the crown jewels. That holds even when a new foothold appears somewhere else, which it will.':k==='01'?'You cut at the entry point. It works today, but the next phished workstation reopens everything behind it. Try protecting the last hop instead.':'');
    }else{draw._won=0;st.innerHTML='<b>'+p.length+' hops to domain admin.</b>Fixes used '+used()+' of '+BUDGET+'. '+(used()>=BUDGET?'The attacker still gets through. Undo one and try a different pair.':'Click a link in the graph or pick a fix below.')}
  }
  $('#gr').addEventListener('click',function(){cut={};draw()});draw();
})();


/* ---------- WHOAMI terminal: types once, the first time it is on screen ---------- */
(function(){
  var out=$('#tout');if(!out)return;
  var L=[['c','whoami'],['o','nishad khobragade / cyber security / cardiff, uk'],
    ['c','id'],['o','uid=1308428(kraton17) groups=htb(professional,lv60,57-owned),thm(top-10%)'],
    ['c','cat ./why.txt'],['o','I like the part after the exploit: explaining it so the team can fix it.'],
    ['c','ls ./record'],['o','caze-labs-2024/  msc-cardiff-2026/  bca-kju-2025/  bsides-crew/  ctf-winning-team/'],
    ['c','echo $STATUS'],['o','available now. open to relocating in the uk. soc, security analyst or junior pentest.']];
  var started=false;
  function line(kind){var d=el('span','tl '+kind);if(kind==='c'){var pr=el('b','',null);pr.textContent='kraton17@descent:~$ ';d.appendChild(pr)}var t=document.createTextNode('');d.appendChild(t);out.appendChild(d);out.appendChild(document.createTextNode('\n'));return t}
  function all(){out.textContent='';L.forEach(function(x){line(x[0]).data=x[1]})}
  function go(){if(started)return;started=true;if(reduce){all();return}
    /* hold the filled height while it retypes, so content below does not jump and anchor links land where they should */
    out.style.minHeight=out.offsetHeight+'px';out.textContent='';var i=0;
    (function next(){if(i>=L.length){var c=el('span','tl c');var b=el('b');b.textContent='kraton17@descent:~$ ';c.appendChild(b);c.appendChild(el('i','caret'));out.appendChild(c);tty('[+] whoami: identity confirmed');return}
      var x=L[i++],node=line(x[0]),j=0,speed=x[0]==='c'?34:8;
      (function ty(){j+=x[0]==='c'?1:4;node.data=x[1].slice(0,j);if(j<x[1].length)setTimeout(ty,speed);else setTimeout(next,x[0]==='c'?140:240)})()})()}
  all();
  if('IntersectionObserver' in window&&!reduce){var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){io.disconnect();setTimeout(go,250)}})},{threshold:.35});io.observe(out)}
})();

/* ---------- LOOT: copy buttons ---------- */
(function(){
  $$('[data-copy]').forEach(function(b){b.addEventListener('click',function(e){e.preventDefault();var pre=document.getElementById(b.dataset.copy);if(!pre)return;var t=pre.textContent;
    function sel(){var r=document.createRange();r.selectNodeContents(pre);var s=getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selected, press Ctrl+C'}
    try{navigator.clipboard.writeText(t).then(function(){b.textContent='Copied';tty('[+] copied '+b.dataset.name);setTimeout(function(){b.textContent='Copy'},1800)},sel)}catch(err){sel()}})});
  $$('.loot').forEach(function(d){if(d.tagName!=='DETAILS')return;d.addEventListener('toggle',function(){if(d.open)tty('[*] opened '+($('h3',d).textContent.toLowerCase()))})});
})();

/* ---------- contact + terminal ---------- */
(function(){
  var cp=$('#cp');cp.addEventListener('click',function(){var t=$('#em').textContent;function sel(){var r=document.createRange();r.selectNodeContents($('#em'));var s=getSelection();s.removeAllRanges();s.addRange(r);cp.textContent='Selected'}
    try{navigator.clipboard.writeText(t).then(function(){cp.textContent='Copied'},sel)}catch(e){sel()}});
  var KB=[
   {k:['pitch','why hire','why you','why should','about you','yourself','summary','who are'],q:'Give me the 30 second pitch',
    a:'I am a cyber security graduate in Cardiff (MSc Cyber Security and Technology, Cardiff University). I have owned 57 Hack The Box machines at Professional rank, built my own Windows domain to attack, found a business logic flaw on a bike rental platform I was a customer of, and written my own tooling, including loothound.\n\nWhat I care about most is the part after the exploit: explaining what went wrong so a team can fix it. I am looking for a junior role as a security analyst, SOC analyst or junior penetration tester, somewhere I can learn a house methodology and deliver.'},
   {k:['experience','commercial','background','worked','job','employment','intern','caze'],q:'What experience do you have?',
    a:'Honest answer: no commercial penetration tests yet. What I have is a cybersecurity internship at Caze Labs in 2024, working behaviour analytics triage next to senior engineers, plus everything on this page: labs, my own domain, my own tooling and one real finding. I also held a part time job alongside a full time MSc.'},
   {k:['finding','vulnerab','flaw','bug','booking','disclos','real world'],q:'Tell me about the real flaw',
    a:'I was a customer of a bike rental platform and noticed its booking flow behaving oddly. Pricing controls could be bypassed on my own booking: the price could be altered and the rental period extended without limit. I assessed the financial risk and reported it to the company by email. No response came back and the remediation status is unknown.'},
   {k:['titanic','usage','scrambled','other findings','else','more','chain','chains','writeup','writeups','example','examples','case','cases'],q:'What else have you found?',
    a:'The live flaw is the only one on a real system. In labs, the ones I would talk through in an interview:\nTitanic: I had file read but not the database path, so I rebuilt the target from its own docker-compose file and mapped the path locally.\nUsage: root ran 7za over a wildcard, and an @ list file plus a symlink made it print a root only file.\nScrambled: a full domain over Kerberos, from a roasted ticket to a silver ticket into MSSQL, then deserialisation to SYSTEM.\nWriteups are at github.com/Kraton17/hackthebox-writeups.'},
   {k:['bounty','hackerone','bugcrowd','intigriti','bbp'],q:null,
    a:'No. I am not active on HackerOne, Bugcrowd or any bug bounty platform, and I do not claim to be. The one real world finding on this page did not come through a bounty programme.'},
   {k:['web','burp','application','webapp','owasp','sqli','injection','xss'],q:'What about web testing?',
    a:'Web is my second area after Active Directory. The live flaw was web business logic. In labs, Titanic started from path traversal in a web app and Usage from SQL injection through to code execution.'},
   {k:['cloud','aws','azure','gcp'],q:null,
    a:'I do not claim hands on cloud penetration testing experience. My hands on work is Active Directory, Linux and web applications.'},
   {k:['approach','methodology','method','process'],q:'How do you approach a target?',
    a:'Enumerate wide before going deep, then follow the one thing that does not look normal. When I do not know something, I build a way to check it, like rebuilding Titanic from its own docker-compose file. And a finding is not done until I can explain the fix.'},
   {k:['privbot','dissertation','ai','llm','thesis','project'],q:'What is PrivBot?',
    a:'My MSc dissertation at Cardiff. PrivBot is a Linux privilege escalation tool with a rule-based core that finds and scores escalation paths on its own, with the AI switched off. It pairs an 84-rule deterministic engine with an optional evidence-grounded LLM layer. Across a 143-run ablation on the hackingBuddyGPT benchmark the deterministic core detected 10 of 13 scenarios. Happy to walk through it in an interview.'},
   {k:['loothound','tool','hash','mailexposure','github','code','python','programming'],q:'What tools have you built?',
    a:'loothound: an offline triage toolkit in Python that identifies hashes and credentials from context and explains what it matched on.\nmailexposure: a browser extension that maps the email addresses an organisation exposes on its own public website, for authorised reconnaissance and exposure reviews.\nBoth are on github.com/Kraton17. PrivBot, my MSc dissertation, is a Linux privilege escalation tool.'},
   {k:['htb','hack the box','rank','machines','tryhackme','thm','level','top 100','lab'],q:'What are your HTB stats?',
    a:'Hack The Box: 57 machines owned, Professional rank, Level 60, and I previously reached the UK top 100. I completed the Active Directory track.\nTryHackMe: top 10 percent, 47 rooms, Offensive Pentesting path completed.'},
   {k:['oscp','cert','certs','certification','certifications','ceh','qualification','crest','training','course','courses'],q:'Do you have OSCP?',
    a:'I do not hold OSCP. On TryHackMe I completed the Offensive Pentesting path, and on Hack The Box I am at Professional rank with the Active Directory track finished.'},
   {k:['degree','education','msc','university','cardiff','grade','mark','bca','study'],q:'What is your degree?',
    a:'MSc Cyber Security and Technology at Cardiff University (2025 to 2026). The course is completed and the final result is pending. My dissertation was PrivBot, a Linux privilege escalation tool. Before that, a BCA from Kristu Jayanti University, Bengaluru.'},
   {k:['active directory','ad','kerberos','windows','domain','bloodhound','adcs'],q:'How strong is your Active Directory?',
    a:'It is my deepest area. I built a domain by hand with a controller, servers and workstations, and I have worked full compromise chains on Hack The Box through Kerberoasting, delegation abuse, certificate services (ESC4), LAPS and backup privileges. Building it myself is what lets me explain the fix, not only the attack.'},
   {k:['weak','gap','improve','not good','struggle','honest'],q:'What is your biggest gap?',
    a:'I have not done a paid client engagement yet. Everything here is labs, my own tooling and one real world finding. That is exactly why I want a team with a methodology and seniors I can learn from. I pick things up fast and I write everything down.'},
   {k:['report','writing','write','communicat','client','consult'],q:'Can you write a report?',
    a:'That is the part I take most seriously. My writeups cover the reasoning and the fix, not command lists. A finding is not finished until the team that owns the system can act on it. There is a client style report for Titanic linked from the top of this page, and the writeups section in station 02 links ten more.'},
   {k:['where','location','based','relocat','remote','office','travel','london'],q:'Where are you based?',
    a:'Cardiff, UK, and open to relocating anywhere in the UK. Hybrid, remote or on site all work.'},
   {k:['available','availability','start','notice','when can'],q:'When can you start?',
    a:'I am available now, with two weeks\' notice.'},
   {k:['visa','sponsor','right to work','work permit','immigration','citizen','clearance'],q:null,
    a:'That is one I answer directly and precisely. Email me at nishadkhobragade78@gmail.com and I will give you the exact current position.'},
   {k:['salary','pay','money','compensation','expected salary','expectations'],q:null,
    a:'Happy to talk numbers once we both know the role is a fit. Email is the fastest way to start that conversation.'},
   {k:['community','bsides','volunteer','ctf','event','team'],q:'What do you do in the community?',
    a:'Volunteer crew at BSides Bristol, BSides Cheltenham and CSides Weston-super-Mare in 2026, and a confirmed volunteer for BSides London. I was also a member of the winning team in the Cardiff University internal Capture the Flag competition.'},
   {k:['contact','email','reach','linkedin','call','interview','hire','talk'],q:'How do I contact you?',
    a:'Email: nishadkhobragade78@gmail.com\nLinkedIn: linkedin.com/in/nishadkhobragade\nGitHub: github.com/Kraton17\nMy CV is at /cv.pdf on this site. Email is fastest.'},
   {k:['roadmap','plan','plans','next','future','goal','goals','five years','ambition'],q:'What is your roadmap?',
    a:'Now: writing up more machines as client-style reports.\nNext: a first role.\nAnd the real goal: a first role in a SOC, security analyst or penetration testing team where I can learn a house methodology from seniors and start delivering. Station 01 has the full done, now, next view.'},
   {k:['free','resource','resources','loot','checklist','prompt','download','template','cheat'],q:null,
    a:'Station 06 is a free loot drop, no sign-up: an Active Directory first-hour checklist, a prompt that turns raw notes into a client-ready finding, a 60 second guide for recruiters reading pentester CVs, and a home AD lab blueprint. Each has a copy button.'},
   {k:['cv','resume','résumé','download','pdf','role','roles','soc','analyst','looking for','position'],q:'What roles are you looking for?',
    a:'Junior roles as a security analyst, SOC analyst or junior penetration tester, anywhere in the UK. My CV is at /cv.pdf on this site, and the writeups section in station 02 shows how I work.'},
   {k:['hello','hi','hey'],q:null,a:'Hello. Ask me anything you would ask in a first interview.'}
  ];
  var ask=$('#ask'),log=$('#log'),fab=$('#fab'),qs=$('#qs'),typing=null;
  function say(t,cls){var d=el('div','msg '+cls);d._full=t;log.appendChild(d);if(cls==='q'||reduce){d.textContent=t;log.scrollTop=log.scrollHeight;return}
    var i=0;clearInterval(typing);typing=setInterval(function(){i+=3;d.textContent=t.slice(0,i);log.scrollTop=log.scrollHeight;if(i>=t.length)clearInterval(typing)},14)}
  /* whole word matching: a keyword counts only as a word or word prefix, never inside another word */
  function answer(q){var s=' '+(q.toLowerCase().match(/[a-z0-9]+/g)||[]).join(' ')+' ',best=null,bs=0;
    KB.forEach(function(e){var n=0;e.k.forEach(function(k){var kk=k.trim();if(!kk)return;var pre=kk.length>=5&&kk.indexOf(' ')<0;if(s.indexOf(' '+kk+(pre?'':' '))>=0)n+=kk.length});if(n>bs){bs=n;best=e}});
    return best&&bs>=3?best.a:'I only answer from my real record, and I do not have a line for that one. Try one of the questions below, or email me and ask it directly.'}
  function put(q){if(typing){clearInterval(typing);var l=log.lastChild;if(l&&l._full)l.textContent=l._full}say(q,'q');var a=answer(q);setTimeout(function(){say(a,'a');log.lastChild._full=a},reduce?0:260)}
  function open(q){ask.hidden=false;fab.hidden=true;tty('[*] interview channel opened');if(!log.children.length){say('I am a small question and answer bot loaded with Nishad\'s real CV. I cannot make things up about him. What do you want to know?','a')}if(q)put(q);else $('#askI').focus()}
  KB.filter(function(e){return e.q}).forEach(function(e,i){var b=el('button','',e.q);b.type='button';b.addEventListener('click',function(){put(e.q)});qs.appendChild(b);
    if(i<4){var t=el('button','btn line',e.q);t.type='button';t.addEventListener('click',function(){open(e.q)});$('#tq').appendChild(t)}});
  fab.addEventListener('click',function(){open()});
  function shut(){ask.hidden=true;fab.hidden=false;fab.focus()}
  $('#askX').addEventListener('click',shut);
  ask.addEventListener('keydown',function(e){if(e.key==='Escape'){e.preventDefault();shut();return}
    if(e.key!=='Tab')return;var f=$$('button,input',ask).filter(function(x){return x.offsetParent!==null});if(!f.length)return;
    var a=f[0],z=f[f.length-1];if(e.shiftKey&&document.activeElement===a){e.preventDefault();z.focus()}else if(!e.shiftKey&&document.activeElement===z){e.preventDefault();a.focus()}});
  $('#askF').addEventListener('submit',function(e){e.preventDefault();var v=$('#askI').value.trim();$('#askI').value='';if(v)put(v)});
})();

})();

/* 2026-11-25: keep the chat button off the first screen so it never covers the hero buttons */
/* at the exit station every address is already on the page, so the floating button is only in the way */
(function(){var f=document.getElementById('fab');if(!f)return;var ex=document.getElementById('s9');function u(){var top=pageYOffset<innerHeight*.6,atExit=!!ex&&ex.getBoundingClientRect().top<innerHeight*.75;f.classList.toggle('away',top||atExit)}addEventListener('scroll',u,{passive:true});addEventListener('resize',u);u()})();

/* ---------- station 06: privilege escalation triage. Four real-shaped hosts, one route each.
   Everything is local: no network, no storage, no third-party call, and it runs with the page offline. ---------- */
(function(){
  function $(s){return document.querySelector(s)}
  function el(t,c,h){var e=document.createElement(t);if(c)e.className=c;if(h!=null)e.innerHTML=h;return e}
  function $$(s,r){return [].slice.call((r||document).querySelectorAll(s))}
  function tty(m){try{if(window.__tty)window.__tty(m)}catch(e){}}
  var reduce=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  var out=$('#triOut');if(!out)return;
  var ask=$('#triAsk'),opts=$('#triOpts'),rev=$('#triRev'),nxt=$('#triNext'),rst=$('#triReset'),nLab=$('#triN'),sLab=$('#triS');
  var H=[
   {out:'analyst@app01:~$ <b>id</b>\nuid=1001(analyst) gid=1001(analyst) groups=1001(analyst)\n\nanalyst@app01:~$ <b>sudo -l</b>\nMatching Defaults entries for analyst on app01:\n    env_reset, secure_path=/usr/sbin:/usr/bin:/sbin:/bin\n\nUser analyst may run the following commands on app01:\n    (root) /usr/bin/systemctl status nginx\n    <em>(ALL) NOPASSWD: /usr/bin/find</em>\n    (root) NOPASSWD: /usr/bin/apt-get update',
    ask:'Which line gets you a root shell, using nothing you do not already have?',
    opts:[
     {t:'systemctl status nginx, as root',ok:false,
      why:'A real technique, but not on this host. Long systemctl output is paged, and a pager will run <code>!sh</code> for you. Two problems here: the rule has no NOPASSWD, so it wants the analyst password you do not hold, and the status of one unit is short enough that no pager opens. Keep it for the host where it is NOPASSWD.'},
     {t:'find, permitted as ALL with NOPASSWD',ok:true,
      why:'find takes <code>-exec</code>, and whatever -exec runs inherits the privilege find is running with. <code>sudo find . -maxdepth 0 -exec /bin/sh \\;</code> is a root shell: no password, no exploit, no file written. A sudo rule for find is a sudo rule for everything, which is why GTFOBins lists it and why this is the first line I would read.'},
     {t:'apt-get update, as root with NOPASSWD',ok:false,
      why:'The distractor, because the word root sits next to it. apt-get can be turned into a shell through an <code>-o APT::Update::Pre-Invoke</code> hook, but sudoers has pinned the arguments to exactly <code>update</code>, so you cannot add an option. A rule with its arguments spelled out is a much smaller rule than it looks.'}]},
   {out:'www-data@web02:/$ <b>find / -perm -4000 -type f 2&gt;/dev/null</b>\n/usr/bin/chfn\n/usr/bin/passwd\n/usr/bin/sudo\n/usr/bin/pkexec\n/usr/bin/mount\n<em>/opt/maint/tar</em>\n\nwww-data@web02:/$ <b>ls -l /opt/maint/tar</b>\n-rwsr-xr-x 1 root root 531928 Mar  4  2026 /opt/maint/tar',
    ask:'Five of these are normal. Which one is the finding?',
    opts:[
     {t:'/usr/bin/pkexec',ok:false,
      why:'Not from this output. pkexec is setuid on every Debian and Ubuntu install, and the well known route into it is CVE-2021-4034, which depends entirely on the polkit version. This listing does not show a version, so naming it would be a guess dressed as a finding. Check the installed polkit package first, then decide.'},
     {t:'/usr/bin/passwd and /usr/bin/chfn',ok:false,
      why:'Both are setuid by design: they have to write /etc/shadow and /etc/passwd as root. They are only interesting when the version carries a known flaw. Flagging them off a bare listing is how a report fills up with findings a client cannot act on.'},
     {t:'/opt/maint/tar',ok:true,
      why:'Nothing ships a setuid tar and nothing ships anything in /opt/maint, so a person put it there to let a maintenance job read protected files. tar has <code>--checkpoint-action=exec</code>, which runs a command part way through an archive: <code>/opt/maint/tar -cf /dev/null /dev/null --checkpoint=1 --checkpoint-action=exec=/bin/sh</code>. The path gave it away before the technique did.'}]},
   {out:'analyst@logsrv:~$ <b>id</b>\nuid=1001(analyst) gid=1001(analyst) groups=1001(analyst),<em>50(staff)</em>\n\nanalyst@logsrv:~$ <b>grep -v \'^#\' /etc/crontab</b>\nSHELL=/bin/sh\nPATH=/usr/local/sbin:/usr/local/bin:/sbin:/bin:/usr/sbin:/usr/bin\n*/5 *  *  *  * root  /usr/local/bin/rotate-logs.sh\n\nanalyst@logsrv:~$ <b>ls -l /etc/crontab /usr/local/bin/rotate-logs.sh</b>\n-rw-r--r-- 1 root root  1136 Jan  9  2026 /etc/crontab\n<em>-rwxrwxr-x 1 root staff  412 Oct 22  2026 /usr/local/bin/rotate-logs.sh</em>',
    ask:'Root runs that script every five minutes. What is your move?',
    opts:[
     {t:'Edit /etc/crontab and add a root job of your own',ok:false,
      why:'Read the permissions once more: /etc/crontab is <code>-rw-r--r-- root root</code> and you are neither. Being able to read a cron table is not being able to write one. This is the most common misread of this exact output.'},
     {t:'Hijack the PATH the cron job runs with',ok:false,
      why:'A good instinct, and it is the route when a script calls a binary by bare name and you can write to an earlier PATH directory. Here cron uses the system PATH and you can write to none of it. You also do not need it, because you can write the script itself, which is quieter and certain.'},
     {t:'Append to rotate-logs.sh and wait one cycle',ok:true,
      why:'The script is group-writable and the group is staff, which <code>id</code> says you are in. Root executes it on a schedule, so nothing needs triggering: add a line, wait five minutes. Append rather than overwrite, so the client keeps their log rotation, and note the time, because on a report the five minute window is the evidence.'}]},
   {out:'analyst@build03:~$ <b>getcap -r / 2&gt;/dev/null</b>\n/usr/bin/ping                 cap_net_raw=ep\n/usr/bin/mtr-packet           cap_net_raw=ep\n<em>/opt/venv/bin/python3.12      cap_setuid=ep</em>\n\nanalyst@build03:~$ <b>sudo -l</b>\n[sudo] password for analyst: \nsudo: 1 incorrect password attempt\n\nanalyst@build03:~$ <b>find / -perm -4000 -type f 2&gt;/dev/null</b>\n/usr/bin/su\n/usr/bin/mount\n/usr/bin/passwd',
    ask:'No sudo rights and nothing out of place in the setuid list. Where is the route?',
    opts:[
     {t:'python3.12 carrying cap_setuid',ok:true,
      why:'cap_setuid lets a process call setuid(0) without being owned by root and setuid, and Python will make that call on request: <code>/opt/venv/bin/python3.12 -c \'import os; os.setuid(0); os.system("/bin/sh")\'</code>. One line, no exploit, no password. A capability on an interpreter is the same mistake as a setuid interpreter, and it attracts far less attention because getcap is not in most checklists.'},
     {t:'ping and mtr-packet with cap_net_raw',ok:false,
      why:'Normal, and not an escalation. cap_net_raw is how ping opens a raw socket without being setuid root: it is the safer modern replacement for setuid on exactly these binaries. Those two lines are what a correctly configured host looks like.'},
     {t:'The sudo prompt, so try passwords for analyst',ok:false,
      why:'No. The prompt only tells you sudo is installed and you do not have the password. Guessing a user password on a client estate is loud, it locks accounts, and it is usually out of scope anyway. There is already a one-line route above it.'}]}];
  var LTR='ABC',at=0,score=0,done=false;
  function esc(t){return t.replace(/&/g,'&amp;').replace(/</g,'&lt;')}
  function draw(){
    var h=H[at];done=false;
    nLab.textContent='Host '+(at+1)+' of '+H.length;
    sLab.textContent=score+' right so far';
    out.innerHTML=h.out;ask.textContent=h.ask;
    opts.innerHTML='';rev.hidden=true;rev.innerHTML='';nxt.hidden=true;
    h.opts.forEach(function(o,i){
      var b=el('button','tbtn','<i>'+LTR[i]+'</i><span>'+esc(o.t)+'</span>');b.type='button';
      b.addEventListener('click',function(){pick(i)});opts.appendChild(b)});
  }
  function pick(i){
    if(done)return;done=true;
    var h=H[at],right=h.opts[i].ok;if(right)score++;
    $$('.tbtn',opts).forEach(function(b,j){b.disabled=true;b.classList.add(h.opts[j].ok?'ok':'no')});
    sLab.textContent=score+' right so far';
    var html='<p class="verdict'+(right?' good':'')+'">'+(right?'That is the one.':'Not that one.')+'</p><dl>';
    h.opts.forEach(function(o,j){
      html+='<dt>'+LTR[j]+'. '+esc(o.t)+(o.ok?' / the route':' / not the route')+(j===i?' / your pick':'')+'</dt><dd class="'+(j===i?'pick':'')+'">'+o.why+'</dd>'});
    html+='</dl>';
    if(at===H.length-1){
      html+='<p class="triend">'+score+' of '+H.length+'. Every one of those was a judgement about evidence rather than a command, which is the whole argument of my dissertation: a rule engine can hold eighty-four of these judgements and never get bored at line two hundred, so the interesting question is what a language model adds on top of a core that already works without it. Each answer above has the shape of a finding too: what the evidence shows, what it does not show yet, and the one thing you would check before writing it down.</p>';
    }
    rev.innerHTML=html;rev.hidden=false;
    /* the explanations arrive in the order the options were listed. --j goes on through CSSOM,
       never as a style attribute: the page's CSP is style-src 'self' and a style attribute
       parsed from markup is blocked by it. */
    $$('dt',rev).forEach(function(n,j){n.style.setProperty('--j',j)});
    $$('dd',rev).forEach(function(n,j){n.style.setProperty('--j',j)});
    var te=rev.querySelector('.triend');if(te)te.style.setProperty('--j',h.opts.length);
    nxt.hidden=at===H.length-1;
    tty(right?'[+] triage host '+(at+1)+': path identified':'[!] triage host '+(at+1)+': that one is a trap');
  }
  nxt.addEventListener('click',function(){if(at<H.length-1){at++;draw();$('#triOut').scrollIntoView({block:'center',behavior:reduce?'auto':'smooth'})}});
  rst.addEventListener('click',function(){at=0;score=0;draw()});
  draw();
})();
