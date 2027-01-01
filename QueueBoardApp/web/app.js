import {renderDesk,turnBook,resetBook,focusBookEntry,managerPlan,buildDotHandoff,bookTurnDirection,paperCurlGeometry} from './desk.js'
const $ = id => document.getElementById(id)
const esc = v => String(v??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
const paths = {
  chat:'M20 11a8 8 0 0 1-8 8H9l-5 3 1-6A8.5 8.5 0 0 1 12 3a8 8 0 0 1 8 8ZM8 10h8m-8 4h5',
  memory:'M5 4a2 2 0 0 1 2-2h11a1 1 0 0 1 1 1v18H7a2 2 0 0 1-2-2ZM5 19q0-2 2-2h12M9 7h6M9 11h4',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
  board:'M4 4h16v16H4zM9 4v10M15 4v7',
  roles:'M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M13 7a4 4 0 1 0-8 0 4 4 0 1 0 8 0M17 3.5a4 4 0 0 1 0 7M22 21v-2a5 5 0 0 0-4-4.8',
  archive:'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  settings:'M9.5 3 10 2h4l.6 2.5 2 .9 2.3-1 2.6 3-.9 2.1.8 2.1 1.1.4v2l-2.4 1-.8 1.9.7 2-2.8 2.1-2.4-1-2 .6-.5 1.4H9l-.7-2.2-2.1-1-1.6.5-2.2-3 1.1-2.3-.4-2L1.5 11 2 8l2.6-.6.9-1.6L5 4l3-1.6 1.5.6M15.6 12a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
  spark:'M10 3q1 8 8 9-7 1-8 9-1-8-8-9 7-1 8-9ZM19 2v6m-3-3h6',
  down:'m6 9 6 6 6-6',plus:'M5 12h14M12 5v14',close:'m6 6 12 12M18 6 6 18',
  pause:'M8 5v14m8-14v14',play:'M6 4v16l13-8Z',time:'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  todo:'M12 3a9 9 0 1 1-.01 0',doing:'M12 3a9 9 0 1 0 9 9M12 7v5l4 1M18 4l2 2M21 9v.2',
  done:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0m-13 0 3 3 5-6',
  review:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0m-9-4v5m0 3v.1',
  copy:'M8 8h12v13H8zM4 16H3V3h12v1',
  retry:'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  edit:'m4 16 12-12 4 4L8 20l-5 1zM13 7l4 4',
  codex:'M4 6q-3 4 0 8Q3 21 10 20l6-1q6 0 5-8Q22 5 16 5 10 1 4 6ZM7 10l3 3-3 3m6 0h4',
  local:'M3 4h18v13H3zM8 21h8m-4-4v4',
  gemini:'M12 1Q12 10 23 12 13 13 12 23 11 13 1 12 11 11 12 1Z',
  count:'M3 6h18M3 12h12M3 18h6',check:'M5 12l5 5L20 6'
}
function icon(k,extra=''){
  const style = k==='todo'?'stroke-dasharray="3 3"':k==='gemini'?'fill="#5179f1" stroke="#5179f1"':''
  return `<svg aria-hidden="true" class="icon ${extra}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${k==='pause'?3:1.85}" stroke-linecap="round" stroke-linejoin="round"><path ${style} d="${paths[k]}"/></svg>`
}
document.querySelectorAll('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon))


const columns={
  todo:['대기','대기 중인 작업이 없어요','새 작업을 추가해 시작하세요.'],
  doing:['진행 중','진행 중인 작업이 없어요','AI가 작업을 시작하면 여기에 표시돼요.'],
  done:['내 검토','아직 돌아온 결과가 없어요','결과를 확인하고 다이어리에 넣어 주세요.'],
  review:['확인 필요','확인할 작업이 없어요','오류가 생긴 작업은 여기서 재시도해요.']
}
const names={codex:'Codex',gemini:'Gemini',dot:'Dot',local:'로컬',chat:'Codex 채팅'}
const chatLabel=()=>data?.chat?.provider==='antigravity'?'Antigravity 채팅':'Codex 채팅'
const engines=()=>['codex','gemini',...(data.ready.local?['local']:[])]
const provider=k=>`<span class="provider">${icon(k)}${k==='chat'?chatLabel():names[k]}</span>`
const roleBy=id=>data.roles.find(r=>r.id===id)||data.roles[0]||{id:id||'plan',name:id||'기획',color:0}
const badge=r=>`<span class="badge c${r.color}">${esc(r.name)}</span>`
const stamp=d=>new Date(d).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'})
function elapsed(d){
 const minutes=Math.floor((Date.now()-Date.parse(d))/60000)
 if(minutes<1)return '방금 전'
 if(minutes<60)return minutes+'분 전'
 if(minutes<1440)return Math.floor(minutes/60)+'시간 전'
 return stamp(d).split(' ').slice(0,2).join(' ')
}
let data,page='board',etag='',loading=false,sequence=0,notice,legacyView=false
const dotFocus=()=>true
const dialog=$('dialog'),form=$('form'),diaryPopup=$('diary-popup')
function toast(message){
 clearTimeout(notice)
 ;(dialog.open?dialog:diaryPopup.open?diaryPopup:document.body).append($('toast'))
 $('toast').textContent=message
 $('toast').hidden=false
 notice=setTimeout(()=>$('toast').hidden=true,3300)
}
async function request(url,options={}){
 const r=await fetch(url,options)
 if(!r.ok){
   const body=await r.json().catch(()=>({}))
   throw Error(body.error||'서버와 통신하지 못했어요.')
 }
 return r.json()
}
async function refresh(force=false){
 if(draggedDot||paperTurning||loading&&!force)return
 const id=++sequence
 loading=true
 try{
   const r=await fetch('/api/board',{cache:'no-store',headers:!force&&etag?{'If-None-Match':etag}:{}})
   if(id!==sequence)return
   if(!r.ok&&r.status!==304)throw Error()
   if(r.status!==304){
     const next=await r.json()
     if(id!==sequence||draggedDot||paperTurning)return
     const firstLoad=!data
     data=next
     etag=r.headers.get('ETag')
     render()
     if(firstLoad)openLinkedCard()
     const current=dialog.dataset.live
     const card=current&&data.cards.find(c=>c.id===current)
     if(dialog.open&&card&&dialog.dataset.watch!==watchKey(card))openCard(current,true)
   }
   $('warning').hidden=true
   refreshBoardUsage()
 }catch{
   $('warning').hidden=false
   $('warning').textContent='서버 연결을 확인해 주세요. 자동으로 다시 연결합니다.'
   $('health').textContent='연결 끊김'
   $('worker').classList.remove('live')
   etag=''
 }finally{if(id===sequence)loading=false}
}
function primaryChat(project){
 if(!project||project!==data.project||data.chat?.primaryOnly!==true)return null
 return data.chat
}
function bindPrimaryChat(payload){
 const save=['create','edit','retry'].includes(payload.action)
 const follow=['discuss','continueInChat','approve','withdraw','restore'].includes(payload.action)
 if(!save&&!follow)return
 const project=payload.project??data.cards.find(c=>c.id===payload.id)?.project
 const primary=primaryChat(project)
 if(!primary)return
 payload.binding=primary.binding
 if(save)payload.engine='chat'
 if(payload.action==='discuss')payload.consult=false
}
async function action(payload,message){
 if(form.dataset.saving)return
 if('target_files_text' in payload){payload.target_files=payload.target_files_text.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);delete payload.target_files_text}
 bindPrimaryChat(payload)
 if(['create','edit','retry'].includes(payload.action)){
   payload.autoAssign=true
   if(!payload.binding)delete payload.binding
 }
 form.dataset.saving='1'
 try{
   const saved=await request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},body:JSON.stringify(payload)})
   const follow=payload.startDiscussion||['discuss','withdraw','continueInChat'].includes(payload.action)
   if(!follow)dialog.close()
   else delete dialog.dataset.live
   if(payload.action==='create')resetFilters()
   if(payload.action==='diary'){resetBook();renderCards()}
   await refresh(true)
   if(follow&&dialog.open)await openCard(saved.id||payload.id)
   toast(message)
 }catch(e){
   toast(e.message)
   await refresh(true)
 }finally{delete form.dataset.saving}
}
function options(items,chosen){
 return items.map(([id,text])=>`<option value="${esc(id)}" ${id===chosen?'selected':''}>${esc(text)}</option>`).join('')
}
const roles=()=>data.roles.map(r=>[r.id,r.name])
function render(){
 const focus=dotFocus()
 if(focus&&['roles','archive'].includes(page))page='board'
 document.body.classList.toggle('dot-focus',focus)
 $('dot-mode').hidden=true
 $('dot-mode').textContent=focus?'기존 Codex 보기':'AI 매니저 관제 보기'
 $('dot-mode-note').hidden=!focus
 const live=data.active&&!data.paused
 $('worker').classList.toggle('live',live)
 $('health').textContent=!data.active?'워커 중지':data.paused?'일시정지':'워커 실행 중'
 $('pause').className=data.paused&&data.active?'primary':'secondary'
 $('pause').innerHTML=!data.active?icon('review')+'워커 확인':data.paused?icon('play')+'워커 재개':icon('pause')+'워커 일시정지'
 $('role').innerHTML=options([['','모든 역할'],...roles()],$('role').value)
 const chatFilter=data.chat||data.cards.some(c=>c.engine==='chat'&&c.project===data.project)
 const list=chatFilter?[...engines(),'chat']:engines()
 $('engine').innerHTML=options([['','모든 AI'],...list.map(k=>[k,names[k]])],$('engine').value)
 document.querySelectorAll('[data-page]').forEach(b=>b.classList.toggle('active',b.dataset.page===page))
 const unread=data.cards.filter(c=>c.project===data.project&&c.diaryAt&&!c.diaryTrashedAt&&!c.diaryReadAt).length
 const diaryNav=document.querySelector('[data-page="diary"]')
 diaryNav.classList.toggle('diary-nav-unread',unread>0)
 diaryNav.setAttribute('aria-label',unread?'다이어리 · 미확인 '+unread+'건':'다이어리')
 diaryNav.title=unread?'미확인 완료 기록 '+unread+'건':''
 $('heading').textContent={board:'내 작업',diary:'다이어리',roles:'역할 관리',archive:'보관함'}[page]
 $('new').hidden=['archive','diary'].includes(page)
 $('new-chat').hidden=page!=='board'||!data.chat
 if(data.chat){
   const label=primaryChat(data.project)?data.chat.name+(data.dotManager?.connected?' · '+chatLabel():' · 총괄 채팅'):'총괄 · '+data.chat.name
   $('new-chat').innerHTML=icon('chat')+'<span>'+esc(label)+'</span>'
   $('new-chat').title=`${data.chat.name} · ${data.chat.model} ${data.chat.effort} · 이 채팅에 맡기기`
 }
 $('new').innerHTML=icon('plus')+(page==='roles'?'새 역할':'새 포스트잇')
 $('toolbar').hidden=page==='roles'
 $('project-name').textContent=data.project?folderName(data.project):'프로젝트 폴더 선택'
 $('project').title=data.project||'폴더 없는 작업 · 프로젝트 폴더 선택'
 loadProjectRoomSelector()
 $('memory').hidden=!data.memory
 $('memory-count').textContent='결정 '+decisionCount(data.memory)
 $('memory').title=`프로젝트 메모리 · 최근 작업 ${data.memory?.entries.length||0}건`
 $('usage-summary').hidden=page!=='board'
 $('pause').hidden=page!=='board'
 renderCards()
}
function reviewMessage(c){
 if(c.engine==='gemini'&&c.error?.includes('(429)'))return '이전 실행에서 Gemini 한도를 초과했어요(429). 상단의 현재 계정과 잔여량을 확인한 뒤 다시 시도해 주세요.'
 const legacy=c.engine==='gemini'&&c.error?.startsWith('HTTP 400')&&c.error.includes('API 키')
 if(legacy)return '이전 API 키 방식에서 실패했어요(HTTP 400). Gemini로 다시 시도하면 Google 계정을 사용해요.'
 return c.error
}
function chatStatus(c){
 const states={blocked:'연결 확인 필요',sending:'알림 전송 중',manual:'채팅에서 가져오기',waiting:'채팅 확인 대기',queued:'채팅 접수 대기'}
 return states[c.dispatch]||'채팅 대기열'
}
function queueLabel(c,i){
 if(c.stage==='queued')return c.engine==='chat'?chatStatus(c):`실행 대기 · ${i+1}번째`
 if(c.stage==='discuss'&&c.advisor==='chat')return chatStatus(c)
 return {consult:'AI 의견 대기',consulting:'AI 의견 수집',discuss:'답변 대기',talking:'대화 중',question:'답변 필요',ready:'프롬프트 확인'}[c.stage]||'초안 · 대화 전'
}
function cardHTML(c,i){
 const pending=c.status==='todo'&&c.feedback
 const summary=pending?`수정 요청 · ${c.feedback}`:c.description
 const msg=c.status==='review'?reviewMessage(c):summary
 const note=c.status==='todo'&&!c.archived?queueLabel(c,i):
  c.status==='doing'?`${icon('doing','busy')} 생성 중`:
  c.versions?`결과 ${c.versions}개`:`시도 ${c.count}회`
 return `<article class="card ${c.status}" data-stage="${esc(c.stage)}" tabindex="0" role="button" data-card="${c.id}" aria-label="${esc(c.title)}">
  <div class="card-top">${badge(roleBy(c.role))}${provider(c.engine)}</div>
  <div class="card-title">${esc(c.title)}</div>
  ${msg?`<p class="excerpt">${esc(msg)}</p>`:''}
  <div class="card-bottom"><time class="time" title="${stamp(c.updated)}">${icon('time')}${elapsed(c.updated)}</time><span class="version-tag">${note}</span></div>
 </article>`
}
function matchesSearch(c,query){
 if(!query)return true
 const terms=[c.title,c.description,roleBy(c.role)?.name]
 if(c.origin==='manager'){
   terms.push(c.chatName,c.message,c.followupSource?.title,c.followupSource?.comment)
   for(const t of c.pipeline?.tasks||[])terms.push(t.assignee,t.title)
 }
 return terms.join(' ').toLowerCase().includes(query)
}
function renderCards(){
 if(!data)return
 if(['roles','archive'].includes(page)&&diaryPopup.open)diaryPopup.close()
 hideStickyDescription()
 const stickyTrashOpen=$('sticky-trash-list')?.open,trashOpen=$('diary-trash')?.open
 const grid=$('content'),q=$('search').value.trim().toLowerCase()
 const role=$('role').value,engine=$('engine').value,filtered=q||role||engine
 $('clear').hidden=!filtered
 if(page==='roles'){
   $('total').textContent=data.roles.length
   grid.className='catalog'
   grid.innerHTML=data.roles.map(r=>`<article tabindex="0" role="button" class="role-card" data-role="${r.id}"><div class="card-top">${badge(r)}${icon('edit')}</div><p class="clamp">${esc(r.prompt)}</p></article>`).join('')
   return
 }
 const current=data.project||''
 const matching=c=>(!role||c.role===role)&&(!engine||c.engine===engine)&&matchesSearch(c,q)
 const local=data.cards.filter(c=>(c.project||'')===current)
 const boardCards=local
 const all=(page==='diary'?local:boardCards).filter(c=>page==='diary'?c.diaryAt&&!c.diaryTrashedAt:!c.diaryAt&&!!c.archived===(page==='archive'))
 const cards=all.filter(matching)
 $('total').textContent=filtered?`${cards.length} / ${all.length}`:all.length
 if(page==='archive'){
   grid.className='catalog'
   grid.innerHTML=cards.sort((a,b)=>b.updated.localeCompare(a.updated)).map(cardHTML).join('')||`<div class="full-empty">${filtered?'일치하는 작업이 없어요.':'아직 보관한 작업이 없어요.'}</div>`
   return
 }
 const entries=local.filter(c=>c.diaryAt&&!c.diaryTrashedAt&&matching(c))
 const tools={esc,icon,roleBy,provider,queueLabel,elapsed}
 const project=folderName(current)||'Queueboard'
 const ruler=(count,k)=>`<span class="ruler ${k}" aria-hidden="true">${Array.from({length:count},(_,i)=>`<i>${i+1}</i>`).join('')}</span>`
 grid.className='mat'
 grid.innerHTML=ruler(17,'')+ruler(12,'side')+renderDesk(cards,entries,project,page==='diary',tools,boardCards,data.dotManager,dotFocus(),window._selectedWorkId||'',Boolean(window._stickySortByPriority))
 if($('sticky-trash-list'))$('sticky-trash-list').open=!!stickyTrashOpen
 if($('approve-all'))$('approve-all').onclick=()=>{
   const count=data.cards.filter(c=>(c.project||'')===(data.project||'')&&c.status==='todo'&&c.stage==='draft'&&!c.archived).length
   if(!count)return
   if(!window.confirm(`현재 프로젝트의 포스트잇 ${count}개를 모두 작업 파이프라인으로 넘길까요?\n(P1 → P2 → P3 우선순위 순서로 들어갑니다.)`))return
   action({action:'approveAll',project:data.project||''},`${count}개의 포스트잇을 모두 작업 파이프라인으로 넘겼어요!`)
 }
 if(page==='diary'){grid.insertAdjacentHTML('beforeend',diaryTrashPanel(local));$('diary-trash').open=!!trashOpen}
 updateDiarySelection()
 syncDiaryPopup()
}
function resetFilters(){
 for(const id of ['role','engine','search'])$(id).value=''
 renderCards()
}
const button=(id,label,style='secondary')=>`<button type="button" class="${style}" id="${id}">${label}</button>`
const submit=label=>`<button type="submit" class="primary">${label}</button>`
const cancel=button('cancel','취소','')
function show(title,body,footer,save){
 if(diaryPopup.open)diaryPopup.close()
 delete dialog.dataset.live
 $('dialog-title').textContent=title
 $('fields').innerHTML=body
 $('actions').innerHTML=footer
 $('toast').hidden=true
 form.onsubmit=e=>{
  e.preventDefault()
  if(save)save(Object.fromEntries(new FormData(form)),e.submitter?.id)
 }
 if($('cancel'))$('cancel').onclick=()=>dialog.close()
 if(!dialog.open)dialog.showModal()
 $('fields').scrollTop=0
 form.querySelector('[autofocus]')?.focus()
}
function defaultEngine(){
 const last=localStorage.getItem('defaultEngine')
 if(data.ready[last])return last
 return engines().find(k=>data.ready[k])||'gemini'
}
function folderName(path){
 return path.split(/[\\/]/).pop()
}
function projectDialog(){
 if(!data)return
 const current=data.project||''
 const recent=(data.projects||[]).filter(Boolean)
 const quickBtns=recent.map(p=>{
   const active=p.toLowerCase()===current.toLowerCase()?' active':''
   return `<button type="button" class="recent-proj-btn${active}" data-quick-proj="${esc(p)}" title="${esc(p)}">${icon('folder')}<span>${esc(folderName(p)||p)}</span><small>${esc(p)}</small></button>`
 }).join('')
 const folders=[['','폴더 없는 작업'],...recent.map(path=>[path,path])]
 const body=`${recent.length?`<div class="field">최근 열었던 프로젝트 (클릭 시 바로 전환)<div class="recent-proj-list">${quickBtns}</div></div>`:''}
   <label class="field">저장된 프로젝트<select id="project-list">${options(folders,current)}</select></label>
   <div class="field"><label for="project-path">프로젝트 폴더</label><div class="folder-picker">
   <input id="project-path" name="path" value="${esc(current)}" placeholder="폴더 경로를 직접 입력하거나 찾아보세요">
   <button type="button" id="browse" class="secondary">${icon('folder')}찾아보기</button></div></div>
   <div class="folder-browser" id="folders" hidden></div>
   <p class="note">선택한 폴더의 카드와 보관함을 표시해요. 새 작업은 이 폴더에서 시작하고, 기존 작업은 원래 폴더에서 계속 진행돼요. 워커와 역할은 모든 프로젝트가 공유해요.</p>`
 show('프로젝트 선택',body,cancel+submit('프로젝트 열기'),values=>{
   resetFilters()
   action({action:'project',path:values.path.trim()},'프로젝트를 열었어요.')
 })
 form.querySelectorAll('[data-quick-proj]').forEach(btn=>{
   btn.onclick=()=>{
     resetFilters()
     action({action:'project',path:btn.dataset.quickProj},'프로젝트를 전환했어요.')
   }
 })
 $('project-list').onchange=e=>{
   $('project-path').value=e.target.value
   $('folders').hidden=true
 }
 $('project-path').oninput=e=>{
   $('project-list').value=e.target.value.trim()
   $('folders').hidden=true
 }
 $('browse').onclick=()=>browseProject($('project-path').value.trim())
 $('folders').onclick=e=>{
   const folder=e.target.closest('[data-folder]')
   if(folder)browseProject(folder.dataset.folder)
 }
}
function folderOptions({path,parent,folders}){
 const up=path?`<button type="button" data-folder="${esc(parent)}">↑ 상위 폴더</button>`:''
 const options=folders.map(folder=>{
   const label=folderName(folder)||folder
   return `<button type="button" data-folder="${esc(folder)}">${icon('folder')}${esc(label)}</button>`
 })
 return `<div class="folder-head"><button type="button" data-folder="">내 PC</button>${up}</div>
   <div class="folder-options">${options.join('')||'<small>하위 폴더가 없어요. 현재 폴더를 열 수 있어요.</small>'}</div>`
}
async function browseProject(path){
 const input=$('project-path'),browse=$('browse'),list=$('folders')
 if(!input||!browse||!list||browse.disabled)return
 browse.disabled=true
 try{
   const selection=await request('/api/project/browse',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},
     body:JSON.stringify({action:'browse',path})})
   if(!input.isConnected)return
   input.value=selection.path
   $('project-list').value=selection.path
   list.innerHTML=folderOptions(selection)
   list.hidden=false
 }catch(e){toast(e.message)}
 finally{browse.disabled=false}
}
function memoryRecord(entry){
 const feedback=entry.feedback?`<h4>수정 의견</h4><p>${esc(entry.feedback)}</p>`:''
 return `<details class="memory-record">
   <summary>${provider(entry.engine)} <span>${esc(entry.title)}</span> <time>${stamp(entry.finished)}</time></summary>
   <h4>요청</h4><p>${esc(entry.request||entry.title)}</p>${feedback}
   <h4>결과</h4><p>${esc(entry.result)}</p></details>`
}
function sessionRow(engine,active){
 const status=active?'세션 저장됨':'첫 작업에서 시작'
 const reset=active?`<button type="button" class="secondary" data-reset="${engine}" aria-label="${names[engine]} 새 세션">새 세션</button>`:''
 return `<div class="session-row">${provider(engine)}<small>${status}</small>${reset}</div>`
}
const decisionCount=memory=>Object.keys(memory?.decisions||{}).length
function decisionPanel(records){
 const audience=primaryChat(data.project)?'포스트잇 간에는 이 결정 요약만 공유해요.':'이 프로젝트에서 선택한 AI가 새 포스트잇부터 참고해요.'
 const rows=records.map(([topic,record],index)=>`<details class="memory-record decision">
   <summary><strong>${esc(topic)}</strong><time>${stamp(record.updated)}</time></summary>
   <label class="field">공유할 요약<textarea data-decision="${index}" maxlength="600" rows="3">${esc(record.summary)}</textarea></label>
   <label class="forget"><input type="checkbox" data-forget="${index}">저장할 때 이 결정 삭제</label>
 </details>`).join('')
 return `<section class="memory-history decisions"><h3>결정 사항 <span class="counter">${records.length}</span></h3>
   <small>총괄 매니저가 정리한 최신 결정이에요. ${audience} 주제를 누르면 수정하거나 삭제할 수 있어요.</small>
   ${rows||'<p>아직 공유한 결정이 없어요.</p>'}</section>`
}
function decisionEdits(records){
 const changes=Object.create(null)
 records.forEach(([topic,record],index)=>{
   const remove=form.querySelector(`[data-forget="${index}"]`).checked
   const summary=form.querySelector(`[data-decision="${index}"]`).value.trim()
   if(remove||summary!==record.summary)changes[topic]=remove?null:summary
 })
 return Object.keys(changes).length?changes:undefined
}
function memoryDialog(){
 const memory=data?.memory
 if(!memory)return
 const params={action:'memory',project:data.project,version:memory.version}
 const recent=[...memory.entries].reverse().map(memoryRecord).join('')
 const sessions=['codex','gemini'].map(engine=>sessionRow(engine,memory.sessions[engine])).join('')
 const records=Object.entries(memory.decisions||{}).sort((a,b)=>b[1].updated.localeCompare(a[1].updated))
 const primary=primaryChat(data.project)
 const scope=primary?'모든 포스트잇':'새 포스트잇 기본값'
 const sharing=primary?'포스트잇 대화에는 프로젝트 결정 요약만 공유해요. 공용 메모와 최근 작업은 대화에 포함하지 않아요.':
   '이 프로젝트에서 선택한 AI에 공용 메모와 최근 성공한 작업의 발췌본을 전달해요.'
 const linked=data.chat?`<h3>총괄 매니저 · ${scope}</h3><div class="session-row">${icon('chat')}<strong>${esc(data.chat.name)}</strong>
   <small>${esc(data.chat.model)} · ${esc(data.chat.effort)}</small>${button('unlink-chat','연결 해제')}</div>
   <small>메모리 초기화 후에도 연결된 채팅방과 원래 대화는 유지돼요.</small>`:''
 const body=`<div class="project-path">${icon('folder')}<span>${esc(data.project)}</span></div>
   ${linked?'<div class="memory-sessions">'+linked+'</div>':''}
   ${decisionPanel(records)}
   <label class="field">공용 메모<textarea name="notes" rows="4" maxlength="4000" placeholder="두 AI가 계속 기억할 결정 사항과 작업 규칙을 적어 주세요.">${esc(memory.notes)}</textarea>
   <small>${sharing} 비밀번호나 키는 적지 마세요.</small></label>
   <div class="memory-sessions"><h3>보드의 AI별 대화</h3>${sessions}</div>
   <section class="memory-history"><h3>최근 작업 <span class="counter">${memory.entries.length} / 12</span></h3>
   ${recent||'<small>완료한 프로젝트 작업이 여기에 자동으로 쌓여요.</small>'}</section>`
 const clear=button('clear-memory','메모리 초기화','left')
 show('프로젝트 메모리',body,clear+cancel+submit('메모 저장'),values=>{
   const decisions=decisionEdits(records)
   if(decisions&&Object.values(decisions).includes(null)&&!window.confirm('선택한 결정을 프로젝트 메모리에서 삭제할까요?'))return
   action({...params,operation:'save',notes:values.notes,decisions},'프로젝트 메모리를 저장했어요.')
 })
 function reset(operation){
   if(form.elements.notes.value!==memory.notes||decisionEdits(records))return toast('수정한 메모를 먼저 저장해 주세요.')
   const all=operation==='clear'
   const message=all?'결정 사항과 공용 메모, 최근 작업 기록을 비우고 두 세션 연결을 끊을까요? 카드와 CLI에 남은 대화 기록은 유지돼요.':
     `${names[operation]}의 다음 작업부터 새 대화를 시작할까요? 공용 메모와 최근 작업은 유지돼요.`
   if(window.confirm(message))action({...params,operation},all?'메모리를 초기화했어요.':'다음 카드에서 새 세션을 시작해요.')
 }
 $('clear-memory').onclick=()=>reset('clear')
 if($('unlink-chat'))$('unlink-chat').onclick=()=>{
   if(form.elements.notes.value!==memory.notes||decisionEdits(records))return toast('수정한 메모를 먼저 저장해 주세요.')
   if(window.confirm('이 프로젝트에서 작업 채팅방 연결을 해제할까요? 기존 카드와 대화는 유지돼요.'))
     action({action:'unlinkChat',project:params.project},'작업 채팅방 연결을 해제했어요.')
 }
 form.querySelectorAll('[data-reset]').forEach(item=>item.onclick=()=>reset(item.dataset.reset))
}
function projectFields(path,access='write',card=null){
 if(!path)return ''
 const sharing=primaryChat(path)?'작업을 승인하면 담당 AI에 작업 내용과 필요한 프로젝트 자료를 보내요.':
   '선택한 AI에 프로젝트 공용 메모와 작업 기록, 필요한 파일 내용이 전송될 수 있어요.'
 return `<div class="field">프로젝트<div class="project-path">${icon('folder')}<span>${esc(path)}</span></div>
   <input type="hidden" name="access" value="write">
   <small>${sharing}</small>${data?.safetyVersion===1?'<label class="field">수정 대상 파일 (선택, 상대 경로)<textarea name="target_files_text" rows="2" placeholder="비워두면 AI가 필요한 범위만 확인해요.">'+esc((card?.safety?.target_files||[]).join('\n'))+'</textarea></label>':''}</div>`
}
function primaryFields(chat){
 return `<section class="team-options primary-chat">
   <input type="hidden" name="binding" value="${esc(chat.binding)}">
   <input type="hidden" name="engine" value="chat">
   <strong>${icon('chat')}${esc(chat.name)} · 총괄 채팅</strong>
   <small>모든 포스트잇을 이 채팅방에서 논의해요. 대화 기록은 포스트잇별로 분리하고 프로젝트 결정 요약만 공유해요.</small>
 </section>`
}
function workFields(engine,project,card){
 if(!project){
   const managers=[['codex','Codex · 자동'],['gemini','Gemini · 자동']]
   if(data.ready.local)managers.push(['local','로컬 모델 · 단독'])
   return `<label class="field">매니저 선택<select id="manager" name="engine">${options(managers,engine)}</select>
     <small id="team-note"></small></label>`
 }
 const fixed=primaryChat(project)
 if(fixed)return primaryFields(fixed)
 const primary=data.chat
 const selected=card?.room||primary?.binding||''
 const initial=primary?[[primary.binding,primary.name+' · 총괄']]:[]
 if(card?.room&&selected!==primary?.binding)initial.push([selected,card.chatName])
 return `<section class="team-options">
   <label class="field">매니저 채팅방<select id="manager" name="binding" required>
     ${options(initial.length?initial:[['','채팅방 찾는 중…']],selected)}</select></label>
   <input type="hidden" name="engine" value="chat">
   <small id="room-status" role="status">이 프로젝트의 채팅방을 확인하고 있어요.</small>
   <small id="team-note"></small></section>`
}
let _roomListKey=''
async function loadProjectRoomSelector(){
 const codexSel=$('codex-room'),geminiSel=$('gemini-room')
 const codexWrap=$('codex-room-wrap'),geminiWrap=$('gemini-room-wrap')
 if(!codexSel||!geminiSel||!codexWrap||!geminiWrap)return
 const project=data.project||''
 codexWrap.hidden=!project
 geminiWrap.hidden=!project
 if(!project)return
 const pr=data.projectRooms||{}
 const activeCodex=pr.codex?.binding||''
 const activeGemini=pr.gemini?.binding||(data.chat?.provider==='antigravity'?(data.chat?.binding||data.chat?.id||''):'')
 const key=project+'|'+activeCodex+'|'+activeGemini
 if(_roomListKey===key&&(codexSel.options.length>1||geminiSel.options.length>1))return
 _roomListKey=key
 try{
   const response=await request('/api/rooms',{headers:{'X-Queueboard':'1'}})
   if(response.project!==project)return
   const codexRows=[['','Codex 대표 채팅방 선택']]
   const geminiRows=[['','Gemini 대표 채팅방 선택']]
   for(const r of response.rooms||[]){
     if(r.provider==='codex')codexRows.push([r.binding,r.name])
     else geminiRows.push([r.binding,r.name])
   }
   if(activeCodex&&!codexRows.some(([id])=>id===activeCodex)){
     codexRows.push([activeCodex,pr.codex?.name||'Codex 채팅방'])
   }
   if(activeGemini&&!geminiRows.some(([id])=>id===activeGemini)){
     geminiRows.push([activeGemini,pr.gemini?.name||data.chat?.name||'Gemini 채팅방'])
   }
   codexSel.innerHTML=options(codexRows,activeCodex)
   geminiSel.innerHTML=options(geminiRows,activeGemini)
   codexSel.onchange=()=>{
     const binding=codexSel.value
     const name=codexSel.options[codexSel.selectedIndex]?.textContent||''
     _roomListKey=''
     action({action:'selectAiRoom',project,provider:'codex',binding,name},binding?'Codex 대표 채팅방을 연결했어요.':'Codex 대표 채팅방을 해제했어요.')
   }
   geminiSel.onchange=()=>{
     const binding=geminiSel.value
     const name=geminiSel.options[geminiSel.selectedIndex]?.textContent||''
     _roomListKey=''
     action({action:'selectAiRoom',project,provider:'gemini',binding,name},binding?'Gemini 대표 채팅방을 연결했어요.':'Gemini 대표 채팅방을 해제했어요.')
   }
 }catch{
   codexSel.innerHTML=options([['','채팅방 조회 대기']],'')
   geminiSel.innerHTML=options([['','채팅방 조회 대기']],'')
 }
}
async function loadRooms(){
 const select=$('manager'),status=$('room-status')
 if(!select||!status||primaryChat(data.project))return
 const project=data.project,primary=data.chat?.binding
 try{
   const response=await request('/api/rooms',{headers:{'X-Queueboard':'1'}})
   if(!select.isConnected||response.project!==project||project!==data.project)return
   const rows=response.rooms.map(r=>{
     const tag=r.provider==='antigravity'?'[Antigravity] ':r.provider==='codex'?'[Codex] ':''
     const detail=r.binding===primary?' · 총괄':r.updated?' · '+stamp(r.updated*1000):''
     return [r.binding,tag+r.name+detail]
   })
   const selected=select.value
   if(!rows.some(([id])=>id===selected))rows.unshift(['','매니저 채팅방 선택'])
   select.innerHTML=options(rows,selected)
   status.textContent=response.rooms.length?'Codex 및 Antigravity 채팅방을 표시해요.':'Codex 앱 또는 Antigravity에서 채팅방을 연 뒤 다시 열어 주세요.'
 }catch(e){
   if(!select.isConnected)return
   status.textContent=e.message
   if(!select.value)select.innerHTML=options([['','채팅방 연결 확인 필요']],'')
 }
}
function teamNote(){
 const select=$('manager')
 if(select.value==='local'){
   $('team-note').textContent='로컬 모델이 단독으로 처리해요.'
   return
 }
 const manual=select.name==='binding'
 const room=manual?'초안은 선택한 채팅방에서 다듬어요. ':'프로젝트 폴더를 선택하면 매니저 채팅방을 지정할 수 있어요. '
 const count=decisionCount(data.memory)
 const facts=count?`프로젝트 결정 ${count}건을 참고해요. `:''
 $('team-note').textContent=room+facts+'승인 후 매니저가 Codex와 Gemini 중 필요한 AI에 일을 나눠요. 배정된 서비스에 작업 자료가 전달되고 사용량이 발생해요.'
}
function pipelinePanel(c){
 const plan=c.pipeline
 if(!plan)return ''
 const phases={queued:'승인 완료',planning:'매니저가 분배 중',delegated:'분배 완료',running:'작업 중',reviewing:'매니저 검수 중',finished:'검수 완료',failed:'확인 필요'}
 const states={pending:'대기',running:'진행 중',done:'완료',failed:'실패',skipped:'보류'}
 const tasks=plan.tasks.map(t=>{
   const input=t.depends.length?` · 선행 ${t.depends.map(esc).join(', ')}`:''
   return `<details class="task-row"><summary><span>${esc(t.id)} · ${esc(t.title)}</span>${provider(t.engine)}<b>${states[t.status]}</b></summary>
     <p>${t.access==='write'?'파일 수정 허용':'읽기 전용'}${input}</p>
     <p>${linkText(t.instruction)}</p><div class="result-text">${renderResult(t.error||t.result||'')}</div></details>`
 }).join('')
 return `<section class="plan"><div class="version"><strong>매니저 · ${esc(c.chatName||names[c.engine])}</strong><b>${phases[plan.phase]||''}</b></div>${tasks}</section>`
}
function engineFields(engine){
 const list=engines()
 if(engine==='local'&&!list.includes('local'))list.push('local')
 const choices=list.map(k=>`<label class="engine-choice"><input type="radio" name="engine" value="${k}" ${k===engine?'checked':''}>${provider(k)}</label>`).join('')
 return `<div class="field">작업할 AI<div class="choices">${choices}</div>
   <small id="model-note"></small>
   <div id="codex-status" class="usage-detail" role="status" hidden></div>
   <div id="gemini-status" class="usage-detail" role="status" hidden></div></div>`
}
function periodLabel(minutes){
 if(!minutes)return '계정'
 if(minutes===10080)return '주간'
 if(minutes===1440)return '일간'
 if(minutes%1440===0)return minutes/1440+'일'
 if(minutes%60===0)return minutes/60+'시간'
 return minutes+'분'
}
function quotaRow({minutes,used,reset}){
 const period=periodLabel(minutes)
 const resetLabel=reset?stamp(reset)+' 초기화 예정':'초기화 시각 미제공'
 const percent=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2})+'%'
 const label=used==null?'사용량 미제공':`사용 ${percent(used)} · 잔여 ${percent(100-used)}`
 const bar=used==null?'':`<progress max="100" value="${esc(used)}" aria-label="${esc(period)} 사용량"></progress>`
 return `<div class="quota-row${used===100?' attention':''}">
   <strong>${esc(period)} ${esc(label)}</strong><span>${esc(resetLabel)}</span>${bar}</div>`
}
const usage={codex:{},gemini:{}}
function quotaMarkup(engine,status){
 if(!data.ready[engine])return engine==='gemini'?'Antigravity CLI 설치 필요':'Codex CLI 설치 필요'
 if(status===undefined)return '사용량 확인 중…'
 if(status?.switching)return '브라우저에서 계정을 선택해 주세요.'
 if(status?.signedIn===false)return loginName(engine)+' 로그인 버튼으로 계정을 연결해 주세요.'
 if(status?.windows?.length)return status.windows.map(quotaRow).join('')
 const weekly=status?.weekly
 if(weekly?.remaining!=null){
   return quotaRow({minutes:10080,used:100-weekly.remaining*100,reset:weekly.reset})
 }
 if(status?.signedIn)return loginName(engine)+' 로그인 확인 · 사용량 정보 미제공'
 return '사용량을 확인할 수 없어요. 잠시 후 다시 조회해요.'
}
function displayUsage(engine){
 const status=usage[engine].status
 const markup=quotaMarkup(engine,status)
 $(engine+'-summary').innerHTML=markup
 const detail=$(engine+'-status')
 if(detail){
   const account=status?.signedIn?`<small>${loginName(engine)} · ${esc(status.account||'로그인 확인')}</small>`:''
   detail.innerHTML=account+markup
 }
 updateAccountInfo(engine)
}
async function refreshUsage(engine,force=false){
 const state=usage[engine]
 if(!data||state.pending||(!force&&Date.now()<state.next))return
 if(!data.ready[engine]){
   state.status=null
   state.next=Date.now()+5000
   displayUsage(engine)
   return
 }
 state.pending=true
 const version=state.version
 try{
   const status=await request('/api/'+engine,{headers:{'X-Queueboard':'1'},signal:AbortSignal.timeout(45000)})
   if(state.version===version)state.status=status
 }catch{
   if(state.version===version)state.status=null
 }finally{
   state.pending=false
   if(state.version!==version)return refreshUsage(engine,true)
   const status=state.status
   const delay=status?.switching?1500:status?.signedIn?60000:3000
   state.next=Date.now()+delay
   displayUsage(engine)
 }
}
function refreshBoardUsage(){
 if(!data)return
 for(const engine of ['codex','gemini']){
   const state=usage[engine]
   const visible=page==='board'&&(!document.hidden||state.status===undefined)
   if(visible||state.status?.switching)refreshUsage(engine)
 }
}
const loginName=engine=>engine==='gemini'?'Google':'ChatGPT'
function updateAccountInfo(engine){
 const status=usage[engine].status
 $(engine+'-login').title=status?.account||loginName(engine)+' 로그인'
 const current=$('current-account')
 if(!current||current.dataset.engine!==engine)return
 const switching=!!status?.switching
 const known=status?.signedIn!=null
 const login=loginName(engine)
 const name=status?.account||(status?.signedIn?login+' 로그인 확인':'로그인되지 않음')
 current.textContent=known?name:'계정 정보를 확인하고 있어요…'
 if(switching)current.textContent='브라우저에서 계정을 선택하고 인증을 마쳐 주세요.'
 if(!data.ready[engine])current.textContent=(engine==='gemini'?'Antigravity':'Codex')+' CLI 설치가 필요해요.'
 const button=$('confirm-login')
 button.disabled=switching||!known||!data.ready[engine]
 button.textContent=switching?'로그인 대기 중…':status?.signedIn?'다른 계정으로 로그인':login+' 로그인'
 let error=''
 if(status?.loginFailed)error='로그인 변경을 완료하지 못했어요. 현재 계정을 확인해 주세요.'
 else if(status!==undefined&&!known&&!switching&&data.ready[engine])error='계정을 확인할 수 없어요. 연결 상태를 확인해 주세요.'
 $('login-error').textContent=error
}
function accountDialog(engine){
 if(!data)return
 const title=engine==='gemini'?'Antigravity 앱과 IDE':'Codex 앱과 CLI'
 const body=`<div><h3>현재 ${loginName(engine)} 계정</h3><p id="current-account" data-engine="${engine}"></p></div>
   <p class="note">브라우저에서 사용할 계정을 선택하세요. 계정을 전환하면 이 PC의 기존 계정에서 먼저 로그아웃해요. ${title}의 로그인에도 영향을 줄 수 있어요.</p>
   <p class="error" role="alert" id="login-error"></p>`
 show(names[engine]+' 계정',body,button('cancel','닫기')+button('confirm-login','로그인','primary'))
 updateAccountInfo(engine)
 $('confirm-login').onclick=()=>beginLogin(engine)
 if(!usage[engine].status?.switching)refreshUsage(engine,true)
}
async function beginLogin(engine){
 const submit=$('confirm-login')
 if(!submit||submit.disabled)return
 submit.disabled=true
 const state=usage[engine]
 const payload={action:'switchAccount',current:state.status?.account||null}
 try{
   await request('/api/'+engine+'/login',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},
     body:JSON.stringify(payload)})
   state.version=(state.version||0)+1
   state.status={switching:true}
   state.next=0
   displayUsage(engine)
 }catch(e){
   if(submit.isConnected)$('login-error').textContent=e.message
   submit.disabled=false
 }
}
function engineNote(){
 if($('manager'))return teamNote()
 const engine=form.elements.engine?.value
 if(!engine||!$('model-note'))return
 const missing={gemini:'Antigravity CLI를 설치하고 보드 상단의 Google 로그인을 눌러 주세요.',codex:'Codex CLI 설치와 로그인이 필요해요.',local:'로컬 모델이 설정되지 않았어요.'}
 const target=engine==='codex'?'OpenAI':'Google'
 const context=form.dataset.context==='yes'?'과 이전 결과, 피드백':''
 let note=missing[engine]
 if(data.ready[engine]){
   const detail=engine==='local'?'이 PC에서 실행해요.':`${target}에 작업 내용${context}을 보내요. 계정별 요금과 한도가 적용돼요.`
   note=`${data.models[engine]} · ${detail}`
 }
 $('model-note').textContent=note+(data.paused&&data.active?' 워커를 재개하면 처리를 시작해요.':'')
 const codex=$('codex-status'),gemini=$('gemini-status')
 codex.hidden=engine!=='codex'||!data.ready.codex
 gemini.hidden=engine!=='gemini'||!data.ready.gemini
 if(!codex.hidden||!gemini.hidden){
   displayUsage(engine)
   refreshUsage(engine)
 }
}
function editor(c={}){
 const opts=options(roles(),c.role||$('role').value)
 return `<label class="field">제목<input name="title" required autofocus maxlength="140" value="${esc(c.title)}" placeholder="어떤 작업을 맡길까요?"></label>
 <label class="field">작업 내용<textarea name="description" maxlength="24000" rows="5" placeholder="목표, 참고 자료, 원하는 결과 형식을 적어 주세요.">${esc(c.description)}</textarea></label>
 <label class="field">역할 태그<select name="role">${opts}</select></label>`
}
function feedback(text='',required=true){
 return `<label class="field">수정 피드백${required?'':' (선택)'}<textarea name="feedback" rows="3" maxlength="8000" ${required?'required':''} placeholder="예) 예시를 추가하고 마지막 문단을 간결하게 바꿔 줘.">${esc(text)}</textarea></label>`
}
function dotHandoffPanel(){
 return '<section class="dot-handoff" hidden id="dot-handoff"><h3>AI 매니저에게 전달할 요청</h3><p class="note" id="dot-handoff-state"></p><textarea readonly id="dot-handoff-text" rows="5" aria-label="AI 매니저에게 전달할 요청"></textarea><div class="dot-handoff-actions"><button type="button" class="secondary" id="dot-copy">다시 복사</button><a class="secondary" href="https://chatgpt.com/dots" target="_blank" rel="noopener noreferrer">Dot 대화 열기 ↗</a></div><small>AI 매니저 채팅에서 붙여넣고 직접 전송하세요. 프로젝트 채팅으로는 발송하지 않습니다.</small></section>'
}
function bindDotHandoff(getRequest){
 const trigger=$('dot-send')
 if(!trigger)return
 const panel=$('dot-handoff'),output=$('dot-handoff-text'),state=$('dot-handoff-state')
 async function copy(){
   try{
     await navigator.clipboard.writeText(output.value)
     state.textContent='요청 복사 완료. Dot 대화에서 붙여넣고 전송하세요.'
   }catch{
     output.focus(); output.select()
     state.textContent='자동 복사가 안 됐어요. 선택된 내용을 Ctrl+C로 복사하세요.'
   }
 }
 trigger.onclick=async()=>{
   try{output.value=getRequest();panel.hidden=false;await copy();panel.scrollIntoView({block:'nearest'})}
   catch(e){toast(e.message)}
 }
 $('dot-copy').onclick=copy
}
function compose(c,direct=false){
 if(!data)return
 const edit=!!c
 const project=(edit?c.project:data.project)||''
 const useManager=direct||(!edit&&data.chat)
 const engine=useManager?'chat':c?.engine||$('engine').value||localStorage.getItem('defaultEngine')||'codex'
 form.dataset.context=c?.result?'yes':'no'
 const editGuide=primaryChat(project)?'수정 전 대화는 기록으로 남고, 새 초안은 다시 논의하고 승인해야 해요.':'수정하면 이전 대화와 승인을 초기화하고 초안으로 돌아가요.'
 const guide=edit?editGuide:'작업 내용을 첫 메시지로 보내요. 본 작업은 나중에 ‘작업으로 넘기기’를 눌러야 시작돼요.'
 const dot=data.dotManager?.connected&&project===data.project
 const body=`<p class="note">${guide}</p>`+editor(c)+workFields(engine,project,c)+projectFields(project,c?.access,c)+(c?.result?feedback(c.feedback):'')+(dot?dotHandoffPanel():'')
 const buttons=edit?cancel+submit('초안 저장'):cancel+'<button class="secondary" type="submit" id="save-only">초안만 저장</button>'+submit(dot?'저장하고 프로젝트 채팅 시작':'저장하고 대화 시작')
 show(edit?'초안 수정':direct?'채팅 작업 초안':'새 포스트잇',body,buttons+(dot?button('dot-send','AI 매니저에게 보내기 (복사)','secondary'):''),(values,buttonId)=>{
  const startDiscussion=!edit&&buttonId!=='save-only'
  action({...values,project,action:edit?'edit':'create',id:c?.id,version:c?.version,startDiscussion},
    startDiscussion?'매니저에게 첫 메시지를 보냈어요.':'초안만 저장했어요. 아직 매니저에게 보내지 않았어요.')
 })
 if(dot)bindDotHandoff(()=>buildDotHandoff(form.elements.title.value,form.elements.description.value,folderName(project),form.elements.feedback?.value,form.elements.access?.value))
 engineNote()
 loadRooms()
}
function editRole(r){
 const body=`<label class="field">역할 이름<input name="name" maxlength="24" required autofocus placeholder="예) 번역" value="${esc(r?.name)}"></label>
 <label class="field">시스템 프롬프트<textarea rows="8" name="prompt" maxlength="6000" required placeholder="이 역할의 전문 분야, 작업 기준과 답변 방식을 작성하세요.">${esc(r?.prompt)}</textarea></label>
 <p class="note">워커가 이 역할의 카드를 가져올 때 적용해요. 이미 진행 중인 작업과 이전 결과는 바뀌지 않아요.</p>`
 show(r?'역할 수정':'새 역할',body,cancel+submit('저장'),values=>action({...values,action:'role',id:r?.id,original:r},'역할을 저장했어요.'))
}
function safeDocumentURL(raw){
 try{
   if(/[\x00-\x20\x7f<>"'\\]/.test(raw))return null
   const url=new URL(raw)
   return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:null
 }catch{return null}
}
function appendLinks(parent,text){
 text=String(text||'')
 const token=/\[([^\]\n]+)\]\((https?:\/\/[^\s<>]+?)\)|https?:\/\/[^\s<>"']+/gi
 let cursor=0
 for(const m of text.matchAll(token)){
   parent.append(document.createTextNode(text.slice(cursor,m.index)))
   let raw=m[2]||m[0],suffix=''
   if(!m[2]){
     while(/[.,;:!?]$/.test(raw)||(raw.endsWith(')')&&(raw.match(/\)/g)||[]).length>(raw.match(/\(/g)||[]).length)){
       suffix=raw.slice(-1)+suffix;raw=raw.slice(0,-1)
     }
   }
   const href=safeDocumentURL(raw)
   if(href){const a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener noreferrer';a.textContent=m[1]||raw;parent.append(a);if(suffix)parent.append(document.createTextNode(suffix))}
   else parent.append(document.createTextNode(m[0]))
   cursor=m.index+m[0].length
 }
 parent.append(document.createTextNode(text.slice(cursor)))
}
function linkText(text){
 const box=document.createElement('div');appendLinks(box,text);return box.innerHTML
}
function renderWikiInline(text){
 const safe=esc(text||'')
 return safe
   .replace(/`([^`\n]+)`/g,'<code class="wiki-code">$1</code>')
   .replace(/\*\*([^\n*]+)\*\*/g,'<strong>$1</strong>')
   .replace(/(https?:\/\/[^\s<;]+)/g,u=>{
     let label='링크 열기'
     try{
       const url=new URL(u)
       label=url.hostname.replace(/^www\./,'')+(u.includes('/download')?' 파일 열기':'')
     }catch{}
     return '<a class="wiki-link-pill" href="'+u+'" target="_blank" rel="noopener noreferrer" title="'+u+'">🔗 '+esc(label)+' ↗</a>'
   })
   .replace(/([A-Za-z]:\\[^\s<,;'`"()]+)/g,p=>{
     const clean=p.replace(/[.,;)]+$/,'')
     const name=clean.replace(/\\+$/,'').split('\\').pop()||clean
     const isDir=clean.endsWith('\\')||!/\.[A-Za-z0-9]{1,5}$/.test(clean)
     return '<button type="button" class="wiki-link-pill" data-open-local="'+clean+'" title="'+clean+'">'+(isDir?'📁 ':'📄 ')+name+' ↗</button>'
   })
}
function renderWikiImages(text,project,extraDir=''){
 const matches=[...String(text||'').matchAll(/(?:[A-Za-z]:[\\/][^\s'"`<>(),;]+|[A-Za-z0-9_.\-/\\]+)\.(?:png|jpg|jpeg|webp|gif)\b/gi)]
 if(!matches.length)return ''
 const seen=new Set()
 const items=[]
 for(const m of matches){
   const p=m[0]
   if(seen.has(p))continue
   seen.add(p)
   const url='/api/local-image?path='+encodeURIComponent(p)+'&project='+encodeURIComponent(project||'')+(extraDir?'&dir='+encodeURIComponent(extraDir):'')
   const name=p.split(/[\\/]/).pop()||p
   items.push('<a class="wiki-img-card" href="'+esc(url)+'" target="_blank" rel="noopener" title="'+esc(p)+'"><img src="'+esc(url)+'" alt="'+esc(name)+'" loading="lazy" onerror="this.closest(\'.wiki-img-card\').remove()"><span>'+esc(name)+'</span></a>')
 }
 return items.length?'<div class="wiki-img-strip">'+items.join('')+'</div>':''
}
function renderWikiBodyLines(text){
 const sents=String(text||'').split(/(?<=[.다요!?])\s+/).filter(Boolean)
 if(sents.length<=2)return '<p class="wiki-p">'+renderWikiInline(text)+'</p>'
 return '<ul class="wiki-sublist">'+sents.map(s=>'<li>'+renderWikiInline(s)+'</li>').join('')+'</ul>'
}
function renderWikiText(text,project=''){
 const dirMatch=/([A-Za-z]:\\[^\s<,;'`"()]+)\\/.exec(String(text||''))
 const extraDir=dirMatch?dirMatch[1]:''
 const lines=String(text||'').replace(/\r\n/g,'\n').split('\n')
 const out=[]
 let inList=false
 const closeList=()=>{if(inList){out.push('</ul>');inList=false}}
 for(const raw of lines){
   const line=raw.trim()
   if(!line){closeList();continue}
   const mdH=/^#{1,4}\s+(.+)$/.exec(line)
   if(mdH){closeList();out.push('<h4 class="wiki-h">'+renderWikiInline(mdH[1])+'</h4>');continue}
   const numCard=/^([0-9]+)[.)]\s+([^:：\n]{1,36})\s*[:：]\s*(.+)$/.exec(line)
   if(numCard){
     closeList()
     out.push('<div class="wiki-item-card"><div class="wiki-item-head"><span class="wiki-sec">'+esc(numCard[1])+'</span><strong>'+esc(numCard[2])+'</strong></div><div class="wiki-item-body">'+renderWikiBodyLines(numCard[3])+renderWikiImages(numCard[3],project,extraDir)+'</div></div>')
     continue
   }
   const secH=/^([A-Z]\.|[0-9]+\.)\s+(.+)$/.exec(line)
   if(secH&&line.length<70){closeList();out.push('<h4 class="wiki-h"><span class="wiki-sec">'+esc(secH[1])+'</span> '+renderWikiInline(secH[2])+'</h4>');continue}
   const callout=/^(실제 수정 대상|목표|완료 기준|세부 작업|핵심 반영|검증 사유|중요 점검)\s*[:：]\s*(.+)$/.exec(line)
   if(callout){closeList();out.push('<div class="wiki-callout"><strong>'+esc(callout[1])+'</strong><span>'+renderWikiInline(callout[2])+'</span>'+renderWikiImages(callout[2],project,extraDir)+'</div>');continue}
   const bullet=/^[-•*]\s+(.+)$/.exec(line)
   if(bullet){
     if(!inList){out.push('<ul class="wiki-list">');inList=true}
     out.push('<li>'+renderWikiInline(bullet[1])+renderWikiImages(bullet[1],project,extraDir)+'</li>')
     continue
   }
   closeList()
   out.push((line.length>140?renderWikiBodyLines(line):'<p class="wiki-p">'+renderWikiInline(line)+'</p>')+renderWikiImages(line,project,extraDir))
 }
 closeList()
 return '<div class="wiki-doc">'+out.join('')+'</div>'
}
function renderResult(text){
 const box=document.createElement('div')
 for(const [i,block] of String(text||'').split(String.fromCharCode(96,96,96)).entries()){
   if(i%2){const pre=document.createElement('pre'),code=document.createElement('code');code.textContent=block.replace(/^[\w.+#-]*\n/,'');pre.append(code);box.append(pre);continue}
   for(const [j,line] of block.split('\n').entries()){
     if(j)box.append(document.createTextNode('\n'))
     const heading=/^#{1,5} (.+)$/.exec(line), parts=(heading?heading[1]:line).split(/\*\*([^\n*]+)\*\*/g)
     const row=heading?document.createElement('strong'):box
     for(const [k,part] of parts.entries()){
       if(k%2){const strong=document.createElement('strong');appendLinks(strong,part);row.append(strong)}
       else appendLinks(row,part)
     }
     if(heading)box.append(row)
   }
 }
 return box.innerHTML
}
function sourceRow(s){
 const safe=/^https:\/\/[a-z0-9.-]+\/doc\/[\p{L}\p{N}_-]+$/iu.test(s.url)
 const link=safe?`<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(s.title)} 원문 열기">원문 ↗</a>`:''
 return `<div class="source-row">
   <div class="source-ref"><strong>${esc(s.title)}</strong>${link}</div>
   <small>${esc(s.section)} · r${esc(s.revision)}</small>
   <p>${esc(s.summary)}</p>
 </div>`
}
function sourcePanel(record){
 if(!record?.outline)return ''
 const current=record.outline
 const labels={checked:'Outline 근거',none:'관련 문서 없음',unavailable:'Outline 확인 불가',skipped:'문서 확인 생략'}
 const phases={draft:'초안',plan:'분배',progress:'진행',done:'완료',review:'검토'}
 const prior=record.draftOutline
 const changed=prior&&current.phase!=='draft'&&JSON.stringify(prior.sources)!==JSON.stringify(current.sources)
 const earlier=changed?`<details><summary>승인 전 근거 보기</summary>${prior.sources.map(sourceRow).join('')}${esc(prior.reason)}</details>`:''
 const warn=current.status==='unavailable'||current.reason&&current.sources.length
 return `<section class="outline-evidence ${warn?'incomplete':''}" aria-label="Outline 문서 확인">
   <div class="source-heading">${icon('memory')}<strong>${labels[current.status]||'Outline'}</strong>
   <time>${phases[current.phase]} · ${stamp(current.checkedAt)}</time></div>
   ${current.sources.map(sourceRow).join('')}
   ${current.reason?`<p>${esc(current.reason)}</p>`:''}${earlier}
 </section>`
}
function dialogueAuthor(m,room){
 if(m.from==='user')return '나'
 if(m.from==='error')return '확인 필요'
 if(m.author==='chat')return room||names.chat
 return names[m.author]||room||'매니저'
}
function dialogueBubbles(messages,room,draft){
 if(!messages?.length)return ''
 return messages.map((m,i)=>{
   const first=draft&&i===0&&m.from==='user'&&m.text===(draft.description||draft.title)
   const last=draft?.prompt&&m.from==='ready'&&i===messages.length-1&&m.text===draft.prompt
   if(first||last)return ''
   return `<div class="bubble ${m.from==='user'?'mine':''}">
     <strong>${esc(dialogueAuthor(m,room))}</strong><p>${esc(m.text)}</p></div>`
 }).join('')
}
function dialoguePanel(messages,room,label='카드 대화 보기'){
 if(!messages?.length)return ''
 return `<details class="card-dialogue">
   <summary>${esc(label)} <small>${esc(room)} · ${messages.length}개</small></summary>
   <section class="discussion">${dialogueBubbles(messages,room)}</section></details>`
}
function priorDialogues(c,draft=false){
 if(!draft&&!c.pastDialogues?.length)return ''
 const logs=[]
 const seen=new Set([JSON.stringify(c.dialogue)])
 const attempts=c.attempts||[]
 attempts.forEach((run,i)=>{
   if(!run.dialogue?.length)return
   const key=JSON.stringify(run.dialogue)
   if(draft&&!seen.has(key)){
     const room=run.chatName||names[run.engine]
     logs.push(dialoguePanel(run.dialogue,room,`${i+1}차 카드 대화 보기`))
   }
   seen.add(key)
 })
 for(const log of c.pastDialogues||[]){
   if(!log.messages?.length)continue
   const key=JSON.stringify(log.messages)
   if(seen.has(key))continue
   seen.add(key)
   logs.push(dialoguePanel(log.messages,log.chatName||'이전 상담',`수정·취소 전 대화 · ${stamp(log.at)}`))
 }
 return logs.reverse().join('')
}
function attemptDialogue(c,run){
 const result=c.status==='done'||c.status==='review'
 const latest=result&&run===c.attempts.at(-1)
 const messages=run.dialogue??(latest?c.dialogue:null)
 if(!messages?.length)return ''
 if(!result&&JSON.stringify(messages)===JSON.stringify(c.dialogue))return ''
 const room=run.chatName||(latest&&c.chatName)||names[run.engine]
 return dialoguePanel(messages,room,result?'카드 대화 보기':'이전 시도 대화 보기')
}
function cardDialogues(c,showHistory){
 const result=c.status==='done'||c.status==='review'
 const room=c.chatName||names[c.engine]
 const prior=priorDialogues(c)
 if(!result||!c.attempts.length)return dialoguePanel(c.dialogue,room)+prior
 if(showHistory)return prior
 return attemptDialogue(c,c.attempts.at(-1))+prior
}
function historyPanel(c){
 if(!c.attempts.length)return ''
 return `<div class="result">
 <div class="version"><select id="versions" aria-label="실행 이력">${options(
   c.attempts.map((r,i)=>{
     const session=r.sessionMode==='resumed'?' · 세션 이어짐':r.sessionMode==='new'?' · 새 세션':''
     const owner=r.chatName||names[r.engine]
     return [String(i),`${i+1}차 · ${owner} · ${r.error?'실패':stamp(r.finished)}${session}`]
   }).reverse(),
   String(c.attempts.length-1))}</select>
 <button type="button" id="copy">${icon('copy')}복사</button></div>
 <div id="run-dialogue"></div>
 <div id="past-feedback" class="history"></div>
 <div class="result-text" id="output" tabindex="0"></div></div>`
}
function bindHistory(c){
 if(!$('versions'))return
 const selected=()=>c.attempts[Number($('versions').value)]
 function switchVersion(){
   const run=selected()
   if($('run-sources'))$('run-sources').innerHTML=sourcePanel(run)
   $('run-dialogue').innerHTML=attemptDialogue(c,run)
   $('past-feedback').hidden=!run.feedback
   $('past-feedback').textContent='수정 요청 · '+run.feedback
   $('output').innerHTML=renderResult(run.error||run.result)
   $('output').scrollTop=0
   $('copy').hidden=!!run.error
 }
 $('versions').onchange=switchVersion
 $('copy').onclick=async()=>{
   try{await navigator.clipboard.writeText(selected().result);toast('결과를 복사했어요.')}
   catch{toast('복사할 텍스트를 선택해 주세요.')}
 }
 switchVersion()
}
let cardRequest=0
function openLinkedCard(){
 const target=location.hash.match(/^#(card|diary)=([a-f0-9]{32})$/)
 if(!target||!data||dialog.open)return
 const [,kind,id]=target
 if(kind==='diary'){openDiaryRecord(id);return}
 const card=data.cards.find(c=>c.id===id&&c.project===data.project)
 if(!card)return toast('카드가 있는 프로젝트를 선택한 후 링크를 다시 열어 주세요.')
 openCard(card.id)
}
window.addEventListener('hashchange',openLinkedCard)
async function openCard(id,refreshing=false){
 const ticket=++cardRequest
 try{
  const c=await request('/api/card/'+id)
  if(ticket!==cardRequest||refreshing&&dialog.dataset.live!==id)return
  const draft=refreshing&&form.elements.message?.value
  const prompt=refreshing&&form.elements.prompt
  const edited=prompt&&prompt.value!==prompt.defaultValue?prompt.value:''
  display(c)
  if(draft&&form.elements.message)form.elements.message.value=draft
  if(edited&&form.elements.prompt)form.elements.prompt.value=edited
 }catch(e){toast(e.message)}
}
const watchKey=c=>[c.version,c.status,c.stage,c.dispatch,c.updated].join('/')
function watchCard(c){
 dialog.dataset.live=c.id
 dialog.dataset.watch=watchKey(c)
}
function discussionContext(c,room){
 const memory=c.project&&c.project===data.project&&data.memory
 const source=memory?`프로젝트 결정 ${decisionCount(memory)}건 · 최근 작업 ${memory.entries.length}건`:'이 카드의 대화'
 const scope=c.engine==='chat'?`${room} 채팅의 맥락도 이어가요.`:'자동 매니저는 Codex 앱의 채팅 기록을 볼 수 없어요.'
 return `<small class="context-source">${icon('memory')}${esc(source)} · ${esc(scope)}</small>`
}
function handoffButton(c,redirect){
 if(!data.chat||c.project!==data.project)return ''
 if(!redirect&&c.engine==='chat')return ''
 if(!['question','ready'].includes(c.stage))return ''
 return button('continue-chat',icon('chat')+esc(data.chat.name)+'에서 이어가기')
}
function needsPrimaryChat(c,primary){
 if(!primary)return false
 return c.engine!=='chat'||c.room!==primary.binding
}
function draftRecipients(c,room,primary){
 if(primary)return primary.name
 if(c.autoAssign)return room
 const workers=(c.workers||[]).map(k=>names[k])
 return [...new Set([room,...workers])].join(' · ')
}
function pendingMessage(c,room){
 if(data.paused)return '워커가 일시정지됐어요. 워커를 재개하면 대화가 이어져요.'
 if(['consult','consulting'].includes(c.stage))return '담당 AI의 의견을 기다리고 있어요.'
 if(c.advisor!=='chat')return '프롬프트를 다듬고 있어요. 작업은 아직 시작하지 않았어요.'
 if(c.stage==='talking')return room+'에서 초안을 확인하고 있어요.'
 if(c.dispatch==='blocked')return '계정과 채팅방 연결을 확인한 뒤 초안으로 돌려 다시 요청해 주세요.'
 if(c.dispatch==='manual')return room+'에 알림을 보내지 못했어요. 아래 문구를 복사해 해당 방에 보내 주세요.'
 if(c.dispatch==='waiting')return room+'에 요청을 등록했어요. 자동 재개가 확인되지 않으면 아래 문구를 해당 방에 보내 주세요.'
 if(c.dispatch==='queued')return room+'에 요청을 등록하고 답변을 기다리고 있어요.'
 return room+'에 전송 대기 중이에요. 앞선 요청이 끝나면 전달돼요.'
}
function draftDialog(c){
 const primary=primaryChat(c.project)
 const changed=needsPrimaryChat(c,primary)
 const redirect=changed&&['question','ready'].includes(c.stage)
 const ready=c.stage==='ready'&&!redirect
 const waiting=['consult','consulting','discuss','talking'].includes(c.stage)
 const advisor=c.advisor||c.engine
 const room=advisor==='chat'?c.chatName||data.chat?.name||chatLabel():names[advisor]
 const manager=primary?.name||(c.engine==='chat'?c.chatName:names[c.engine])
 const team=(c.workers||[]).map(k=>names[k]).join(' + ')
 const recipients=draftRecipients(c,room,primary)
 const assignment=c.autoAssign?'매니저가 자동 배정':'담당 '+team
 const target=team?`매니저 ${manager} · ${assignment}`:manager
 const params={id:c.id,version:c.version,binding:primary?.binding||c.room||data.chat?.binding}
 const steps=['초안','대화','프롬프트 확인'].map((label,i)=>{
   const current=ready?2:(c.dialogue?.length?1:0)
   return `<span class="${i<=current?'reached':''}">${i+1} ${label}</span>`
 }).join('')
 const messages=dialogueBubbles(c.dialogue,c.chatName||room,c)
 const heading=primary?'이 포스트잇의 대화':`프롬프트 다듬기 · ${room} ${advisor==='chat'?'(이 채팅)':'(자동)'}`
 const advice=Object.entries(c.suggestions||{}).map(([k,v])=>`<details class="advice"><summary>${names[k]} 의견</summary><p class="description">${esc(v)}</p></details>`).join('')
 let body=`<div class="steps">${steps}</div>
   <div class="draft-intro"><h3>${esc(c.title)}</h3>${renderWikiText(c.description,c.effectiveWorkingDirectory||c.targetProject||c.project||state?.project||'')}
   ${c.feedback?`<p class="description">수정 의견 · ${esc(c.feedback)}</p>`:''}
   <small>${esc(roleBy(c.role).name)} · 승인 후 ${esc(target)}${c.project?(c.access==='write'?' · 파일 수정 허용':' · 읽기 전용'):''}</small></div>
   ${primary?primaryFields(primary):''}${priorDialogues(c,true)}
   <section class="discussion"><h3>${icon('chat')} ${esc(heading)}</h3>${advice}${messages}</section>`
 body+=sourcePanel(c)
 const first=c.stage==='draft'
 const reminder=`보드 확인해 줘. ${c.position}번 초안만 가져와 대답해 줘. 실제 작업은 실행하지 마.`
 if(waiting){
   const status=changed?'이전 대화 요청을 초안으로 돌리면 총괄 채팅에서 다시 논의할 수 있어요.':pendingMessage(c,room)
   body+=`<p class="note" role="status">${esc(status)}</p>`
   if(!changed&&!data.paused&&c.stage==='discuss'&&['manual','waiting'].includes(c.dispatch)){
     body+=`<div class="advice"><p class="description">${esc(reminder)}</p>${button('copy-request','호출 문구 복사')}</div>`
   }
 }else{
   if(redirect){
     if(c.prompt)body+=`<details><summary>이전 프롬프트 보기</summary><p class="description">${esc(c.prompt)}</p></details>`
     body+='<p class="note">이전 상담은 이 포스트잇에 남아요. 총괄 채팅에서 초안을 다시 논의한 뒤 작업으로 넘겨 주세요.</p>'
   }
   if(first)body+='<p class="note">초안만 저장된 상태예요. 아래 버튼을 누르면 작성한 내용 그대로 매니저에게 물어봐요.</p>'
   if(ready)body+=`<label class="field">최종 작업 프롬프트<textarea name="prompt" rows="7" maxlength="24000" required>${esc(c.prompt)}</textarea>
     <small>${c.autoAssign&&team?esc(team)+' 중 필요한 AI에 승인한 작업과 프로젝트 자료를 보내요.':'내용을 검토하고 필요하면 수정해 주세요.'}</small></label>`
   const optional=first||redirect
   const consult=!primary&&c.autoAssign&&team
   const discuss=redirect?'':button('discuss',icon('chat')+(first?'이 초안으로 대화 시작':'대화 이어가기'))
   body+=`<label class="field">${optional?'추가할 내용 (선택)':ready?'더 논의할 내용':'내 답변'}
     <textarea name="message" rows="3" maxlength="6000" placeholder="${optional?'추가할 내용이 없으면 비워 두세요.':'원하는 결과나 꼭 지켜야 하는 조건을 알려 주세요.'}"></textarea>
     ${primary?'':discussionContext(c,room)}
     <small>${esc(recipients)}에 초안과 메시지를 보내요. 대화만으로 실행되지 않아요.</small></label>
     ${consult?`<label class="consult-check"><input id="consult" type="checkbox">${esc(team)}에도 카드 대화를 보내 의견 받기</label>`:''}
     <div class="discussion-send">${handoffButton(c,redirect)}${discuss}</div>`
 }
 const dot=data.dotManager?.connected&&c.project===data.project&&!waiting
 if(dot)body+=dotHandoffPanel()
 const foot=(dot?button('dot-send','AI 매니저에게 보내기 (복사)','secondary'):'')+button('archive',icon('archive')+'보관','left')+
   (waiting?button('withdraw','초안으로 돌리기'):button('edit','초안 수정'))+
   '<button type="button" id="approve" class="primary" '+((ready||(!waiting&&!redirect))?'':'disabled')+'>작업으로 넘기기</button>'
 show('대기 · '+(redirect?'총괄 채팅에서 다시 논의':queueLabel(c)),body,foot)
 watchCard(c)
 if(dot)bindDotHandoff(()=>buildDotHandoff(c.title,c.description,folderName(c.project),form.elements.message?.value,c.access))
 $('archive').onclick=()=>action({...params,action:'archive'},'보관함으로 옮겼어요.')
 if(waiting){
   if($('copy-request'))$('copy-request').onclick=async()=>{
     try{await navigator.clipboard.writeText(reminder);toast('호출 문구를 복사했어요.')}
     catch{toast('위 문구를 직접 복사해 주세요.')}
   }
   $('withdraw').onclick=()=>action({...params,action:'withdraw'},'대화 요청을 취소했어요.')
   return
 }
 $('edit').onclick=()=>compose(c)
 if($('continue-chat')){
   const linkedName=data.chat.name
   $('continue-chat').onclick=()=>{
     const message=form.elements.message.value.trim()
     const revisionText=ready?form.elements.prompt.value:''
     const question=redirect?`‘${linkedName}’에서 초안을 다시 논의할까요? 이전 대화 기록과 파일 권한은 유지돼요.`:
       `매니저를 ‘${linkedName}’ 채팅으로 바꿀까요?\n카드 대화와 입력한 내용을 이어서 프롬프트를 다시 다듬어요. 작업 담당과 파일 권한은 유지되고, 승인 전에는 실행하지 않아요.`
     if(!window.confirm(question))return
     action({...params,action:'continueInChat',message,revisionText},'연결된 채팅에 대화를 넘겼어요.')
   }
 }
 if(!redirect)$('discuss').onclick=()=>{
   const message=form.elements.message.value.trim()
   if(!message&&!first)return toast('대화할 내용을 입력해 주세요.')
   const revisionText=ready?form.elements.prompt.value:''
   action({...params,action:'discuss',message,useDraft:first&&!message,revisionText,consult:!!$('consult')?.checked},'프롬프트를 다듬기 위한 대화를 요청했어요.')
 }
 if(ready||(!waiting&&!redirect))$('approve').onclick=()=>{
   const msg=form.elements.message?.value.trim()||''
   if(ready&&msg)return toast('보내지 않은 메시지가 있어요. 대화를 이어가거나 메시지를 지워 주세요.')
   const prompt=ready?(form.elements.prompt?.value.trim()||''):[c.description||c.title,msg].filter(Boolean).join('\n\n')
   if(!prompt)return toast('최종 작업 프롬프트를 입력해 주세요.')
   action({...params,action:'approve',prompt},'승인한 프롬프트를 작업으로 넘겼어요.')
 }
 if(c.outline)document.querySelector('#fields .outline-evidence')?.scrollIntoView({block:'nearest'})
 else if(c.dialogue?.length)$('fields').scrollTop=$('fields').scrollHeight
}
function relatedCard(id,project){
 return data?.cards.find(c=>c.id===id&&c.project===project&&project===data.project&&c.managerKind==='dot')
}
function relationLink(kind,id,title){
 // Only local record IDs are allowed to become links; titles and comments are plain text.
 if(!/^[a-f0-9]{32}$/.test(String(id)))return esc(title)
 return '<a class="feedback-relation" href="#'+kind+'='+id+'" data-relation-kind="'+kind+'" data-relation-id="'+id+'">'+esc(title)+'</a>'
}
function followupPanel(c){
 const origin=c.followupSource
 if(!origin)return ''
 const parent=relatedCard(origin.id,c.project)
 const note=parent?.diaryFeedback?.find(n=>n.id===origin.feedbackId)
 // Existing cards already carry the note ID. Recover the original comment without migration.
 const comment=origin.comment??note?.comment
 const heading=origin.title||parent?.title||'원본 완료 기록'
 const available=parent?.diaryAt&&!parent.diaryTrashedAt
 const source=available?relationLink('diary',origin.id,heading):esc(heading)+' <small>('+(parent?.diaryTrashedAt?'휴지통에 있음':'열 수 없음')+')</small>'
 return '<section class="followup-panel"><h3><span class="followup-badge">피드백 반영</span> 후속 작업</h3><div><b>원본 완료 기록:</b> '+source+'</div>'+
  (comment!==undefined&&comment!==null?'<div><b>원본 피드백</b><p class="feedback-comment">'+esc(comment)+'</p></div>':'<small>원본 피드백을 찾을 수 없습니다.</small>')+'</section>'
}
function managerOverview(c){
 const start=stamp(c.started||c.created)
 const latest=c.diaryAt?`다이어리 기록 ${stamp(c.diaryAt)}`:`최근 변경 ${stamp(c.updated)}`
 const message=c.message&&c.message!==c.result&&c.message!==c.error
 return `<section class="manager-overview">
   <div class="manager-room">${icon('chat')}<b>${esc(c.chatName||'총괄 채팅')}</b></div>
   <small>${c.status==='todo'?'등록':'시작'} ${start} · ${latest}</small>
   <div class="project-path">${icon('folder')}<span>${esc(c.project)}</span></div>
   <h3>${esc(c.title)}</h3>${renderWikiText(c.description,c.effectiveWorkingDirectory||c.targetProject||c.project||state?.project||'')}
   ${message?`<p class="note">${esc(c.message)}</p>`:''}</section>`
}
function managerOutcome(c,part="all"){
 const error=c.error?`<div class="error">${esc(c.error)}</div>`:''
 const result=c.result?`<section><h3>작업 결과</h3><div class="result-text">${renderResult(c.result)}</div></section>`:''
 const checks=c.verification?`<section><h3>검증 결과</h3><p class="description">${linkText(c.verification)}</p></section>`:''
 return part==="result"?error+result:part==="checks"?checks:error+result+checks
}
function managerFiles(files){
 if(!files?.length)return ''
 const rows=files.map(path=>`<li><code>${esc(path)}</code></li>`).join('')
 return `<section><h3>관련 파일 · ${files.length}개</h3><ul class="manager-files">${rows}</ul></section>`
}
function managerEvents(events){
 if(!events?.length)return ''
 const rows=events.map(e=>`<li><time>${stamp(e.at)}</time><span>${linkText(e.text)}</span></li>`).join('')
 return `<section><h3>진행 기록</h3><ol class="manager-events">${rows}</ol></section>`
}
function screenshotPanel(c,canUpload=false){
 const images=c.attachments||[]
 if(!images.length&&!canUpload)return ''
 const previews=images.map(img=>{
  const url='/api/attachment/'+encodeURIComponent(c.id)+'/'+encodeURIComponent(img.id)
  return '<a class="attachment-preview" href="'+esc(url)+'" target="_blank" rel="noopener"><img src="'+esc(url)+'" alt="'+esc(img.name)+'" loading="lazy"><span>'+esc(img.name)+'</span></a>'
 }).join('')
 const formPart=canUpload?'<div class="attachment-upload"><label for="attachment-files">스크린샷 첨부 (PNG · JPEG · WebP)</label><input id="attachment-files" type="file" accept="image/png,image/jpeg,image/webp" multiple><button type="button" id="attachment-add" class="secondary">이미지 추가</button><small>한 장당 20MB, 최대 10장. 승인 전 기획에만 추가할 수 있어요.</small></div>':''
 return '<section class="attachment-panel"><h3>첨부 스크린샷 '+images.length+'장</h3><div class="attachment-grid">'+previews+'</div>'+formPart+'</section>'
}
function imageData(file){
 return new Promise((resolve,reject)=>{
  const reader=new FileReader()
  reader.onerror=()=>reject(Error('이미지 파일을 읽을 수 없어요.'))
  reader.onload=()=>resolve(String(reader.result).split(',',2)[1]||'')
  reader.readAsDataURL(file)
 })
}
async function uploadCardScreenshots(c){
 const input=$('attachment-files'), button=$('attachment-add')
 const files=[...input.files]
 if(!files.length)return toast('첨부할 이미지를 선택해 주세요.')
 if(form.dataset.saving)return
 if(files.length+(c.attachments?.length||0)>10)return toast('포스트잇에는 최대 10장까지 첨부할 수 있어요.')
 if(files.some(file=>file.size>20*1024*1024||!['image/png','image/jpeg','image/webp'].includes(file.type)))return toast('PNG, JPEG, WebP 20MB 이하 이미지만 첨부할 수 있어요.')
 form.dataset.saving='1';button.disabled=true
 let version=c.version,completed=0
 try{
   for(const file of files){
    const encoded=await imageData(file)
    const result=await request('/api/attachment',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},body:JSON.stringify({project:c.project,id:c.id,version,name:file.name,data:encoded})})
    version=result.version;completed++
   }
   await refresh(true)
   if(dialog.open&&dialog.dataset.live===c.id)await openCard(c.id)
   toast(completed+'장 첨부 확인했어요.')
 }catch(err){
   toast((completed?completed+'장 처리 후: ':'')+err.message)
   await refresh(true)
 }finally{
   delete form.dataset.saving
   if($('attachment-add'))$('attachment-add').disabled=false
 }
}
function safetyInput(){
 const a=$('safety-access'), t=$('safety-targets'), p=$('safety-preset')
 return a&&t&&p?{safety_access:a.value,target_files:t.value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean),verification_preset:p.value}:{}
}
function safetyPanel(c,editable=false){
 if(data?.safetyVersion!==1)return ''
 const s=c.safety||{}, v=s.verification||{}
 const state={legacy:'기존 작업 · 체크포인트 없음',pending:'시작 전 대기',created:'원본 저장 완료',sealed:'완료 후 해시 기록',rolledBack:'원본 복원 완료',unscoped:'파일 범위 미지정 · 순차 실행',readOnly:'읽기 전용',failed:'확인 필요'}
 const test={legacy:'기존 작업',pending:'검증 대기',passed:'검증 성공',failed:'검증 실패',notRequired:'검증 불필요',notConfigured:'검증 명령 미설정',stale:'검증 후 파일 변경'}
 const presets=[['auto','자동 감지'],['python-unittest','Python unittest'],['queueboard-python','Queueboard unittest'],['dotnet-build','dotnet build'],['dotnet-test','dotnet test'],['npm-test','npm test']]
 const editor=editable?'<label class="field">작업 권한<select id="safety-access">'+options([['write','파일 수정'],['read','읽기 전용']],s.access||'write')+'</select></label><label class="field">수정 대상 파일(프로젝트 상대 경로, 줄마다 한 개)<textarea id="safety-targets" rows="3" placeholder="Assets/Scripts/Game.cs">'+esc((s.target_files||[]).join('\n'))+'</textarea></label><label class="field">검증<select id="safety-preset">'+options(presets,s.preset||'auto')+'</select></label><button type="button" id="safety-save">안전 범위 저장</button>':''
 return '<section class="safety-panel"><h3>작업 안전 장치</h3><p>체크포인트: '+esc(state[s.checkpoint]||s.checkpoint||'미설정')+'</p><p>검증: '+esc(test[v.status]||v.status||'미설정')+(Number.isInteger(v.exitCode)?' · exit '+v.exitCode:'')+'</p>'+(v.command?'<code>'+esc(Array.isArray(v.command)?v.command.join(' '):v.command)+'</code>':'')+(v.reason?'<p>'+esc(v.reason)+'</p>':'')+((v.checks||[]).length?'<ul>'+v.checks.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>':'')+(v.limitations?'<small>'+esc(v.limitations)+'</small>':'')+(s.collision?'<p class="error">충돌 대기: '+esc(s.collision)+'</p>':'')+((s.target_files||[]).length?'<ul>'+s.target_files.map(x=>'<li><code>'+esc(x)+'</code></li>').join('')+'</ul>':'')+editor+(s.rollbackEligible?'<button type="button" data-rollback-card="'+esc(c.id)+'">원본 파일 복원…</button>':'')+'<small>지정 파일만 복원 가능. 경로 미지정 작업은 순차 처리되며 롤백 불가. Dot은 다음 확인 주기에 실행합니다.</small></section>'
}
async function rollbackClick(id){
 const c=data?.cards.find(x=>x.id===id&&x.project===data.project)
 if(!c)return toast('카드 상태를 새로고침해 주세요.')
 const payload={id,project:c.project,version:c.version}
 const post=body=>request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},body:JSON.stringify(body)})
 try{
   const preview=await post({...payload,action:'rollbackPreview'})
   if(!preview.files?.length)return toast('되돌릴 파일 변경이 없어요.')
   if(!window.confirm('다음 파일을 이 작업 시작 전 상태로 복원할까요?\n'+preview.files.join('\n')))return
   await post({...payload,action:'rollback',confirmed:true})
   await refresh(true)
   if(diaryPopup.open||page==='diary')await openDiaryDetail(id);else await openCard(id)
   toast('원본 파일을 복원했습니다.')
 }catch(e){toast(e.message);await refresh(true)}
}
function bindSafety(c){
 const save=$('safety-save')
 if(save)save.onclick=()=>action({action:'dotSafety',id:c.id,version:c.version,...safetyInput()},'안전 범위를 저장했어요.')
 const restore=form.querySelector('[data-rollback-card]')
 if(restore)restore.onclick=()=>rollbackClick(c.id)
}
function managerDialog(c){
 const titles={todo:c.stage==='queued'?'승인 완료 · 실행 대기':'기획 포스트잇 · 실행 승인 대기',doing:'총괄 채팅 · 진행 중',review:'총괄 채팅 · 확인 필요',done:'다이어리 · 총괄 채팅'}
 const tasks=managerPlan(c,{esc,provider,stamp,linkText},true)
 const plan=tasks?`<section class="plan">${tasks}</section>`:''
 const draft=c.status==='todo'?(c.stage==='queued'?'<p class="note">승인 기록이 저장됐어요. AI 매니저이 확인하면 작업을 시작합니다. 그 전에는 승인 취소할 수 있어요.</p>':'<p class="note">실행할 기획만 작업으로 넘기세요. 승인 전에는 작업이 시작되지 않아요.</p>'):''
 const body=`<div class="manager-details">${managerOverview(c)}${followupPanel(c)}${draft}${managerOutcome(c)}${safetyPanel(c,c.managerKind==='dot'&&c.status==='todo'&&c.stage==='draft'&&!c.archived)}${plan}
   ${screenshotPanel(c,c.managerKind==='dot'&&c.status==='todo'&&c.stage==='draft'&&!c.archived)}${managerFiles(c.files)}${sourcePanel(c)}${managerEvents(c.events)}</div>`
 const updating=dialog.open&&dialog.dataset.live===c.id&&c.status==='doing'
 const scroll=updating?$('fields').scrollTop:0
 const canApprove=c.managerKind==='dot'&&c.status==='todo'&&c.stage==='draft'&&!c.archived
 const canRestore=c.managerKind==='dot'&&c.status==='todo'&&c.stage==='trashed'&&c.archived
 const canWithdraw=c.managerKind==='dot'&&c.status==='todo'&&c.stage==='queued'
 const priorityControl=canApprove?`<div class="priority-control"><span>우선순위</span>${[1,2,3].map(p=>`<button type="button" data-set-priority="${p}" class="secondary ${(c.priority||2)===p?'selected':''}">P${p} ${{1:'높음',2:'보통',3:'낮음'}[p]}</button>`).join('')}</div>`:''
 const controls=button('cancel','닫기')+(canApprove?button('dot-trash','폐기','secondary')+button('dot-approve','작업으로 넘기기','primary'):canWithdraw?button('dot-withdraw','승인 취소','secondary'):canRestore?button('dot-restore','복구','secondary'):'')
 show(titles[c.status],body+priorityControl+diaryFeedbackPanel(c),controls)
 bindSafety(c)
 if(canApprove&&$('attachment-add'))$('attachment-add').onclick=()=>uploadCardScreenshots(c)
 if(canApprove)for(const b of form.querySelectorAll('[data-set-priority]'))b.onclick=()=>{
  const priority=Number(b.dataset.setPriority)
  if(priority===(c.priority||2))return
  action({action:'dotPriority',id:c.id,version:c.version,priority},'우선순위 P'+priority+'로 변경했어요.')
 }
 if(canApprove&&$('dot-trash'))$('dot-trash').onclick=()=>action({action:'dotTrash',id:c.id,version:c.version},'포스트잇을 휴지통으로 옮겼어요.')
 if(canRestore&&$('dot-restore'))$('dot-restore').onclick=()=>action({action:'dotRestore',id:c.id,version:c.version},'포스트잇을 복구했어요.')
 if(canApprove&&c.stickyFeedback?.some(n=>n.status==='pending')){const b=$('dot-approve');b.disabled=true;b.title='기획 피드백 반영 또는 취소 후 실행 승인'}
 if(canApprove)$('dot-approve').onclick=()=>action({action:'dotApprove',id:c.id,version:c.version,...safetyInput()},'승인했어요. AI 매니저 실행 확인 대기 중이에요.')
 if(canWithdraw)$('dot-withdraw').onclick=()=>action({action:'dotWithdraw',id:c.id,version:c.version},'승인을 취소했어요.')
 $('fields').scrollTop=scroll
 watchCard(c)
}
function display(c){
 if(c.origin==='manager')return managerDialog(c)
 if(!c.archived&&c.status==='todo'&&c.stage!=='queued')return draftDialog(c)
 const params={id:c.id,version:c.version}
 const active=!c.archived
 const done=c.status==='done',review=c.status==='review',todo=c.status==='todo'
 const retry=active&&(done||review)
 const primary=primaryChat(c.project)
 const owner=c.engine==='chat'&&c.chatName?`<span class="provider">${icon('chat')}${esc(c.chatName)}</span>`:provider(c.engine)
 const meta=`<div class="state-line">${badge(roleBy(c.role))}${owner}<span class="status ${c.status}">${icon(c.status)}${columns[c.status][0]}</span><small>${stamp(c.created)}</small></div>`
 let body=meta
 if(c.project&&!retry)body+=`<div class="project-path">${icon('folder')}<span>${esc(c.project)} · ${c.access==='write'?'파일 수정 허용':'읽기 전용'}</span></div>`
 if(review&&active){
   const hasErr=Boolean(c.error&&String(c.error).trim())
   const reasonLabel=hasErr?'실제 오류 확인 필요':(c.reviewReason||'사용자 최종 확인 대기')
   const checks=Array.isArray(c.verificationChecklist)&&c.verificationChecklist.length
     ? c.verificationChecklist
     : [c.reviewReason||c.liveStep||c.result||'작업 결과와 실제 화면을 확인한 뒤 완료 처리해 주세요.'].filter(Boolean)
   const checkListHtml=`<section class="verify-panel"><div class="verify-head"><span class="verify-badge ${hasErr?'err':'wait'}">${esc(reasonLabel)}</span><strong>확인할 항목</strong></div><ul class="verify-list">${checks.map(item=>`<li>${esc(String(item))}</li>`).join('')}</ul></section>`
   body+=checkListHtml
   const reviewRes=c.result||(c.attempts&&c.attempts.length?c.attempts[c.attempts.length-1].result:'')||''
   const reviewProj=c.effectiveWorkingDirectory||c.targetProject||c.project||state?.project||''
   if(hasErr)body+=`<div class="error">${esc(reviewMessage(c))}</div>`
   if(reviewRes)body+=`<section class="review-result-box"><h4>AI 작업 결과 요약</h4>${renderWikiText(reviewRes,reviewProj)}</section>`
   body+=screenshotPanel(c)
   let extraHtml=`<details><summary>원래 요청 보기 및 수정</summary>${editor(c).replace('autofocus','')}</details>`
   extraHtml+=`<div id="run-sources">${sourcePanel(c)}</div>`+pipelinePanel(c)+safetyPanel(c)
   if(c.prompt)extraHtml+=`<details><summary>승인한 프롬프트</summary><p class="description">${esc(c.prompt)}</p></details>`
   const showHistory=c.attempts.length>1||c.archived
   extraHtml+=cardDialogues(c,showHistory)
   if(showHistory)extraHtml+=historyPanel(c)
   if(retry){
     form.dataset.context=c.result?'yes':'no'
     extraHtml+='<small>수정과 재시도도 초안으로 돌아가요. 다시 대화하고 승인해야 실행돼요.</small>'
     extraHtml+=feedback(done?'':c.feedback,done)+workFields(c.engine,c.project,c)+projectFields(c.project,c.access,c)
   }
   body+=`<details class="review-extra"><summary>상세 정보 · 재실행/피드백 옵션</summary>${extraHtml}</details>`
 }else{
   body+=`<div><h3>${esc(c.title)}</h3>${renderWikiText(c.description,c.effectiveWorkingDirectory||c.targetProject||c.project||state?.project||'')}</div>`
   if(done)body+=`<div id="run-sources">${sourcePanel(c)}</div>`
   else body+=sourcePanel(c)
   body+=pipelinePanel(c)+safetyPanel(c)
   if(c.prompt)body+=`<details><summary>승인한 프롬프트</summary><p class="description">${esc(c.prompt)}</p></details>`
   const showHistory=!review||c.attempts.length>1||c.archived
   body+=cardDialogues(c,showHistory)
   if(showHistory)body+=historyPanel(c)
   if(!active&&primary)body+=primaryFields(primary)
   if(retry){
     form.dataset.context=c.result?'yes':'no'
     body+='<small>수정과 재시도도 초안으로 돌아가요. 다시 대화하고 승인해야 실행돼요.</small>'
     body+=feedback(done?'':c.feedback,done)+workFields(c.engine,c.project,c)+projectFields(c.project,c.access,c)
   }else if(c.status==='doing'||(active&&todo)){
     if(c.feedback)body+=`<div class="history">수정 요청 · ${esc(c.feedback)}</div>`
     if(c.engine==='chat'){
       const room=esc(c.chatName||'연결된 대화')
       const guide=c.dispatch==='blocked'?'계정과 연결된 프로젝트를 확인하고 카드를 다시 저장해 주세요.':
         '자동으로 시작하지 않으면 해당 채팅방에서 “보드 확인해 줘”라고 말해 주세요.'
       body+=`<p class="note">${room} · ${todo?chatStatus(c):'채팅에서 진행 중'}<br>${todo?guide:'결과를 저장하면 완료로 옮겨요.'}</p>`
     }else body+=`<p class="note">${todo?'대기열 순서대로 처리해요.':'AI가 결과를 작성하고 있어요. 작업이 끝나면 이 창에서 바로 볼 수 있어요.'}</p>`
   }
 }
 let foot=button('cancel','닫기')
 if(c.status==='doing'&&c.engine==='chat')foot=button('release-chat','결과 대기 종료','left')+foot
 if(!active)foot+=button('restore',c.diaryAt?'내 검토로 돌리기':'보드로 복원','primary')
 else if(c.status!=='doing'){
   if(!done)foot=button('archive',icon('archive')+'보관','left')+foot
   if(todo)foot+=button('edit',icon('edit')+'수정','primary')
   if(retry)foot+=submit(icon('retry')+(done?'수정 요청':'초안으로 보내기'))
   if(review)foot+=button('complete-review','✓ 확인 완료 · 완료 처리','primary')
   if(done)foot+=button('to-diary',icon('memory')+'다이어리에 넣기','primary')
 }
 show(c.diaryAt?'다이어리 기록':c.archived?'보관된 작업':review?'확인 필요 · '+c.title:done?'내 검토 · 작업 결과':'작업 상세',body,foot,
    retry?values=>action({...params,...values,project:c.project||'',action:'retry'},'대기에 초안을 저장했어요.'):null)
 bindSafety(c)
 if(retry)loadRooms()
 if(c.status==='doing'||todo&&active)watchCard(c)
 if($('to-diary'))$('to-diary').onclick=()=>action({...params,action:'diary'},'오늘의 다이어리에 기록했어요.')
 if($('complete-review'))$('complete-review').onclick=()=>{
   const hasErr=Boolean(c.error&&String(c.error).trim())
   if(hasErr&&!window.confirm('오류가 기록된 카드입니다. 그래도 확인 완료로 처리할까요?'))return
   action({...params,action:'completeReview'},'확인 완료 · 완료 처리했어요.')
 }
 if($('release-chat'))$('release-chat').onclick=()=>{
   if(window.confirm('보드의 결과 대기만 끝내고 확인 필요로 옮길까요? 채팅에서 진행 중인 일은 직접 중단해야 해요.'))
     action({...params,action:'releaseChat'},'결과 대기를 종료했어요.')
 }
 if($('archive'))$('archive').onclick=()=>action({...params,action:'archive'},'보관함으로 옮겼어요.')
 if($('restore'))$('restore').onclick=()=>{
   if(todo&&(primary||c.engine==='chat')){
     if(!data.chat)return toast('이 프로젝트에 작업 채팅방을 먼저 연결해 주세요.')
     if(!window.confirm(`현재 연결된 ${data.chat.name} 채팅방으로 복원할까요?`))return
   }
   action({...params,action:'restore',binding:data.chat?.binding},'작업을 복원했어요.')
 }
 if($('edit'))$('edit').onclick=()=>compose(c)
 if(retry)engineNote()
 bindHistory(c)
}
function settings(){
 if(!data)return
 form.dataset.context='no'
 const ready={gemini:'Antigravity CLI 감지됨',codex:'CLI 감지됨',local:'모델 설정됨'}
 const lines=Object.keys(ready).map(k=>`<div class="version">${provider(k)}<span>${esc(data.models[k])} · ${data.ready[k]?ready[k]:'미설정'}</span></div>`).join('')
 const advice=data.active?'진행 중인 작업은 일시정지해도 끝까지 처리해요.':'워커가 중지됐어요. Start.cmd를 다시 실행하거나 worker.py를 시작하세요.'
 show('보드 설정',`<p class="note">${$('health').textContent} · ${data.interval}초 간격으로 대기열에서 한 건씩 처리해요. ${advice}</p>
 <h3>총괄 매니저가 없는 프로젝트의 기본 AI</h3>${engineFields(defaultEngine())}${lines}
 <small>선택한 기본값은 이 브라우저에 저장돼요. 카드마다 AI를 바꿀 수 있어요.</small>
 <p class="note">작업 보드 상단의 ChatGPT 로그인과 Google 로그인 버튼에서 각 계정을 확인하거나 변경할 수 있어요. 오프라인 모델은 README를 참고하세요.</p>`,cancel+submit('저장'),v=>{
  localStorage.setItem('defaultEngine',v.engine)
  dialog.close()
  toast('기본 AI를 저장했어요.')
 })
 engineNote()
}

document.querySelector('nav').onclick=e=>{
 const b=e.target.closest('[data-page]')
 if(!data||!b)return
 if(diaryPopup.open)diaryPopup.close()
 page=b.dataset.page
 resetFilters()
 render()
}
let draggedDot=null
let stickyDescriptionTarget=null
function hideStickyDescription(){
 const tip=$('sticky-description-tip')
 if(tip)tip.remove()
 stickyDescriptionTarget?.removeAttribute('aria-describedby')
 stickyDescriptionTarget=null
}
function showStickyDescription(card){
 if(draggedDot||!card?.dataset.stickyDescription?.trim()||card===stickyDescriptionTarget)return
 hideStickyDescription()
 const tip=document.createElement('div')
 tip.id='sticky-description-tip'
 tip.className='sticky-description-tip'
 tip.setAttribute('role','tooltip')
 tip.textContent=card.dataset.stickyDescription
 document.body.append(tip)
 const rect=card.getBoundingClientRect(),tipRect=tip.getBoundingClientRect()
 const left=Math.max(12,Math.min(innerWidth-tipRect.width-12,rect.left+(rect.width-tipRect.width)/2))
 const top=rect.bottom+tipRect.height+10<=innerHeight?rect.bottom+8:Math.max(10,rect.top-tipRect.height-8)
 Object.assign(tip.style,{left:left+'px',top:top+'px'})
 stickyDescriptionTarget=card
 card.setAttribute('aria-describedby',tip.id)
}
$('content').addEventListener('pointerover',e=>{
 if(e.pointerType==='touch')return
 const card=e.target.closest('[data-sticky-description]')
 if(card)showStickyDescription(card)
})
$('content').addEventListener('pointerout',e=>{
 const card=e.target.closest('[data-sticky-description]')
 if(card===stickyDescriptionTarget&&!card?.contains(e.relatedTarget))hideStickyDescription()
})
$('content').addEventListener('focusin',e=>{
 const card=e.target.closest('[data-sticky-description]')
 if(card?.matches(':focus-visible'))showStickyDescription(card)
})
$('content').addEventListener('focusout',e=>{if(e.target===stickyDescriptionTarget)hideStickyDescription()})
$('content').addEventListener('pointerdown',hideStickyDescription,true)
window.addEventListener('scroll',hideStickyDescription,true)
window.addEventListener('resize',hideStickyDescription)
let suppressDragClickUntil=0
const dragZoneSelector='[data-dot-drop],[data-priority-drop],[data-sticky-trash-drop]'
function validDotDraft(card){
 return !!card&&card.status==='todo'&&card.stage==='draft'&&!card.archived
}
function layoutRect(el){
 const parent=el.offsetParent
 const base=parent?.getBoundingClientRect()
 const left=(base?.left||0)+(parent?.clientLeft||0)+el.offsetLeft-(parent?.scrollLeft||0)
 const top=(base?.top||0)+(parent?.clientTop||0)+el.offsetTop-(parent?.scrollTop||0)
 return {left,top,right:left+el.offsetWidth,bottom:top+el.offsetHeight,cx:left+el.offsetWidth/2}
}
function insertionBefore(grid,x,y){
 const cards=[...grid.children].filter(el=>el.matches('[data-dot-draft]'))
 if(!cards.length)return null
 const rows=[]
 for(const card of cards){
   const rect=layoutRect(card)
   const last=rows.at(-1)
   if(last&&Math.abs(rect.top-last.top)<20){last.items.push({card,rect});last.bottom=Math.max(last.bottom,rect.bottom)}
   else rows.push({top:rect.top,bottom:rect.bottom,items:[{card,rect}]})
 }
 let i=rows.findIndex((row,index)=>index===rows.length-1||y<(row.bottom+rows[index+1].top)/2)
 if(i<0)i=rows.length-1
 const row=rows[i]
 if(y>row.bottom+12&&i===rows.length-1)return null
 const next=row.items.find(item=>x<item.rect.cx)
 return next?.card||rows[i+1]?.items[0].card||null
}
function animateVacancy(drag,grid,before){
 if(!grid||!drag.spacer)return
 const spacer=drag.spacer
 const nextCard=spacer.nextElementSibling?.matches('[data-dot-draft]')?spacer.nextElementSibling:null
 if(spacer.parentElement===grid&&nextCard===before)return
 const cards=[...$('content').querySelectorAll('[data-dot-draft]')]
 const positions=new Map(cards.map(card=>[card,card.getBoundingClientRect()]))
 for(const animation of drag.motion.values())animation.cancel()
 drag.motion.clear()
 grid.insertBefore(spacer,before)
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return
 for(const card of cards){
  const was=positions.get(card),now=card.getBoundingClientRect()
  const dx=was.left-now.left,dy=was.top-now.top
  if(Math.abs(dx)+Math.abs(dy)>2){
   const animation=card.animate([{translate:dx+'px '+dy+'px'},{translate:'0px 0px'}],{duration:210,easing:'cubic-bezier(.2,.75,.25,1)'})
   drag.motion.set(card,animation)
  }
 }
}
function highlightDotZone(drag){
 const hit=document.elementFromPoint(drag.x,drag.y)
 const zone=hit?.closest(dragZoneSelector)||null
 if(zone!==drag.zone){
   drag.zone?.classList.remove('drop-active')
   zone?.classList.add('drop-active')
   drag.zone=zone
 }
 if(!drag.spacer)return
 if(zone?.dataset.priorityDrop){
   const grid=zone.querySelector('.papers')
   if(!grid)return
   if(hit===drag.spacer&&drag.spacer.parentElement===grid)return
   const before=insertionBefore(grid,drag.x,drag.y)
   animateVacancy(drag,grid,before)
 }else animateVacancy(drag,drag.originParent,drag.originNext?.isConnected?drag.originNext:null)
}
function paintDotLift(drag,dx=0,dy=0){
 const limit=(value,min,max)=>Math.max(min,Math.min(max,value))
 drag.lift.style.left=(drag.x-drag.gripX)+'px'
 drag.lift.style.top=(drag.y-drag.gripY)+'px'
 drag.lift.style.setProperty('--tilt-x',limit(15-dy*.8,-10,27)+'deg')
 drag.lift.style.setProperty('--tilt-y',limit(-dx*.9,-19,19)+'deg')
 drag.lift.style.setProperty('--twist',limit(dx*.22,-8,8)+'deg')
 highlightDotZone(drag)
}
function scrollDotLift(drag){
 if(draggedDot!==drag||!drag.lift)return
 const edge=78
 const speed=drag.y<edge?-Math.ceil((edge-drag.y)/5):drag.y>innerHeight-edge?Math.ceil((drag.y-innerHeight+edge)/5):0
 if(speed){window.scrollBy(0,speed);highlightDotZone(drag)}
 drag.raf=requestAnimationFrame(()=>scrollDotLift(drag))
}
function liftDotPaper(drag){
 const card=drag.el,box=card.getBoundingClientRect()
 if(!card.isConnected)return false
 const spacer=document.createElement('div')
 spacer.className='sticky-vacancy'
 spacer.setAttribute('aria-hidden','true')
 spacer.style.width=card.offsetWidth+'px'
 spacer.style.height=card.offsetHeight+'px'
 const lift=document.createElement('div')
 lift.className='dot-lift'
 lift.setAttribute('aria-hidden','true')
 lift.style.width=card.offsetWidth+'px'
 lift.style.height=card.offsetHeight+'px'
 lift.style.setProperty('--grip-x',drag.gripX+'px')
 lift.style.setProperty('--grip-y',drag.gripY+'px')
 drag.originParent=card.parentElement
 drag.originNext=card.nextElementSibling
 drag.originalBefore=drag.originNext?.dataset.card||null
 drag.motion=new Map()
 drag.zoneHeights=[...document.querySelectorAll('[data-priority-drop]')].map(zone=>({zone,previous:zone.style.minHeight,height:zone.offsetHeight}))
 for(const {zone,height} of drag.zoneHeights)zone.style.minHeight=height+'px'
 card.before(spacer)
 card.classList.add('lifted-sticky')
 lift.append(card)
 document.body.append(lift)
 drag.spacer=spacer
 drag.lift=lift
 document.body.classList.add('dot-dragging')
 try{$('content').setPointerCapture(drag.pointerId)}catch{}
 paintDotLift(drag)
 drag.raf=requestAnimationFrame(()=>scrollDotLift(drag))
 return true
}
function clearDotDrag(land=false){
 const drag=draggedDot
 draggedDot=null
 if(!drag)return null
 if(drag.lift){
   cancelAnimationFrame(drag.raf)
   try{if($('content').hasPointerCapture(drag.pointerId))$('content').releasePointerCapture(drag.pointerId)}catch{}
   drag.el.classList.remove('lifted-sticky')
   for(const animation of drag.motion.values())animation.cancel()
   if(land&&drag.spacer.isConnected)drag.spacer.replaceWith(drag.el)
   else {drag.spacer.remove();drag.originParent.insertBefore(drag.el,drag.originNext?.isConnected?drag.originNext:null)}
   for(const {zone,previous} of drag.zoneHeights)zone.style.minHeight=previous
   drag.lift.remove()
   suppressDragClickUntil=performance.now()+350
 }
 document.body.classList.remove('dot-dragging')
 drag.zone?.classList.remove('drop-active')
 return drag
}
$('content').addEventListener('dragstart',e=>{
 if(e.target.closest('[data-dot-draft]'))e.preventDefault()
})
$('content').addEventListener('pointerdown',e=>{
 const el=e.target.closest('[data-dot-draft]')
 const card=el&&data?.cards.find(c=>c.id===el.dataset.card)
 if(!e.isPrimary||e.button!==0||draggedDot||!validDotDraft(card))return
 const box=el.getBoundingClientRect()
 draggedDot={id:card.id,version:card.version,el,pointerId:e.pointerId,startX:e.clientX,startY:e.clientY,x:e.clientX,y:e.clientY,gripX:e.clientX-box.left,gripY:e.clientY-box.top,zone:null,lift:null}
})
window.addEventListener('pointermove',e=>{
 const drag=draggedDot
 if(!drag||drag.pointerId!==e.pointerId)return
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y
 drag.x=e.clientX;drag.y=e.clientY
 if(!drag.lift){
   if(Math.hypot(drag.x-drag.startX,drag.y-drag.startY)<6)return
   if(!liftDotPaper(drag)){clearDotDrag();return}
 }
 e.preventDefault()
 paintDotLift(drag,dx,dy)
},{passive:false})
window.addEventListener('pointerup',e=>{
 const drag=draggedDot
 if(!drag||drag.pointerId!==e.pointerId)return
 if(!drag.lift){clearDotDrag();return}
 drag.x=e.clientX;drag.y=e.clientY
 highlightDotZone(drag)
 const zone=drag.zone
 const priority=zone?.dataset.priorityDrop
 const approves=zone?.hasAttribute('data-dot-drop')
 const discards=zone?.hasAttribute('data-sticky-trash-drop')
 const card=data.cards.find(c=>c.id===drag.id)
 const valid=zone&&validDotDraft(card)&&card.version===drag.version
 const beforeId=priority?(drag.spacer.nextElementSibling?.dataset.card||null):null
 const changed=valid&&priority&&(Number(priority)!==(card.priority||2)||beforeId!==drag.originalBefore)
 if(changed&&drag.spacer?.parentElement){
   const nextP=Number(priority)
   const targetGrid=drag.spacer.parentElement
   const landedEl=drag.el
   clearDotDrag(true)
   landedEl.classList.remove('card-landed')
   void landedEl.offsetWidth
   landedEl.classList.add('card-landed')
   setTimeout(()=>landedEl.classList.remove('card-landed'),420)
   const group=[...targetGrid.querySelectorAll('[data-dot-draft]')].map(n=>n.dataset.card)
   card.priority=nextP
   for(let i=0;i<group.length;i++){
     const cObj=data.cards.find(x=>x.id===group[i])
     if(cObj){cObj.priority=nextP;cObj.priorityOrder=i}
   }
   const chip=landedEl.querySelector('.priority-chip')
   if(chip)chip.textContent='P'+nextP
   document.querySelectorAll('[data-priority-drop]').forEach(z=>{
     const pNum=z.dataset.priorityDrop
     const papers=z.querySelector('.papers')
     const cnt=z.querySelectorAll('[data-dot-draft]').length
     const b=z.querySelector('header b')
     if(b)b.textContent=String(cnt)
     if(!papers)return
     const empty=papers.querySelector('.priority-empty')
     if(cnt>0&&empty)empty.remove()
     else if(cnt===0&&!empty){
       const div=document.createElement('div')
       div.className='priority-empty'
       div.textContent='여기에 옮겨 우선순위 변경'
       papers.append(div)
     }
   })
   const payload={action:'dotPriority',id:card.id,version:card.version,priority:nextP,beforeId}
   request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},body:JSON.stringify(payload)})
     .then(()=>{etag='';card.version=(card.version||1)+1;toast('포스트잇 순서를 저장했어요.')})
     .catch(()=>refresh(true))
   return
 }
 clearDotDrag(!!changed)
 if(!zone||!dotFocus())return
 if(!valid)return toast('포스트잇 상태가 바뀌었어요. 다시 시도해 주세요.')
 if(priority)return
 if(discards){action({action:'dotTrash',id:card.id,version:card.version},'포스트잇을 휴지통으로 옮겼어요.');return}
 if(approves)action({action:'dotApprove',id:card.id,version:card.version},'실행 승인 완료. AI 매니저 확인 대기 중이에요.')

})
window.addEventListener('pointercancel',e=>{if(draggedDot?.pointerId===e.pointerId)clearDotDrag()})
window.addEventListener('blur',()=>clearDotDrag())
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&draggedDot){e.preventDefault();clearDotDrag()}})
$('content').addEventListener('click',e=>{
 if(e.detail&&performance.now()<suppressDragClickUntil){e.preventDefault();e.stopImmediatePropagation()}
},true)
let paperFrame=0,paperTurning=false
function pageSnapshot(el){
 if(!el)return null
 const style=getComputedStyle(el)
 return {clone:el.cloneNode(true),width:el.offsetWidth,height:el.offsetHeight,padding:style.padding}
}
function sliceFace(snapshot,offset,width,height,back=false){
 const face=document.createElement('div')
 face.className='paper-face'+(back?' paper-back':'')
 const content=snapshot.clone.cloneNode(true)
 content.classList.add('paper-slice-content')
 content.querySelectorAll('[id]').forEach(el=>el.removeAttribute('id'))
 Object.assign(content.style,{width:width+'px',height:height+'px',padding:snapshot.padding,left:-offset+'px',top:'0'})
 face.append(content)
 return face
}
function turnDiaryBook(target){
 const direction=bookTurnDirection(target),sign=direction==='forward'?1:-1
 const before=$('content').querySelector('.full-book')
 const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches
 const oldPage=direction&&before&&!reduced&&innerWidth>740?pageSnapshot(before.querySelector(sign===1?'.book-right':'.book-left')):null
 cancelAnimationFrame(paperFrame)
 paperTurning=false
 turnBook(target)
 renderCards()
 const book=$('content').querySelector('.full-book')
 if(!oldPage||!book)return
 const newPage=book.querySelector(sign===1?'.book-left':'.book-right')
 const backPage=pageSnapshot(newPage)
 if(!backPage)return
 const mesh=document.createElement('div')
 mesh.className='paper-curl-mesh paper-curl-'+direction
 mesh.setAttribute('aria-hidden','true')
 mesh.inert=true
 const count=20,width=oldPage.width,height=oldPage.height,step=width/count
 Object.assign(mesh.style,{height:height+'px',left:'50%',top:'0'})
 const strips=Array.from({length:count},(_,i)=>{
  const strip=document.createElement('div')
  strip.className='paper-curl-strip'
  strip.style.width=(step+.75)+'px'
  strip.style.height=height+'px'
  strip.style.left=-(step+.75)/2+'px'
  const frontIndex=sign===1?i:count-1-i
  const backIndex=count-1-frontIndex
  strip.append(sliceFace(oldPage,frontIndex*step,width,height),sliceFace(backPage,backIndex*step,width,height,true))
  mesh.append(strip)
  return strip
 })
 book.append(mesh)
 paperTurning=true
 const begin=performance.now(),duration=840
 function frame(now){
  if(!mesh.isConnected){paperTurning=false;return}
  const t=Math.min(1,(now-begin)/duration)
  const pose=paperCurlGeometry(t,width,count)
  pose.forEach(({index,x,z,angle})=>{
   const strip=strips[index]
   strip.style.transform='translate3d('+sign*x+'px,0,'+z+'px) rotateY('+(-sign*angle)+'rad)'
   strip.style.setProperty('--paper-shade',String(.025+.14*Math.abs(Math.sin(angle))))
  })
  mesh.dataset.progress=t.toFixed(3)
  if(t<1)paperFrame=requestAnimationFrame(frame)
  else{mesh.remove();paperTurning=false}
 }
 frame(begin)
}
let diaryDetailId=null,diaryDetailData=null,diaryDetailRequest=0,diaryDetailBusy=false,diaryDetailError=''

