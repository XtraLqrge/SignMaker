const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {parse:parseJS}=require('./build.cjs');
const {Node}=require('./fixtures/mobile-dom.cjs');
const {cascade}=require('./fixtures/css-cascade.cjs');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
const manifest=JSON.parse(read('build-manifest.json'));
const assets=['public/js/SignMigrations.js'];
const built=manifest.assets.find(asset=>asset.source==='js/SignMigrations.js');
if(built)assets.push('public/'+built.output);
const clone=value=>JSON.parse(JSON.stringify(value));
function declaration(file,name){
  const source=read(file),nodes=[parseJS(source)];
  while(nodes.length){const node=nodes.pop();
    if(node.type==='VariableDeclarator'&&node.id.name===name)return 'let '+source.slice(node.start,node.end)+';';
    for(const value of Object.values(node))if(Array.isArray(value))nodes.push(...value.filter(item=>item?.type));else if(value?.type)nodes.push(value);
  }
  throw Error('Missing '+name);
}
function load(file=assets[0],window={}){const c=vm.createContext({window});vm.runInContext(read(file),c);return c.window.SignMakerMigrations;}
const text=(type,fontFamily='Series EEM')=>({_elementType:type,textContent:'Series EEM',fontFamily});
function documentData(){return {panels:[{sign:{subPanels:[{blockElements:{rows:[[
  text('ControlTextElement'),text('AdvisoryMessageElement'),text('ActionMessageElement'),
  {_elementType:'GroupedBlockElement',blockElements:{rows:[[text('ControlTextElement'),{_elementType:'ShieldElement',bannerType:'None',bannerType2:' none ',bannerFontFamily:'Series EEM',bannerFontFamily1:'Series EEM',roadNameFontFamily:'Series EEM'}]]}},
]]}}]},exitTabs:[{fontFamily:'Series EEM',nestedExitTabs:[{fontFamily:'Series EEM'}]}]}],exitTabProfiles:{profiles:[{settings:{fontFamily:'Series EEM'}}]}};}
for(const asset of assets){
  const label=asset===assets[0]?'source':'production';
  test(`${label}: typed and nested control text migrates to EM while banners, messages, and exit tabs migrate to E`,()=>{
    const m=load(asset),data=documentData();assert.equal(m.migrate(data),true);
    const row=data.panels[0].sign.subPanels[0].blockElements.rows[0];
    assert.equal(row[0].fontFamily,'Series EM');assert.equal(row[0].textContent,'Series EEM');
    assert.equal(row[1].fontFamily,'Series E');assert.equal(row[2].fontFamily,'Series E');
    const inner=row[3].blockElements.rows[0];assert.equal(inner[0].fontFamily,'Series EM');
    assert.equal(inner[1].bannerType,'');assert.equal(inner[1].bannerType2,'');assert.equal(inner[1].bannerFontFamily,'Series E');assert.equal(inner[1].roadNameFontFamily,'Series E');
    assert.equal(data.panels[0].exitTabs[0].fontFamily,'Series E');assert.equal(data.panels[0].exitTabs[0].nestedExitTabs[0].fontFamily,'Series E');
    assert.equal(data.exitTabProfiles.profiles[0].settings.fontFamily,'Series E');assert.equal(m.migrate(data),false);
  });
  test(`${label}: old undo tags, untyped control rows, and stored default fields keep the control-text exception`,()=>{
    const m=load(asset),data={a:{__undoType:'ControlTextElement',fontFamily:'Series EEM'},b:{textContent:'City',spacing:0,fontFamily:'Series EEM'},
      c:{textContent:'Notice',spacing:0,horizPadding:.2,fontFamily:'Series EEM'},settingsDefaultsControlTextFontFamily:'Series EEM',settingsDefaultsAdvisoryFontFamily:'Series EEM'};
    m.migrate(data);assert.equal(data.a.fontFamily,'Series EM');assert.equal(data.b.fontFamily,'Series EM');assert.equal(data.c.fontFamily,'Series E');
    assert.equal(data.settingsDefaultsControlTextFontFamily,'Series EM');assert.equal(data.settingsDefaultsAdvisoryFontFamily,'Series E');
    assert.equal(m.preference('signMaker.controlTextFont','Series EEM'),'Series EM');assert.equal(m.preference('signMaker.bannerFontFamily','Series EEM'),'Series E');
  });
  test(`${label}: other fonts, text content, quoted None, and intentional blank banner slots are preserved`,()=>{
    const m=load(asset),data={fontFamily:'Series EM',bannerFontFamily:'Series D',label:'None',textContent:'None',bannerType:'"None"',bannerType2:'   ',choices:['Series EEM']};
    const before=clone(data);assert.equal(m.migrate(data),false);assert.deepEqual(data,before);
    assert.equal(m.serialized('not JSON'),'not JSON');data.circular=data;assert.equal(m.migrate(data),false);
  });
  test(`${label}: all saved template versions are converted without changing their identity or dates`,()=>{
    const m=load(asset),record={id:'saved',name:'My template',dateCreated:'old',dateModified:'unchanged',data:JSON.stringify(documentData()),variants:[{id:'v1',name:'Alternate',data:JSON.stringify(documentData()),fontFamily:''}]};
    assert.equal(m.template(record),true);
    for(const raw of [record.data,record.variants[0].data])assert.equal(JSON.parse(raw).panels[0].sign.subPanels[0].blockElements.rows[0][0].fontFamily,'Series EM');
    assert.equal(record.id,'saved');assert.equal(record.name,'My template');assert.equal(record.dateModified,'unchanged');assert.equal(record.variants[0].id,'v1');
    assert.equal(m.template(record),false);
  });
  test(`${label}: an EEM template-version override is baked into per-element fonts instead of forcing control text to E`,()=>{
    const m=load(asset),data=documentData();data.panels[0].sign.subPanels[0].blockElements.rows[0][0].fontFamily='Series 5WR';
    const record={data:JSON.stringify(data),variants:[{id:'eem',fontFamily:'Series EEM',data:JSON.stringify(data)}]};m.template(record);
    const row=JSON.parse(record.variants[0].data).panels[0].sign.subPanels[0].blockElements.rows[0];
    assert.equal(row[0].fontFamily,'Series EM');assert.equal(row[1].fontFamily,'Series E');assert.equal(record.variants[0].fontFamily,'');
    const session={templateEditor:{draft:clone(record),editorData:documentData(),formState:{variantFont:'Series EEM'}}};m.migrate(session);
    assert.equal(session.templateEditor.formState.variantFont,'');assert.equal(session.templateEditor.editorData.panels[0].exitTabs[0].fontFamily,'Series E');
  });
}

