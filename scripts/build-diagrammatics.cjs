const fs=require('node:fs'),path=require('node:path');
module.exports=function(root){
 const base=path.join(root,'public/diagrammatics');
 const html=fs.readFileSync(path.join(base,'controls.source.html'),'utf8').replace(/<span class="material-symbols-outlined"[^>]*>([^<]+)<\/span>/g,(_,name)=>'<span aria-hidden="true">'+({add:'+',remove:'−',close:'×',delete:'×',undo:'↶',redo:'↷'}[name.trim()]||'')+'</span>');
 const css=['page','form','menus'].map(name=>fs.readFileSync(path.join(base,'stripe/css',name+'.css'),'utf8')).join('\n').replace(/@import[^;]+;/g,'');
 const names=['road-widths','curve-links','circular-arc','clothoid','elements'];
 const factories=names.map(name=>'function(window,document,globalThis){\n'+fs.readFileSync(path.join(base,'stripe/js',name+'.js'),'utf8')+'\n}');
 const templates={straight:'straight',left:'left-fork',right:'right-fork',split:'y-split'};
 const templateGraphs=Object.fromEntries(Object.entries(templates).map(([name,file])=>{
   const document=JSON.parse(fs.readFileSync(path.join(root,'public/examples/guide-arrows',`diagrammatic-template-${file}.json`),'utf8'));
   return [name,document.post.panels[0].sign.diagrammatic.roadGraph];
 }));
 return '/* Generated from vendored StripeMaker sources. See diagrammatics/stripe/SOURCE.json and LICENSE. */\nwindow.SignMakerRoadEngineSources='+JSON.stringify({html,css,templateGraphs})+';\nwindow.SignMakerRoadEngineFactories=['+factories.join(',\n')+'];\n';
};
