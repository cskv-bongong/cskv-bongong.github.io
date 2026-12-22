// Kiểm thử: sửa hồ sơ được đổi loại hồ sơ (thủ tục) trong cùng nhóm
// Chạy: node /mnt/project-files/kiem-thu/doi-loai-test.js
const fs=require('fs');
const src=fs.readFileSync(process.argv[2]||require('path').join(__dirname,'..','may-chu','Code.gs'),'utf8');
const core=src.slice(src.indexOf('// ===== LÕI QUY TRÌNH'),src.indexOf('// ===== HẾT LÕI'));
eval(core);
const B={role:'B',name:'Cán bộ xử lý'},A={role:'A',name:'Cán bộ tiếp nhận'},C={role:'C',name:'Giám sát'};
const TYPES=[{group:'Cư trú',name:'Đăng ký thường trú',days:7,fee:50,cost:15},
  {group:'Cư trú',name:'Đăng ký tạm trú',days:3,fee:20,cost:5},
  {group:'Cư trú',name:'Xác nhận thông tin về cư trú',days:1,fee:8,cost:2,attach:1},
  {group:'Căn cước',name:'Cấp thẻ căn cước',days:7,fee:0,cost:0}];
const CAL=[];
const AT='09:00 22/12/2026';
let n=0,bad=0;
const t=(name,f)=>{n++;try{f();console.log('OK  '+name)}catch(e){bad++;console.log('SAI '+name+': '+e.message)}};
const eq=(a,b,m)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw new Error(m+' → '+JSON.stringify(a)+' ≠ '+JSON.stringify(b))};
const chan=(f,re,m)=>{let ok=false;try{f()}catch(e){ok=re.test(e.message);if(!ok)throw new Error(m+' – lỗi khác: '+e.message)}if(!ok)throw new Error(m+' – không chặn')};
const hs=(o)=>Object.assign({id:'c1',code:'HS-20261216-001',name:'Nguyễn Văn A',phone:'0905123456',
  type:'Đăng ký thường trú',group:'Cư trú',fee:50,cost:15,received:'2026-12-16',due:'2026-12-25',
  status:'DANG_XL',result:'',files:[],note:'',log:[]},o||{});
const d=(o)=>Object.assign({id:'c1',name:'Nguyễn Văn A',phone:'0905123456',note:''},o||{});

t('B đổi thủ tục cùng nhóm: tiền và hạn trả tính lại theo thủ tục mới',()=>{
  const cs=[hs()],c=coreUpdate(cs,B,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL);
  eq(c.type,'Đăng ký tạm trú','thủ tục');eq(c.group,'Cư trú','nhóm giữ nguyên');
  eq(c.fee,20,'tiền nhận');eq(c.cost,5,'tiền chi');
  eq(c.due,addWorkdays('2026-12-16',3,CAL),'hạn trả tính lại từ ngày tiếp nhận');
});
t('nhật ký ghi loại hồ sơ cũ → mới',()=>{
  const cs=[hs()],c=coreUpdate(cs,B,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL);
  const txt=c.log[c.log.length-1].text;
  if(!/Loại hồ sơ: Đăng ký thường trú → Đăng ký tạm trú/.test(txt))throw new Error('thiếu dòng cũ → mới: '+txt);
  if(!/Hạn trả: 2026-12-25 → /.test(txt))throw new Error('thiếu hạn trả cũ → mới: '+txt);
});
t('không đổi được sang thủ tục nhóm khác',()=>chan(()=>coreUpdate([hs()],B,d({type:'Cấp thẻ căn cước'}),AT,TYPES,CAL),/cùng nhóm/,'nhóm khác'));
t('thủ tục không có trong danh sách thì chặn',()=>chan(()=>coreUpdate([hs()],B,d({type:'Thủ tục lạ'}),AT,TYPES,CAL),/không có trong danh sách/,'thủ tục lạ'));
t('A không đổi được loại hồ sơ',()=>chan(()=>coreUpdate([hs({status:'BO_SUNG'})],A,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL),/toàn quyền/,'A đổi'));
t('C không sửa được hồ sơ',()=>chan(()=>coreUpdate([hs()],C,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL),/giám sát/,'C đổi'));
t('đã trả kết quả thì không đổi được loại',()=>chan(()=>coreUpdate([hs({status:'DA_TRA'})],B,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL),/đã trả kết quả/i,'DA_TRA'));
t('đổi được ở mọi bước trước khi trả kết quả',()=>{
  ['CHO_NHAN','DANG_XL','BO_SUNG','CHO_TRA'].forEach(st=>{
    const c=coreUpdate([hs({status:st})],B,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL);
    eq(c.type,'Đăng ký tạm trú','bước '+st);
  });
});
t('hồ sơ đã bàn giao, đổi sang thủ tục bắt buộc file mà chưa có file thì chặn',()=>
  chan(()=>coreUpdate([hs({status:'CHO_TRA'})],B,d({type:'Xác nhận thông tin về cư trú'}),AT,TYPES,CAL),/bắt buộc đính kèm/,'CHO_TRA thiếu file'));
