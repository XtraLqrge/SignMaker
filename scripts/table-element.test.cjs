const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {parse:parseJS}=require('./build.cjs'),{Node}=require('./fixtures/mobile-dom.cjs');
const root=path.resolve(__dirname,'..'),read=file=>fs.readFileSync(path.join(root,file),'utf8');
function declaration(name){const source=read('public/js/main.js'),nodes=[parseJS(source)];while(nodes.length){const node=nodes.pop();if(node.type==='VariableDeclarator'&&node.id.name===name)return 'let '+source.slice(node.start,node.end)+';';for(const value of Object.values(node))if(Array.isArray(value))nodes.push(...value.filter(item=>item?.type));else if(value?.type)nodes.push(value);}throw Error(name);}
function models(){
  const make=tag=>{
    const node=new Node(tag);node.style.setProperty=(key,value)=>{node.style[key]=value;};node.style.removeProperty=key=>delete node.style[key];node.style.getPropertyValue=key=>node.style[key]||'';
    return node;
  };
  const style={getPropertyValue:()=>''};
  const document={baseURI:'https://signmaker.test/',currentScript:{src:'https://signmaker.test/js/Control.js'},createElement:make,addEventListener(){},getElementById(){return null;},querySelectorAll(){return[];}};
  const window={localStorage:{getItem(){return null;}},addEventListener(){},getComputedStyle:()=>style};
  const c=vm.createContext({document,window,URL,Image:class{},console:{warn(){},log(){},error(){}},getComputedStyle:()=>style,setTimeout,clearTimeout,requestAnimationFrame:()=>0,cancelAnimationFrame(){}});
  for(const name of ['lib','Shield','Sign','ExitTab','Panel','VmsPanel','Post','Arrows','Control','SubPanels'])vm.runInContext(read('public/js/'+name+'.js'),c,{filename:name+'.js'});
  return {c,run:source=>vm.runInContext(source,c)};
}
const plain=value=>JSON.parse(JSON.stringify(value));

test('a new table is a 2 × 2 grid of cells that each hold their own block rows, and keeps at least one row and column',()=>{
  const {run}=models();
  const result=run(`(()=>{
    const table=new TableElement();
    const shape=()=>[table.rowCount,table.columnCount];
    const initial=shape(),cellsAreControls=table.cells.flat().every(cell=>cell.blockElements instanceof Control&&cell.blockElements.rows[0][0] instanceof ControlTextElement);
    const distinct=table.cells[0][0].blockElements!==table.cells[0][1].blockElements;
    table.cells[0][1].justify='Right';table.insertColumn(2);const afterColumn=shape(),inherited=table.cells[0][2].justify;
    table.insertRow(0);const afterRow=shape();
    table.removeRow(0);table.removeRow(0);table.removeColumn(0);table.removeColumn(0);
    const floor=shape(),refused=[table.removeRow(0),table.removeColumn(0)];
    return {initial,cellsAreControls,distinct,afterColumn,inherited,afterRow,floor,refused,label:Control.prototype.blockElements.TableElement,scope:Control.prototype.blockInternalElements.TableElement};
  })()`);
  assert.deepEqual(plain(result),{initial:[2,2],cellsAreControls:true,distinct:true,afterColumn:[2,3],inherited:'Right',afterRow:[3,3],floor:[1,1],refused:[false,false],label:'Table',scope:'sdTable'});
});

test('saved, pasted and cloned tables rebuild independent nested elements and a rectangular grid',()=>{
  const {c,run}=models();
  const saved={_elementType:'TableElement',label:'Rates',rowDividers:false,dividerThickness:'0.3',cells:[
    [{justify:'Left',bottomDivider:'Show',blockElements:{rows:[[{_elementType:'ControlTextElement',textContent:'Exit'}]],blockProperties:[{}]}},
     {blank:true,blockElements:{rows:[[{_elementType:'ShieldElement',shieldBase:'I'}]]}}],
    [{justify:'Diagonal',blockElements:{rows:[]}}]]};
  c.saved=saved;
  const result=run(`(()=>{
    const table=Control.fromData({rows:[[saved]]}).rows[0][0];
    const copy=Control.prototype.cloneElement(table);
    copy.cells[0][0].blockElements.rows[0][0].textContent='Changed';
    return {isTable:table instanceof TableElement,label:table.label,rowDividers:table.rowDividers,shape:[table.rowCount,table.columnCount],
      text:table.cells[0][0].blockElements.rows[0][0] instanceof ControlTextElement&&table.cells[0][0].blockElements.rows[0][0].textContent,
      shield:table.cells[0][1].blockElements.rows[0][0] instanceof ShieldElement,blank:table.cells[0][1].blank,
      settings:[table.cells[0][0].justify,table.cells[0][0].bottomDivider,table.cells[1][0].justify],
      emptyCellFilled:table.cells[1][0].blockElements.rows.length===1,padded:table.cells[1][1].blockElements instanceof Control,
      copyIsTable:copy instanceof TableElement,copyIndependent:table.cells[0][0].blockElements.rows[0][0].textContent==='Exit'};
  })()`);
  assert.deepEqual(plain(result),{isTable:true,label:'Rates',rowDividers:false,shape:[2,2],text:'Exit',shield:true,blank:true,
    settings:['Left','Show','Inherit'],emptyCellFilled:true,padded:true,copyIsTable:true,copyIndependent:true});
  // Restored app state goes through main.js's own reconstruction.
  vm.runInContext(declaration('reconstructPostFromSnapshot')+'this.restore=reconstructPostFromSnapshot;',c);
  const restored=c.restore({panels:[{color:'Green',sign:{subPanels:[{blockElements:{rows:[[saved]]}}]},exitTabs:[]}]});
  const table=restored.panels[0].sign.subPanels[0].blockElements.rows[0][0];
  assert.equal(table.constructor.name,'TableElement');
  assert.equal(table.cells[0][0].blockElements.rows[0][0].constructor.name,'ControlTextElement');
  assert.equal(table.cells[0][1].blockElements.rows[0][0].constructor.name,'ShieldElement');
});

test('tables draw inner dividers on cell edges, honor per-cell overrides, and leave blank cells empty',()=>{
  const {run}=models();
  const result=run(`(()=>{
    const table=new TableElement({rowCount:2,columnCount:3,rowDividers:false,dividerColor:'White',equalColumns:true,justifyContent:'Left',verticalAlign:'Bottom'});
    table.forEachCell(cell=>{cell.blank=true;});
    table.cells[0][0].bottomDivider='Show';table.cells[0][1].rightDivider='Hide';table.cells[1][2].justify='Right';
    const node=table.createElement(null,null),cells=node.children;
    const at=(row,col)=>cells.find(cell=>cell.dataset.cellRow===String(row)&&cell.dataset.cellCol===String(col));
    return {className:node.className,columns:node.style.gridTemplateColumns,count:cells.length,
      right:[at(0,0).style.borderRight||'',at(0,1).style.borderRight||'',at(0,2).style.borderRight||''],
      bottom:[at(0,0).style.borderBottom||'',at(0,1).style.borderBottom||'',at(1,0).style.borderBottom||''],
      align:[at(0,0).style.alignItems,at(1,2).style.alignItems,at(0,0).style.justifyContent],
      empty:cells.every(cell=>cell.children.length===0)};
  })()`);
  const line='0.2rem solid rgb(255, 255, 255)';
  assert.deepEqual(plain(result),{className:'bE-tableElement',columns:'repeat(3, minmax(max-content, 1fr))',count:6,
    right:[line,'',''],bottom:[line,'',''],align:['flex-start','flex-end','flex-end'],empty:true});
});
