const $=s=>document.querySelector(s);
const icons={
home:'M3 10l9-8 9 8v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z',
list:'M9 6h12M9 12h12M9 18h12M2 5l1.5 1.5L6 4M2 11l1.5 1.5L6 10M2 17l1.5 1.5L6 16',
flow:'M3 3h7v6H3zM14 15h7v6h-7zM6 9v5q0 4 4 4h4M14 6h7M17.5 2.5v7',
folder:'M3 6q0-2 2-2h5l2 3h7q2 0 2 2v9q0 2-2 2H5q-2 0-2-2z',
bot:'M12 3v4M10 3h4M5 7h14q2 0 2 2v9q0 2-2 2H5q-2 0-2-2V9q0-2 2-2M8 12v3m8-3v3',
plus:'M12 5v14M5 12h14',chev:'M9 6l6 6-6 6',down:'M6 9l6 6 6-6',back:'M20 12H4m7-7-7 7 7 7',
search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
cal:'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18',
clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',check:'M5 12l4 4L19 6',
x:'M6 6l12 12M6 18L18 6',menu:'M3 6h18M3 12h18M3 18h18',
star:'M12 2l3 6.5 7 1-5 5 1.2 7L12 18l-6.2 3.5 1.2-7-5-5 7-1z',
user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-2a8 5 0 0 1 16 0v2',
edit:'M4 16L16 4q2-2 4 0t0 4L8 20l-5 1zM14 6l4 4',pause:'M8 5v14m8-14v14',
arrow:'M4 12h16m-7-7 7 7-7 7',sort:'M6 4v16m-4-4 4 4 4-4M18 20V4m-4 4 4-4 4 4',
upload:'M4 16v5h16v-5M12 16V3m-5 5 5-5 5 5',download:'M4 16v5h16v-5M12 3v13m-5-5 5 5 5-5',
file:'M6 2h8l5 5v15H5V2zM14 2v6h5M9 12h6m-6 4h4',
board:'M4 4h16v16H4zM9 4v16m6-16v16',
send:'M12 20V4m-7 7 7-7 7 7',circle:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0',
settings:'M4 6h7m4 0h5M4 12h3m4 0h9M4 18h10m4 0h2M11 4v4m-4 2v4m7 2v4'
};
function ic(i,n=18){return `<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[i]}"/></svg>`}
const E=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const find=(rows,id)=>rows.find(r=>r.id===id), colors=['#5082f2','#ef9861','#8d73e1','#38b795','#f0be3b','#e5789f'];
const labels={todo:'할 일',doing:'진행 중',hold:'보류',done:'완료',running:'AI 작업 중',review:'승인 대기',quota:'한도 대기',failed:'오류',unknown:'확인 필요'};
const agents=['Codex','Claude','Gemini'],plan={Codex:'ChatGPT Plus',Claude:'Claude Pro',Gemini:'Google AI Pro'};
const views={home:'홈',all:'전체 업무',flows:'워크플로',team:'AI 팀',backup:'데이터 관리',due:'오늘까지',review:'승인 대기',doing:'진행 중',done:'완료',todo:'할 일'};
const today=()=>{let d=new Date();return [d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,'0')).join('-')};
const dt=d=>new Date(d).toLocaleDateString('ko-KR',{month:'long',day:'numeric',weekday:'long'});
const time=d=>new Date(d).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});
const btn=(a,label,cls='',id='',title='')=>`<button type="button" class="${cls}" data-a="${a}" data-id="${E(id)}" ${title?`title="${E(title)}" aria-label="${E(title)}"`:''}>${label}</button>`;
const bot=a=>agents.includes(a)?`<canvas class="bot ${a}" data-bot="${a}" aria-label="${a}"></canvas>`:`<span class="person">${ic('user',15)}</span>`;
const dot=i=>`<i class="dot" style="background:${colors[i]}"></i>`;
const opts=(values,selected)=>values.map(([v,n])=>`<option value="${E(v)}" ${selected===v?'selected':''}>${E(n)}</option>`).join('');
const field=(name,c)=>`<label>${name}${c}</label>`;
const empty=text=>`<div class="empty">${ic('archive',26)}${text}</div>`;
const M=$('#modal'), main=$('#main');
let db,available,stamp,page='home',current='',filter='any',sort='default',toastTimer,search='',busy=false;
const project=id=>find(db.projects,id),task=()=>find(db.tasks,current);
const msg=t=>{clearTimeout(toastTimer);$('#toast').textContent=t;$('#toast').className='visible';toastTimer=setTimeout(()=>$('#toast').className='',3800)};
async function api(p){
 const r=await fetch('/action',{method:'POST',body:JSON.stringify(p),headers:{'Content-Type':'application/json','X-Office':$('meta[name=session]').content}});
 const out=await r.json();if(out.error)throw Error(out.error);return out.value
}
async function load(){
 let r=await api({op:'state'});db=r.data;available=r.available;stamp=r.stamp;
 if(!task())current='';
 if(!views[page]&&!project(page))page='home';
 render()
}
async function save(p,after){
 if(busy)return;busy=true;document.body.classList.add('saving');
 try{
  const key=await api(p);if(after)after(key);await load();M.close()
 }finally{busy=false;document.body.classList.remove('saving')}
}
function open(title,inner,submit,button='저장',style=''){
 M.className=style;
 M.innerHTML=`<form id="dialogForm"><div class="modalhead"><h2>${E(title)}</h2>${btn('close',ic('x'),'icon','','닫기')}</div><div class="modalbody">${inner}</div>${submit?`<footer>${btn('close','취소','outline')}<button class="primary">${button}</button></footer>`:''}</form>`;
 $('#dialogForm').onsubmit=ev=>{ev.preventDefault();if(submit)submit(Object.fromEntries(new FormData(ev.target)))};
 if(!M.open)M.showModal();M.scrollTop=0;M.querySelector('input:not([type=file]),textarea')?.focus()
}
function go(to,id=''){
 page=to;current=id;filter='any';search='';M.close();document.body.classList.remove('navOpen');
 history.pushState(null,'', '#'+page+(current?'/'+current:''));render();window.scrollTo(0,0)
}
function route(){
 [page,current]=location.hash.slice(1).split('/');page=page||'home';current=current||'';filter='any';search='';
 if(db){M.close();render()}
}
function render(){
 if(!views[page]&&!project(page))page='home';
 const nav=(i,p,count='')=>btn('go',ic(i)+views[p]+`<small>${count}</small>`,'nav '+(page===p?'active':''),p);
 $('#side').innerHTML=`<div class="brand"><img width="32" src="/mark.svg" alt="">Agent Office</div>
 <nav>${nav('home','home')}${nav('list','all',db.tasks.filter(t=>t.status!=='done').length)}${nav('flow','flows')}${nav('bot','team')}</nav>
 <div class="smalltitle">프로젝트 ${btn('project',ic('plus',17),'icon','','새 프로젝트')}</div>
 <nav class="projects">${db.projects.map(r=>btn('go',dot(r.color)+`<span>${E(r.name)}</span><small>${db.tasks.filter(t=>t.pid===r.id&&t.status!=='done').length||''}</small>`,'nav '+(page===r.id?'active':''),r.id)).join('')}</nav>
 <div class="spacer"></div>${nav('archive','backup')}<div class="profile"><span class="me">${ic('user')}</span><div>내 워크스페이스<small><i></i> 로컬 저장</small></div></div>`;
 const title=views[page]||project(page).name;
 $('#bar').innerHTML=`${btn('menu',ic('menu'),'icon mobile','','메뉴')}<div class="crumb">${btn('go','워크스페이스','','home')}${ic('chev',14)}<strong>${E(title)}</strong>${task()?ic('chev',14)+'업무 상세':''}</div>
 <div class="spacer"></div>${btn('search',ic('search',16)+'<span>업무 검색</span><kbd>Ctrl K</kbd>','quick','','업무 검색')}
 ${btn('new',ic('plus',17)+'새 업무','primary')}`;
 main.innerHTML=task()?detail(task()):page==='home'?home():page==='flows'?flows():page==='team'?team():page==='backup'?backup():list(title);
 artwork()
}
function home(){
 const counts=[['doing','진행 중'],['review','승인 대기'],['done','완료']];
 return `<section class="hero"><canvas id="scene" aria-hidden="true"></canvas><div class="heroText"><div>${new Date().getFullYear()}년 ${dt(new Date())}</div><h1>오늘의 업무</h1>
 <div class="stats">${counts.map(([v,k])=>btn('go',`<i></i>${k}<b>${db.tasks.filter(t=>match(t,v)).length}</b>`,v,v)).join('')}</div></div></section>
 <div class="split"><div>${taskBox(true)}${db.tasks.some(t=>t.sample)?`<div class="tips">${ic('circle',13)} 예시 업무가 포함되어 있어요. ${btn('clear','예시 정리')}</div>`:''}</div>
 <div class="rail"><section class="card"><div class="hrow"><h2>AI 팀</h2>${btn('go','관리 '+ic('chev',13),'link','team')}</div>${agents.map(a=>btn('go',bot(a)+`<div><b>${a}</b><small>${plan[a]}</small></div>${connect(a)}`,'agent','team')).join('')}</section>
 <section class="card"><div class="hrow"><h2>프로젝트 현황</h2>${btn('project',ic('plus',17),'icon','','새 프로젝트')}</div>
 ${db.projects.filter(p=>db.tasks.some(t=>t.pid===p.id)).slice(0,5).map(p=>{
 let ts=db.tasks.filter(t=>t.pid===p.id),done=ts.filter(t=>t.status==='done').length;
 return btn('go',`<span>${E(p.name)}<small>${done} / ${ts.length}</small></span><div class="track"><i style="width:${done/ts.length*100}%;background:${colors[p.color]}"></i></div>`,'progress',p.id)
 }).join('')||empty('등록된 업무가 없습니다.')}</section></div></div>`
}
function connect(a){return `<small class="online ${available[a]?'yes':''}">${available[a]?'CLI 감지':'미연결'}</small>`}
function match(t,v){
 if(v==='any'||v==='all')return true;
 if(v==='doing')return ['doing','running'].includes(t.status);
 if(v==='due')return t.due&&t.due<=today()&&t.status!=='done';
 if(v==='hold')return ['hold','quota','failed','unknown'].includes(t.status);
 if(v==='open')return t.status!=='done';
 if(v==='star')return t.star;
 return t.status===v
}
function rows(){
 let arr=db.tasks.filter(t=>project(page)?page===t.pid:page==='home'||match(t,page))
 .filter(t=>match(t,filter)&&[t.title,t.desc,t.next,project(t.pid).name].join(' ').toLowerCase().includes(search.toLowerCase()));
 if(sort==='due')arr.sort((a,b)=>(a.due||'z').localeCompare(b.due||'z'));
 else if(sort==='recent')arr.sort((a,b)=>b.updated.localeCompare(a.updated));
 else arr.sort((a,b)=>(a.status==='done')-(b.status==='done')||Number(b.star)-Number(a.star));
 return arr
}
function due(t){
 let d=t.due;if(!d)return '';
 let txt=d===today()?'오늘':d===new Date(Date.now()+86400000).toLocaleDateString('sv-SE')?'내일':d.slice(5).replace('-','.');
 return `<small class="date ${d<=today()&&t.status!=='done'?'urgent':''}">${ic('cal',13)}${txt}</small>`
}
function row(t){
 let p=project(t.pid),who=t.steps[t.pos]?.[1]||'직접';
 return `<div class="task ${t.status==='done'?'completed':''}">${btn('toggle',t.status==='done'?ic('check',14):'','tick',t.id,'완료 전환')}
 ${btn('task',`<div class="tinfo"><b>${E(t.title)} ${t.star?ic('star',14):''}</b><div>${dot(p.color)}${E(p.name)}${t.next?`<span class="next">· ${E(t.next)}</span>`:''}${due(t)}</div></div>
 <span class="badge ${t.status}">${labels[t.status]}</span><span class="avatar" title="${who}">${bot(who)}</span>`,'rowbtn',t.id)}
 </div>`
}
function taskBox(home=false){
 return `<section class="card tasks"><div class="hrow"><h2>${home?'내 업무':'업무 목록'} <small>${rows().length}</small></h2>
 <label class="sort">${ic('sort',14)}<select id="sort" aria-label="정렬">${opts([['default','기본순'],['due','마감순'],['recent','최근순']],sort)}</select></label></div>
 <div class="tabs">${[['any','전체'],['open','미완료'],['due','오늘까지'],['star','중요'],['hold','보류']].map(([v,n])=>btn('filter',n,v===filter?'selected':'',v)).join('')}</div>
 <div id="rows">${rows().map(row).join('')||empty('조건에 맞는 업무가 없어요.')}</div>
 ${btn('new',ic('plus',16)+'업무 추가','addline')}</section>`
}
const heading=(title,extra='')=>`<div class="head"><h1>${E(title)}</h1>${extra}</div>`;
function list(title){
 return heading(title,project(page)?btn('project',ic('edit',15)+'프로젝트 수정','outline',page):'')+
 `<div class="searchline">${ic('search')}<input placeholder="업무와 자료 검색" value="${E(search)}" id="search"></div>`+taskBox()
}
function flows(){
 return heading('워크플로',btn('flow',ic('plus',16)+'새 워크플로','outline'))+`<div class="cards">${db.flows.map(f=>`<section class="card panel"><h2>${ic('flow')}${E(f.name)}</h2><div class="chain">${f.steps.map(([n,a])=>`<div>${bot(a)} ${E(n)} <small>${a}</small></div>`).join('')}<div>${ic('check')} 직접 확인 및 완료</div></div><div class="actions">${btn('flow','복제·편집','link',f.id)}${btn('new','이 절차로 시작 '+ic('arrow',15),'outline',f.id)}</div></section>`).join('')}</div>`
}
function team(){
 return heading('AI 팀',btn('refresh',ic('settings',16)+'다시 확인','outline'))+
 `<div class="cards">${agents.map((a,i)=>`<section class="card panel"><h2>${bot(a)}${a} ${connect(a)}</h2><p>${plan[a]} · ${['codex exec','claude -p','agy -p'][i]}</p><b>이 앱의 실행 요청 ${db.tasks.flatMap(t=>t.history).filter(h=>h.who===a&&h.kind==='attempt').length}회</b><p>구독 잔여량 조회 불가</p>${btn('guide','연결 방법','outline',a)}</section>`).join('')}</div>
 <section class="panel card info"><h2>실행 전 확인</h2><p>CLI 감지는 실행 파일이 있다는 뜻입니다. 구독 로그인과 한도는 각 서비스에서 확인하세요. 이 앱은 API 키를 저장하지 않습니다. 남은 크레딧이 자동 사용될 수 있습니다.</p><p>현재 단계에 필요한 텍스트를 미리 보고 직접 실행합니다. 연결 없이도 직접 작성하고 검토할 수 있습니다.</p></section>`
}
function backup(){
 return heading('데이터 관리')+`<section class="card panel"><h2>${ic('archive')}내 워크스페이스</h2>
 <p>프로젝트 ${db.projects.length}개 · 업무 ${db.tasks.length}개 · 워크플로 ${db.flows.length}개</p>
 <p>프로젝트, 업무, 결과물, 기록, 워크플로를 JSON 파일 하나에 담습니다. AI 로그인은 포함하지 않습니다. 백업에는 개인 문서가 포함될 수 있으니 안전한 곳에 보관하세요.</p>
 <div class="actions">${btn('export',ic('download',16)+'백업 저장','primary')}${btn('import',ic('upload',16)+'백업 복원','outline')}${btn('undo','복원 되돌리기','link')}</div>
 <input id="importfile" type="file" accept=".json" hidden></section>
 <section class="card panel info"><h2>다른 PC에서 이어서 작업하기</h2><p>앱 코드는 Git으로 관리하고 업무는 이 PC에 저장합니다. 다른 PC에서 앱을 실행한 뒤 최신 백업을 복원하세요. 두 PC에서 동시에 편집한 변경 사항은 자동으로 합쳐지지 않습니다.</p>
 ${db.tasks.some(t=>t.sample)?btn('clear','예시 데이터 정리','outline'):''}</section>`
}

