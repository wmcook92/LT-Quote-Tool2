(function(){
'use strict';
const P=ApprovalParser,$=id=>document.getElementById(id);
const panel=$('approvalImporter');let imageFile=null,imageURL='',drafts=[],parsed=null,busy=false,worker=null,generation=0,readerScript=null,mappingDirty=false;
function status(text){$('approvalStatus').textContent=text}
function unlock(){const lender=$('approvalLender').value.trim();$('approvalFile').disabled=busy||!lender;$('readApproval').disabled=busy||!lender||!imageFile;$('approvalLender').disabled=busy;refreshSelection()}
function resetConfirmation(){$('confirmApprovalReview').checked=false;refreshSelection()}
function refreshSelection(){const selected=drafts.filter(r=>r.selected),invalid=selected.some(r=>P.evaluate(r).errors.length);$('approvalSelection').textContent=drafts.length?selected.length+' offer'+(selected.length===1?'':'s')+' selected':'';$('createApprovalQuotes').disabled=busy||mappingDirty||!selected.length||invalid||!$('approvalLender').value.trim()||!$('confirmApprovalReview').checked}
function warnings(index){const r=drafts[index],v=P.evaluate(r);const element=$('approvalFeedback'+index);if(!element)return;element.innerHTML=`${v.errors.length?'<strong class="approval-error">Complete or correct:</strong><ul>'+v.errors.map(s=>'<li class="approval-error">'+safe(s)+'</li>').join('')+'</ul>':''}${v.warnings.length?'<strong class="approval-warning">Check against approval:</strong><ul>'+v.warnings.map(s=>'<li class="approval-warning">'+safe(s)+'</li>').join('')+'</ul>':''}${!v.errors.length&&!v.warnings.length?'Ready for your review.':''}${v.total!==''?'<p class="approval-readback">Quote payback: '+safe(Number(v.total).toLocaleString('en-US',{style:'currency',currency:'USD'}))+(v.rate!==''?' · Simple interest: '+safe(Number(v.rate).toFixed(3))+'%':'')+'</p>':''}`}
function renderDrafts(){
 $('approvalOffers').innerHTML=drafts.map((r,i)=>`<article class="approval-offer" data-offer="${i}"><div class="approval-offer-head"><label class="approval-check"><input type="checkbox" data-import-selected="${i}" ${r.selected?'checked':''}> Offer ${i+1}</label><button type="button" class="secondary" data-import-remove="${i}" aria-label="Remove offer ${i+1}">Remove</button></div><div class="inputs">${P.fields.slice(1).map(([key,label])=>field(label,key==='paymentStructure'?`<select data-import-field="${key}" data-offer-index="${i}">${options(['Daily','Weekly','Bi Weekly','Monthly'],r[key])}</select>`:`<input type="number" step="any" min="0" data-import-field="${key}" data-offer-index="${i}" value="${safe(r[key])}">`)).join('')}${field('Quote notes',`<textarea data-import-field="notes" data-offer-index="${i}">${safe(r.notes)}</textarea>`,true)}</div><div id="approvalFeedback${i}" class="approval-feedback" aria-live="polite"></div></article>`).join('');
 drafts.forEach((_,i)=>warnings(i));resetConfirmation();
}
function renderMapping(){const show=parsed&&parsed.columns.length;$('approvalMapping').hidden=!show;if(!show)return;$('approvalColumns').innerHTML=parsed.columns.map((label,i)=>field(label,`<select data-import-column="${i}">${P.fields.map(([key,name])=>`<option value="${key}" ${parsed.mapping[i]===key?'selected':''}>${safe(name)}</option>`).join('')}</select>`)).join('')}
function acceptFile(file){
 if(busy)return;
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)){status('Choose a PNG, JPEG, or WebP screenshot.');return}
 if(file.size>10*1024*1024){status('This image is over 10 MB. Crop or resize it, then try again.');return}
 generation++;mappingDirty=false;if(imageURL)URL.revokeObjectURL(imageURL);imageFile=file;imageURL=URL.createObjectURL(file);$('approvalImage').src=imageURL;$('approvalImage').hidden=false;$('approvalReview').hidden=true;drafts=[];parsed=null;status('Screenshot ready. Select Read screenshot to detect offers.');resetConfirmation();unlock();
}
function loadReader(){
 if(window.Tesseract)return Promise.resolve();if(readerScript)return readerScript;
 readerScript=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='vendor/tesseract.min.js';script.onload=resolve;script.onerror=()=>{readerScript=null;script.remove();reject(Error('The reading tools could not load. Extract the complete ZIP, including the vendor folder.'))};document.head.appendChild(script)});return readerScript;
}
async function prepareImage(){
 const image=await createImageBitmap(imageFile);try{const scale=Math.min(3,Math.max(1,3000/image.width),Math.sqrt(16000000/(image.width*image.height)));const canvas=document.createElement('canvas');canvas.width=Math.round(image.width*scale);canvas.height=Math.round(image.height*scale);const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);return canvas}finally{image.close()}
}
async function read(){
 if(busy||!imageFile||!$('approvalLender').value.trim())return;
 const token=++generation;busy=true;unlock();$('approvalReview').hidden=true;$('cancelApprovalRead').hidden=false;status('Preparing screenshot…');
 let activeWorker=null;
 try{
  const canvas=await prepareImage();await loadReader();if(token!==generation)return;
  const fileMode=location.protocol==='file:';const base=new URL('vendor/',document.baseURI).href;
  activeWorker=await Tesseract.createWorker('eng',1,{workerPath:fileMode?'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js':base+'worker.min.js',corePath:fileMode?'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0':base+'core',langPath:fileMode?'https://cdn.jsdelivr.net/npm/@tesseract.js-data/eng@1.0.0/4.0.0_best_int':base+'lang',logger:m=>{if(token===generation)status(m.status==='recognizing text'?'Reading screenshot… '+Math.round((m.progress||0)*100)+'%':'Loading screenshot reader…')}});
  if(token!==generation)return;worker=activeWorker;
  await activeWorker.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1',user_defined_dpi:'150'});
  const result=await activeWorker.recognize(canvas,{}, {text:true,blocks:true});if(token!==generation)return;
  parsed=P.parse(result.data);mappingDirty=false;drafts=parsed.offers;$('approvalRawText').textContent=result.data.text||'No readable text found.';renderMapping();renderDrafts();$('approvalReview').hidden=false;
  status(parsed.mode==='manual'?'No offers could be identified reliably. Compare the screenshot and fill in an offer below.':drafts.length+' possible offer'+(drafts.length===1?'':'s')+' found. Review every selected offer before creating quotes.');
 }catch(e){if(token===generation){parsed=null;drafts=[P.offer()];$('approvalRawText').textContent='Reading was unsuccessful.';renderMapping();renderDrafts();$('approvalReview').hidden=false;status((e.message||'Screenshot could not be read.')+' You can retry or enter the offer manually below.')}}
 finally{if(activeWorker){try{await activeWorker.terminate()}catch{}}if(token===generation){worker=null;busy=false;$('cancelApprovalRead').hidden=true;unlock()}}
}
function cancel(){generation++;busy=false;if(worker){worker.terminate().catch(()=>{});worker=null}$('cancelApprovalRead').hidden=true;status('Reading canceled. Your existing quotes are unchanged.');unlock()}
$('openApprovalImport').addEventListener('click',()=>{panel.hidden=false;panel.scrollIntoView({behavior:'smooth',block:'start'});$('approvalLender').focus()});
$('closeApprovalImport').addEventListener('click',()=>{if(busy)cancel();panel.hidden=true;$('openApprovalImport').focus()});
$('approvalLender').addEventListener('input',()=>{resetConfirmation();unlock()});
$('approvalFile').addEventListener('change',e=>{if(e.target.files[0])acceptFile(e.target.files[0])});
panel.addEventListener('paste',e=>{if(!$('approvalLender').value.trim()){status('Select a lender before pasting a screenshot.');return}const item=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith('image/'));if(item){e.preventDefault();acceptFile(item.getAsFile())}});
$('readApproval').addEventListener('click',read);$('cancelApprovalRead').addEventListener('click',cancel);
$('applyApprovalMapping').addEventListener('click',()=>{const mapping=[...panel.querySelectorAll('[data-import-column]')].map(el=>el.value),used=mapping.filter(Boolean);if(new Set(used).size!==used.length){status('Assign each quote field to only one column.');return}parsed.mapping=mapping;mappingDirty=false;drafts=parsed.rows.map(c=>P.fromCells(c,mapping));renderDrafts();status('Column assignments applied. Review the updated offers below.')});
$('addApprovalOffer').addEventListener('click',()=>{drafts.push(P.offer());renderDrafts()});
panel.addEventListener('input',e=>{const key=e.target.dataset.importField;if(key){const i=Number(e.target.dataset.offerIndex);drafts[i][key]=e.target.value;warnings(i);resetConfirmation()}if(e.target.dataset.importSelected!==undefined){drafts[Number(e.target.dataset.importSelected)].selected=e.target.checked;resetConfirmation()}if(e.target.dataset.importColumn!==undefined){mappingDirty=true;$('confirmApprovalReview').checked=false;$('createApprovalQuotes').disabled=true;status('Apply column assignments to update the offers before creating quotes.')}});
panel.addEventListener('click',e=>{if(e.target.dataset.importRemove!==undefined){drafts.splice(Number(e.target.dataset.importRemove),1);renderDrafts()}});
$('confirmApprovalReview').addEventListener('change',refreshSelection);
$('createApprovalQuotes').addEventListener('click',()=>{
 if($('createApprovalQuotes').disabled||busy)return;
 const selected=drafts.filter(r=>r.selected),lender=$('approvalLender').value.trim();
 if(!$('confirmApprovalReview').checked||!lender||!selected.length||selected.some(r=>P.evaluate(r).errors.length))return;
 const created=selected.map(r=>P.toQuote(r,lender,blankQuote));quotes.push(...created);render();
 drafts=[];parsed=null;imageFile=null;if(imageURL){URL.revokeObjectURL(imageURL);imageURL=''}$('approvalFile').value='';$('approvalImage').removeAttribute('src');$('approvalImage').hidden=true;$('approvalReview').hidden=true;$('approvalRawText').textContent='';$('approvalOffers').innerHTML='';status(created.length+' quote'+(created.length===1?'':'s')+' created. Existing quotes were kept.');unlock();
 document.querySelector('[data-id="'+created[0].id+'"]').scrollIntoView({behavior:'smooth',block:'start'});
});
})();