function migrationStartup(){
  const storage=new Map([['signMaker.migrations.shieldBannerNoneToBlank.v1','1']]),persistent=new Map();
  let snapshot=JSON.stringify({post:documentData()}),reads=0,preferences=0,commits=0,fail=false;
  const templates=[{id:'saved',data:JSON.stringify(documentData()),variants:[]}];
  const local={getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value),removeItem:key=>storage.delete(key)};
  const m=load(assets[0],{localStorage:local,indexedDB:{}});
  const c=vm.createContext({window:{SignMakerMigrations:m,localStorage:local,indexedDB:{}},console:{warn(){}},APP_STORAGE_KEY:'signMaker.autosave.v1',
    getPersistentValue:async key=>persistent.get(key)||null,setPersistentValue:async(key,value)=>{if(fail===true)throw Error('storage failed');persistent.set(key,value);},
    readSavedAppStateSnapshot:async()=>{reads++;return storage.get('signMaker.autosave.v1')||snapshot;},
    formHandler:{migrateSavedTypographyPreferences:async()=>{preferences++;}},
    initTemplateDB:async()=>({migrateTemplates:async transform=>{if(fail)throw Error('aborted');for(const record of templates)transform(record);commits++;}})});
  vm.runInContext(declaration('public/js/main.js','migrateSavedSignTypographyOnce')+';this.run=migrateSavedSignTypographyOnce;',c);
  return {m,c,storage,persistent,templates,counts:()=>({reads,preferences,commits}),fail:value=>{fail=value;},snapshot:value=>{snapshot=value;}};
}
test('startup migrates saved signs and templates once, even when the earlier banner migration already ran',async()=>{
  const h=migrationStartup();const result=await h.c.run();assert.equal(JSON.parse(result).post.panels[0].exitTabs[0].fontFamily,'Series E');
  assert.equal(h.storage.get(h.m.key),'1');assert.equal(h.persistent.get(h.m.key),'1');assert.deepEqual(h.counts(),{reads:1,preferences:1,commits:1});
  assert.equal(h.storage.get('signMaker.autosave.v1'),h.persistent.get('signMaker.autosave.v1'));
  const later={post:documentData()};h.storage.set('signMaker.autosave.v1',JSON.stringify(later));
  assert.equal(await h.c.run(),null);assert.deepEqual(h.counts(),{reads:1,preferences:1,commits:1});
  assert.equal(JSON.parse(h.storage.get('signMaker.autosave.v1')).post.panels[0].exitTabs[0].fontFamily,'Series EEM','Later explicit font choices must remain available');
});
test('failed storage leaves no completion marker and the next load retries all durable stores',async()=>{
  const h=migrationStartup();h.fail(true);await h.c.run();assert.equal(h.storage.has(h.m.key),false);assert.equal(h.persistent.has(h.m.key),false);
  h.fail(false);await h.c.run();assert.equal(h.storage.get(h.m.key),'1');assert.equal(h.counts().commits,1);
  assert.equal(JSON.parse(h.persistent.get('signMaker.autosave.v1')).post.panels[0].exitTabs[0].fontFamily,'Series E');
});
test('an IndexedDB completion marker prevents repeating the upgrade when localStorage is unavailable',async()=>{
  const h=migrationStartup();h.persistent.set(h.m.key,'1');assert.equal(await h.c.run(),null);assert.equal(h.counts().reads,0);
});
test('a failed template transaction leaves the upgrade incomplete after the sign has been saved',async()=>{
  const h=migrationStartup();h.fail('templates');await h.c.run();assert.ok(h.persistent.has('signMaker.autosave.v1'));
  assert.equal(h.storage.has(h.m.key),false);assert.equal(h.persistent.has(h.m.key),false);
  h.fail(false);await h.c.run();assert.equal(h.persistent.get(h.m.key),'1');
});
test('template migration waits for transaction completion and rejects an aborted commit',async()=>{
  const c=vm.createContext({console});vm.runInContext(read('public/js/IndexDB.js')+';this.Type=IndexDB;',c);
  const db=Object.create(c.Type.prototype);db.dbInitialized=Promise.resolve();db.templatesStoreName='templates';
  let tx,request,puts=[];db.db={transaction(){tx={objectStore:()=>({getAll(){request={};return request;},put:value=>puts.push(value)})};return tx;}};
  let done=false;const pending=db.migrateTemplates(load().template).then(()=>{done=true;});await new Promise(setImmediate);
  request.result=[{id:'saved',data:JSON.stringify(documentData())}];request.onsuccess();await Promise.resolve();assert.equal(done,false);assert.equal(puts.length,1);
  tx.oncomplete();await pending;assert.equal(done,true);
  const aborted=db.migrateTemplates(()=>false);await new Promise(setImmediate);tx.onabort();await assert.rejects(aborted,/aborted/);
});
test('stored defaults and custom shield fonts are upgraded in both preference backends and the live registry',async()=>{
  const m=load(),keys={controlTextFont:'signMaker.controlTextFont',bannerFontFamily:'signMaker.bannerFontFamily',customShieldMakerShields:'signMaker.customShieldMaker.shields.v1'};
  const records=[{id:'custom',routeStyle:{fontFamily:'Series EEM'},routeStyleByVariant:{2:{fontFamily:'Series EEM'}}}];
  const local=new Map([[keys.controlTextFont,'Series EEM'],[keys.bannerFontFamily,'Series EEM'],['signMaker.settingsDefaults',JSON.stringify({settingsDefaultsControlTextFontFamily:'Series EEM',settingsDefaultsActionFontFamily:'Series EEM',settingsDefaultsShieldSize:2.7})],[keys.customShieldMakerShields,JSON.stringify(records)]]);
  const persistent=new Map([[keys.controlTextFont,'Series EEM'],[keys.bannerFontFamily,'Series EEM']]);let synced=0;
  const c=vm.createContext({window:{SignMakerMigrations:m,localStorage:{get length(){return local.size;},key:index=>[...local.keys()][index]}},STORAGE_KEYS:keys,
    getStoredItem:key=>local.get(key)||null,setStoredItem:(key,value)=>{local.set(key,value);return true;},getPersistentFormValue:async key=>persistent.get(key)||null,
    setPersistentFormValue:async(key,value)=>persistent.set(key,value),customShieldMakerLoadPromise:Promise.resolve(),customShieldMakerRecords:records,syncCustomShieldMakerConfigs:()=>synced++});
  vm.runInContext(declaration('public/js/form.js','migrateSavedTypographyPreferences')+';this.run=migrateSavedTypographyPreferences;',c);await c.run();
  assert.equal(local.get(keys.controlTextFont),'Series EM');assert.equal(persistent.get(keys.controlTextFont),'Series EM');assert.equal(local.get(keys.bannerFontFamily),'Series E');
  const defaults=JSON.parse(local.get('signMaker.settingsDefaults'));assert.equal(defaults.settingsDefaultsActionFontFamily,'Series E');assert.equal(defaults.settingsDefaultsControlTextFontFamily,'Series EM');assert.equal(defaults.settingsDefaultsShieldSize,2.7);
  assert.equal(records[0].routeStyle.fontFamily,'Series E');assert.equal(synced,1);assert.equal(JSON.parse(persistent.get(keys.customShieldMakerShields))[0].routeStyle.fontFamily,'Series E');
});
test('editor plaques retain their original padding and line boxes in source and production CSS',()=>{
  for(const css of [read('public/css/shields.css'),read('public/'+manifest.deferredStyles)]){
    const style=cascade(css,{respectLayers:true}),wrapper=new Node('div'),plaque=new Node('p');wrapper.className='bE-shieldElement';plaque.className='bannerA specialShieldPlaque';wrapper.append(plaque);
    assert.equal(style(plaque,'text-box-trim'),undefined);assert.equal(style(plaque,'text-box-edge'),undefined);
    assert.equal(style(plaque,'padding'),'0.10em 0.18em 0.005em 0.18em');assert.equal(style(plaque,'line-height'),'0.8');
  }
});
function bannerExportHarness(file,letterSpacing=true){
  const drawn=[],created=[],context={font:'',fillStyle:'',scale(){},measureText:()=>({fontBoundingBoxAscent:72}),fillText(...args){drawn.push({args,font:this.font,color:this.fillStyle});}};
  if(letterSpacing){context.letterSpacing='0px';context.wordSpacing='0px';}
  const styles={fontStyle:'normal',fontWeight:'400',fontSize:'100px',fontFamily:'"Series E"',color:'black',fontKerning:'auto',fontVariantCaps:'normal',fontStretch:'normal',letterSpacing:'2px',wordSpacing:'0px',textTransform:'none',visibility:'visible',display:'inline-block'};
  const document={
    createElement(tag){const node=new Node(tag);node.replaceChildren=(...children)=>{node.textContent='';node.append(...children);};node.style.setProperty=(key,value,priority)=>{node.style[key]=value;node.style[key+'Priority']=priority;};
      if(tag==='canvas'){node.getContext=()=>context;node.toDataURL=()=> 'data:image/png;base64,painted';}created.push(node);return node;},
    createTreeWalker(source){const text=source.childNodes.filter(node=>node.nodeType===3);let i=0;return {nextNode:()=>text[i++]||null};},
    createRange(){let offset=0;return {selectNodeContents(){offset=0;},setStart(node,value){offset=value;},setEnd(){},getBoundingClientRect:()=>({left:120+offset*35,top:28})};},
  };
  const c=vm.createContext({window:{getComputedStyle:()=>styles},document,NodeFilter:{SHOW_TEXT:4}});vm.runInContext(read(file),c);
  return {freeze:c.window.SignMakerBannerExport.freeze,freezeLayout:c.window.SignMakerBannerExport.freezeLayout,drawn,created,context,styles,document};
}
const bannerExports=['public/js/BannerExport.js'];
const builtBannerExport=manifest.assets.find(asset=>asset.source==='js/BannerExport.js');if(builtBannerExport)bannerExports.push('public/'+builtBannerExport.output);
for(const file of bannerExports){
  test(`${file}: colored plaque exports preserve the editor baseline, dimensions, and live text`,()=>{
    for(const label of ['TOLL','TRUCKS','NO TRUCKS','DETOUR']){
      const h=bannerExportHarness(file),source=new Node('div'),target=new Node('div');
      const plaque=h.document.createElement('p'),clone=h.document.createElement('p');plaque.className=clone.className='bannerA specialShieldPlaque';
      plaque.getBoundingClientRect=()=>({left:100,top:20,width:200,height:50});plaque.append(new Node('#text',label));clone.append(new Node('#text',label));source.append(plaque);target.append(clone);
      h.freeze(source,target,.5);
      assert.equal(clone.style.width,'400px');assert.equal(clone.style.height,'100px');assert.equal(clone.style.heightPriority,'important');
      assert.deepEqual(h.drawn[0].args,[label,40,88]);assert.equal(h.drawn[0].font,'normal 400 100px "Series E"');
      assert.equal(h.context.letterSpacing,'2px');assert.equal(clone.children[0].style.visibility,'hidden');assert.equal(clone.children[1].tagName,'IMG');
      assert.equal(clone.children[1].src,'data:image/png;base64,painted');assert.equal(plaque.textContent,label);assert.equal(plaque.style.height,undefined);assert.equal(plaque.children.length,0);
    }
  });
  test(`${file}: custom backgrounds keep their text and uncolored banners are untouched`,()=>{
    const h=bannerExportHarness(file),source=new Node('div'),target=new Node('div');
    for(const kind of ['customBannerBackground','plain']){
      const plaque=h.document.createElement('p'),clone=h.document.createElement('p');plaque.className=clone.className='bannerB '+kind;
      plaque.getBoundingClientRect=()=>({left:0,top:0,width:100,height:40});plaque.append(new Node('#text','NORTH'));clone.append(new Node('#text','NORTH'));source.append(plaque);target.append(clone);
    }
    h.freeze(source,target);assert.equal(target.children[0].style.height,'40px');assert.equal(target.children[1].style.height,undefined);assert.equal(target.children[0].textContent,'NORTH');assert.equal(h.drawn.length,0);
  });
  test(`${file}: older canvases use measured character positions for spacing`,()=>{
    const h=bannerExportHarness(file,false),source=h.document.createElement('p'),target=h.document.createElement('p');source.className=target.className='bannerA specialShieldPlaque';
    source.getBoundingClientRect=()=>({left:100,top:20,width:200,height:100});source.append(new Node('#text','TO'));target.append(new Node('#text','TO'));h.freeze(source,target);
    assert.deepEqual(h.drawn.map(item=>item.args),[['T',20,80],['O',55,80]]);
  });
  test(`${file}: multiline special banners export each line at its editor baseline`,()=>{
    const h=bannerExportHarness(file),source=h.document.createElement('p'),target=h.document.createElement('p');
    source.className=target.className='bannerA specialShieldPlaque';
    source.getBoundingClientRect=()=>({left:100,top:20,width:300,height:280});
    const text='TOLL\nTRUCKS\nONLY';source.append(new Node('#text',text));target.append(new Node('#text',text));
    h.document.createRange=()=>{let node,offset=0;return {setStart(value,start){node=value;offset=start;},setEnd(){},getBoundingClientRect(){return {left:120,top:28+(node.textContent.slice(0,offset).match(/\n/g)||[]).length*90};}};};
    h.freeze(source,target);
    assert.deepEqual(h.drawn.map(item=>item.args),[['TOLL',20,80],['TRUCKS',20,170],['ONLY',20,260]]);
    assert.equal(source.textContent,text);assert.equal(source.style.height,undefined);
  });
  test(`${file}: static clones retain the measured sign box before editor handles are removed`,()=>{
    const h=bannerExportHarness(file),source=h.document.createElement('div'),clone=h.document.createElement('div');
    source.className=clone.className='sign';source.getBoundingClientRect=()=>({width:400,height:160});
    h.styles.boxSizing='content-box';h.freezeLayout(source,clone,value=>value/2);
    assert.equal(clone.style.width,'200px');assert.equal(clone.style.minWidth,'200px');assert.equal(clone.style.maxWidth,'200px');assert.equal(clone.style.height,'80px');assert.equal(clone.style.minHeight,'80px');assert.equal(clone.style.boxSizing,'content-box');
    assert.equal(source.style.width,undefined);
  });
  test(`${file}: diagrammatic export dimensions already include the border`,()=>{
    const h=bannerExportHarness(file), source=h.document.createElement('div'), clone=h.document.createElement('div');
    source.className=clone.className='sign diagrammaticSign';
    source.getBoundingClientRect=()=>({width:932.5,height:403.75});
    h.styles.boxSizing='content-box';
    h.freezeLayout(source,clone,value=>value/1.25);
    assert.equal(clone.style.boxSizing,'border-box');
    assert.equal(clone.style.width,'746px');
    assert.equal(clone.style.height,'323px');
    assert.equal(source.style.boxSizing,undefined);
  });
}
test('full-post and selected-panel exports capture banners before clone descendants are changed',()=>{
  const main=read('public/js/main.js');
  assert.match(main,/const clone = cloneExportArtwork\(element, vector\);\s+window\.SignMakerBannerExport\.freeze\(element, clone, layoutScale, getExportPixelRatio\(\), \{vector\}\);/);
  assert.match(main,/const clone = cloneExportArtwork\(sourceElement, vector\);\s+freezeStaticCloneLayoutMetrics\(sourceElement, clone\);\s+window\.SignMakerBannerExport\.freeze\(sourceElement, clone, layoutScale, getExportPixelRatio\(\), \{vector\}\);/);
});