const active=t=>t.history.filter(r=>r.kind==='output'&&r.current);
const hasRun=t=>t.history.some(r=>r.state==='running');
const data=t=>({id:t.id,token:t.token});
function detail(t){
 const p=project(t.pid),stage=t.steps[t.pos],run=hasRun(t),approved=t.status==='done';
 const lead=stage?stage[1]:'직접';
 const status=(st,txt,cls='outline')=>btn('status',txt,cls,st);
 return `<div class="head">${btn('back',ic('back')+'목록','link')}<div class="actions">${btn('edit',ic('edit',15)+'수정','outline')}${btn('delete','삭제','link danger')}</div></div>
 <div class="split detail"><div><section class="card panel"><div class="meta">${dot(p.color)}${E(p.name)} ${due(t)} <span class="badge ${t.status}">${labels[t.status]}</span></div>
 <h1>${E(t.title)}</h1>${t.next?`<p class="callout">다음 행동 · ${E(t.next)}</p>`:''}
 ${t.desc?`<details ${t.desc.length<600?'open':''}><summary>업무 설명 및 자료 ${E(t.filename)}</summary><pre>${E(t.desc)}</pre></details>`:''}
 ${t.source?`<details><summary>원본 사본 · ${E(t.filename)}</summary><pre>${E(t.source)}</pre></details>`:''}
 ${t.limit||t.banned?`<p>최대 ${t.limit||'제한 없음'}자 · 금지 표현 ${E(t.banned||'없음')}</p>`:''}
 </section><section class="card panel info"><h2>업무 기록</h2>
 <form id="note"><input aria-label="메모" name="text" placeholder="메모나 진행 상황을 남겨 보세요" required><button class="primary" aria-label="기록 추가">${ic('send')}</button></form>
 ${[...t.history].reverse().map(h=>{
 let output=h.kind==='output',show=output&&h.current;
 return `<article>${bot(h.who)}<div><div class="line"><b>${E(h.who)} ${E(h.label)}</b>${output?`<small>v${E(h.version)} · ${h.current?h.passed?'현재 결과':'수정 필요':'이전 결과'}</small>`:''}<small>${time(h.at)}</small></div>
 ${h.kind==='stale'?'<strong>이전 버전에 대한 응답 · 미적용</strong>':''}
 ${h.kind==='attempt'?`<p>${E(h.text)} · ${E(({running:'실행 중',ok:'응답 도착',failed:'실패',unknown:'확인 필요',quota:'한도 대기'})[h.state])}</p>`:
 (show||h.text.length<350?`<pre>${E(h.text)}</pre>`:`<details><summary>본문 보기</summary><pre>${E(h.text)}</pre></details>`)}
 ${h.errors?.length?`<p class="danger">${E(h.errors.join(' · '))}</p>`:''}
 ${output?`<div class="actions">${show?btn('revise','수정','link',h.id):''}${show&&t.source&&t.steps[h.step][2]==='write'?btn('diff','원본 비교','link',h.id):''}${btn('download','내려받기','link',h.id)}${btn('copy','복사','link',h.id)}<small>${[...h.text].length}자</small></div>`:''}</div></article>`
 }).join('')}</section></div>
 <div class="rail"><section class="card panel"><h2>${ic('flow')} ${E(find(db.flows,t.flow).name)}</h2>
 <div class="chain path">${[...t.steps,['최종 확인','직접']].map(([label,a],i)=>`<div class="${i===t.pos&&!approved?'focus':''}">${i<t.pos||approved?ic('check'):bot(a)}<b>${E(label)}</b><small>${E(active(t).find(o=>o.step===i)?.who||a)}</small></div>`).join('')}</div>
 ${run?'<p>요청 처리 중입니다. 창을 닫아도 서버가 켜져 있으면 결과가 저장됩니다.</p>':''}
 <div class="stack">
 ${approved?status('doing','다시 열기'):t.status==='hold'?status('doing','이어서 진행','primary'):
 (stage?`${lead!=='직접'&&!run?btn('delegate',ic('bot')+(['failed','quota','unknown'].includes(t.status)?'다시 요청':'AI에 맡기기'),'primary'):''}${btn('manual',stage[2]==='review'?'직접 검수하기':'직접 결과 입력','outline')}`:
 `${!t.steps.length&&t.status==='todo'?status('doing','시작하기','primary'):''}${status('done',t.steps.length?'승인하고 완료':'완료하기',t.status==='todo'?'outline':'primary')}`)
 +(run?'':status('hold','보류'))}
 </div></section>
 ${t.sample?'<p class="tips">예시 업무입니다. 편집하면 내 업무로 저장됩니다.</p>':''}
 <section class="card panel"><h2>결과물</h2>${active(t).map(h=>btn('download',ic('file')+E(h.label)+' v'+E(h.version)+ic('download',15),'asset',h.id)).join('')||'<p>결과를 입력하면 버전별로 여기에 표시됩니다.</p>'}
 ${approved&&t.source?btn('verify','원본 확인 후 수정본 받기','outline')+'<input type="file" id="verify" hidden>':''}</section></div></div>`
}
function taskForm(t,flow){
 let editing=!!t;t=t||{};
 open(editing?'업무 수정':'새 업무',
 field('업무명',`<input name="title" required maxlength="100" placeholder="어떤 일을 할까요?" value="${E(t.title)}">`)+
 `<div class="pair">${field('프로젝트',`<select name="pid">${opts(db.projects.map(p=>[p.id,p.name]),t.pid||project(page)?.id||'inbox')}</select>`)}
 ${field('마감일',`<input type="date" name="due" value="${E(t.due)}">`)}</div>`+
 field('워크플로',`<select name="flow" id="flowSel">${opts(db.flows.map(f=>[f.id,f.name]),t.flow||flow||'manual')}</select><small id="hint"></small>`)+
 field('업무 설명 및 자료',`<textarea name="desc" id="desc" rows="5" maxlength="50000" placeholder="목표와 필요한 자료를 입력하세요. AI 실행 전 전송 내용을 확인할 수 있어요.">${E(t.desc)}</textarea>`)+
 `<div class="actions">${btn('source',ic('file',15)+'텍스트 불러오기','link')}<small id="filename">${E(t.filename)}</small></div><input type="file" id="sourcefile" hidden><input type="hidden" name="filename" value="${E(t.filename)}">
 ${field('다음 행동',`<input name="next" maxlength="250" value="${E(t.next)}" placeholder="직접 확인할 일이나 다음 작업">`)}
 <label class="inline"><input type="checkbox" name="star" ${t.star?'checked':''}>중요 업무</label>
 <details><summary>작성 규칙</summary><div class="pair">${field('최대 글자 수',`<input type="number" name="limit" min="0" max="100000" value="${t.limit||''}" placeholder="제한 없음">`)}
 ${field('금지 표현',`<input name="banned" maxlength="300" value="${E(t.banned)}" placeholder="쉼표로 구분">`)}</div></details>
 ${editing?'<small>업무명·자료·규칙·절차 변경 시 이전 결과는 보관되고 첫 단계부터 다시 시작합니다.</small>':''}`,
 v=>save({...v,source:v.flow==='code'?($('#sourcefile').snapshot||''):'',op:editing?'edit':'create',...(editing?data(t):{})},id=>{current=id;history.pushState(null,'','#'+page+'/'+id)}),editing?'저장':'업무 만들기');
 $('#sourcefile').snapshot=t.source||'';
 $('#flowSel').onchange=()=>$('#hint').textContent=[...find(db.flows,$('#flowSel').value).steps.map(x=>x[0]),'직접 완료'].join(' → ');
 const updateHint=$('#flowSel').onchange;
 $('#flowSel').onchange=()=>{updateHint();if($('#flowSel').value==='code')$('#hint').textContent+=' · 텍스트 불러오기로 원본 파일 사본을 추가하세요. 원본은 덮어쓰지 않습니다.'};
 $('#flowSel').onchange()
}
function projectForm(id){
 let p=project(id);
 open(p?'프로젝트 수정':'새 프로젝트',field('프로젝트 이름',`<input name="name" required maxlength="40" value="${E(p?.name)}" placeholder="프로젝트 이름 입력">`)+
 field('표시 색상',`<div class="colors">${colors.map((c,i)=>`<label><input type="radio" name="color" value="${i}" ${(p?.color??db.projects.length%6)===i?'checked':''}><i style="background:${c}"></i></label>`).join('')}</div>`),
 v=>save({...v,op:'project',id},key=>{page=key;current='';filter='any';history.pushState(null,'','#'+key)}))
}
function stepUI([n,a,k]){
 return `<div class="flowstep"><input maxlength="36" aria-label="단계 이름" required value="${E(n)}" placeholder="단계 이름"><select aria-label="작업 종류">${opts([['plan','분석'],['write','작성'],['review','검수']],k)}</select><select aria-label="담당자">${opts(['직접',...agents].map(x=>[x,x]),a)}</select>${btn('remove',ic('x',15),'icon','','단계 삭제')}</div>`
}
function flowForm(id){
 let f=find(db.flows,id);
 open('워크플로 만들기',field('이름',`<input name="name" maxlength="40" required value="${E(f?f.name+' 복사본':'')}">`)+
 `<p>위에서부터 한 단계씩 실행하고 마지막에 직접 승인합니다. 검수는 작성 후 진행합니다.</p><div id="steps">${(f?.steps||[['','직접','write']]).map(stepUI).join('')}</div>${btn('step',ic('plus',15)+'단계 추가','link')}`,
 v=>save({op:'flow',name:v.name,steps:[...M.querySelectorAll('.flowstep')].map(row=>[row.children[0].value,row.children[2].value,row.children[1].value])}))
}
function manual(t,h){
 const pos=h?h.step:t.pos,stage=t.steps[pos],review=stage[2]==='review';
 open(stage[0],field(review?'검수 의견':'결과물 본문',`<textarea rows="12" maxlength="100000" name="text" required>${E(h?.text)}</textarea>`)+
 (review?field('검수 결과','<select name="passed"><option value="">수정 필요</option><option value="yes">통과</option></select>'):'')+
 (h?'<small>이후 단계는 다시 확인해야 합니다. 이전 버전은 기록에 남습니다.</small>':''),
 v=>save({op:'save',...data(t),step:pos,text:v.text,passed:!!v.passed}))
}
function delegate(t){
 let [name,defaultAgent]=t.steps[t.pos];
 open('AI에 맡기기',field('담당 AI',`<select name="agent">${opts(agents.map(a=>[a,a+(available[a]?' · CLI 감지':' · 미연결')]),defaultAgent)}</select>`)+
 field('추가 요청',`<textarea name="instruction" rows="4" maxlength="4000" placeholder="이번 단계에서 신경 쓸 부분을 적어 주세요."></textarea>`)+
 '<small>전송 전 자료를 확인할 수 있습니다. 연결하지 않은 서비스는 요청 내용을 복사해 직접 사용할 수 있습니다.</small>',async v=>{
  let p={...v,...data(t)}, preview=await api({...p,op:'preview'});
  open(v.agent+' · 전송 내용 확인',`<pre class="preview">${E(preview.text)}</pre>${btn('copyprompt','요청 복사','link')}
  <p>${available[v.agent]?'이 내용을 선택한 공식 CLI로 전달합니다. CLI 기존 로그인과 모델 설정이 사용되며 구독 한도나 보유 크레딧이 소모될 수 있습니다.':'실행 파일을 찾을 수 없습니다. 요청을 복사해 직접 사용하고 결과를 입력할 수 있습니다.'}</p>`,
  available[v.agent]?()=>save({...p,op:'run',confirm:preview.confirm}):null,'한 번 실행');
 },'전송 내용 확인')
}
function download(text,name){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.download=name.replace(/[\\/:*?"<>|]/g,'_');a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function confirmAction(title,txt,button,action){
 open(title,`<p>${E(txt)}</p>`,action,button)
}
const guide={
 Codex:['codex','https://developers.openai.com/codex/cli/'],
 Claude:['claude','https://code.claude.com/docs/en/quickstart'],
 Gemini:['agy','https://antigravity.google/docs/cli/']
};
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-a]');if(!b)return;
 let {a,id}=b.dataset,t=task(),h=t&&find(t.history,id);
 switch(a){
 case 'close':M.close();break;
 case 'go':go(id);break;
 case 'menu':document.body.classList.toggle('navOpen');break;
 case 'filter':filter=id;render();break;
 case 'new':taskForm(null,id);break;
 case 'edit':taskForm(t);break;
 case 'project':projectForm(id);break;
 case 'task':go(page,id);break;
 case 'back':go(page);break;
 case 'refresh':await load();msg('연결 상태를 확인했습니다.');break;
 case 'toggle':{
   let row=find(db.tasks,id);
   if(row.steps.length&&row.status!=='done'){go(page,id);break}
   await save({op:'status',...data(row),status:row.status==='done'?'doing':'done'});break}
 case 'status':await save({op:'status',...data(t),status:id});break;
 case 'delete':confirmAction('업무 삭제','업무와 모든 버전 기록을 삭제합니다.','삭제',()=>save({op:'delete',...data(t)},()=>{current='';history.replaceState(null,'','#'+page)}));break;
 case 'clear':confirmAction('예시 정리','편집하지 않은 예시 업무와 빈 예시 프로젝트를 삭제합니다.','정리',()=>save({op:'clear'}));break;
 case 'guide':open(id+' 연결',`<p>공식 CLI를 설치한 후 터미널에서 <b>${guide[id][0]}</b>를 실행해 본인 계정으로 로그인하세요. 앱을 다시 시작하면 실행 파일을 감지합니다. Windows에서는 .exe를 지원합니다.</p><a class="link" href="${guide[id][1]}" target="_blank" rel="noreferrer">공식 설치 안내 ↗</a>`);break;
 case 'flow':flowForm(id);break;
 case 'remove':b.closest('.flowstep').remove();break;
 case 'step':if($('#steps').children.length<8)$('#steps').insertAdjacentHTML('beforeend',stepUI(['','직접','write']));else msg('최대 8단계까지 가능합니다.');break;
 case 'manual':manual(t);break;
 case 'revise':manual(t,h);break;
 case 'delegate':delegate(t);break;
 case 'download':download(h.text,t.title+'-'+h.label+'-v'+h.version+'.txt');break;
 case 'copyprompt':case 'copy':await navigator.clipboard.writeText(h?h.text:$('.preview').textContent);msg('복사했습니다.');break;
 case 'export':download(JSON.stringify(db,null,2),'Agent-Office-'+today()+'.json');break;
 case 'import':$('#importfile').click();break;
 case 'source':$('#sourcefile').click();break;
 case 'verify':$('#verify').click();break;
 case 'diff':{
  const diff=await api({op:'diff',...data(t),output:id});
  open('원본과 수정안 비교',`<pre class="preview">${E(diff||'줄 단위 변경점이 없습니다.')}</pre>`);break}
 case 'undo':confirmAction('복원 되돌리기','마지막 복원 전 상태와 현재 상태를 교체합니다.','되돌리기',()=>save({op:'restore',stamp,undo:true}));break;
 case 'search':go('all');$('#search').focus();break;
 }
});
document.addEventListener('submit',ev=>{
 if(ev.target.id==='note'){ev.preventDefault();save({...data(task()),op:'note',text:new FormData(ev.target).get('text')})}
});
document.addEventListener('change',async ev=>{
 const el=ev.target;
 if(el.id==='sort'){sort=el.value;render()}
 if(el.id==='verify'&&el.files[0]){
  const t=task(),f=el.files[0];el.value='';
  if(f.name!==t.filename||f.size>400000||await f.text()!==t.source)return msg('원본이 달라졌습니다. 최신 파일을 다시 불러와 검토하세요.');
  const out=active(t).find(h=>t.steps[h.step][2]==='write');
  if(out)download(out.text,'reviewed-'+t.filename);return
 }
 if(el.id==='sourcefile'&&el.files[0]){
  let f=el.files[0];if(f.size>200000)return msg('UTF-8 텍스트 파일 5만 자 이하만 가능합니다.');
  let text=await f.text();
  if($('#flowSel').value==='code'){
   if(!text||text.includes('\0')||text.includes('\uFFFD')||text.length>100000)return msg('UTF-8 텍스트 파일을 선택하세요.');
   el.snapshot=text;$('#filename').textContent=f.name;$('[name=filename]').value=f.name;return
  }
  if(text.includes('\0')||text.includes('\uFFFD')||text.length+$('#desc').value.length+2>50000)return msg('UTF-8 텍스트 파일 5만 자 이하만 가능합니다.');
  $('#desc').value+=($('#desc').value?'\n\n':'')+text;$('#filename').textContent=f.name;$('[name=filename]').value=f.name
 }
 if(el.id==='importfile'&&el.files[0]){
  const file=el.files[0];el.value='';
  if(file.size>64*1024*1024)return msg('64MB 이하만 복원할 수 있습니다.');
  let d;try{d=JSON.parse(await file.text());if(d.format!==1||!Array.isArray(d.tasks))throw Error()}catch{return msg('백업 파일을 확인하세요.')}
  const savedStamp=stamp;
  confirmAction('백업 복원',file.name+'의 업무 '+d.tasks.length+'개로 현재 데이터를 교체합니다. 직전 상태는 한 번 되돌릴 수 있습니다.','복원',()=>save({op:'restore',data:d,stamp:savedStamp}))
 }
});
document.addEventListener('input',ev=>{
 if(ev.target.id==='search'){
  search=ev.target.value;$('#rows').innerHTML=rows().map(row).join('')||empty('검색 결과가 없어요.');$('.tasks h2 small').textContent=rows().length;artwork()
 }
});
window.addEventListener('keydown',e=>{if(e.ctrlKey&&e.key==='k'&&!M.open){e.preventDefault();go('all');$('#search').focus()}});
window.addEventListener('unhandledrejection',e=>{msg(e.reason.message||'오류가 발생했습니다.');if(M.open){M.querySelector('.warning')?.remove();M.querySelector('.modalbody').insertAdjacentHTML('beforeend',`<p class="warning danger">${E(e.reason.message)}</p>`)}});
window.addEventListener('hashchange',route);
route();load();
setInterval(async()=>{
 if(!db||busy||M.open||document.hidden||document.activeElement.matches('input,textarea,select'))return;
 try{if(await api({op:'stamp'})!==stamp&&!M.open)await load()}catch{}
},3000)
