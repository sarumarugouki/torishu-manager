import {sourceRow,confirmedPrice,externalKey,canonical,UNITS} from '../public/catalog-model.js';
export async function catalogAPI(route,req,db,m,s,read,h){
 const {json,fail,rows,one,sql,mutate,hash}=h;
 if(m.role!=='owner')fail(403,'商品取込は管理者のみ実行できます');
 if(route==='catalog-history'&&req.method==='GET')return json(await rows(db,'SELECT id,created_at,new_count,updated_count,unchanged_count,correction FROM catalog_batches WHERE store_id=? ORDER BY created_at DESC LIMIT 50',m.store_id));
 if(!['catalog-preview','catalog-apply'].includes(route)||req.method!=='POST')fail(404,'取込APIが見つかりません');
 const b=await read(req);
 if(route==='catalog-apply'){
  const receipt=await one(db,'SELECT payload_hash,result FROM request_receipts WHERE store_id=? AND actor_id=? AND request_id=?',m.store_id,s.user_id,b.requestId||'');
  if(receipt){if(receipt.payload_hash!==await hash(canonical(b)))fail(409,'同じ要求IDの内容が異なります');return json(JSON.parse(receipt.result));}
 }
 if(!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>5||typeof b.correction!=='boolean'||!/^\w{64}$/.test(b.fileHash||''))fail(400,'1回1〜5件・SHA256を指定してください');
 const seen=new Set(),normalized=[];
 for(const raw of b.rows){
  let source;try{source=sourceRow(raw.source);}catch(e){fail(400,e.message);}
  if(seen.has(externalKey(source)))fail(400,'外部IDが重複しています');seen.add(externalKey(source));
  if(Object.keys(raw).some(k=>!['source','unit','linkId'].includes(k)))fail(400,'独自設定は取込から変更できません');
  if(raw.linkId!=null&&!/^[A-Za-z0-9_-]{1,100}$/.test(raw.linkId))fail(400,'紐付けIDが不正です');
  if(raw.unit!=null&&!UNITS.includes(raw.unit))fail(400,'管理単位が不正です');
  normalized.push({source,unit:raw.unit??null,linkId:raw.linkId??null});
 }
 const revision=(await one(db,'SELECT revision FROM stores WHERE id=?',m.store_id)).revision,plans=[];
 for(const raw of normalized){
  const r=raw.source,sourceJSON=canonical(r),fingerprint=await hash(sourceJSON);
  const existing=await one(db,'SELECT a.*,p.revision product_revision FROM air_catalog a JOIN products p ON p.store_id=a.store_id AND p.id=a.product_id WHERE a.store_id=? AND a.external_product_id=? AND a.variation_id=?',m.store_id,r.externalId,r.variationId);
  let target=existing?.product_id??raw.linkId,status=existing?'update':'new',message='',price;
  try{price=confirmedPrice(r);}catch(e){status='review';message=e.message;}
  if(existing&&raw.linkId&&raw.linkId!==existing.product_id){status='error';message='既存の外部ID紐付けは変更できません';}
  let product=null;
  if(target){
   product=await one(db,'SELECT p.*,pr.amount previous_price FROM products p JOIN product_prices pr ON pr.store_id=p.store_id AND pr.product_id=p.id WHERE p.store_id=? AND p.id=?',m.store_id,target);
   if(!product){status='error';message='所属店舗の商品が見つかりません';}
   if(!existing&&await one(db,'SELECT product_id FROM air_catalog WHERE store_id=? AND product_id=?',m.store_id,target)){status='error';message='商品には別の外部IDが紐付け済みです';}
  }else if(!raw.unit){status='review';message=message||'管理単位を選択してください';}
  if(existing&&existing.fingerprint===fingerprint&&status==='update'&&product?.previous_price===price&&product?.name===r.name+[r.variation1,r.variation2].filter(Boolean).map(v=>' / '+v).join('')&&product?.category===(r.category||''))status='unchanged';
  plans.push({source:r,unit:raw.unit,linkId:raw.linkId,productId:target,expected:product?.revision??0,externalRevision:existing?.revision??0,sourceJSON,fingerprint,price,status,message,before:product?{name:product.name,price:product.previous_price}:null});
 }
 const targets=new Map();for(const p of plans){if(!p.productId)continue;if(targets.has(p.productId)){for(const x of [p,targets.get(p.productId)]){x.status='error';x.message='同じ内部商品IDへの複数紐付けはできません';}}else targets.set(p.productId,p);}
 const checksum=await hash(canonical(normalized.map(r=>r.source))),prior=await one(db,'SELECT id FROM catalog_batches WHERE store_id=? AND checksum=? LIMIT 1',m.store_id,checksum);
 if(prior&&plans.some(p=>p.status==='update')&&!b.correction)for(const p of plans)if(p.status==='update'){p.status='review';p.message='過去に取り込んだ内容です。訂正取込を確認してください';}
 const token=await hash(canonical({normalized,revision,correction:b.correction,fileHash:b.fileHash,plans:plans.map(p=>[p.fingerprint,p.expected,p.externalRevision,p.status])}));
 if(route==='catalog-preview')return json({token,revision,rows:plans.map(p=>({source:p.source,productId:p.productId,status:p.status,message:p.message,expected:p.expected,externalRevision:p.externalRevision,before:p.before})),prior:!!prior});
 if(b.token!==token)fail(409,'プレビュー後に変更されました。再確認してください');
 if(plans.some(p=>!['new','update','unchanged'].includes(p.status)))fail(400,'要確認・エラー行は保存できません');
 if(plans.every(p=>p.status==='unchanged'))return json({saved:true,alreadyImported:true});
 const batchId=crypto.randomUUID(),now=Date.now(),commands=[];
 const count=k=>plans.filter(p=>p.status===k).length;
 commands.push(sql(db,'INSERT INTO catalog_batches VALUES(?,?,?,?,?,?,?,?,?,?)',m.store_id,batchId,checksum,b.fileHash,s.user_id,now,count('new'),count('update'),count('unchanged'),+b.correction));
 for(const p of plans){
  if(p.status==='unchanged')continue;
  const id=p.productId||crypto.randomUUID(),r=p.source,name=r.name+[r.variation1,r.variation2].filter(Boolean).map(v=>' / '+v).join('');
  if(!p.productId){
   commands.push(sql(db,'INSERT INTO products(id,store_id,code,name,category,unit,carry,sort_order,active,sample) VALUES(?,?,?,?,?,?,0,0,1,0)',id,m.store_id,'AIR-'+id,name,r.category||'',p.unit));
   commands.push(sql(db,'INSERT INTO product_prices VALUES(?,?,?)',m.store_id,id,p.price));
   commands.push(sql(db,'INSERT INTO product_costs VALUES(?,?,NULL)',m.store_id,id));
   commands.push(sql(db,'INSERT INTO product_management(store_id,product_id,created_at,updated_at) VALUES(?,?,?,?)',m.store_id,id,now,now));
  }else{
   commands.push(sql(db,'UPDATE products SET name=?,category=?,revision=revision+1 WHERE store_id=? AND id=?',name,r.category||'',m.store_id,id));
   commands.push(sql(db,'UPDATE product_prices SET amount=? WHERE store_id=? AND product_id=?',p.price,m.store_id,id));
   commands.push(sql(db,'UPDATE product_management SET updated_at=? WHERE store_id=? AND product_id=?',now,m.store_id,id));
  }
  commands.push(sql(db,'INSERT INTO air_catalog VALUES(?,?,?,?,?,?,1,?,?) ON CONFLICT(store_id,external_product_id,variation_id) DO UPDATE SET source_json=excluded.source_json,fingerprint=excluded.fingerprint,revision=air_catalog.revision+1,batch_id=excluded.batch_id,updated_at=excluded.updated_at',m.store_id,r.externalId,r.variationId,id,p.sourceJSON,p.fingerprint,batchId,now));
  commands.push(sql(db,"INSERT INTO change_events(store_id,version,entity,entity_id,deleted) SELECT id,revision+1,'product',?,0 FROM stores WHERE id=?",id,m.store_id));
 }
 // Duplicate retries are resolved before the token/CAS checks, including after a committed response is lost.
 const response=await mutate(db,m,s,b,'catalog',commands,'(SELECT revision FROM stores WHERE id=?)=?',[m.store_id,revision]);
 return json(response);
}