function loadSignLayout(asset, window = {}) {
  const c = vm.createContext({window, console: {warn() {}}, URL, document: {
    baseURI: 'https://signmaker.test/',
    currentScript: {src: 'https://signmaker.test/js/Control.js'},
  }});
  for (const name of ['lib', 'Shield', 'Panel', 'Control']) {
    vm.runInContext(read('public/js/' + name + '.js'), c, {filename: name + '.js'});
  }
  vm.runInContext(read(asset), c);
  return {c, migration: window.SignMakerMigrations};
}

function legacyPanel(borderThickness, hidden = false) {
  return {
    borderThickness, hidden, outerBorder: true, outerBorderThickness: 0.2,
    exitTabs: [
      {textContent: '123  A', borderThickness, nestedExitTabs: [{borderThickness}]},
      {textContent: '456  B', borderThickness: 0.31},
    ],
    sign: {subPanels: [{blockElements: {rows: [[
      {_elementType: 'ActionMessageElement', textContent: 'EXIT  123  A -  B,  124  NEXT RIGHT'},
      {__undoType: 'ControlTextElement', textContent: 'EXIT  123  A', useNumeralFormatting: false},
      {_elementType: 'ElectronicSignElement', textContent: 'EXIT  123  A', useNumeralFormatting: true},
      {_elementType: 'GroupedBlockElement', blockElements: {rows: [[
        {dividerWidth: 90, dividerHeight: 0.35},
        {_elementType: 'AdvisoryMessageElement', textContent: '4  1/2  MILES', fontFamily: 'Series E'},
      ]]}},
    ]]}}]},
  };
}

