// Owner-private QA only. Credentials arrive through hidden stdin, never files/argv.
const {spawn,spawnSync}=require('node:child_process');
const {createInterface}=require('node:readline');
const expectedOrigin='https://adigunaiautocad-cinematic-preview-20261218.balancedgnat256.chatgpt.site';
exports.read=async()=>{
 if(!process.stdin.isTTY||spawnSync('stty',['-echo'],{stdio:'inherit'}).status!==0)throw Error('Hidden TTY input required');
 console.log('Ready for hidden AiAutoCad private QA JSON');
 const rl=createInterface({input:process.stdin}),data=JSON.parse(await new Promise(r=>rl.once('line',r)));rl.close();spawnSync('stty',['echo'],{stdio:'inherit'});
 const u=new URL(data.url);if(u.origin!==expectedOrigin||u.username||u.password||u.pathname!=='/'||typeof data.token!=='string'||!data.token)throw Error('Expected own owner-private Site access');
 async function remote(request){
  if(new URL(request.url()).origin!==expectedOrigin)throw Error('Private credential cannot leave its own Site');
  const marker='\n_AI_AUTOCAD_HTTP_META_';let cfg='header = '+JSON.stringify('OAI-Sites-Authorization: Bearer '+data.token)+'\n';
  for(const[name,value]of Object.entries(request.headers()))if(['content-type','origin','referer','cookie','accept','accept-language','range','user-agent'].includes(name))cfg+='header = '+JSON.stringify(name+': '+value)+'\n';
  if(request.method()!=='GET')cfg+='request = '+JSON.stringify(request.method())+'\n';if(request.postData())cfg+='data = '+JSON.stringify(request.postData())+'\n';
  return new Promise((resolve,reject)=>{
   // No redirect-following: the credential is scoped to this exact Site origin.
   const child=spawn('curl',['--config','-','--silent','--show-error','--compressed','--dump-header','-','--max-time','60','--write-out',marker+'%{http_code}\t%{content_type}',request.url()]);const chunks=[];let err='';
   child.stdout.on('data',c=>chunks.push(c));child.stderr.on('data',c=>err+=c);child.on('error',reject);child.on('close',code=>{if(code)return reject(Error('Normal-CA private HTTPS failed: '+err));const raw=Buffer.concat(chunks),i=raw.lastIndexOf(Buffer.from(marker));if(i<0)return reject(Error('Missing actual HTTPS metadata'));const[status,contentType]=raw.subarray(i+marker.length).toString().split('\t');let body=raw.subarray(0,i),headers={};while(body.subarray(0,5).toString()==='HTTP/'){const end=body.indexOf(Buffer.from('\r\n\r\n'));if(end<0)break;headers={};for(const line of body.subarray(0,end).toString().split('\r\n').slice(1)){const j=line.indexOf(':');if(j<0)continue;const name=line.slice(0,j).toLowerCase(),value=line.slice(j+1).trim();if(!['content-encoding','content-length','transfer-encoding','connection'].includes(name))headers[name]=headers[name]?headers[name]+'\n'+value:value;}body=body.subarray(end+4);}resolve({status:Number(status),contentType,headers,body});});child.stdin.end(cfg);
  });
 }
 return{url:expectedOrigin+'/',remote};
};