// Feedback is stored first; Dot receives the explicit chat request copied from the board.
const diaryFeedbackDrafts=new Map(),diaryFeedbackSaving=new Set()
function isStickyDraft(c){return !!c&&c.managerKind==='dot'&&c.status==='todo'&&c.stage==='draft'&&!c.archived}
function feedbackRows(c,sticky,editable=true){
 const notes=(sticky?c.stickyFeedback:c.diaryFeedback)||[]
 return notes.map(n=>{
   const state=n.status==='refined'?(sticky?'기획 반영 완료':'포스트잇 등록 완료'):n.status==='dismissed'?'요청 취소':'가공 대기'
   const buttons=n.status==='pending'&&editable?'<button type="button" data-feedback-copy="'+esc(n.id)+'" data-feedback-card="'+esc(c.id)+'" data-feedback-kind="'+(sticky?'sticky':'diary')+'">요청 복사</button>'+(sticky?' <button type="button" data-feedback-dismiss="'+esc(n.id)+'" data-feedback-card="'+esc(c.id)+'">요청 취소</button>':''):''
   const revision=n.status==='refined'&&sticky?'<details><summary>수정 전후 비교</summary><p><b>이전: '+esc(n.previousTitle)+'</b></p><p>'+esc(n.previousDescription)+'</p><p><b>변경: '+esc(n.refinedTitle)+'</b></p><p>'+esc(n.refinedDescription)+'</p></details>':n.status==='refined'?'<b>후속 포스트잇: '+(relatedCard(n.draftId,c.project)?relationLink('card',n.draftId,n.draftTitle):esc(n.draftTitle))+'</b>':''
   return '<div class="diary-feedback-row"><small>'+esc(stamp(n.created))+' · '+state+'</small><p>'+esc(n.comment)+'</p>'+revision+buttons+'</div>'
 }).join('')
}
function diaryFeedbackPanel(c){
 const sticky=isStickyDraft(c),diary=c&&c.managerKind==='dot'&&c.status==='done'&&c.diaryAt&&!c.diaryTrashedAt
 if((!sticky&&!diary)||!data?.dotManager?.connected)return ''
 const kind=sticky?'sticky':'diary',rows=feedbackRows(c,sticky)
 const title=sticky?'실행 전 기획 피드백':'추가 개선 피드백'
 const hint=sticky?'저장된 요청을 Dot 채팅에 붙여넣으면 기존 포스트잇의 작업명·세부 작업을 수정해요. 미반영 피드백은 실행 승인 전에 처리하거나 취소하세요.':'저장 후 복사된 요청을 Dot 채팅에 붙여넣으면 후속 포스트잇으로 정리돼요. 실행은 별도 승인 후 시작합니다.'
 return `<section class="diary-feedback-panel" data-feedback-panel="${esc(c.id)}" data-feedback-kind="${kind}"><h3>${title}</h3><div class="diary-feedback-history">${rows}</div><textarea rows="2" maxlength="2000" data-feedback-input="${esc(c.id)}" placeholder="개선할 내용을 자유롭게 적어주세요.">${esc(diaryFeedbackDrafts.get(c.id)||'')}</textarea><div class="diary-feedback-actions"><button type="button" class="primary" data-feedback-submit="${esc(c.id)}" ${diaryFeedbackSaving.has(c.id)?'disabled':''}>AI 매니저에게 전달</button><a class="secondary" href="https://chatgpt.com/dots" target="_blank" rel="noopener noreferrer">Dot 대화 열기 ↗</a></div><small>${hint}</small></section>`
}
function feedbackPrompt(cardId,feedbackId,kind){
 if(kind==='sticky')return '[Queueboard 포스트잇 피드백] '+folderName(data.project)+' / 카드 '+cardId+' / 피드백 '+feedbackId+'\n저장한 코멘트를 읽고 기존 포스트잇의 작업명과 구체적인 세부 작업을 수정해줘. 새 카드 생성이나 실행은 하지 마.'
 return '[Queueboard 다이어리 피드백] '+folderName(data.project)+' / 기록 '+cardId+' / 피드백 '+feedbackId+'\n피드백 원문과 완료 결과를 조회해서 작업명과 세부 작업으로 가공하고, 실행하지 말고 후속 포스트잇으로 등록해줘.'
}
async function copyFeedback(cardId,feedbackId,kind){
 const prompt=feedbackPrompt(cardId,feedbackId,kind)
 try{await navigator.clipboard.writeText(prompt);toast('요청 복사 완료. AI 매니저 채팅에 붙여넣어 주세요.')}
 catch{window.prompt('이 요청을 복사해 AI 매니저 채팅에 붙여넣어 주세요.',prompt)}
}
async function handleDiaryFeedback(e){
 const send=e.target.closest('[data-feedback-submit]'),copy=e.target.closest('[data-feedback-copy]'),dismiss=e.target.closest('[data-feedback-dismiss]')
 if(!send&&!copy&&!dismiss)return false
 e.preventDefault();e.stopPropagation()
 if(copy){await copyFeedback(copy.dataset.feedbackCard,copy.dataset.feedbackCopy,copy.dataset.feedbackKind);return true}
 const id=send?.dataset.feedbackSubmit||dismiss.dataset.feedbackCard,card=data.cards.find(c=>c.id===id&&c.project===data.project)
 const kind=send?.closest('[data-feedback-panel]').dataset.feedbackKind||'sticky'
 const input=send?.closest('[data-feedback-panel]').querySelector('[data-feedback-input]')
 const originalDraft=input?.value
 const comment=originalDraft?.trim()
 if(send&&!comment){toast('개선할 내용을 입력해 주세요.');return true}
 if(!card||diaryFeedbackSaving.has(id))return true
 diaryFeedbackSaving.add(id);(send||dismiss).disabled=true
 for(const b of document.querySelectorAll('[data-feedback-submit]'))if(b.dataset.feedbackSubmit===id)b.disabled=true
 try{
  const payload=dismiss?{action:'stickyFeedbackDismiss',id,version:card.version,project:card.project,feedbackId:dismiss.dataset.feedbackDismiss}:{action:kind==='sticky'?'stickyFeedback':'diaryFeedback',id,version:card.version,project:card.project,comment}
  const saved=await request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},body:JSON.stringify(payload)})
  if(send){
   // Do not erase any additional text typed while the save was in flight.
   if((diaryFeedbackDrafts.get(id)??input.value)===originalDraft)syncFeedbackDraft(id,'')
   await copyFeedback(id,saved.feedbackId,kind)
  }
  else toast('기획 피드백 요청을 취소했어요.')
  await refresh(true)
  if(dialog.open&&dialog.dataset.live===id)await openCard(id,true)
 }catch(err){toast(err.message)}
 finally{diaryFeedbackSaving.delete(id);(send||dismiss).disabled=false;document.querySelectorAll('[data-feedback-submit]').forEach(b=>{if(b.dataset.feedbackSubmit===id)b.disabled=false})}
 return true
}
function syncFeedbackDraft(id,value){
 if(value)diaryFeedbackDrafts.set(id,value);else diaryFeedbackDrafts.delete(id)
 for(const field of document.querySelectorAll('[data-feedback-input]'))
  if(field.dataset.feedbackInput===id&&field.value!==value)field.value=value
}
document.addEventListener('input',e=>{if(e.target.matches('[data-feedback-input]'))syncFeedbackDraft(e.target.dataset.feedbackInput,e.target.value)})
document.addEventListener('click',e=>{if(e.target.closest('[data-feedback-submit],[data-feedback-copy],[data-feedback-dismiss]'))handleDiaryFeedback(e)},true)

