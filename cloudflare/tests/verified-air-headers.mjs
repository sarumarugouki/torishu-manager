// Verified format labels only. No original workbook, product values or business data.
export const AIR_HEADERS=[
  "No.",
  "チェック結果",
  "商品ID",
  "バリエーションID",
  "削除設定\n※削除の場合のみ入力",
  "カテゴリー \n※128文字",
  "【必須】商品名\n※49文字",
  "商品名（レシート用）\n※49文字 ・未設定の場合は商品名が印字されます。",
  "商品名（商品入力用）\n※49文字 ・未設定の場合は商品名が印字されます。",
  "バリエーション（種別1）\n※32文字",
  "バリエーション（種別2） \n※32文字",
  "税設定\n※「外税」「内税」のいずれかを入力",
  "適用税率\n※「標準税率」「軽減税率」「注文時に選択」「非課税」のいずれかを入力",
  "税率別価格\n※適用税率が「注文時に選択」で税設定が「内税」の場合に「統一した価格を設定」「税率別に価格を設定」のいずれかを入力",
  "価格設定\n※「通常」「部門打ち」「量り売り」のいずれかを入力",
  "販売単位 \n※価格設定が「量り売り」の場合、価格・原価の基準となる販売単位を選択してください。",
  "【必須】価格 ※半角数字",
  "価格2\n ※税率別に価格を指定する場合に入力",
  "原価 \n※半角数字",
  "商品コード\n※24文字",
  "自動発番（バーコード）\n※発番する場合のみ設定、JAN(EAN)コードで発番されます",
  "バーコード",
  "ポイント付与対象\n※「対象」「対象外」のいずれかを入力",
  "表示/非表示\n※「表示」「非表示」のいずれかを入力",
  "レシート印字設定\n※「印字する」「印字しない」のいずれかを入力",
  "登録番号印字設定\n※「印字する」「印字しない」のいずれかを入力",
  "備考\n※1000文字",
  "旧商品コード\n※通常入力しません",
  "分析タグ\n※通常入力しません",
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null,
  null
];
export const EXPECTED_FIELDS=['rowNumber','checkResult','externalId','variationId','deleted','category','name','receiptName','inputName','variation1','variation2','tax','taxRate','taxPriceMode','priceMode','salesUnit','price','price2','cost','code','barcodeAutoNumber','barcode','pointsEligible','visibility','receiptPrint','registrationNumberPrint','notes','oldCode','analysisTag'];
export function verifiedAirWorkbook(X,{large=false,rotate=0}={}){
 const wb=X.utils.book_new();let ws=X.utils.aoa_to_sheet([[],[],[],AIR_HEADERS]);
 const put=(r,c,v)=>{if(v!==null&&v!==undefined)ws[X.utils.encode_cell({r,c})]={t:typeof v==='number'?'n':'s',v};};
 const rows=large?[4,5,32004]:[4,5,6];
 for(let i=0;i<3;i++){
  const r=rows[i];for(const[c,v]of [[0,i+1],[2,i<2?'SYNTHETIC-PRIVATE-001':'SYNTHETIC-PRIVATE-002'],[3,i<2?'v'+(i+1):''],[4,''],[5,'その他'],[6,'架空正式名'+i],[7,'架空レシート名'+i],[8,'架空入力用名'+i],[9,i<2?'架空サイズ'+i:''],[10,''],[11,'内税'],[12,'軽減税率'],[13,'統一した価格を設定'],[14,'通常'],[15,''],[16,120+i*30],[17,''],[18,i===0?99:''],[19,i===2?'':'000007'],[21,'0000012345678'],[23,'非表示'],[26,'架空の備考'],[27,'OLD-NOT-CURRENT-'+i]])put(r,c,v);
 }
 if(large){
  for(let r=4;r<32006;r++){put(r,0,r-3);ws[X.utils.encode_cell({r,c:1})]={t:'n',f:'0',v:0};for(const c of [29,30,31,32])ws[X.utils.encode_cell({r,c})]={t:'z',z:'0.00'};}
  ws.AN32006={t:'z',z:'@'};
 }
 ws['!ref']=large?'A1:AN32006':'A1:AN7';
 if(rotate){const shifted={};for(const [address,cell]of Object.entries(ws)){if(address[0]==='!')continue;const p=X.utils.decode_cell(address);shifted[X.utils.encode_cell({r:p.r,c:(p.c+rotate)%40})]=cell;}shifted['!ref']=ws['!ref'];ws=shifted;}
 X.utils.book_append_sheet(wb,ws,'商品情報一括編集');
 for(const name of ['商品一括編集テンプレートについて','記載例','設定値','カテゴリー一覧','販売単位一覧','分析タグ一覧','基本情報','適用税率']){
  const reference=X.utils.aoa_to_sheet(name==='記載例'?[[],[],[],AIR_HEADERS,['', '', 'SYNTHETIC-EXAMPLE-ID', '', '', '', '架空の記載例']]:[['架空の参照情報']]);X.utils.book_append_sheet(wb,reference,name);
 }
 return wb;
}
