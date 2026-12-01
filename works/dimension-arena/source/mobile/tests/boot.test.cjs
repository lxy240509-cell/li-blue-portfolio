const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function boot(){
  const ids=['start-button','boot-status','boot-error','boot-error-detail','boot-static-note','boot-reload'],nodes={},events={};
  for(const id of ids){const classes=new Set(id==='boot-error'?['hidden']:[]);nodes[id]={disabled:false,textContent:'',innerHTML:'',classList:{add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)},addEventListener(n,f){this[n]=f;}};}
  let state='',reloaded=false;
  const document={getElementById:id=>nodes[id],body:{setAttribute(n,v){state=v;}}};
  const window={addEventListener(n,f){events[n]=f;},location:{reload(){reloaded=true;}}};
  vm.runInNewContext(fs.readFileSync('boot.js','utf8'),{window,document,Error,String});
  return {nodes,window,events,state:()=>state,reloaded:()=>reloaded};
}
test('start stays disabled until handlers are ready, then shows a ready status',()=>{
  const b=boot();assert.equal(b.nodes['start-button'].disabled,true);assert.equal(b.state(),'loading');
  b.window.ArenaBoot.ready();assert.equal(b.nodes['start-button'].disabled,false);
  assert.equal(b.state(),'ready');assert.match(b.nodes['boot-status'].textContent,/v1.2.1/);
});
test('script failure and runtime failure show visible errors instead of a silent button',()=>{
  for(const error of [{target:{tagName:'SCRIPT'}},{message:'example runtime error'}]){
    const b=boot();b.events.error(error);
    assert.equal(b.state(),'error');assert(!b.nodes['boot-error'].classList.contains('hidden'));
    assert(b.nodes['boot-error-detail'].textContent.length>0);
  }
});
test('retry reloads the page and rejected initialization becomes visible',()=>{
  const b=boot();b.nodes['boot-reload'].click();assert(b.reloaded());
  b.events.unhandledrejection({reason:new Error('initialization rejected')});
  assert.match(b.nodes['boot-error-detail'].textContent,/initialization rejected/);
});
test('playable index is self-contained and source remains in template.html',()=>{
  const html=fs.readFileSync('index.html','utf8');
  assert(!/<script[^>]+src=/.test(html));
  assert(!/<link[^>]+rel="stylesheet"/.test(html));
  assert(html.includes('data:image/png;base64,'));
  assert(fs.existsSync('template.html'));
});
