/* Small ES5 bootstrap kept separate so game initialization errors remain visible. */
(function(w,d){
  'use strict';
  var button=d.getElementById('start-button'),status=d.getElementById('boot-status'),panel=d.getElementById('boot-error');
  var detail=d.getElementById('boot-error-detail'),note=d.getElementById('boot-static-note');
  function fail(error){
    var text=error&&error.message?error.message:String(error||'游戏脚本未能完成启动');
    status.textContent='启动失败：'+text;
    detail.textContent=text;
    panel.classList.remove('hidden');
    button.disabled=true;
    button.innerHTML='加载失败 <span>!</span>';
    d.body.setAttribute('data-startup','error');
  }
  w.ArenaBoot={
    ready:function(){
      button.disabled=false;
      button.innerHTML='开始对战 <span>↗</span>';
      status.textContent='已就绪 · v1.2.1 · 点击开始对战';
      note.classList.add('hidden');
      d.body.setAttribute('data-startup','ready');
    },
    fail:fail
  };
  button.disabled=true;
  status.textContent='正在初始化游戏…';
  d.body.setAttribute('data-startup','loading');
  d.getElementById('boot-reload').addEventListener('click',function(){w.location.reload();});
  w.addEventListener('error',function(e){
    if(e.target&&e.target.tagName==='SCRIPT')fail(new Error('脚本未完整加载。请重新下载单文件版，或在浏览器打开网页。'));
    else if(e.message)fail(new Error(e.message));
  },true);
  w.addEventListener('unhandledrejection',function(e){fail(e.reason||'异步初始化失败');});
})(window,document);