for (const asset of assets) {
  test(asset + ': border choice reaches hidden panels, nested dividers and every saved variant', () => {
    const {migration} = loadSignLayout(asset);
    for (const choice of ['current', 'legacy']) {
      const panel = legacyPanel(0.27, true);
      const record = {
        data: JSON.stringify({panels: [legacyPanel(0.2), panel]}),
        variants: [{data: JSON.stringify({panel})}, {data: JSON.stringify(panel)}],
        editorData: {panels: [clone(panel)]},
      };
      assert.equal(migration.migrateSignLayout(record, choice), true);
      assert.equal(migration.migrateSignLayout(record, choice), false);
      const base = JSON.parse(record.data).panels;
      assert.equal(base[0].borderThickness, choice === 'current' ? 0.18 : 0.2);
      for (const saved of [base[1], JSON.parse(record.variants[0].data).panel,
        JSON.parse(record.variants[1].data), record.editorData.panels[0]]) {
        const width = choice === 'current' ? 0.18 : 0.27;
        assert.equal(saved.hidden, true);
        assert.equal(saved.borderThickness, width);
        assert.equal(saved.outerBorderThickness, choice === 'current' ? 0.18 : 0.2);
        assert.equal(saved.exitTabs[0].nestedExitTabs[0].borderThickness, width);
        assert.equal(saved.exitTabs[0].textContent, '123  A');
        assert.equal(saved.exitTabs[1].borderThickness, 0.31);
        const [action, control, vms, group] = saved.sign.subPanels[0].blockElements.rows[0];
        assert.equal(action.textContent, 'EXIT 123 A - B, 124 NEXT RIGHT');
        assert.equal(control.textContent, 'EXIT  123  A');
        assert.equal(vms.textContent, 'EXIT  123  A');
        assert.equal(group.blockElements.rows[0][0].dividerHeight, width);
        assert.equal(group.blockElements.rows[0][0].dividerWidth, 90);
        assert.equal(group.blockElements.rows[0][1].textContent, '4 1/2 MILES');
      }
    }
  });
}

