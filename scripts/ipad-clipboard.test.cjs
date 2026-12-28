const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const read=file=>fs.readFileSync(path.join(__dirname,'..','public/js',file),'utf8');

const encode=(width,height,pixels)=>{
  let reply;
  const self={postMessage:message=>{reply=message;}};
  vm.runInNewContext(read('WebPEncoder.js'),{self,Uint8Array,Uint16Array,Uint32Array,Int32Array,DataView,Math});
  self.onmessage({data:{width,height,pixels:Uint8Array.from(pixels).buffer}});
  return reply;
};

test('the WebP encoder writes a lossless file with alpha and the exact image size',()=>{
  const {file}=encode(300,5,Array(300*5).fill([0,96,80,255]).flat());
  const bytes=Buffer.from(file);
  assert.equal(bytes.toString('latin1',0,4),'RIFF');
  assert.equal(bytes.readUInt32LE(4),bytes.length-8);
  assert.equal(bytes.toString('latin1',8,16),'WEBPVP8L');
  assert.equal(bytes[20],0x2f);
  const header=bytes.readUInt32LE(21);
  assert.equal((header&0x3fff)+1,300);
  assert.equal((header>>>14&0x3fff)+1,5);
  assert.equal(header>>>28,1,'Alpha is used and the version is zero');
  assert.ok(bytes.length<80,'Flat color must compress');
});
test('WebP output still matches files checked pixel for pixel with libwebp',()=>{
  const width=97,height=61,pixels=[];
  for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels.push(...(x<30&&y<20?[0,0,0,0]:(x*y)%7?[0,96,80,255]:[255,255,255-x,200+y%50]));
  if(process.env.WEBP_SAMPLE)fs.writeFileSync(process.env.WEBP_SAMPLE,encode(width,height,pixels).file);
  assert.equal(crypto.createHash('sha256').update(encode(width,height,pixels).file).digest('hex').slice(0,16),'37490580622a47f5');
});
test('images WebP cannot hold are reported instead of written',()=>{
  assert.match(encode(16384,1,Array(16384*4).fill(0)).error,/too large/);
  assert.match(encode(2,2,[0,0,0,0]).error,/does not match/);
});

const setup=({userAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari',maxTouchPoints=5,screen={width:1024,height:1366},allowed=()=>true,workerError}={})=>{
  const state={time:0,copies:0,frames:0,revoked:[],allowed};
  const window={navigator:{userAgent,maxTouchPoints},screen};
  class Worker {
    constructor(url){state.worker=String(url);}
    postMessage(){setImmediate(()=>this.onmessage({data:workerError?{error:workerError}:{file:new Uint8Array(4)}}));}
    terminate(){state.terminated=true;}
  }
  const element=tag=>tag==='canvas'
    ? {getContext:()=>({drawImage(){},getImageData:(x,y,width,height)=>({width,height,data:new Uint8Array(width*height*4)})})}
    : {style:{},setAttribute(){},remove(){state.frames--;},contentDocument:{execCommand:name=>{assert.equal(name,'copy');const ok=state.allowed();if(ok)state.copies++;return ok;}}};
  let urls=0;
  class PageURL extends URL { static createObjectURL(){return 'blob:'+ ++urls;} static revokeObjectURL(url){state.revoked.push(url);} }
  vm.runInNewContext(read('IPadClipboard.js'),{window,Worker,Blob,Uint8Array,URL:PageURL,
    performance:{now:()=>state.time},fetch:()=>new Promise(resolve=>setImmediate(resolve)),
    createImageBitmap:async()=>({width:2,height:2,close(){}}),
    document:{baseURI:'https://example.test/',createElement:element,body:{appendChild:node=>{state.frames++;setImmediate(()=>node.onload());}}}});
  return {clipboard:window.SignMakerIPadClipboard,state};
};

test('WebP copying is limited to iPads',()=>{
  const isIPad=options=>setup(options).clipboard.isIPad();
  assert.equal(isIPad(),true,'iPadOS identifying as a Mac');
  assert.equal(isIPad({userAgent:'Mozilla/5.0 (iPad; CPU OS 27_3 like Mac OS X)'}),true);
  assert.equal(isIPad({maxTouchPoints:0}),false,'Mac');
  assert.equal(isIPad({screen:{width:393,height:852}}),false,'iPhone requesting desktop sites');
  assert.equal(isIPad({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X)',screen:{width:393,height:852}}),false);
  assert.equal(isIPad({userAgent:'Mozilla/5.0 (Linux; Android 16)'}),false);
});
test('a sign that is ready in time is copied by the first tap',async()=>{
  const {clipboard,state}=setup();
  assert.equal(await clipboard.copy('sign',async()=>'png'),true);
  assert.equal(state.copies,1);
  assert.equal(state.frames,0,'The hidden frame is removed');
  assert.equal(state.terminated,true);
  assert.match(state.worker,/js\/WebPEncoder\.js$/);
});
test('a slow sign is kept for the next tap and is never copied after an edit',async()=>{
  const {clipboard,state}=setup({allowed:()=>false});
  let renders=0;
  const slow=async()=>{renders++;state.time+=20000;await new Promise(resolve=>setTimeout(resolve,20));return 'png';};
  assert.equal(await clipboard.copy('sign',slow),false);
  assert.equal(state.frames,1);
  state.allowed=()=>true;
  assert.equal(await clipboard.copy('sign',slow),true);
  assert.equal(renders,1,'The second tap uses the finished image');
  state.allowed=()=>false;
  assert.equal(await clipboard.copy('sign',slow),false);
  assert.equal(await clipboard.copy('edited',slow),false);
  assert.equal(renders,3,'An edited sign is rendered again');
  assert.equal(state.frames,1,'The outdated image is discarded');
});
test('rendering and encoding failures reach the caller so it can copy a PNG',async()=>{
  await assert.rejects(setup().clipboard.copy('sign',async()=>{throw Error('render failed');}),/render failed/);
  const {clipboard,state}=setup({workerError:'The image is too large for WebP.'});
  await assert.rejects(clipboard.copy('sign',async()=>'png'),/too large/);
  assert.equal(state.copies,0);
});
