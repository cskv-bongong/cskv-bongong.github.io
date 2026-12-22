const fs=require('fs');
const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'..','may-chu','Code.gs'),'utf8');
const core=src.slice(src.indexOf('// ===== LÕI QUY TRÌNH'),src.indexOf('// ===== HẾT LÕI'));
eval(core);
const B={role:'B',name:'Cán bộ xử lý'},A={role:'A',name:'Cán bộ tiếp nhận'},C={role:'C',name:'Giám sát'};
const cases=[{received:'2026-12-16',group:'Cư trú',cost:15},{received:'2026-12-18',group:'Cư trú',cost:5},
  {received:'2026-12-18',group:'Căn cước',cost:7},{received:'2026-12-18',group:'Cư trú',cost:100,deleted:'1'},
  {received:'2026-12-21',group:'Cư trú',cost:9}];
let n=0,bad=0;
const t=(nm,f)=>{n++;try{f();console.log('OK  '+nm)}catch(e){bad++;console.log('SAI '+nm+': '+e.message)}};
process.on('exit',()=>{console.log('\n'+(n-bad)+'/'+n+' mục đạt');if(bad)process.exitCode=1});
const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(m+' → '+JSON.stringify(a)+' ≠ '+JSON.stringify(b))};
t('tuần bắt đầu thứ Hai',()=>{eq(weekMon('2026-12-20'),'2026-12-14','CN');eq(weekMon('2026-12-21'),'2026-12-21','T2');eq(weekMon('2026-12-16'),'2026-12-14','T4')});
t('cộng tiền chi theo nhóm, bỏ hồ sơ xóa',()=>eq(chiTuan(cases,'2026-12-14'),{'Cư trú':20,'Căn cước':7},'tuần 14/12'));
// Hồ sơ xoá THẬT (không đặt tay): coreDelete ghi deleted='1'
const tys=[{group:'Cư trú',name:'Thường trú',days:7,fee:50,cost:15},{group:'Cư trú',name:'Tạm trú',days:3,fee:10,cost:5}];
t('hồ sơ xoá bằng coreDelete không được tính tiền chi',()=>{const cs=[];
  const x=coreCreate(cs,B,{name:'X',phone:'0905123456',type:'Thường trú',received:'2026-12-21'},'08:00 21/12/2026','2026-12-21',tys,[]);
  coreDelete(cs,B,{id:x.id,note:'nhập nhầm'},'08:30 21/12/2026');
  coreCreate(cs,B,{name:'Y',phone:'0905123457',type:'Tạm trú',received:'2026-12-21'},'09:00 21/12/2026','2026-12-21',tys,[]);
  eq(cs[1].deleted,'1','giá trị deleted sau khi xoá');
  eq(chiTuan(cs,'2026-12-21'),{'Cư trú':5},'chỉ tính hồ sơ còn sống');
  const lk=[];eq(coreLock(lk,cs,B,{week:'2026-12-21',group:'Cư trú'},'10:00 21/12/2026','2026-12-21').amount,5,'số tiền chốt')});
const locks=[];
t('B chốt được',()=>{const l=coreLock(locks,cases,B,{week:'2026-12-14',group:'Cư trú'},'10:00 21/12/2026','2026-12-21');eq(l.amount,20,'số tiền')});
t('chốt hết rồi thì báo lỗi',()=>{try{coreLock(locks,cases,B,{week:'2026-12-14',group:'Cư trú'},'x','2026-12-21');throw new Error('không chặn')}catch(e){if(!/không còn chênh lệch/.test(e.message))throw e}});
t('phát sinh thêm thì chốt tiếp phần mới',()=>{cases.push({received:'2026-12-17',group:'Cư trú',cost:4});
  const l=coreLock(locks,cases,B,{week:'2026-12-14',group:'Cư trú'},'x','2026-12-21');eq(l.amount,4,'phần mới');eq(daChot(locks,'2026-12-14','Cư trú'),24,'tổng đã chốt')});
t('A không chốt được',()=>{try{coreLock(locks,cases,A,{week:'2026-12-14',group:'Căn cước'},'x','2026-12-21');throw new Error('không chặn')}catch(e){if(!/toàn quyền/.test(e.message))throw e}});
t('C không chốt được',()=>{try{coreLock(locks,cases,C,{week:'2026-12-14',group:'Căn cước'},'x','2026-12-21');throw new Error('không chặn')}catch(e){if(!/toàn quyền/.test(e.message))throw e}});
t('tuần chưa tới thì chặn',()=>{try{coreLock(locks,cases,B,{week:'2026-12-28',group:'Cư trú'},'x','2026-12-21');throw new Error('không chặn')}catch(e){if(!/Chưa đến tuần/.test(e.message))throw e}});
t('ngày không phải thứ Hai thì chặn',()=>{try{coreLock(locks,cases,B,{week:'2026-12-15',group:'Cư trú'},'x','2026-12-21');throw new Error('không chặn')}catch(e){if(!/không hợp lệ/.test(e.message))throw e}});
t('nhóm không có tiền chi thì chặn',()=>{try{coreLock(locks,cases,B,{week:'2026-12-21',group:'Căn cước'},'x','2026-12-21');throw new Error('không chặn')}catch(e){if(!/không còn chênh lệch/.test(e.message))throw e}});
t('tuần này chốt được',()=>{const l=coreLock(locks,cases,B,{week:'2026-12-21',group:'Cư trú'},'x','2026-12-21');eq(l.amount,9,'tuần này')});