test('Enlarge Numerals sizes the spaces on both sides of a number run without changing words', () => {
  const {c} = loadSignLayout(assets[0]);
  const tokenize = vm.runInContext([
    '(value, Class, fontFamily, preserveInput = false, useNumeralFormatting = true) => {',
    '  const Type = {ControlTextElement, ActionMessageElement, AdvisoryMessageElement, ElectronicSignElement}[Class];',
    '  const block = new Type({textContent: value, useNumeralFormatting, fontFamily});',
    '  return block.splitString({preserveInput}).map(({type, value}) => [type, value]);',
    '}',
  ].join('\n'), c);
  for (const type of ['ControlTextElement', 'ActionMessageElement', 'AdvisoryMessageElement']) {
    for (const number of ['123 A - B', '123 A - B, 124', '123, 124 A - B', '123A–B; 124.5']) {
      assert.deepEqual(clone(tokenize('EXIT ' + number + ' NEXT RIGHT', type, 'Series E')),
        [['text', 'EXIT'], ['numeralSpace', ' '], ['numeral', number], ['numeralSpace', ' '], ['text', 'NEXT RIGHT']]);
    }
    assert.deepEqual(clone(tokenize('4 1/2 MILES', type, 'Series E')),
      [['numeral', '4'], ['fractionSpace', ' '], ['numeral', '½'], ['numeralSpace', ' '], ['text', 'MILES']]);
    assert.deepEqual(clone(tokenize('4 1/2 MILES', type, 'Clearview 4W')),
      [['numeral', '4'], ['fractionSpace', ' '], ['numeral', '1/2'], ['numeralSpace', ' '], ['text', 'MILES']]);
    assert.deepEqual(clone(tokenize('4 O’HARE', type, 'Series E')),
      [['numeral', '4'], ['numeralSpace', ' '], ['text', 'O’HARE']]);
  }
  assert.deepEqual(clone(tokenize('EXIT 123 A', 'ElectronicSignElement', 'Series E')),
    [['text', 'EXIT 123 A']]);
  const action = 'ActionMessageElement';
  assert.deepEqual(clone(tokenize('3 ½ MILES', action, 'Series E')),
    [['numeral', '3'], ['fractionSpace', ' '], ['numeral', '½'], ['numeralSpace', ' '], ['text', 'MILES']]);
  assert.deepEqual(clone(tokenize('3½ MILES', action, 'Series E')),
    [['numeral', '3½'], ['numeralSpace', ' '], ['text', 'MILES']]);
  assert.deepEqual(clone(tokenize('3-½ MILES', action, 'Series E')),
    [['numeral', '3-½'], ['numeralSpace', ' '], ['text', 'MILES']]);
  assert.deepEqual(clone(tokenize('½ ¾ MILES', action, 'Series E')),
    [['numeral', '½ ¾'], ['numeralSpace', ' '], ['text', 'MILES']]);
  assert.deepEqual(clone(tokenize('EXIT 23 A', action, 'Series E')),
    [['text', 'EXIT'], ['numeralSpace', ' '], ['numeral', '23 A']]);
  assert.deepEqual(clone(tokenize('3 MILES  AHEAD', action, 'Series E')),
    [['numeral', '3'], ['numeralSpace', ' '], ['text', 'MILES  AHEAD']]);
  assert.deepEqual(clone(tokenize('EXIT  \\n  23 A  \\n  MILES', action, 'Series E', true)),
    [['text', 'EXIT  \\n  '], ['numeral', '23 A'], ['text', '  \\n  MILES']]);
  assert.deepEqual(clone(tokenize('EXIT 23 A  3 MILES', action, 'Series E', false, false)),
    [['text', 'EXIT 23 A  3 MILES']]);
});

