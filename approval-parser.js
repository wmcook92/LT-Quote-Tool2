/* Generic, lender-independent extraction. All suggestions require human review. */
(function(root){
'use strict';
const fields=[['','Ignore column'],['termMonths','Term (months)'],['fundingAmount','Funding amount'],['paymentStructure','Payment frequency'],['numberOfPayments','Payment count'],['paymentAmount','Payment amount'],['totalRepayment','Total payback'],['factorRate','Factor / multiplier'],['interestRate','Simple interest %'],['manualOriginationFee','Closing / origination fee ($)'],['originationFeePct','Origination fee (%)'],['outstandingBalance','Outstanding balance'],['interestWaived','Interest waived']];
const aliases=[
 ['numberOfPayments',/^(?:(?:no\.?|number|#)\s*(?:of\s*)?payments?|payment\s*count|total payments|installments?)$/i],
 ['paymentStructure',/^(?:(?:payment|repayment)\s*)?(?:frequency|schedule)$/i],
 ['totalRepayment',/^(?:(?:total\s*)?(?:payback|repayment)(?:\s*amount)?|total (?:paid|payments|repayable)|purchased amount)$/i],
 ['fundingAmount',/^(?:(?:funding|funded|loan|advance|approved|financing|purchase)\s*amount|amount(?: approved| financed)?|principal|gross funding)$/i],
 ['paymentAmount',/^(?:(?:(?:daily|weekly|bi.?weekly|monthly|periodic)\s*)?payments?(?:\s*amount)?|installment amount)$/i],
 ['termMonths',/^(?:(?:loan |estimated |approved )?term(?:\s*(?:length|months|\(months\)))?|duration|months)$/i],
 ['factorRate',/^(?:factor(?:\s*rate)?|multiplier|payback rate)$/i],
 ['interestRate',/^(?:simple\s*)?interest(?:\s*rate)?(?:\s*%)?$/i],
 ['originationFeePct',/^(?:origination|orig\.?|closing)\s*(?:fee|cost)s?\s*(?:%|percent)$/i],
 ['manualOriginationFee',/^(?:origination|orig\.?|closing)\s*(?:fee|cost)s?(?:\s*\(\$\))?$/i],
 ['outstandingBalance',/^(?:outstanding|payoff|existing)\s*balance$/i],
 ['interestWaived',/^interest\s*waived$/i]
];
const clean=s=>String(s??'').replace(/[|]/g,' ').replace(/\s+/g,' ').trim();
function guess(label){label=clean(label).replace(/[:：]+$/,'');return aliases.find(([,re])=>re.test(label))?.[0]||''}
function numeric(value){if(value===null||value===undefined||String(value).trim()==='')return '';let s=clean(value).replace(/[$,%\s]/g,'').replace(/(?:months?|mos?\.?)$/i,'');return /^\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(Number(s))?Number(s):''}
function frequency(value){const s=clean(value).toLowerCase();if(/semi|twice.*month/.test(s))return '';if(/bi[ -]?weekly|every (?:two|2) weeks|fortnight/.test(s))return 'Bi Weekly';if(/weekly|per week/.test(s))return 'Weekly';if(/daily|business day/.test(s))return 'Daily';if(/monthly|per month/.test(s))return 'Monthly';return ''}
function offer(){return {selected:true,termMonths:'',fundingAmount:'',paymentStructure:'',numberOfPayments:'',paymentAmount:'',totalRepayment:'',factorRate:'',interestRate:'',manualOriginationFee:'',originationFeePct:'',outstandingBalance:'',interestWaived:'',notes:'',sourceWarnings:[]}}
function fromCells(cells,mapping){const r=offer();mapping.forEach((key,i)=>{if(!key)return;const raw=clean(cells[i]);const value=key==='paymentStructure'?frequency(raw):numeric(raw);r[key]=value;if(raw&&value==='')r.sourceWarnings.push('Could not read '+(fields.find(f=>f[0]===key)?.[1]||key)+': '+raw)});return r}
function linesFromWords(words){
 const sorted=words.filter(w=>clean(w.text)).map(w=>({...w,text:clean(w.text),cx:(w.bbox.x0+w.bbox.x1)/2,cy:(w.bbox.y0+w.bbox.y1)/2,h:w.bbox.y1-w.bbox.y0})).sort((a,b)=>a.cy-b.cy||a.bbox.x0-b.bbox.x0);
 const lines=[];
 for(const w of sorted){let line=lines.slice(-3).find(l=>Math.abs(l.cy-w.cy)<=Math.max(5,Math.min(l.h,w.h)*.65));if(!line){line={words:[],cy:w.cy,h:w.h};lines.push(line)}line.words.push(w);line.cy=line.words.reduce((sum,a)=>sum+a.cy,0)/line.words.length;line.h=Math.max(line.h,w.h)}
 return lines.sort((a,b)=>a.cy-b.cy).map(l=>({...l,words:l.words.sort((a,b)=>a.bbox.x0-b.bbox.x0),text:l.words.sort((a,b)=>a.bbox.x0-b.bbox.x0).map(w=>w.text).join(' ')}));
}
function wordGroups(line){const groups=[];for(const w of line.words){const last=groups.at(-1);if(!last||w.bbox.x0-last.x1>Math.max(16,line.h*1.3))groups.push({x0:w.bbox.x0,x1:w.bbox.x1,text:w.text});else{last.text+=' '+w.text;last.x1=w.bbox.x1}}return groups}
function parseTable(words){
 const lines=linesFromWords(words);let hi=-1;
 for(let i=0;i<lines.length;i++){const groups=wordGroups(lines[i]);if(groups.length>=2&&groups.filter(g=>guess(g.text)).length>=2){hi=i;break}}
 if(hi<0)return null;
 const first=lines[hi];const columns=wordGroups(first).map(g=>({...g,label:g.text}));
 let start=hi+1;
 // Attach wrapped headings to their column before the first numeric data row.
 while(start<lines.length&&lines[start].cy-first.cy<first.h*3.5&&!lines[start].words.some(w=>numeric(w.text)!=='')){
  for(const w of lines[start].words){let col=columns[0];for(const c of columns)if(c.x0<=w.bbox.x0+first.h)col=c;col.label+=' '+w.text}start++;
 }
 const mapping=columns.map(c=>guess(c.label));const used=new Set();mapping.forEach((key,i)=>{if(key&&used.has(key))mapping[i]='';else if(key)used.add(key)});
 const rows=[];
 for(let i=start;i<lines.length;i++){
  const line=lines[i];if(line.words.filter(w=>numeric(w.text)!=='').length<2)continue;
  const cells=columns.map(()=>[]);
  for(const w of line.words){let index=0;columns.forEach((c,j)=>{if(w.bbox.x0>=c.x0-first.h*.7)index=j});cells[index].push(w.text)}
  const values=cells.map(c=>c.join(' '));const r=fromCells(values,mapping);
  if(Number(r.fundingAmount)>0||Number(r.totalRepayment)>0)rows.push(values);
 }
 return rows.length?{columns:columns.map(c=>c.label),mapping,rows,offers:rows.map(c=>fromCells(c,mapping)),mode:'table'}:null;
}
function parseLabels(text){
 const r=offer();let found=0;const lines=String(text||'').split(/\r?\n/).map(clean).filter(Boolean);
 for(let i=0;i<lines.length;i++){
  const line=lines[i];let match=false;
  for(let pos=Math.min(line.length,60);pos>1;pos--){const key=guess(line.slice(0,pos).replace(/[:\s]+$/,''));if(!key)continue;let raw=line.slice(pos).replace(/^[:\s]+/,'');if(!raw&&lines[i+1])raw=lines[i+1];const value=key==='paymentStructure'?frequency(raw):numeric(raw);if(value!==''){r[key]=value;found++;match=true;break}}
  if(!match&&/\b(?:bi.?weekly|weekly|monthly|daily)\b/i.test(line)&&r.paymentStructure==='')r.paymentStructure=frequency(line);
 }
 return {columns:[],mapping:[],rows:[],offers:[r],mode:found?'labels':'manual'};
}
function parse(data){const words=[];for(const b of data.blocks||[])for(const p of b.paragraphs||[])for(const l of p.lines||[])for(const w of l.words||[])words.push(w);if(data.words)words.push(...data.words);return parseTable(words)||parseLabels(data.text)}
function evaluate(r){
 const n=k=>numeric(r[k]), has=k=>n(k)!=='';const errors=[],warnings=[...(r.sourceWarnings||[])];
 const amount=n('fundingAmount'),count=n('numberOfPayments');let total=n('totalRepayment'),payment=n('paymentAmount'),rate=n('interestRate');
 for(const [key,label] of fields.slice(1)){if(key==='paymentStructure')continue;if(String(r[key]??'').trim()!==''&&n(key)==='')errors.push(label+' must be a nonnegative number.')}
 if(!(amount>0))errors.push('Enter a funding amount greater than zero.');
 if(!['Daily','Weekly','Bi Weekly','Monthly'].includes(r.paymentStructure))errors.push('Choose the payment frequency.');
 if(!(count>0))errors.push('Enter the payment count greater than zero.');
 if(total===''){if(has('factorRate'))total=amount*n('factorRate');else if(rate!=='')total=amount*(1+rate/100);else if(payment!==''&&count>0)total=payment*count;}
 if(total===''||!(total>0))errors.push('Enter total payback, simple interest %, factor, or a payment amount.');
 if(total!==''&&amount>0){if(total<amount)errors.push('Total payback cannot be below the funding amount.');rate=(total/amount-1)*100;}
 if(has('termMonths')&&!(n('termMonths')>0))errors.push('Term must be greater than zero.');
 if(!has('termMonths'))warnings.push('Term is missing; the quote will estimate it from payment count.');
 if(has('factorRate')&&amount>0&&total!==''&&Math.abs(total-amount*n('factorRate'))>Math.max(.02,amount*.000001))warnings.push('Factor and total payback do not match. Total payback will take priority.');
 if(has('interestRate')&&amount>0&&total!==''&&Math.abs(total-amount*(1+n('interestRate')/100))>Math.max(.02,amount*.000001))warnings.push('Interest rate and total payback do not match. Total payback will take priority.');
 if(payment!==''&&count>0&&total!==''&&Math.abs(payment*count-total)>Math.max(.02,count*.005+.01))warnings.push('Payment × count does not match total payback. The entered payment and payback will both be retained.');
 if(has('manualOriginationFee')&&has('originationFeePct')&&Math.abs(n('manualOriginationFee')-amount*n('originationFeePct')/100)>.02)warnings.push('Dollar fee and percentage fee differ. The dollar fee will take priority.');
 if(!has('manualOriginationFee')&&!has('originationFeePct'))warnings.push('No closing/origination fee detected; confirm with the lender.');
 if(payment===''&&count>0&&total!=='')payment=total/count;
 return {errors,warnings,total,payment,rate};
}
function toQuote(r,lender,blank){
 const v=evaluate(r);if(v.errors.length)throw Error(v.errors.join(' '));
 const q={...blank(),lender,approvalImported:true,approvalTermMonths:numeric(r.termMonths),approvalTotalRepayment:v.total,approvalPaymentAmount:v.payment,fundingAmount:numeric(r.fundingAmount),paymentStructure:r.paymentStructure,numberOfPayments:numeric(r.numberOfPayments),paymentCountSource:'manual',interestRate:v.rate,originationFeePct:numeric(r.manualOriginationFee)!==''?null:numeric(r.originationFeePct),manualOriginationFee:numeric(r.manualOriginationFee),outstandingBalance:numeric(r.outstandingBalance),interestWaived:numeric(r.interestWaived),notes:r.notes||''};
 if(lender==='Kapitus'&&['Weekly','Bi Weekly'].includes(r.paymentStructure)&&Number.isInteger(Number(r.termMonths))&&Number(r.termMonths)>=6&&Number(r.termMonths)<=36)q.kapitusTermMonths=String(r.termMonths);
 return q;
}
const api={fields,guess,numeric,frequency,offer,parse,parseTable,parseLabels,linesFromWords,fromCells,evaluate,toQuote};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.ApprovalParser=api;
})(globalThis);
