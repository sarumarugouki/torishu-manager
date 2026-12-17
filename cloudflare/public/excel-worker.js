importScripts('./vendor/xlsx.full.min.js');
(async()=>{const {readExcel}=await import('./excel-parser.js');self.onmessage=e=>{try{self.postMessage({result:readExcel(e.data.bytes,e.data.name,self.XLSX)});}catch(x){self.postMessage({error:x.message});}};self.postMessage({ready:true});})().catch(x=>self.postMessage({error:x.message}));