t('hồ sơ đã bàn giao, đã có file thì đổi được',()=>{
  const c=coreUpdate([hs({status:'CHO_TRA',files:[{name:'kq.pdf'}]})],B,d({type:'Xác nhận thông tin về cư trú'}),AT,TYPES,CAL);
  eq(c.type,'Xác nhận thông tin về cư trú','đổi được');
});
t('đang xử lý thì đổi sang thủ tục bắt buộc file được (chặn ở bước bàn giao)',()=>{
  const cs=[hs({status:'DANG_XL'})],c=coreUpdate(cs,B,d({type:'Xác nhận thông tin về cư trú'}),AT,TYPES,CAL);
  eq(c.type,'Xác nhận thông tin về cư trú','đổi được');
  chan(()=>coreAct(cs,B,{id:'c1',act:'xong'},AT,TYPES),/bắt buộc đính kèm/,'bàn giao thiếu file');
});
t('không gửi thủ tục thì chỉ sửa thông tin như cũ',()=>{
  const c=coreUpdate([hs()],B,d({name:'Trần Văn B'}),AT,TYPES,CAL);
  eq(c.name,'Trần Văn B','họ tên');eq(c.type,'Đăng ký thường trú','thủ tục giữ nguyên');eq(c.cost,15,'tiền chi giữ nguyên');
});
t('gửi đúng thủ tục cũ mà không sửa gì thì báo chưa có thay đổi',()=>
  chan(()=>coreUpdate([hs()],B,d({type:'Đăng ký thường trú'}),AT,TYPES,CAL),/Chưa có thay đổi/,'không đổi gì'));
t('A vẫn sửa được họ tên, SĐT, ghi chú',()=>{
  const c=coreUpdate([hs()],A,d({name:'Trần Văn B'}),AT,TYPES,CAL);eq(c.name,'Trần Văn B','A sửa tên');
});

// ----- Hồ sơ thiếu -----
const pre=(o)=>Object.assign({id:'p1',name:'Lê Thị C',phone:'0905123456',type:'Đăng ký thường trú',
  group:'Cư trú',got:1000,spend:500,fee:50,status:'BS_LAM',note:'',log:[]},o||{});
const dp=(o)=>Object.assign({id:'p1',name:'Lê Thị C',phone:'0905123456',got:1000,spend:500,note:''},o||{});
t('hồ sơ thiếu: B đổi được loại trong cùng nhóm, phí thủ tục đổi theo',()=>{
  const p=corePreUpdate([pre()],B,dp({type:'Đăng ký tạm trú'}),AT,TYPES);
  eq(p.type,'Đăng ký tạm trú','loại');eq(p.fee,20,'phí thủ tục');eq(p.group,'Cư trú','nhóm');
  if(!/Loại hồ sơ: Đăng ký thường trú → Đăng ký tạm trú/.test(p.log[0].text))throw new Error('thiếu nhật ký: '+p.log[0].text);
});
t('hồ sơ thiếu: không đổi sang nhóm khác',()=>chan(()=>corePreUpdate([pre()],B,dp({type:'Cấp thẻ căn cước'}),AT,TYPES),/cùng nhóm/,'nhóm khác'));
t('hồ sơ thiếu: A không sửa được',()=>chan(()=>corePreUpdate([pre()],A,dp({type:'Đăng ký tạm trú'}),AT,TYPES),/toàn quyền/,'A sửa pre'));
t('hồ sơ thiếu: đã được tiếp nhận thì không sửa',()=>chan(()=>corePreUpdate([pre({status:'BS_XONG'})],B,dp({type:'Đăng ký tạm trú'}),AT,TYPES),/không sửa được/,'BS_XONG'));

// ----- Chốt tiền bàn giao khi đổi loại sau lúc đã chốt -----
t('đổi loại làm tiền chi tăng: phần chênh lệch chốt tiếp được',()=>{
  const cs=[hs({cost:5,type:'Đăng ký tạm trú',due:'2026-12-21'})],locks=[];
  coreLock(locks,cs,B,{week:'2026-12-14',group:'Cư trú'},AT,'2026-12-22');
  eq(daChot(locks,'2026-12-14','Cư trú'),5,'chốt lần đầu');
  coreUpdate(cs,B,d({type:'Đăng ký thường trú'}),AT,TYPES,CAL);
  const l=coreLock(locks,cs,B,{week:'2026-12-14',group:'Cư trú'},AT,'2026-12-22');
  eq(l.amount,10,'chênh lệch tăng');eq(daChot(locks,'2026-12-14','Cư trú'),15,'tổng đã chốt khớp tiền chi mới');
});
t('đổi loại làm tiền chi giảm: chốt bù trừ phần âm',()=>{
  const cs=[hs()],locks=[];
  coreLock(locks,cs,B,{week:'2026-12-14',group:'Cư trú'},AT,'2026-12-22');
  coreUpdate(cs,B,d({type:'Đăng ký tạm trú'}),AT,TYPES,CAL);
  const l=coreLock(locks,cs,B,{week:'2026-12-14',group:'Cư trú'},AT,'2026-12-22');
  eq(l.amount,-10,'chênh lệch giảm');eq(daChot(locks,'2026-12-14','Cư trú'),5,'tổng đã chốt khớp tiền chi mới');
  chan(()=>coreLock(locks,cs,B,{week:'2026-12-14',group:'Cư trú'},AT,'2026-12-22'),/không còn chênh lệch/,'chốt lại');
});
console.log('\n'+(n-bad)+'/'+n+' mục đạt');
process.exit(bad?1:0);