test('first launch skips the border prompt, while an existing choice survives reloads and interrupted writes', async () => {
  const {migration} = loadSignLayout(assets[0]);
  const local = new Map(), persistent = new Map();
  let record = null, choice = 'legacy', prompts = 0, abort = false;
  const options = {
    storage: {getItem: key => local.get(key), setItem: (key, value) => local.set(key, value)},
    hasIndexedDB: true, snapshotKey: 'workspace',
    readSnapshot: async () => local.get('workspace'),
    readPersistent: async key => persistent.get(key),
    writePersistent: async (key, value) => persistent.set(key, value),
    getTemplates: async () => ({
      getAllTemplates: async () => record ? [record] : [],
      migrateTemplates: async transform => {
        if (abort) throw new Error('interrupted transaction');
        transform(record);
      },
    }),
    chooseBorder: async () => { prompts++; return choice; },
  };
  assert.equal((await migration.runSignLayoutOnce(options)).choice, 'current');
  assert.equal(prompts, 0);
  local.clear();
  persistent.clear();
  record = {data: JSON.stringify({panels: [legacyPanel(0.2)]})};
  abort = true;
  assert.equal((await migration.runSignLayoutOnce(options)).choice, 'legacy');
  assert.equal(persistent.get(migration.layoutKey), 'pending-legacy');
  abort = false;
  choice = 'current';
  local.set('workspace', record.data);
  assert.equal((await migration.runSignLayoutOnce(options)).choice, 'legacy');
  assert.equal(prompts, 1);
  assert.equal(persistent.get(migration.layoutKey), 'legacy');
  assert.equal(JSON.parse(record.data).panels[0].borderThickness, 0.2);
  assert.equal(JSON.parse(local.get('workspace')).panels[0].borderThickness, 0.2);
  assert.equal((await migration.runSignLayoutOnce(options)).choice, 'legacy');
  assert.equal(prompts, 1);
});


