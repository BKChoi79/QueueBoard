let month,selected=0,leaf=0
const two=n=>String(n).padStart(2,'0')
const monthKey=d=>d.getFullYear()*12+d.getMonth()
export function bookTurnDirection(target){
 if(target==='next'||target==='leaf1')return 'forward'
 if(target==='previous'||target==='leaf-1')return 'backward'
 return null
}
export function paperCurlGeometry(progress,width,count=18){
 const p=Math.max(0,Math.min(1,progress))
 const eased=p*p*(3-2*p)
 const curl=1.65*Math.sin(Math.PI*p)
 const step=width/count
 let x=0,z=0
 return Array.from({length:count},(_,i)=>{
  const u=(i+.5)/count
  const angle=Math.max(0,Math.min(Math.PI,Math.PI*eased+curl*(u-.42)))
  const dx=Math.cos(angle)*step,dz=Math.sin(angle)*step
  const segment={index:i,x:x+dx/2,z:z+dz/2,angle}
  x+=dx;z+=dz
  return segment
 })
}
export function turnBook(target){
 if(target==='today')month=monthKey(new Date())
 if(target==='previous')month--
 if(target==='next')month++
 if(target.startsWith('day'))selected=Number(target.slice(3))===selected?0:Number(target.slice(3))
 else if(!target.startsWith('leaf'))selected=0
 leaf=target.startsWith('leaf')?Math.max(0,leaf+Number(target.slice(4))):0
}
export function resetBook(date){
 month=monthKey(new Date(date||Date.now()))
 selected=leaf=0
}
// A linked record opens on its original day and the leaf where it appears.
export function focusBookEntry(entries,entry){
 const date=new Date(entry.diaryAt)
 if(Number.isNaN(+date))return
 month=monthKey(date);selected=date.getDate()
 const list=entries.filter(c=>{
  const d=new Date(c.diaryAt)
  return monthKey(d)===month&&d.getDate()===selected
 }).sort((a,b)=>b.diaryAt.localeCompare(a.diaryAt))
 leaf=Math.max(0,Math.floor(list.findIndex(c=>c.id===entry.id)/9))
}
function calendar(year,m,entries){
 const start=new Date(year,m,1).getDay()
 const length=new Date(year,m+1,0).getDate()
 const today=new Date()
 const marked=new Set(entries.map(c=>new Date(c.diaryAt).getDate()))
 const unread=new Set(entries.filter(c=>!c.diaryReadAt).map(c=>new Date(c.diaryAt).getDate()))
 const headers='일월화수목금토'.split('').map(day=>`<span>${day}</span>`).join('')
 let html=headers+'<i></i>'.repeat(start)
 for(let n=1;n<=length;n++){
   const now=monthKey(today)===month&&today.getDate()===n
   const active=selected===n?'selected':now?'today':''
   const logged=marked.has(n)
   html+=`<button type="button" data-book="day${n}" aria-pressed="${selected===n}" class="${active} ${logged?'logged':''} ${unread.has(n)?'diary-day-unread':''}" ${logged?'':'disabled'} title="${m+1}월 ${n}일${logged?' 기록 보기':''}">${n}</button>`
 }
 return `<div class="calendar">${html}</div>`
}
function diary(entries,project,full,esc,icon){
 if(month==null)resetBook()
 const y=Math.floor(month/12),m=month%12
 const matching=entries.filter(c=>monthKey(new Date(c.diaryAt))===month)
 const list=matching.filter(c=>!selected||new Date(c.diaryAt).getDate()===selected).sort((a,b)=>b.diaryAt.localeCompare(a.diaryAt))
 const size=full?9:5
 const pages=Math.max(1,Math.ceil(list.length/size))
 leaf=Math.min(leaf,pages-1)
 const rows=list.slice(leaf*size,(leaf+1)*size).map(c=>{
   const date=new Date(c.diaryAt)
   const manager=c.origin==='manager'
   const label=manager?'총괄 채팅 · '+c.title:c.title
   const eng=(c.engine||'gemini').toLowerCase()
   const engLabel=eng==='codex'?'Codex':eng==='dot'?'Dot':'Gemini'
   return `<button type="button" class="entry ${c.diaryReadAt?'':'diary-entry-unread'}" data-card="${esc(c.id)}" title="${esc(label)}${c.diaryReadAt?'':' · 미확인'}">
     <time>${two(date.getMonth()+1)}.${two(date.getDate())}</time><span>${esc(c.title)}</span><b class="engine-chip engine-${esc(eng)}">${engLabel}</b>${c.followupSource?'<b class="followup-badge">피드백 반영</b>':''}${icon(manager?'chat':'check')}</button>`
 }).join('')
 const empty=`<div class="blank-pages"><span class="stamp">${icon('done')} CHECKED</span>
 <p>${entries.length?'이달에 보관한 기록이 없어요.':'검토를 마친 작업을 여기에 모아요.'}</p></div>`
 const pager=pages===1?'':`<div class="leaf"><button type="button" aria-label="이전 장" data-book="leaf-1" ${leaf===0?'disabled':''}>‹</button>${leaf+1} / ${pages}<button type="button" aria-label="다음 장" data-book="leaf1" ${leaf===pages-1?'disabled':''}>›</button></div>`
 return `<section class="book ${full?'full-book':''}" aria-label="작업 다이어리">
 <button class="ribbon" type="button" data-book="today" title="이번 달로 이동">TODAY</button>
 <div class="book-left">
   <div class="edition"><span>№ ${two(m+1)}</span> ${y} &nbsp; / &nbsp; WORK LOG</div>
   <h2>WORK DIARY</h2>
   <div class="month-nav"><button type="button" aria-label="이전 달" data-book="previous">‹</button><strong>${y}년 ${m+1}월</strong><button type="button" aria-label="다음 달" data-book="next">›</button></div>
   ${calendar(y,m,matching)}
 </div>
 <div class="book-right">
   <div class="book-title"><button data-book="${full?'today':'open'}" type="button" title="${full?'이번 달 기록':'전체 다이어리 열기'}">${selected?selected+'일 기록':'완료 기록'} ${icon('memory')}</button><b>${two(list.length)}</b></div>
   <div class="entries">${rows||empty}</div>
   ${pager}<div class="folio">${two(leaf+1)} &nbsp; / &nbsp; ${y}</div>
 </div>
 <span class="label-tag"><strong>HELLO</strong><small>MY PROJECT IS</small><em>${esc(project)}</em></span>
 </section>`
}
function title(i,name,count){
 return `<div class="lane-heading"><span>${two(i)}</span><h2>${name}</h2><b>${count}</b></div>`
}
function stickyImage(c,{esc}){
 const images=c.attachments||[]
 if(!images.length)return ''
 const image=images[0],url='/api/attachment/'+encodeURIComponent(c.id)+'/'+encodeURIComponent(image.id)
 return '<span class="sticky-attachment"><img src="'+esc(url)+'" alt="" loading="lazy" draggable="false"><span>첨부 '+images.length+'장</span></span>'
}
function followupBadge(c,{esc},showOrigin=false){
 const origin=c.followupSource
 if(!origin)return ''
 return '<span class="followup-mark"><b class="followup-badge">피드백 반영</b>'+(showOrigin&&origin.title?'<span class="followup-origin" title="'+esc(origin.title)+'">원본: '+esc(origin.title)+'</span>':'')+'</span>'
}
function note(c,i,kit){
 const {esc,provider,queueLabel,roleBy}=kit
 const pendingFeedback=(c.stickyFeedback||[]).filter(n=>n.status==="pending").length
 const color=({design:'butter',dev:'sky',plan:'mint',analysis:'lavender',write:'peach',test:'rose'})[c.role]||'butter'
 const pNum=c.priority||2
 return `<button type="button" data-card="${c.id}" ${c.status==='todo'&&c.stage==='draft'?'draggable="false" data-dot-draft="1"':''} class="sticky ${color}" aria-label="${esc(c.title)}" data-sticky-description="${esc(c.feedback||c.description||'')}">
   <span class="paper-top">${esc(roleBy(c.role).name)} <span class="sticky-badges"><span class="priority-chip p${pNum}">P${pNum}</span><span class="engine-chip engine-${esc(c.engine||'gemini')}">${c.engine==='codex'?'Codex':c.engine==='dot'?'Dot':'Gemini'}</span></span></span>
   <strong>${esc(c.title)}</strong>${followupBadge(c,kit,true)}${stickyImage(c,kit)}<span class="note-body">${esc(c.feedback||c.description)}</span>
   <span class="paper-bottom">${pendingFeedback?("기획 피드백 "+pendingFeedback+"건 · "):""}${c.managerKind==='dot'?'실행 승인 대기':queueLabel(c)}${c.sourceCount?` · 근거 ${Number(c.sourceCount)}건`:''}<span>↗</span></span></button>`
}
function managerTask(task,{esc,provider,stamp,linkText=esc},detail){
 const states={pending:'대기',running:'진행 중',done:'완료',failed:'실패'}
 const caption=`<span class="manager-assignment"><b>${esc(task.assignee)}</b> · ${esc(task.title)}</span>
   <span class="manager-state" data-state="${esc(task.status)}">${esc(states[task.status])}</span>`
 if(!detail)return `<span class="manager-task">${caption}</span>`
 const start=task.started?` · 시작 ${stamp(task.started)}`:''
 const end=task.finished?` · 종료 ${stamp(task.finished)}`:''
 const result=task.result?`<p>${linkText(task.result)}</p>`:''
 return `<div class="manager-task">${caption}
   <small>${provider(task.engine)}${start}${end}</small>${result}</div>`
}
export function managerPlan(c,kit,detail=false){
 const tasks=c.pipeline?.tasks
 if(!tasks?.length)return ''
 const count=tasks.filter(t=>t.status==='done').length
 const rows=tasks.map(t=>managerTask(t,kit,detail)).join('')
 return `<span class="manager-count">담당 작업 <progress max="${tasks.length}" value="${count}" aria-label="완료된 담당 작업"></progress>
   <b>${count}/${tasks.length} 완료</b></span>${rows}`
}
function managerTicket(c,kit){
 const {esc,icon,elapsed}=kit
 const review=c.status==='review'
 const waiting=c.status==='todo'&&c.stage==='queued'
 const message=c.message?`<span class="manager-message">${esc(c.message)}</span>`:''
 return `<button type="button" data-card="${esc(c.id)}" class="ticket manager-ticket ${review?'attention':''}">
   <span class="manager-tag">${icon('chat')}${esc(c.chatName||'총괄 채팅')} <time>${elapsed(c.updated)}</time><b>${review?'확인 필요':waiting?'승인됨 · 실행 대기':'진행 중'}</b></span>
   <strong>${esc(c.title)}</strong>${followupBadge(c,kit,true)}${message}${stickyImage(c,kit)}${managerPlan(c,kit)}</button>`
}
function ticket(c,i,pipeline,kit){
 if(c.origin==='manager')return managerTicket(c,kit)
 const {esc,icon,provider,queueLabel,elapsed}=kit
 const bad=c.status==='review'
 const plan=c.pipeline
 const tally=plan?.tasks.filter(t=>t.status==='done').length
 const phases={planning:'분배 중',delegated:'분배 완료',running:`진행 ${tally}/${plan?.tasks.length}`,reviewing:'검수 중'}
 const live=phases[plan?.phase]||'진행 중'
 const label=!pipeline?(bad?'확인 필요':'검토하기'):c.status==='doing'?live:queueLabel(c,i)
 return `<button type="button" data-card="${c.id}" aria-label="${esc(c.title)}" class="ticket ${bad?'attention':''}">
 <span class="serial">${pipeline?two(i+1):icon(bad?'review':'check')}</span>
 <span class="ticket-copy"><strong>${esc(c.title)}</strong><small>${provider(c.engine)} · ${elapsed(c.updated)}${c.sourceCount?` · 근거 ${Number(c.sourceCount)}`:''}</small></span>
 <span class="ticket-mark">${label}</span></button>`
}
export function buildDotHandoff(title,description,project,extra='',access='read'){
 const name=String(title||'').trim(), body=String(description||'').trim(), more=String(extra||'').trim()
 if(!name)throw new Error('포스트잇 제목을 입력해 주세요.')
 return ['[Queueboard · '+String(project||'프로젝트')+' 작업 요청]', '작업명: '+name, '파일 권한: '+(access==='write'?'해당 요청 범위의 파일 수정 허용':'읽기 전용 (파일 수정 금지)'),
   body?'상세 요청:\n'+body:'',more?'추가 요청:\n'+more:''].filter(Boolean).join('\n\n')
}
export function decisionInbox(cards,kit,manager){
 const {esc,icon}=kit
 const rank=c=>c.status==='review'?0:c.stage==='question'?1:c.stage==='ready'?2:3
 const pending=cards.filter(c=>!c.archived&&!c.diaryAt&&
    (c.status==='review'||(c.status==='todo'&&['question','ready'].includes(c.stage))))
    .sort((a,b)=>rank(a)-rank(b)||String(a.updated).localeCompare(String(b.updated)))
 const rows=pending.map(c=>{
   const hasErr=Boolean(c.error&&String(c.error).trim())
   const type=c.status==='review'?(hasErr?'오류 확인':'최종 확인 대기'):c.stage==='question'?'답변 필요':'기획 승인'
   const message=c.decision?.question||c.decisionPreview||c.error||c.message||c.description||''
   const options=c.decision?.options?.map((o,i)=>
      '<span class="decision-option">'+esc(o.label)+(c.decision.recommended===i?' <b>추천</b>':'')+(o.detail?' · '+esc(o.detail):'')+'</span>').join('')||''
   return '<button class="decision-card" type="button" data-card="'+esc(c.id)+'"><span class="decision-kind">'+esc(type)+'</span><strong>'+esc(c.title)+'</strong><span class="decision-copy">'+esc(message)+'</span>'+options+
     '<small>'+esc(c.chatName||'기존 작업 카드')+' · '+(c.managerKind==='dot'?'AI 매니저 채팅에서 응답':'카드에서 확인')+'</small></button>'
 }).join('')
 return '<section class="decision-inbox" aria-label="의사결정함"><div class="decision-head"><h2>'+icon('review')+' 의사결정함 <b>'+pending.length+'</b></h2><span>'+ (manager?.connected?esc(manager.name)+' · 연결됨':'총괄 매니저')+'</span></div>'+
   (rows?'<div class="decision-grid">'+rows+'</div>':'<p class="decision-empty">지금 판단이 필요한 작업이 없어요.</p>')+'</section>'
}
function stickyTrashPanel(cards,{esc,icon}){
 const discarded=cards.filter(c=>c.managerKind==='dot'&&c.status==='todo'&&c.stage==='trashed'&&c.stickyTrashedAt).sort((a,b)=>b.stickyTrashedAt.localeCompare(a.stickyTrashedAt))
 const rows=discarded.map(c=>'<div class="sticky-trash-row"><div><strong>'+esc(c.title)+'</strong><small>P'+(c.priority||2)+' · 폐기한 기획</small></div><button type="button" data-sticky-restore="'+esc(c.id)+'">복구</button></div>').join('')
 return '<section class="sticky-trash-panel" aria-label="포스트잇 휴지통"><div class="sticky-trash-drop" data-sticky-trash-drop="1"><span class="bin-illustration" aria-hidden="true"><i></i></span><div><strong>포스트잇 휴지통 <b>'+discarded.length+'</b></strong><span>필요 없는 기획을 여기에 버리세요. 실행 중인 작업은 보호됩니다.</span></div></div><details id="sticky-trash-list"><summary>버린 포스트잇 보기 · '+discarded.length+'</summary><div class="sticky-trash-list">'+(rows||'<p>버린 포스트잇이 없어요.</p>')+'</div></details></section>'
}
function miniDiaryPanel(cards,entries,calMonth,calDate,kit){
 const {esc}=kit
 const map=new Map()
 for(const c of [...entries,...cards.filter(x=>x.status==='done'&&!x.archived)]){
   if(!map.has(c.id))map.set(c.id,c)
 }
 const doneList=[...map.values()].sort((a,b)=>String(b.diaryAt||b.updated||'').localeCompare(String(a.diaryAt||a.updated||'')))
 const dateOf=c=>{
   const raw=c.diaryAt||c.updated||''
   const d=new Date(raw)
   if(Number.isNaN(d.getTime()))return ''
   return `${d.getFullYear()}-${two(d.getMonth()+1)}-${two(d.getDate())}`
 }
 const countByDay={}
 for(const c of doneList){const k=dateOf(c);if(k)countByDay[k]=(countByDay[k]||0)+1}
 const now=new Date()
 const [y,m]=(calMonth&&/^\d{4}-\d{2}$/.test(calMonth))?calMonth.split('-').map(Number):[now.getFullYear(),now.getMonth()+1]
 const firstDow=new Date(y,m-1,1).getDay()
 const lastDay=new Date(y,m,0).getDate()
 const prevD=new Date(y,m-2,1), nextD=new Date(y,m,1)
 const prevM=`${prevD.getFullYear()}-${two(prevD.getMonth()+1)}`
 const nextM=`${nextD.getFullYear()}-${two(nextD.getMonth()+1)}`
 const cells=[]
 for(let i=0;i<firstDow;i++)cells.push('<span class="cal-empty"></span>')
 for(let d=1;d<=lastDay;d++){
   const key=`${y}-${two(m)}-${two(d)}`
   const cnt=countByDay[key]||0
   const cls='cal-day'+(cnt?' has-done':'')+(calDate===key?' selected':'')
   cells.push(`<button type="button" class="${cls}" data-cal-day="${key}" title="${cnt?cnt+'건 완료':''}">${d}${cnt?'<i></i>':''}</button>`)
 }
 const filtered=calDate?doneList.filter(c=>dateOf(c)===calDate):doneList
 const rows=filtered.slice(0,30).map(c=>`<button type="button" class="done-row" data-card="${esc(c.id)}">
   <span class="done-check">✓</span><span class="done-title">${esc(c.title)}</span><span class="done-date">${dateOf(c).slice(5)}</span></button>`).join('')
 return `<div class="mini-diary">
   <div class="mini-cal">
     <div class="cal-head">
       <button type="button" class="cal-nav" data-cal-month="${prevM}">◀</button>
       <strong>${y}.${two(m)}</strong>
       <button type="button" class="cal-nav" data-cal-month="${nextM}">▶</button>
       <button type="button" class="cal-all${!calDate?' active':''}" data-cal-day="">전체</button>
     </div>
     <div class="cal-dow"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div>
     <div class="cal-grid">${cells.join('')}</div>
   </div>
   <div class="done-head"><strong>${calDate?calDate+' 완료':'최근 완료'}</strong><span>${filtered.length}건</span></div>
   <div class="done-list">${rows||'<div class="done-empty">완료된 작업이 없어요.</div>'}</div>
 </div>`
}
export function renderDesk(cards,entries,project,full,kit,decisionCards=cards,manager=null,focus=false,selectedWorkId='',calMonth='',calDate='',sortByPriority=false){
 const {esc,icon}=kit
 const byPosition=(a,b)=>a.position-b.position
 const newest=(a,b)=>b.updated.localeCompare(a.updated)
 const byActivity=(a,b)=>{
   const first=a.origin==='manager',second=b.origin==='manager'
   if(first!==second)return first?-1:1
   return first?newest(a,b):byPosition(a,b)
 }
 const journal=diary(entries,project,full,esc,icon)
 if(full)return journal
 const drafts=cards.filter(c=>c.status==='todo'&&c.stage!=='queued').sort(newest)
 const queue=cards.filter(c=>c.status==='todo'&&c.stage==='queued').sort(byPosition)
 const active=cards.filter(c=>c.status==='doing').sort(byActivity)
 const returned=cards.filter(c=>c.status==='done'||c.status==='review').sort(newest)
 const add=focus?(drafts.length?'':'<div class="waiting-note">AI 매니저과 합의한 기획이 여기에 놓여요.</div>'):`<button type="button" data-add class="${drafts.length?'more-paper':'sticky butter fresh'}">${icon('plus')}<strong>포스트잇 붙이기</strong></button>`
 const work=[...active,...queue].map((c,i)=>ticket(c,c.status==='todo'?i-active.length:i,true,kit)).join('')
 const items=returned.map((c,i)=>ticket(c,i,false,kit)).join('')
 const emptyWork=`<div class="slip-empty">${icon('count')}<span>승인한 작업이 여기에 놓여요.</span></div>`
 const emptyResult=`<div class="slip-empty">${icon('archive')}<span>작업이 끝나면 여기로 돌아와요.</span></div>`
 const sortedDrafts=sortByPriority
   ? [...drafts].sort((a,b)=>(a.priority||2)-(b.priority||2)||newest(a,b))
   : drafts
 const sortBtn=`<button type="button" class="sticky-sort-btn${sortByPriority?' active':''}" data-sticky-sort="1">${sortByPriority?'✓ 우선순위 정렬됨 (P1→P3)':'⇅ 우선순위 정렬'}</button>`
 const unifiedBoard=`<div class="sticky-board-grid">${sortedDrafts.map((c,i)=>note(c,i,kit)).join('')||'<div class="priority-empty">포스트잇이 없습니다.</div>'}</div>`
 const workList=[...active,...queue]
 const selectedWork=workList.find(c=>c.id===selectedWorkId)||workList[0]||null
 const workDetailHtml=selectedWork
   ? `<div class="work-detail" aria-label="작업 상세">
        <div class="work-detail-head">
          <span class="work-status-pill ${esc(selectedWork.status)}">${selectedWork.status==='doing'?'진행 중':'실행 대기'}</span>
          <strong>${esc(selectedWork.title)}</strong>
          <button type="button" class="work-open-btn" data-card="${esc(selectedWork.id)}">상세/편집</button>
        </div>
        <div class="work-detail-meta">${esc(kit.roleBy(selectedWork.role)?.name||selectedWork.role||'일반')} · ${esc(selectedWork.agentName||(selectedWork.managerKind==='dot'||selectedWork.engine==='dot'||selectedWork.engine==='chat'?'Dot':selectedWork.engine==='codex'?'Codex':'Gemini'))}${selectedWork.updated?' · '+esc(kit.elapsed(selectedWork.updated)):''}</div>
        ${selectedWork.status==='doing'?`<div class="work-progress-box">
          <div class="work-progress-head"><span>${esc(selectedWork.liveStep||'실행 중')}</span><b>${selectedWork.progress!=null?Number(selectedWork.progress)+'%':'실행 중'}</b></div>
          ${selectedWork.progress!=null?`<progress max="100" value="${Number(selectedWork.progress)}"></progress>`:`<progress aria-label="실행 중"></progress>`}
        </div>`:''}
        <div class="work-detail-body">${esc(selectedWork.description||'설명이 없습니다.')}</div>
        ${(selectedWork.attachments?.length)?`<div class="work-thumbs">${selectedWork.attachments.map(img=>`<a href="/api/attachment/${encodeURIComponent(selectedWork.id)}/${encodeURIComponent(img.id)}" target="_blank" rel="noopener"><img src="/api/attachment/${encodeURIComponent(selectedWork.id)}/${encodeURIComponent(img.id)}" alt="${esc(img.name||'첨부 이미지')}"></a>`).join('')}</div>`:''}
        ${selectedWork.result?`<div class="work-detail-result"><b>결과</b><p>${esc(selectedWork.result)}</p></div>`:''}
      </div>`
   : `<div class="work-detail work-detail-empty">하단 작업 목록에서 항목을 클릭하면 상세 내용이 여기에 표시됩니다.</div>`
 const workRowsHtml=workList.map((c,i)=>{
   const sel=selectedWork&&c.id===selectedWork.id?' selected':''
   const hasPct=c.progress!=null&&c.progress!==''
   const st=c.status==='doing'?(hasPct?`${c.progress}%`:'실행 중'):'대기'
   const isDot=c.managerKind==='dot'||c.engine==='dot'||c.engine==='chat'
   const engCls=isDot?'dot':c.engine==='codex'?'codex':'gemini'
   const agentLabel=c.agentName?c.agentName.split(' (')[0]:(isDot?'Dot':c.engine==='codex'?'Codex':'Gemini')
   const agentTag=`<span class="work-agent-tag ${engCls}">${esc(agentLabel)}</span>`
   const stepSub=c.status==='doing'&&c.liveStep?`<span class="work-row-step">${esc(c.liveStep)}</span>`:''
   return `<button type="button" class="work-row${sel}" data-work-select="${esc(c.id)}">
     <span class="work-idx">${two(i+1)}</span>
     <span class="work-dot ${esc(c.status)}"></span>
     <span class="work-row-main"><span class="work-row-title">${esc(c.title)}</span>${stepSub}</span>
     ${agentTag}
     <span class="work-row-state">${st}</span>
   </button>`
 }).join('')
 if(focus)return `<div class="focus-desk">
 <section class="focus-ideas" aria-label="포스트잇 보드"><div class="focus-title"><h2>포스트잇 보드 <b>${drafts.length}</b></h2><div class="focus-title-actions">${sortBtn}${drafts.length?`<button type="button" id="approve-all" class="approve-all-btn">전체 승인 (${drafts.length}개)</button>`:''}</div></div>
 <div class="role-legend"><span class="legend-item"><i class="butter"></i>디자인</span><span class="legend-item"><i class="sky"></i>개발</span><span class="legend-item"><i class="mint"></i>기획</span><span class="legend-item"><i class="lavender"></i>분석</span><span class="legend-item"><i class="peach"></i>문서</span><span class="legend-item"><i class="rose"></i>QA</span></div>
 ${unifiedBoard}${stickyTrashPanel(decisionCards,kit)}</section>
 <div class="focus-lower"><section class="focus-pipeline" data-dot-drop="1" aria-label="작업 파이프라인">
 <div class="focus-title"><h2>작업 파이프라인 <b>${active.length+queue.length}</b></h2><span>포스트잇 드롭으로 실행 승인</span></div>
 <div class="clip-board"><div class="clipboard-sheet"><div class="queue-info"><span>승인 대기열 <b>${two(queue.length)}</b></span><span>진행 중 <b>${two(active.length)}</b></span></div>
 <div class="drop-hint">${icon('plus')} 실행할 포스트잇을 여기에 놓으세요.</div>${workDetailHtml}<div class="work-list">${workRowsHtml||emptyWork}</div></div></div>
 </section><section class="focus-review" aria-label="의사결정함 및 완료">
 ${decisionInbox(decisionCards,kit,manager)}${miniDiaryPanel(cards,entries,calMonth,calDate,kit)}</section></div></div>`
 return decisionInbox(decisionCards,kit,manager)+`<div class="lanes">
 <section class="lane ideas" aria-label="포스트잇"><div class="lane-heading"><h2><b>01</b> 포스트잇</h2><span class="count">${drafts.length}</span>${sortBtn}</div>
    ${unifiedBoard}${add}</section>
 <section class="lane process" data-dot-drop="1" aria-label="작업 파이프라인">${title(2,'작업 파이프라인',active.length+queue.length)}
   <div class="clip-board"><div class="metal"></div><div class="clipboard-sheet">
    <div class="queue-info"><span>실행 대기 <b>${two(queue.length)}</b></span><span>진행 중 <b>${two(active.length)}</b></span></div>
    ${workDetailHtml}
    <div class="work-list" aria-label="작업 목록">${workRowsHtml||emptyWork}</div></div></div></section>
 <section class="lane diary-lane" aria-label="완료 다이어리">${title(3,'완료 다이어리',cards.filter(c=>c.status==='done'&&!c.archived).length)}
   ${miniDiaryPanel(cards,entries,calMonth,calDate,kit)}</section>
 </div>`
}
