/* Original pixel artwork, drawn at native pixel size. */
const palette={
 Codex:['#415ee9','#87b7ff','#3256b1','#d9edff'],
 Claude:['#dc7042','#ffab6b','#ac462e','#ffebc9'],
 Gemini:['#8964db','#c099ff','#6942aa','#f6dcff']
};
function painter(c){
 const ctx=c.getContext('2d');
 const box=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(Math.floor(x),Math.floor(y),Math.floor(w),Math.floor(h))};
 const line=(x,y,w,h,col)=>{const n=Math.max(Math.abs(w),Math.abs(h));for(let i=0;i<=n;i++)box(x+w*i/n,y+h*i/n,1,1,col)};
 return {ctx,box,line}
}
function robot(c,who,x,y){
 const {box:b}=painter(c), [mid,light,dark,pale]=palette[who], ink='#2a3456';
 let r=(a,d,w,h,z)=>b(x+a,y+d,w,h,z);
 r(12,2,2,5,ink);r(11,0,4,3,ink);r(12,0,2,2,light);
 r(5,5,16,16,ink);r(3,7,20,12,ink);r(2,9,22,8,ink);
 r(0,10,26,6,ink);r(1,11,24,4,mid);
 r(4,7,18,11,mid);r(6,6,14,14,mid);r(6,6,14,2,pale);r(4,8,18,3,light);r(3,11,20,5,light);
 r(5,10,16,7,ink);r(6,9,14,9,ink);r(7,10,12,1,'#414969');
 r(8,12,2,3,'#fcffff');r(15,12,2,3,'#fcffff');r(11,15,3,1,light);
 r(6,15,2,1,mid);r(18,15,2,1,mid);r(7,19,12,1,light);
 r(7,21,12,6,ink);r(8,21,10,5,mid);r(10,21,6,3,pale);
 r(4,22,4,5,ink);r(18,22,4,5,ink);r(5,22,2,4,light);r(19,22,2,4,light);
}
function artwork(){
 document.querySelectorAll('canvas.bot').forEach(c=>{c.width=32;c.height=32;robot(c,c.dataset.bot,3,3)});
 let c=document.getElementById('scene');if(!c)return;
 let w=c.width=Math.max(322,Math.round(c.clientWidth/c.clientHeight*82)),h=c.height=82;
 const {ctx,box:b,line}=painter(c);
 let seed=31,random=()=>((seed=seed*16807%2147483647)/2147483647);
 let g=ctx.createLinearGradient(0,0,0,h);g.addColorStop(0,'#a6d6ff');g.addColorStop(.65,'#e2f5ff');g.addColorStop(1,'#fff2d5');b(0,0,w,h,g);
 function cloud(x,y,z){
  for(const [a,d,u,v] of [[0,9,43,3],[5,6,32,5],[12,3,17,6],[15,1,10,3],[32,5,5,2],[40,8,2,2],[46,11,5,1]]){
    b(x+a*z,y+d*z,u*z,v*z,'#ffffffed')
  }
 }
 cloud(w-240,4,1.5);cloud(w-80,1,.96);cloud(w-303,25,1.15);cloud(w-134,18,.67);cloud(w-42,19,1.4);
 for(let x=0;x<w;x++){
    let y=49+Math.round(4*Math.sin(x/22)+2*Math.cos(x/9)+Math.sin(x/2.7));b(x,y,1,34,'#abcee7')
 }
 for(let j=0;j<2;j++){
  for(let x=0;x<w;x+=Math.floor(random()*9+4)){
    let k=Math.floor(4+random()*13),y=Math.floor(60-k+j*6),a=Math.floor(random()*10+5);
    b(x,y,a,k,j?'#92b6d9':'#c4dcf3');b(x,y,2,k,'#d8ecfb');
    if(random()>.6)b(x+2,y-2,3,2,'#b1d0eb');
    for(let i=x+3;i<x+a-1;i+=3)for(let d=y+2;d<y+k;d+=3)b(i,d,1,2,random()>.7?'#fff6df':'#deeffb');
  }
 }
 function leaf(x,y,sz,mid,top){
  b(x-sz,y-sz*.5,sz*2,sz,mid);b(x-sz*.65,y-sz*.8,sz*1.3,sz*1.6,mid);
  b(x-sz*.45,y-sz,sz,sz*2,mid);b(x-sz*.38,y-sz,sz*.8,2,top);b(x-sz*.68,y-sz*.75,sz*.5,2,top);
  for(let j=0;j<sz;j++)b(x+random()*sz-sz*.8,y-random()*sz*.71,2,1,top)
 }
 for(let x=0;x<w+7;x+=4)leaf(x,62+Math.sin(x/13)*4,Math.floor(6+random()*8),'#6db398','#ace3a0');
 b(0,66,w,16,'#9cce7e');b(0,75,w,7,'#75b977');
 for(let i=0;i<120;i++)b(random()*w,66+random()*16,random()*6+1,1,random()>.5?'#dcef91':'#5daa79');
 for(const [x,y] of [[w-227,24],[w-211,28],[w-114,11]]){
  b(x,y,2,1,'#6077ab');b(x+2,y+1,2,1,'#6077ab');b(x+4,y,2,1,'#6077ab')
 }
 for(let i=0;i<3;i++){
  let x=w-10-i*5; b(x,12,3,56,'#585977');line(x,32,-14,-11,'#585977');
  leaf(x,18+4*i,16,'#589476','#90ca84');leaf(x+6,9+i*8,13,'#77b882','#bde286');
 }
 const ink='#363957';
 let x=w-184,y=57;
 b(x-7,18,2,43,ink);b(x-9,15,6,5,ink);b(x-8,13,4,5,'#fef7d5');
 b(x-10,20,7,1,ink);b(x-8,19,4,1,'#ffb869');
 b(x-3,70,153,4,'#709f74');b(x+7,74,132,2,'#709f74');
 function pot(x,y){
   b(x-4,y-9,9,10,ink);b(x-3,y-7,7,7,'#cc6345');b(x-5,y-10,11,3,ink);b(x-4,y-9,9,2,'#ffa873');
   b(x,y-22,1,12,'#26715d');b(x-2,y-23,4,8,'#317d55');b(x-1,y-22,2,4,'#8ec663');
   b(x-6,y-17,5,4,'#4e9850');b(x-4,y-14,4,3,'#377b56');b(x+1,y-16,4,4,'#4ca15d');b(x+4,y-19,3,5,'#9cca5a');
 }
 for(let i=0;i<3;i++){
  let dx=x+i*49;
  b(dx+11,37,19,28,ink);b(dx+13,39,15,23,'#6373a3');
  b(dx+19,62,3,9,ink);b(dx+12,69,17,2,ink);b(dx+11,71,3,2,ink);b(dx+27,71,3,2,ink);
  robot(c,['Claude','Codex','Gemini'][i],dx+3,27);
  b(dx,54,49,5,ink);b(dx+1,54,47,2,'#ffda90');b(dx+2,56,45,2,'#dc915e');
  b(dx+3,59,3,13,ink);b(dx+44,59,3,13,ink);b(dx+4,59,1,12,'#975947');b(dx+45,59,1,12,'#975947');
  b(dx+18,42,19,12,ink);b(dx+19,43,17,10,'#7f94ba');b(dx+20,43,15,1,'#cad8ef');b(dx+26,47,3,2,'#edf5ff');b(dx+12,53,25,1,ink);
  if(i===2)pot(dx+42,54);
  else{b(dx+6,48,5,6,ink);b(dx+6,48,4,5,'#fff6df');b(dx+10,49,2,3,'#fbdda5')}
  const ax=dx+9,ay=i===1?7:10;
  b(ax-1,ay+2,16,7,ink);b(ax+1,ay,12,11,ink);b(ax+4,ay+10,3,3,ink);b(ax,ay+2,14,7,'#fff');b(ax+1,ay+1,12,9,'#fff');b(ax+5,ay+9,1,3,'#fff');
  if(!i){b(ax+4,ay+3,6,1,'#d97845');b(ax+4,ay+5,6,1,'#d97845');b(ax+4,ay+7,4,1,'#d97845')}
  if(i===1){line(ax+5,ay+3,-2,2,'#4c63e5');line(ax+3,ay+5,2,2,'#4c63e5');line(ax+9,ay+3,2,2,'#4c63e5');line(ax+9,ay+7,2,-2,'#4c63e5');line(ax+8,ay+3,-2,5,'#4c63e5')}
  if(i===2){line(ax+4,ay+5,2,2,'#8758ce');line(ax+6,ay+7,4,-4,'#8758ce');line(ax+6,ay+8,4,-4,'#8758ce')}
 }
 pot(x-10,72);pot(x+155,72);
 for(let j=0;j<11;j++){let a=w-44+j*5;leaf(a,82,6+random()*9,'#458669','#69ba6b');b(a-2,78-random()*7,2,2,j%2?'#ffce66':'#fdf4ea')}
 let fade=ctx.createLinearGradient(0,0,w,0);fade.addColorStop(0,'#ebf2ff');fade.addColorStop(.24,'#ebf2fffa');fade.addColorStop(.62,'#ebf2ff00');b(0,0,w,h,fade)
}
window.addEventListener('resize',artwork);