test('the new spacing upgrade runs for previously migrated workspaces without resetting borders or dividers', async () => {
  const {migration} = loadSignLayout(assets[0]);
  const panel = legacyPanel(0.27);
  const blocks = panel.sign.subPanels[0].blockElements.rows[0];
  blocks[0].textContent = 'EXIT  123  A  NEXT  RIGHT';
  const document = {panels: [panel]};
  const record = {data: JSON.stringify(document), variants: [{data: JSON.stringify({panel})}]};
  const local = new Map([[migration.layoutKey, 'current'], ['workspace', record.data]]);
  let migrations = 0;
  const options = {
    storage: {getItem: key => local.get(key), setItem: (key, value) => local.set(key, value)},
    hasIndexedDB: true, snapshotKey: 'workspace',
    readSnapshot: async () => local.get('workspace'),
    readPersistent: async () => null,
    writePersistent: async () => {},
    getTemplates: async () => ({
      migrateTemplates: async transform => { migrations++; transform(record); },
    }),
    chooseBorder: async () => assert.fail('The border choice has already been made'),
  };
  const {snapshot, choice} = await migration.runSignLayoutOnce(options);
  assert.equal(choice, 'current');
  for (const panel of [JSON.parse(snapshot).panels[0], JSON.parse(record.data).panels[0],
    JSON.parse(record.variants[0].data).panel]) {
    const [action, , , group] = panel.sign.subPanels[0].blockElements.rows[0];
    assert.equal(action.textContent, 'EXIT 123  A NEXT  RIGHT');
    assert.equal(panel.borderThickness, 0.27);
    assert.equal(group.blockElements.rows[0][0].dividerHeight, 0.35);
  }
  assert.equal((await migration.runSignLayoutOnce(options)).snapshot, null);
  assert.equal(migrations, 1);
});
