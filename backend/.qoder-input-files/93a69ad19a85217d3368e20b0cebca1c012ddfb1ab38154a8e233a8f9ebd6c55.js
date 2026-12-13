// سرور نمونه‌ی ذخیره‌ی پیشرفت سیم‌بان — بدون نیاز به نصب پکیج:  node server.js
// برای محیط واقعی: HTTPS، دیتابیس واقعی (PostgreSQL/Mongo)، محدودیت تعداد درخواست و بررسی خریدها سمت سرور را اضافه کنید.
const http=require('http'),fs=require('fs'),crypto=require('crypto');
const FILE='./data.json';let db={users:{},sessions:{}};
try{db=JSON.parse(fs.readFileSync(FILE,'utf8'));}catch(e){}
const flush=()=>fs.writeFileSync(FILE,JSON.stringify(db));
const hashPw=(p,salt)=>crypto.scryptSync(p,salt,32).toString('hex');
const num=(v,a,b,d)=>Number.isFinite(+v)?Math.min(b,Math.max(a,Math.floor(+v))):d;
function clean(d,old){                       // فقط فیلدهای مجاز و با مقدار معتبر ذخیره می‌شود
  d=d||{};old=old||{};
  return{name:String(d.name||'سیم‌بان').slice(0,14),level:num(d.level,1,1000,1),totalScore:num(d.totalScore,0,1e9,0),
    coins:num(d.coins,0,1e9,0),deathStreak:num(d.deathStreak,0,2,0),
    inventory:Array.isArray(d.inventory)?d.inventory.slice(0,200).map(String):['outfit_default'],
    equipped:typeof d.equipped==='object'&&d.equipped?d.equipped:{},
    settings:{music:!!(d.settings&&d.settings.music),voice:!!(d.settings&&d.settings.voice)},
    updatedAt:num(d.updatedAt,0,Date.now()+6e4,Date.now())};
}
const readBody=req=>new Promise(r=>{let b='';req.on('data',c=>{b+=c;if(b.length>1e5)req.destroy();});req.on('end',()=>{try{r(JSON.parse(b||'{}'));}catch(e){r({});}});});
http.createServer(async(req,res)=>{
  const send=(c,o)=>{res.writeHead(c,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'Content-Type,Authorization','Access-Control-Allow-Methods':'GET,POST,PUT,OPTIONS'});res.end(JSON.stringify(o));};
  if(req.method==='OPTIONS')return send(204,{});
  const body=req.method==='GET'?{}:await readBody(req);
  if(req.url==='/api/auth'&&req.method==='POST'){            // ورود؛ اگر کاربر وجود نداشت حساب ساخته می‌شود
    const u=String(body.username||'').trim().toLowerCase(),p=String(body.password||'');
    if(u.length<3||u.length>30||p.length<4)return send(400,{error:'invalid'});
    let user=db.users[u];
    if(!user){const salt=crypto.randomBytes(16).toString('hex');user=db.users[u]={salt,hash:hashPw(p,salt),data:null};}
    else if(hashPw(p,user.salt)!==user.hash)return send(401,{error:'wrong password'});
    const token=crypto.randomBytes(32).toString('hex');db.sessions[token]=u;flush();
    return send(200,{token,data:user.data});
  }
  if(req.url==='/api/profile'){
    const u=db.sessions[(req.headers.authorization||'').slice(7)];
    if(!u)return send(401,{error:'unauthorized'});
    if(req.method==='GET')return send(200,{data:db.users[u].data});
    if(req.method==='PUT'){db.users[u].data=clean(body.data,db.users[u].data);flush();return send(200,{ok:true});}
  }
  send(404,{error:'not found'});
}).listen(process.env.PORT||3000,()=>console.log('Lineman server on',process.env.PORT||3000));
