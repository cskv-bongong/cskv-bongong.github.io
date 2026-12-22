// Kiểm thử: số ngày còn lại / trễ hạn đếm theo NGÀY LÀM VIỆC, khớp với cách tính hạn trả
// Chạy: node /mnt/project-files/kiem-thu/ngay-lam-viec-test.js
const fs=require('fs');
const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'..','may-chu','Code.gs'),'utf8');
eval(src.slice(src.indexOf('// ===== LÕI QUY TRÌNH'),src.indexOf('// ===== HẾT LÕI')));
const CAL=[{date:'2026-12-25',kind:'nghi',name:'Thử nghỉ lễ'},{date:'2026-12-26',kind:'lambu',name:'Thử làm bù'}];
let n=0,bad=0;
const t=(name,f)=>{n++;try{f();console.log('OK  '+name)}catch(e){bad++;console.log('SAI '+name+': '+e.message)}};
const eq=(a,b,m)=>{if(a!==b)throw new Error(m+' → '+a+' ≠ '+b)};
t('bỏ thứ Bảy, Chủ nhật',()=>{eq(countWorkdays('2026-12-18','2026-12-21',[]),1,'T6→T2');eq(countWorkdays('2026-12-18','2026-12-20',[]),0,'T6→CN')});
t('một tuần tròn là 5 ngày làm việc',()=>eq(countWorkdays('2026-12-21','2026-12-28',[]),5,'T2→T2'));
t('cùng một ngày thì bằng 0',()=>eq(countWorkdays('2026-12-21','2026-12-21',[]),0,'bằng nhau'));
t('bỏ ngày lễ trong lịch nghỉ',()=>eq(countWorkdays('2026-12-24','2026-12-28',CAL),2,'25 nghỉ, 26 làm bù và 28 được tính'));
t('tính cả ngày làm bù (thứ Bảy)',()=>eq(countWorkdays('2026-12-24','2026-12-26',CAL),1,'26 làm bù'));
t('khớp với hạn trả: nhận T6, thủ tục 3 ngày',()=>{
  const due=addWorkdays('2026-12-18',3,[]);
  eq(due,'2026-12-23','hạn trả');
  eq(countWorkdays('2026-12-18',due,[]),3,'đếm lại đúng số ngày của thủ tục');
});
t('khớp với hạn trả ở mọi số ngày 1–10',()=>{
  for(let i=1;i<=10;i++){
    const due=addWorkdays('2026-12-21',i,CAL);
    eq(countWorkdays('2026-12-21',due,CAL),i,'thủ tục '+i+' ngày');
  }
});
console.log('\n'+(n-bad)+'/'+n+' mục đạt');
process.exit(bad?1:0);
