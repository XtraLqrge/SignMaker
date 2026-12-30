const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
function load(){
  const document={readyState:'complete',getElementById(){return null;}};
  const c=vm.createContext({document,window:{},console:{warn(){}}});
  vm.runInContext(read('public/js/ButtonCopy.js'),c,{filename:'ButtonCopy.js'});
  vm.runInContext(read('public/js/Panel.js'),c,{filename:'Panel.js'});
  return c;
}
const mask=(w,h,inside)=>{const out=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)out[y*w+x]=inside(x,y)?1:0;return out;};
const gaps=dots=>dots.slice(1).map((dot,i)=>Math.hypot(dot.x-dots[i].x,dot.y-dots[i].y));

test('a straight stroke gets evenly spaced dots down its middle that stay inside the stroke',()=>{
  const {window}=load();
  const w=240,h=40,dots=window.SignMakerButtonCopy.strokeDots(mask(w,h,(x,y)=>x>=10&&x<230&&y>=12&&y<28),w,h,{radius:4,pitch:12})
    .sort((a,b)=>a.x-b.x);
  assert.ok(dots.length>=17&&dots.length<=19,`dot count ${dots.length}`);
  for(const dot of dots){
    assert.ok(Math.abs(dot.y-20)<1.5,`off center at y=${dot.y}`);
    assert.ok(dot.x-dot.r>=10&&dot.x+dot.r<=230,'dot runs past the stroke end');
  }
  // The row reaches the square ends instead of stopping a half-width short.
  assert.ok(dots[0].x<18&&dots[dots.length-1].x>222,`row spans ${dots[0].x.toFixed(1)}–${dots[dots.length-1].x.toFixed(1)}`);
  const spacing=gaps(dots);
  assert.ok(Math.max(...spacing)-Math.min(...spacing)<2,`uneven spacing ${spacing.map(n=>n.toFixed(1))}`);
});

test('buttons are one size on thin and thick strokes alike',()=>{
  const {window}=load();
  const w=240,h=120,radii=new Set(window.SignMakerButtonCopy.strokeDots(
    mask(w,h,(x,y)=>x>=10&&x<230&&((y>=10&&y<18)||(y>=50&&y<100))),w,h,{radius:3,pitch:9}).map(dot=>dot.r));
  assert.deepEqual([...radii],[3]);
});

test('a ring of copy, like the letter O, gets a closed loop of dots along its center',()=>{
  const {window}=load();
  const w=200,h=200,distance=(x,y)=>Math.hypot(x+0.5-100,y+0.5-100);
  const dots=window.SignMakerButtonCopy.strokeDots(mask(w,h,(x,y)=>distance(x,y)>=60&&distance(x,y)<=76),w,h,{radius:4,pitch:12});
  assert.ok(dots.length>=33&&dots.length<=38,`dot count ${dots.length}`);
  for(const dot of dots)assert.ok(Math.abs(Math.hypot(dot.x-100,dot.y-100)-68)<2,'dot is off the ring center');
  const angles=dots.map(dot=>Math.atan2(dot.y-100,dot.x-100)).sort((a,b)=>a-b);
  const steps=angles.map((angle,i)=>(i?angle-angles[i-1]:angle+Math.PI*2-angles[angles.length-1]));
  assert.ok(Math.max(...steps)<(Math.PI*2/dots.length)*1.5,'the loop has a gap');
});

test('two strokes meeting in a flat-bottomed V, like the foot of a W, carry their buttons down into the foot',()=>{
  const {window}=load();
  // Strokes 18 px wide meeting at the bottom, the point cut off flat at y=150.
  const w=200,h=170,line=(x,y,x1,y1,x2,y2)=>{const dx=x2-x1,dy=y2-y1,t=Math.max(0,Math.min(1,((x-x1)*dx+(y-y1)*dy)/(dx*dx+dy*dy)));return Math.hypot(x-x1-t*dx,y-y1-t*dy);};
  const inside=(x,y)=>y>=10&&y<150&&(line(x,y,40,0,100,200)<9||line(x,y,160,0,100,200)<9);
  const dots=window.SignMakerButtonCopy.strokeDots(mask(w,h,inside),w,h,{radius:3,pitch:9});
  const lowest=Math.max(...dots.map(dot=>dot.y));
  assert.ok(lowest>140,`buttons stop at y=${lowest.toFixed(1)}, short of the foot at 150`);
  for(const dot of dots)assert.ok(inside(Math.floor(dot.x),Math.floor(dot.y)),'button off the copy');
});

test('outlined shapes carry one row of buttons just inside their edge, not across their middle',()=>{
  const {window}=load();
  const w=220,h=220,dots=window.SignMakerButtonCopy.strokeDots(mask(w,h,(x,y)=>x>=10&&x<210&&y>=10&&y<210),w,h,{radius:3,pitch:9,outline:true});
  assert.ok(dots.length>70,`dot count ${dots.length}`);
  for(const dot of dots){
    const edge=Math.min(dot.x-10,210-dot.x,dot.y-10,210-dot.y);
    assert.ok(edge>3&&edge<8,`dot ${edge.toFixed(1)}px from the edge`);
  }
});

test('panels name the button copy layers that are turned on, glow only lights other layers, and VMS panels have none',()=>{
  const {Panel}=vm.runInContext('({Panel})',load());
  assert.deepEqual([...Panel.getButtonCopyLayers({})],[]);
  assert.deepEqual([...Panel.getButtonCopyLayers({buttonCopyText:true,buttonCopyShields:true})],['text','shields']);
  assert.deepEqual([...Panel.getButtonCopyLayers({buttonCopyText:true,buttonCopyBorders:true,buttonCopyShields:true})],['borders','text','shields']);
  assert.deepEqual([...Panel.getButtonCopyLayers({buttonCopyText:true,isVms:true})],[]);
  assert.deepEqual([...Panel.getButtonCopyLayers({buttonCopyArrows:true,buttonCopyGlow:true})],['arrows','glow']);
  // Glow alone has nothing to light.
  assert.deepEqual([...Panel.getButtonCopyLayers({buttonCopyGlow:true})],[]);
});
