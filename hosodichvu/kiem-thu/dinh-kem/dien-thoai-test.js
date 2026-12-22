const {chromium,devices}=require('playwright');
const U='http://localhost:8810/';
const out=[];const log=(ok,n,i)=>out.push((ok?'PASS ':'FAIL ')+n+(i!==undefined&&i!==''?' :: '+i:''));
(async()=>{
 const br=await chromium.launch();
 // ===== Điện thoại =====
 const ctx=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
 await ctx.route(/fonts\.(googleapis|gstatic)/,r=>r.abort());
 const p=await ctx.newPage();p.errs=[];p.on('pageerror',e=>p.errs.push(e.message));
 await p.goto(U);
 await p.fill('[name=username]','quantri');await p.fill('[name=password]','quantri123');await p.click('#loginBtn');
 await p.waitForSelector('#appView:not([hidden])');await p.waitForTimeout(600);
 await p.click('.case:has-text("Nguyễn Văn Án")');await p.waitForTimeout(400);
 log(await p.isVisible('text=anh-ket-qua.png'),'Điện thoại: thấy file đính kèm');
 // bấm Xem / In trên ảnh
 const pagesBefore=ctx.pages().length;
 await p.click('button[data-a="viewFile"]');await p.waitForTimeout(1500);
 log(ctx.pages().length===pagesBefore,'Điện thoại: KHÔNG mở cửa sổ mới',''+ctx.pages().length);
 log(await p.isVisible('img[alt="anh-ket-qua.png"]'),'Điện thoại: ảnh hiện ngay trong app');
 log(await p.isVisible('button[data-a="back"]'),'Điện thoại: có nút Quay lại');
 await p.screenshot({path:'shots/dt-xem-anh.png'});
 await p.click('.dh button[data-a="back"]');await p.waitForTimeout(500);
 log(await p.isVisible('text=Lịch sử luân chuyển'),'Điện thoại: quay lại được hồ sơ');
 // PDF
 const btns=await p.$$('button[data-a="viewFile"]');
 await btns[1].click();await p.waitForTimeout(1500);
 for(let i=0;i<40;i++){await p.waitForTimeout(500);if(await p.$('#fvBox canvas'))break}
 const ncv=(await p.$$('#fvBox canvas')).length;
 log(ncv===2,'Điện thoại: PDF 2 trang hiện ra 2 ảnh trang',''+ncv);
 const t=await p.textContent('#fvMsg');
 log(t.trim()==='','Điện thoại: xem xong PDF không còn báo đang tải',t);
 log(await p.isVisible('button[data-a="back"]'),'Điện thoại: PDF vẫn có nút Quay lại');
 await p.screenshot({path:'shots/dt-pdf.png'});
 // nút back của Android (history.back)
 await p.goBack().catch(()=>{});await p.waitForTimeout(500);
 log(!p.errs.length,'Điện thoại: không lỗi JS',p.errs.join(' | '));

 // ===== Bản APK: có cầu nối in của Android =====
 const c3=await br.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const q=await c3.newPage();q.errs=[];q.on('pageerror',e=>q.errs.push(e.message));
 await q.addInitScript(()=>{window.Capacitor={};window.__inGoi=null;window.InHoSo={inFile:(n,m,b)=>{window.__inGoi={n,m,len:(b||'').length}}}});
 await q.goto(U);
 await q.fill('[name=username]','quantri');await q.fill('[name=password]','quantri123');await q.click('#loginBtn');
 await q.waitForSelector('#appView:not([hidden])');await q.waitForTimeout(600);
 await q.click('.case:has-text("Nguyễn Văn Án")');await q.waitForTimeout(400);
 await q.click('button[data-a="viewFile"]');await q.waitForTimeout(1500);
 log(await q.isVisible('button[data-a="inFile"]'),'APK: có nút In trong app');
 log(!(await q.isVisible('#fvNut button[data-a="dlFile"]')),'APK: ẩn nút Tải về');
 await q.click('button[data-a="inFile"]');await q.waitForTimeout(400);
 const g=await q.evaluate(()=>window.__inGoi);
 log(!!g&&g.n==='anh-ket-qua.png'&&g.m==='image/png'&&g.len>0,'APK: bấm In gửi đúng file sang phần in của Android',JSON.stringify(g));
 await q.click('.dh button[data-a="back"]');await q.waitForTimeout(400);
 const bs=await q.$$('button[data-a="viewFile"]');await bs[1].click();
 for(let i=0;i<40;i++){await q.waitForTimeout(500);if(await q.$('#fvBox canvas'))break}
 await q.click('button[data-a="inFile"]');await q.waitForTimeout(400);
 const g2=await q.evaluate(()=>window.__inGoi);
 log(!!g2&&g2.m==='application/pdf','APK: in PDF gửi đúng file PDF gốc',JSON.stringify(g2));
 log(!q.errs.length,'APK: không lỗi JS',q.errs.join(' | '));

 // ===== Máy tính: vẫn mở tab mới =====
 const c2=await br.newContext({viewport:{width:1280,height:900}});
 const d=await c2.newPage();d.errs=[];d.on('pageerror',e=>d.errs.push(e.message));
 await d.goto(U);
 await d.fill('[name=username]','quantri');await d.fill('[name=password]','quantri123');await d.click('#loginBtn');
 await d.waitForSelector('#appView:not([hidden])');await d.waitForTimeout(600);
 await d.click('.case:has-text("Nguyễn Văn Án")');await d.waitForTimeout(400);
 const [pop]=await Promise.all([c2.waitForEvent('page',{timeout:8000}).catch(()=>null),d.click('button[data-a="viewFile"]')]);
 log(!!pop,'Máy tính: vẫn mở cửa sổ xem file');
 if(pop){await pop.waitForTimeout(1200);const h=await pop.content();log(/img src="blob:/.test(h),'Máy tính: ảnh hiện trong cửa sổ mới');await pop.close()}
 log(!d.errs.length,'Máy tính: không lỗi JS',d.errs.join(' | '));
 await br.close();
 console.log(out.join('\n'));
 console.log('\nTổng: '+out.length+', lỗi: '+out.filter(x=>x.startsWith('FAIL')).length);
})();