function diaryBody(c){
 if(c.origin==='manager'){
   const tasks=managerPlan(c,{esc,provider,stamp,linkText},true)
   return '<div class="manager-details"><div class="diary-result-first">'+managerOutcome(c,'result')+'</div>'+screenshotPanel(c)+managerOverview(c)+followupPanel(c)+managerOutcome(c,'checks')+safetyPanel(c)+(tasks?'<section class="plan">'+tasks+'</section>':'')+managerFiles(c.files)+sourcePanel(c)+managerEvents(c.events)+(c.stickyFeedback?.length?'<section class="diary-feedback-panel"><h3>실행 전 기획 수정 이력</h3><div class="diary-feedback-history">'+feedbackRows(c,true,false)+'</div></section>':'')+'</div>'
 }
 const runs=c.attempts||[],latest=runs.at(-1)
 const wikiProj=c.effectiveWorkingDirectory||c.targetProject||c.project||data?.project||''
 return '<section><h3>작업 내용</h3>'+renderWikiText(c.description||'',wikiProj)+'</section>'+
   (c.result||latest?.result?'<section><h3>작업 결과</h3>'+renderWikiText(c.result||latest.result,wikiProj)+'</section>':'')+
   (c.error||latest?.error?'<div class="error">'+esc(c.error||latest.error)+'</div>':'')+
   pipelinePanel(c)+safetyPanel(c)+sourcePanel(c)+managerFiles(c.files)+screenshotPanel(c)+
   runs.slice(0,-1).reverse().map(run=>'<details><summary>'+esc(stamp(run.finished))+' · 이전 결과</summary><div class="result-text">'+renderResult(run.result||run.error||'')+'</div></details>').join('')
}
function diaryTrashPanel(cards){
 const list=cards.filter(c=>c.diaryAt&&c.diaryTrashedAt).sort((a,b)=>b.diaryTrashedAt.localeCompare(a.diaryTrashedAt))
 const rows=list.map(c=>'<div class="trash-entry"><div><strong>'+esc(c.title)+'</strong><small>완료 '+esc(stamp(c.diaryAt))+'</small></div><button type="button" data-diary-restore="'+esc(c.id)+'">복구</button></div>').join('')
 return '<details class="diary-trash" id="diary-trash"><summary>휴지통 <b>'+list.length+'</b></summary><div class="diary-trash-list">'+(rows||'<p>삭제한 완료 기록이 없어요.</p>')+'</div></details>'
}
function findCompletedCard(id){
 if(!id||!data)return null
 return data.cards.find(c=>c.id===id&&(c.project||'')===(data.project||'')&&((c.diaryAt&&!c.diaryTrashedAt)||(c.status==='done'&&!c.archived)))||null
}
function updateDiarySelection(){
 const activeId=diaryPopup.open?diaryPopup.dataset.card:null
 $('content').querySelectorAll('.full-book .entry[data-card], .done-row[data-diary-open]').forEach(row=>{
   const id=row.dataset.card||row.dataset.diaryOpen
   const active=!!activeId&&id===activeId
   row.classList.toggle('diary-selected',active)
   row.setAttribute('aria-pressed',String(active))
 })
}
let diaryPopupMarkup=''
function paintDiaryPopup(card,body,initial=false){
 if(!card||card.id!==diaryPopup.dataset.card){if(diaryPopup.open)diaryPopup.close();return}
 const scroll=$('diary-popup-scroll'),content=$('diary-popup-body'),slot=$('diary-popup-feedback')
 const prior=initial?0:scroll.scrollTop
 $('diary-popup-title').textContent=card.title
 if(initial||diaryPopupMarkup!==body){content.innerHTML=body;diaryPopupMarkup=body}
 const canTrash=Boolean(card.diaryAt&&!card.diaryTrashedAt&&card.status==='done')
 const canAddToDiary=Boolean(!card.diaryAt&&card.status==='done'&&!card.archived)
 $('diary-popup-trash').hidden=!canTrash
 $('diary-popup-to-diary').hidden=!canAddToDiary
 // Keep the actual focused textarea alive during board refreshes; update only its history/status.
 const markup=diaryFeedbackPanel(card)
 const panel=slot.querySelector('[data-feedback-panel]')
 if(initial||!markup||panel?.dataset.feedbackPanel!==card.id){
   slot.innerHTML=markup
 }else{
   const history=panel.querySelector('.diary-feedback-history')
   const rows=feedbackRows(card,false)
   if(history.innerHTML!==rows)history.innerHTML=rows
   const submit=panel.querySelector('[data-feedback-submit]')
   if(submit)submit.disabled=diaryFeedbackSaving.has(card.id)
 }
 scroll.scrollTop=prior
}
function syncDiaryPopup(){
 if(!diaryPopup.open||!diaryPopup.dataset.card)return
 const id=diaryPopup.dataset.card
 const card=findCompletedCard(id)
 if(!card){diaryPopup.close();return}
 if(diaryDetailBusy)return
 const body=diaryDetailError?'<p class="error">'+esc(diaryDetailError)+'</p>':diaryDetailData?.id===id?diaryBody(diaryDetailData):'<p class="diary-placeholder">기록을 불러오는 중…</p>'
 paintDiaryPopup(card,body,false)
}
$('diary-popup-close').onclick=$('diary-popup-dismiss').onclick=()=>diaryPopup.close()
$('diary-popup-trash').onclick=()=>{
 const id=diaryPopup.dataset.card
 const card=data?.cards.find(c=>c.id===id&&(c.project||'')===(data.project||'')&&c.diaryAt&&!c.diaryTrashedAt&&c.status==='done')
 if(!card)return toast('완료 기록 상태가 바뀌었어요. 새로고침해 주세요.')
 if(!window.confirm('선택한 완료 기록을 휴지통으로 옮길까요? 나중에 복구할 수 있어요.'))return
 diaryPopup.close()
 action({action:'diaryTrash',id,version:card.version,project:data.project},'완료 기록을 휴지통으로 옮겼어요.')
}
$('diary-popup-to-diary').onclick=()=>{
 const id=diaryPopup.dataset.card
 const card=data?.cards.find(c=>c.id===id&&(c.project||'')===(data.project||'')&&!c.diaryAt&&c.status==='done'&&!c.archived)
 if(!card)return toast('작업 상태가 바뀌었어요. 새로고침해 주세요.')
 action({action:'diary',id,version:card.version,project:data.project},'오늘의 다이어리에 기록했어요.')
}
diaryPopup.addEventListener('close',()=>{
 if(diaryPopup.open)return
 const id=diaryPopup.dataset.card
 delete diaryPopup.dataset.card
 diaryDetailRequest++;diaryDetailId=null;diaryDetailData=null;diaryDetailBusy=false;diaryDetailError=''
 diaryPopupMarkup=''
 if($('toast').parentElement===diaryPopup)(dialog.open?dialog:document.body).append($('toast'))
 updateDiarySelection()
 if(!dialog.open&&id){
   const opener=Array.from($('content').querySelectorAll('.full-book .entry[data-card], .done-row[data-diary-open]')).find(x=>(x.dataset.card||x.dataset.diaryOpen)===id)
   opener?.focus({preventScroll:true})
 }
})
diaryPopup.addEventListener('click',e=>{
 const rollback=e.target.closest('[data-rollback-card]')
 if(rollback)rollbackClick(rollback.dataset.rollbackCard)
})
function openDiaryRecord(id){
 const record=relatedCard(id,data?.project)
 if(!record?.diaryAt||record.diaryTrashedAt)return toast('원본 완료 기록을 열 수 없습니다.')
 if(dialog.open)dialog.close()
 if(diaryPopup.open)diaryPopup.close()
 for(const key of ['search','role','engine'])$(key).value=''
 page='diary'
 const entries=data.cards.filter(c=>c.project===data.project&&c.diaryAt&&!c.diaryTrashedAt)
 focusBookEntry(entries,record)
 render()
 return openDiaryDetail(id)
}
document.addEventListener('click',e=>{
 const link=e.target.closest('a[data-relation-kind][data-relation-id]')
 if(!link||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return
 e.preventDefault();e.stopPropagation()
 const id=link.dataset.relationId
 if(link.dataset.relationKind==='diary')openDiaryRecord(id)
 else if(relatedCard(id,data?.project)){if(diaryPopup.open)diaryPopup.close();openCard(id)}
},true)
async function openDiaryDetail(id){
 const card=findCompletedCard(id)
 if(!card)return
 if(dialog.open)dialog.close()
 const ticket=++diaryDetailRequest
 diaryDetailId=id;diaryDetailData=null;diaryDetailError='';diaryDetailBusy=true
 diaryPopup.dataset.card=id
 paintDiaryPopup(card,'<p class="diary-placeholder">기록을 불러오는 중…</p>',true)
 if(!diaryPopup.open)diaryPopup.showModal()
 $('diary-popup-scroll').focus({preventScroll:true})
 updateDiarySelection()
 try{
   const record=await request('/api/card/'+id)
   if(ticket!==diaryDetailRequest||diaryDetailId!==id||!diaryPopup.open)return
   diaryDetailData=record
   diaryDetailBusy=false
   paintDiaryPopup(findCompletedCard(id)||record,diaryBody(record),true)
   if(!record.diaryReadAt&&record.diaryAt&&!record.diaryTrashedAt&&(data.project||'')===(record.project||'')){
     try{
       await request('/api/action',{method:'POST',headers:{'Content-Type':'application/json','X-Queueboard':'1'},body:JSON.stringify({action:'diaryRead',id,version:record.version,project:record.project})})
       if(ticket===diaryDetailRequest&&diaryDetailId===id)await refresh(true)
     }catch(e){toast('확인 상태를 저장하지 못했어요. 기록을 다시 열어주세요.')}
   }
 }catch(e){
   if(ticket===diaryDetailRequest){
     diaryDetailError=e.message
     diaryDetailBusy=false
     syncDiaryPopup()
   }
 }
}
$('content').onclick=e=>{
 if(e.target.closest('a[href]'))return
 const rollback=e.target.closest('[data-rollback-card]')
 if(rollback){rollbackClick(rollback.dataset.rollbackCard);return}
 const stickyRestore=e.target.closest('[data-sticky-restore]')
 if(stickyRestore){const card=data.cards.find(c=>c.id===stickyRestore.dataset.stickyRestore&&c.project===data.project&&c.stage==='trashed');if(card)action({action:'dotRestore',id:card.id,version:card.version},'포스트잇을 복구했어요.');return}
 const restore=page==='diary'&&e.target.closest('[data-diary-restore]')
 if(restore){
  const id=restore.dataset.diaryRestore
  const card=data.cards.find(c=>c.id===id&&c.project===data.project&&c.diaryAt&&c.status==='done')
  if(!card)return toast('완료 기록 상태가 바뀌었어요. 새로고침해 주세요.')
  action({action:'diaryRestore',id,version:card.version,project:data.project},'완료 기록을 복구했어요.')
  return
 }
 const diaryOpen=e.target.closest('[data-diary-open]')
 if(diaryOpen){openDiaryDetail(diaryOpen.dataset.diaryOpen);return}
 const entry=page==='diary'&&e.target.closest('.full-book .entry[data-card]')
 if(entry){openDiaryDetail(entry.dataset.card);return}
 const book=e.target.closest('[data-book]')?.dataset.book
 if(book){
   if(book==='open'){page='diary';render()}
   else turnDiaryBook(book)
   return
 }
 const sortBtn=e.target.closest('[data-sticky-sort]')
 if(sortBtn){window._stickySortByPriority=!window._stickySortByPriority;renderCards();return}
 const workBtn=e.target.closest('[data-work-select]')
 if(workBtn){window._selectedWorkId=workBtn.dataset.workSelect;renderCards();return}
 const el=e.target.closest('[data-card],[data-role],[data-add]')
 if(!el)return
 if(el.dataset.card)openCard(el.dataset.card)
 else if(el.dataset.role)editRole(roleBy(el.dataset.role))
 else if(!dotFocus())compose()
}
$('content').onkeydown=e=>{
 if((e.key==='Enter'||e.key===' ')&&e.target.matches('article[data-card],article[data-role]')){
  e.preventDefault()
  e.target.click()
 }
}
$('dot-mode').onclick=()=>{if(data?.dotManager?.connected){legacyView=!legacyView;page='board';resetFilters();render()}}
$('new').onclick=()=>{if(data&&!dotFocus())page==='roles'?editRole():compose()}
$('new-chat').onclick=()=>{if(data?.chat)compose(undefined,true)}
$('close').onclick=()=>dialog.close()
dialog.onclose=()=>{
 if(dialog.open)return
 delete dialog.dataset.live
 cardRequest++
 document.body.append($('toast'))
}
form.onchange=e=>{if(['engine','binding'].includes(e.target.name))engineNote()}
$('clear').onclick=resetFilters
$('project').onclick=projectDialog
$('memory').onclick=memoryDialog
$('settings').onclick=$('worker').onclick=settings
for(const engine of ['codex','gemini'])$(engine+'-login').onclick=()=>accountDialog(engine)
$('pause').onclick=()=>{
 if(!data?.active)return settings()
 action({action:'pause',paused:!data.paused},data.paused?'워커를 재개했어요.':'다음 작업부터 대기해요.')
}
$('search').oninput=renderCards
$('role').onchange=$('engine').onchange=renderCards
document.addEventListener('keydown',e=>{
 if(!dialog.open&&!diaryPopup.open&&e.key==='/'&&page!=='roles'&&e.target!==$('search')){
  e.preventDefault()
  $('search').focus()
 }
})
document.addEventListener('click',e=>{
 const btn=e.target.closest('[data-open-local]')
 if(!btn)return
 fetch('/api/open-local',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:btn.dataset.openLocal})})
})
refresh()
setInterval(()=>refresh(),1800)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh(true)})
