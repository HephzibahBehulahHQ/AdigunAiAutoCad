// Private static frontend review only. The production Worker/stager is unchanged.
import {copyFile,mkdir,readdir,writeFile} from 'node:fs/promises';
const root=new URL('../',import.meta.url),out=new URL('../dist/',import.meta.url);
const files=['index.html','cinema.js','cinema.css','hb-shell.js','hb-shell.css','hb-controls.js','hb-official.jpg','cad-engine.js','terminal-catalog.js','cad-dxf.js','service-worker.js','.well-known/hb-product.json','examples/real-projects/library.json','docs/NATIVE_STUDIO_FILM.json','docs/HELP.md','docs/reports/project-library-validation.json'];
for(const [dir,allow]of[['media/',()=>true],['vendor/',name=>/\.(js|mjs|txt)$/.test(name)],['examples/real-projects/',name=>name.endsWith('.adigun.json')]]){
  for(const item of await readdir(new URL(dir,root),{withFileTypes:true}))if(item.isFile()&&allow(item.name))files.push(dir+item.name);
}
for(const file of files){const target=new URL(file,out);await mkdir(new URL('.',target),{recursive:true});await copyFile(new URL(file,root),target);}
await writeFile(new URL('preview-scope.json',out),JSON.stringify({product:'AdigunAiAutoCad',scope:'Owner-private static frontend/native editor review. Original canonical Worker account/BOT services and streamed component inventory report endpoints are not provided by this static Site. The complete real component catalog, synthetic examples, local editing and native exports are included. Production Worker/stager/backend remain unchanged.',files:files.length})+'\n');
console.log(`Staged ${files.length} independent product frontend files`);
