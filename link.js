document.getElementById('todayDate').textContent=new Date().toLocaleDateString('zh-CN',{year:'numeric',month:'long',day:'numeric',weekday:'long'});
let linked=null;try{linked=JSON.parse(localStorage.getItem('focusLinked')||'null')}catch{};
function showLinked(){document.getElementById('linkedTask').textContent=linked?linked.title:'自由专注';document.getElementById('finishLinked').disabled=!linked?.packageId;}
function setLinked(v){linked=v;localStorage.setItem('focusLinked',JSON.stringify(v));showLinked();}
window.launchSlot=async item=>{setLinked(item);await focusSend({type:'slot',seconds:(item.end-item.start)*60,phase:item.packageId?'work':'break',title:item.title});};
document.getElementById('nextSlot').onclick=()=>{const n=new Date(),m=n.getHours()*60+n.getMinutes();const item=(window.focusPlan||[]).find(x=>x.end>m&&x.type!=='night');if(item)launchSlot(item);else{const el=document.getElementById('notice');el.textContent='请先生成日程，或手动开始自由专注。';el.hidden=false;setTimeout(()=>el.hidden=true,4000);}};
document.getElementById('finishLinked').onclick=()=>{if(linked?.packageId){const id=linked.packageId;focusSend({type:'pause'});setLinked(null);completePackage(id);}};
document.getElementById('clearLinked').onclick=()=>{focusSend({type:'reset'});setLinked(null)};showLinked();
