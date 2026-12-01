// Every playable entry is self-contained; source HTML lives in template.html.
const fs=require('node:fs'),assert=require('node:assert/strict'),vm=require('node:vm');
const mobile=fs.existsSync('touch.js'),version='1.2.1';
let html=fs.readFileSync('template.html','utf8');
const image='data:image/png;base64,'+fs.readFileSync('assets/fighters.png').toString('base64');
const icon='data:image/svg+xml;base64,'+fs.readFileSync('assets/favicon.svg').toString('base64');
html=html.replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,file)=>'<style>'+fs.readFileSync(file,'utf8').replaceAll('assets/fighters.png',image)+'</style>');
html=html.replace(/<script src="([^"]+)"><\/script>/g,(_,file)=>{
  const code=fs.readFileSync(file,'utf8').replaceAll('assets/fighters.png',image);
  new vm.Script(code,{filename:file});
  return '<script>'+code.replaceAll('</script','<\\/script')+'</script>';
});
html=html.replace('href="assets/favicon.svg"','href="'+icon+'"').replace('href="./index.html"','href="#"');
assert(!/<script[^>]+src=/.test(html),'No external scripts allowed');
assert(!/<link[^>]+rel="stylesheet"/.test(html),'No external styles allowed');
assert(!html.includes('assets/fighters.png'),'Artwork must be embedded');
assert.equal((html.match(/data:image\/png;base64,/g)||[]).length,2);
const scripts=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g));
assert.equal(scripts.length,mobile?5:4);
for(const [i,match] of scripts.entries())new vm.Script(match[1],{filename:'standalone-'+i+'.js'});
const local=mobile?'异次元擂台-手机版.html':'异次元擂台-单文件版.html';
const versioned='arena-'+(mobile?'mobile':'desktop')+'-v'+version+'.html';
for(const file of ['index.html',local,versioned])fs.writeFileSync(file,html);
if(mobile){
  fs.mkdirSync('dist',{recursive:true});
  fs.writeFileSync('dist/index.html',html);
  fs.writeFileSync('dist/play-v'+version+'.html',html);
  fs.writeFileSync('dist/_headers','/*\n  Cache-Control: no-store\n');
}
console.log('Built self-contained '+(mobile?'mobile':'desktop')+' entries:',Buffer.byteLength(html),'bytes; all scripts compiled.');
