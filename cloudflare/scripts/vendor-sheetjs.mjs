import fs from 'node:fs/promises';import {createHash} from 'node:crypto';
export async function vendorSheetJS(){
 await fs.mkdir('public/vendor',{recursive:true});
 for(const [remote,name]of [['dist/xlsx.full.min.js','xlsx.full.min.js'],['LICENSE','LICENSE-sheetjs.txt']]){
  const url='https://cdn.sheetjs.com/xlsx-0.20.3/package/'+remote;
  const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(30000)});if(!r.ok)throw Error('SheetJS download failed '+r.status);
  const bytes=Buffer.from(await r.arrayBuffer());if(bytes.length>2000000)throw Error('Unexpected vendor size');
  const digest=createHash('sha256').update(bytes).digest('hex');
  const expected={'xlsx.full.min.js':'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41','LICENSE-sheetjs.txt':'4d2a38ac35cda06a555c84074a819d413339cd3691b822cae50f8f322fe01f64'};
  if(digest!==expected[name])throw Error('SheetJS integrity check failed');
  console.log('SheetJS 0.20.3 '+name+' SHA256 '+digest);
  await fs.writeFile('public/vendor/'+name,bytes);
 }
}
