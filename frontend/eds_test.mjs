const w=1.04,A=54.6,UTS=1600,E=6500,alpha=2.3e-5,L=160,V=25;
const q=0.06246*V*V,d=0.036,ww=q*1.0*d,wr=Math.hypot(w,ww);
for(const eds of [0.15,0.18,0.20,0.22,0.25]){
  const base=eds*UTS/A; const gamma0=w/A; const gamma=wr/A;
  const rhs=base - E*gamma0*gamma0*L*L/(24*base*base) - E*alpha*(15-15);
  function f(s){return s - E*gamma*gamma*L*L/(24*s*s)-rhs;}
  let lo=0.001,hi=100; for(let i=0;i<100;i++){const mid=(lo+hi)/2;if(f(mid)>0)hi=mid;else lo=mid;}
  const ss=(lo+hi)/2; const H=ss*A;
  const sag_v=w*L*L/(8*H); const sag_r=wr*L*L/(8*H);
  console.log('EDS',eds,'H',H.toFixed(2),'sag_v',sag_v.toFixed(3),'sag_r',sag_r.toFixed(3));
}
