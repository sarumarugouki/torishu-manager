// Entirely synthetic. Shape matches the reported template, not its business contents.
export function largeWorkbook(X){
 const wb=X.utils.book_new(),ws={};
 const columns=[[0,'商品ID'],[1,'バリエーションID'],[2,'商品名'],[3,'価格'],[4,'商品コード'],[5,'バーコード'],[20,'税設定'],[21,'価格設定'],[22,'カテゴリー']];
 const set=(r,c,cell)=>ws[X.utils.encode_cell({r,c})]=cell;
 for(const r of [5,10])for(const [c,label]of columns)set(r,c,{t:'s',v:label});
 const items=[[6,'SYNTHETIC-PRIVATE-001','v1','SYNTHETIC-PRIVATE-NAME-A'],[7,'SYNTHETIC-PRIVATE-001','v2','SYNTHETIC-PRIVATE-NAME-B'],[32004,'SYNTHETIC-PRIVATE-LAST','','SYNTHETIC-PRIVATE-NAME-LAST']];
 for(const [r,id,variation,name]of items)for(const [c,v]of [[0,id],[1,variation],[2,name],[3,120],[4,'00007'],[5,'0000012345678'],[20,'内税'],[21,'通常'],[22,'その他']])set(r,c,{t:typeof v==='number'?'n':'s',v});
 // >120k formatted blanks across 32k rows, not 1.28 million dense data values.
 for(let r=6;r<32006;r++)for(const c of [7,15,25,30])set(r,c,{t:'z',z:'0.00',s:{numFmt:'0.00'}});
 set(32005,39,{t:'z',z:'@'});set(199,3,{t:'n',f:'IF(1=1,0,0)',v:0});
 ws['!ref']='A1:AN32006';X.utils.book_append_sheet(wb,ws,'商品情報一括編集');
 const refs=[['商品一括編集テンプレートについて','A1:I111'],['記載例','A1:AD62'],['設定値','A2:B40'],['カテゴリー一覧','A1:E8'],['販売単位一覧','A1:A3'],['分析タグ一覧','A1:C11'],['基本情報','A2:B3'],['適用税率','A1:B5']];
 for(const [name,ref]of refs){
  const s=X.utils.aoa_to_sheet(name==='記載例'?[['商品ID','バリエーションID','商品名','価格'],['SYNTHETIC-EXAMPLE-NEVER-IMPORT','','SYNTHETIC-EXAMPLE-NAME',999]]:[['架空の参照情報']]);
  s['!ref']=ref;X.utils.book_append_sheet(wb,s,name);
 }return wb;
}
