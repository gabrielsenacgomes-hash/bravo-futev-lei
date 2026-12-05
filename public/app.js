'use strict';
const $ = id => document.getElementById(id);
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digits = value => String(value || '').replace(/\D/g, '');
function today() { const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()); const p=Object.fromEntries(parts.map(x=>[x.type,x.value])); return `${p.year}-${p.month}-${p.day}`; }
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : 'Não informado';
let students = [], studentHistory = [], debtors = [], dataVersion;
let revenueVisible = false;
const defaultMessageTemplate = 'Olá, {nome}! Aqui é da Bravo Futevôlei. Estou entrando em contato sobre seu plano {plano}, com vencimento em {vencimento}. O valor do plano é {valor}. Como posso ajudar?';
let whatsappMessageTemplates = [defaultMessageTemplate, '', '', ''];
let whatsappMessageTemplate = defaultMessageTemplate;
function loginView(){students=[];studentHistory=[];debtors=[];$('rows').replaceChildren();$('dueRows').replaceChildren();$('feedbackRows').replaceChildren();$('debtorRows').replaceChildren(); $('dashboard').hidden=true; $('logout').hidden=true; $('loginView').hidden=false; $('loading').hidden=true; $('studentDialog').close();$('whatsappDialog').close();}
async function api(path, options){const response=await fetch(path,options);const data=await response.json();if(response.status===401){loginView();throw new Error(data.error || 'Entre novamente.');}if(!response.ok)throw new Error(data.error || 'Não foi possível concluir a operação.');return data;}
async function load(){const data=await api('/api/admin/state');students=data.students || [];studentHistory=Array.isArray(data.studentHistory)?data.studentHistory:[];debtors=Array.isArray(data.debtors)?data.debtors:[];dataVersion=data.dataVersion;$('loginView').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('loading').hidden=true;showPage('overview');render();await loadStorage();await loadReminders();render();}
function whatsappNumber(value) {
  const number = digits(value);
  if (number.length === 10 || number.length === 11) return '55' + number;
  return /^55\d{10,11}$/.test(number) ? number : '';
}
function fillWhatsAppMessage(student, template = whatsappMessageTemplate) {
  const values = {
    nome: student.name || '',
    plano: student.plan || 'seu plano',
    vencimento: dateLabel(student.expiresAt),
    valor: student.fee === '' || student.fee == null ? 'não informado' : money(student.fee)
  };
  return template.replace(/\{(nome|plano|vencimento|valor)\}/g, (_, key) => values[key]);
}
const pageCopy={overview:['Visão geral','Acompanhe alunos, vencimentos e valores da escola.'],automations:['Mensagens automáticas','Veja o status dos avisos de mensalidade enviados pela integração da Meta.'],students:['Alunos','Consulte e atualize cadastros, planos e próximos vencimentos.'],dues:['Vencimentos','Acompanhe mensalidades vencidas e os próximos vencimentos.'],payments:['Pagamentos e valores','Veja o faturamento previsto e as projeções mensais por dia de recebimento.'],settings:['Configurações','Confira o armazenamento e a conexão de WhatsApp da escola.'],messages:['Mensagens WhatsApp','Edite as mensagens que a equipe pode preencher antes de chamar cada aluno.'],events:['Eventos e avisos','Acesse o espaço reservado para eventos e comunicados da Bravo.'],feedback:['Feedback mensal','Acompanhe quantos alunos entraram e saíram em cada mês.'],debtors:['Devedores','Registre e acompanhe mensalidades, uniformes e inscrições pendentes.']};
function showPage(page){if(!pageCopy[page])page='overview';for(const button of document.querySelectorAll('[data-page]')){const selected=button.dataset.page===page;button.classList.toggle('active',selected);if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}for(const key of Object.keys(pageCopy))$(`page-${key}`).hidden=key!==page;$('pageTitle').textContent=pageCopy[page][0];$('pageDescription').textContent=pageCopy[page][1];$('studentTablePanel').hidden=page!=='students';$('newStudent').hidden=page!=='students';}
$('sidebarNav').addEventListener('click',event=>{const button=event.target.closest('[data-page]');if(button)showPage(button.dataset.page);});
function render(){const day=today(),query=$('search').value.trim().toLocaleLowerCase('pt-BR'),filter=$('filter').value,active=students.filter(s=>s.status==='Ativo'),late=s=>s.status==='Ativo'&&s.expiresAt&&s.expiresAt<day;
const monthlyTotal=active.reduce((sum,s)=>sum+(Number(s.fee)||0),0),monthKey=day.slice(0,7),currentMonthDue=active.filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s.expiresAt||'')&&s.expiresAt.slice(0,7)===monthKey),firstHalf=currentMonthDue.filter(s=>Number(s.expiresAt.slice(-2))<=15),secondHalf=currentMonthDue.filter(s=>Number(s.expiresAt.slice(-2))>15),overdueStudents=active.filter(late),overdueTotal=overdueStudents.reduce((sum,s)=>sum+(Number(s.fee)||0),0),revenueText=revenueVisible?money(monthlyTotal):'••••••';
$('total').textContent=students.length;$('active').textContent=active.length;$('overdue').textContent=overdueStudents.length;for(const id of ['revenue','monthlyRevenue'])$(id).textContent=revenueText;
const groupTotal=group=>group.reduce((sum,s)=>sum+(Number(s.fee)||0),0),groupValidCount=group=>group.filter(s=>s.expiresAt>=day).length,groupOverdueCount=group=>group.filter(s=>s.expiresAt<day).length,firstTotal=groupTotal(firstHalf.filter(s=>s.expiresAt>=day)),secondTotal=groupTotal(secondHalf.filter(s=>s.expiresAt>=day));
for(const [id,value] of [['receiptsDay5',firstTotal],['receiptsDay20',secondTotal],['receiptsOverdue',overdueTotal]])$(id).textContent=revenueVisible?money(value):'••••••';$('receiptsDay5Status').textContent=`${groupValidCount(firstHalf)} em dia · ${groupOverdueCount(firstHalf)} vencido(s)`;$('receiptsDay20Status').textContent=`${groupValidCount(secondHalf)} em dia · ${groupOverdueCount(secondHalf)} vencido(s)`;$('receiptsOverdueStatus').textContent=`${overdueStudents.length} aluno(s) com plano vencido`;
const todayDate=new Date(`${day}T00:00:00Z`),monthLabel=new Intl.DateTimeFormat('pt-BR',{month:'long',year:'numeric',timeZone:'America/Sao_Paulo'}).format(new Date(`${monthKey}-01T12:00:00-03:00`));$('financePeriod').textContent=`Projeção para ${monthLabel}`;$('projectionSummary').textContent=`${active.length} alunos ativos · ${revenueText} em mensalidades previstas no mês. Planos válidos são considerados pagos até o vencimento; planos vencidos entram como não pagos.`;
const distance=date=>Math.round((Date.parse(`${date}T00:00:00Z`)-todayDate.getTime())/86400000),activeWithDue=active.filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s.expiresAt||'')),dueLimit=new Date(todayDate);dueLimit.setUTCDate(dueLimit.getUTCDate()+7);const dueLimitText=dueLimit.toISOString().slice(0,10),dueStudents=activeWithDue.filter(s=>s.expiresAt<=dueLimitText).sort((a,b)=>a.expiresAt.localeCompare(b.expiresAt)||String(a.name).localeCompare(String(b.name),'pt-BR'));
$('duesOverdue').textContent=activeWithDue.filter(s=>s.expiresAt<day).length;$('duesToday').textContent=activeWithDue.filter(s=>s.expiresAt===day).length;$('duesSoon').textContent=activeWithDue.filter(s=>s.expiresAt>day&&s.expiresAt<=dueLimitText).length;$('dueRows').innerHTML=dueStudents.map(s=>{const expired=s.expiresAt<day,state=expired?'Vencida · não pago':s.expiresAt===day?'Vence hoje · em dia':'Vence em breve · em dia';return `<tr><td><strong>${esc(s.name)}</strong></td><td>${money(s.fee)}</td><td>${dateLabel(s.expiresAt)}</td><td><span class="pill ${expired?'late':''}">${state}</span></td></tr>`;}).join('');$('dueEmpty').hidden=dueStudents.length>0;renderFeedback();renderDebtors();
const eyeOpen='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
const eyeClosed='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.3 4.1M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.5 0 2.8-.4 4-1"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>';
for(const id of ['toggleRevenue','togglePaymentsRevenue']){const eye=$(id);eye.setAttribute('aria-label',revenueVisible?'Ocultar valor dos planos':'Mostrar valor dos planos');eye.setAttribute('aria-pressed',String(revenueVisible));eye.title=revenueVisible?'Ocultar valor':'Mostrar valor';eye.innerHTML=revenueVisible?eyeOpen:eyeClosed;}
const list=students.filter(s=>(!query || String(s.name).toLocaleLowerCase('pt-BR').includes(query) || (digits(query) && digits(s.phone).includes(digits(query)))) && (filter==='all' || filter==='active' && s.status==='Ativo' || filter==='inactive' && s.status==='Inativo' || filter==='late' && late(s) || filter==='today' && s.status==='Ativo' && s.expiresAt===day)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
$('rows').innerHTML=list.map(s=>{const overdue=s.expiresAt && s.expiresAt<day;const label=!s.expiresAt?'Sem vencimento':overdue?'Vencida · não pago':s.expiresAt===day?'Vence hoje · em dia':'Pago · em dia';const number=whatsappNumber(s.phone);const templateOptions=whatsappMessageTemplates.map((message,index)=>`<option value="${index}" ${index>0&&!message?'disabled':''}>${['Pagamento','Mensagem 2','Mensagem 3','Mensagem 4'][index]}${index>0&&!message?' (configure acima)':''}</option>`).join('');const initialMessage=fillWhatsAppMessage(s);const whatsapp=number?`<div class="whatsapp-send"><select data-message-choice aria-label="Tipo de mensagem para ${esc(s.name)}">${templateOptions}</select><a class="whatsapp-button" data-whatsapp-link href="https://wa.me/${number}?text=${encodeURIComponent(initialMessage)}" target="_blank" rel="noopener noreferrer" aria-label="Chamar ${esc(s.name)} no WhatsApp">Chamar no WhatsApp</a></div>`:'<span class="foot">Telefone inválido</span>';return `<tr><td><div class="student-name-actions"><strong>${esc(s.name)}</strong><div class="student-actions">${whatsapp}<button class="secondary table-action" data-edit="${esc(s.id)}" aria-label="Editar ${esc(s.name)}">Editar</button></div></div></td><td>${esc(s.phone)}</td><td>${esc(s.plan || '—')}</td><td>${s.fee==='' || s.fee==null?'Não informado':money(s.fee)}</td><td>${dateLabel(s.expiresAt)}</td><td><span class="pill ${overdue?'late':!s.expiresAt?'muted':''}">${label}</span></td><td><span class="pill ${s.status==='Ativo'?'':'muted'}">${esc(s.status || 'Inativo')}</span></td></tr>`;}).join('');$('empty').hidden=list.length>0;$('count').textContent=`${list.length} de ${students.length} alunos`;
}
function edit(id){const s=students.find(s=>s.id===id)||{};$('studentForm').reset();$('studentId').value=s.id||'';for(const field of ['name','phone','plan','fee','expiresAt','notes'])$(field).value=s[field]??'';$('status').value=['Ativo','Inativo','Experimental'].includes(s.status)?s.status:'Ativo';$('formTitle').textContent=s.id?'Editar aluno':'Cadastrar aluno';$('formError').textContent='';updatePlanOptions();$('studentDialog').showModal();$('name').focus();}
for(const id of ['toggleRevenue','togglePaymentsRevenue'])$(id).addEventListener('click',()=>{revenueVisible=!revenueVisible;render();});
$('search').addEventListener('input',render);$('filter').addEventListener('change',render);$('newStudent').addEventListener('click',()=>edit());$('cancel').addEventListener('click',()=>$('studentDialog').close());$('rows').addEventListener('click',event=>{const button=event.target.closest('[data-edit]');if(button)edit(button.dataset.edit);});
$('rows').addEventListener('change',event=>{const select=event.target.closest('[data-message-choice]');if(!select)return;const row=select.closest('tr'),link=row?.querySelector('[data-whatsapp-link]'),studentName=row?.querySelector('strong')?.textContent,student=students.find(item=>item.name===studentName);if(link&&student){const number=whatsappNumber(student.phone),template=whatsappMessageTemplates[Number(select.value)]||'';link.href=`https://wa.me/${number}?text=${encodeURIComponent(fillWhatsAppMessage(student,template))}`;}});
$('studentForm').addEventListener('submit',async event=>{event.preventDefault();const phone=digits($('phone').value);if(phone.length<10 || phone.length>15){$('formError').textContent='Informe um telefone com DDD, entre 10 e 15 dígitos.';return;}const id=$('studentId').value || crypto.randomUUID();const original=students.find(s=>s.id===id)||{};const updated={...original,id};for(const field of ['name','phone','plan','expiresAt','status','notes'])updated[field]=$(field).value.trim();updated.fee=Number($('fee').value);const next=students.some(s=>s.id===id)?students.map(s=>s.id===id?updated:s):[...students,updated];$('save').disabled=true;$('formError').textContent='';try{const result=await api('/api/admin/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({students:next,dataVersion})});dataVersion=result.dataVersion;students=next;studentHistory=Array.isArray(result.studentHistory)?result.studentHistory:studentHistory;render();$('studentDialog').close();$('notice').textContent='';}catch(error){$('formError').textContent=error.message;}finally{$('save').disabled=false;}});
$('loginForm').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;$('loginError').textContent='';try{await api('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value})});$('password').value='';await load();}catch(error){$('loginError').textContent=error.message;}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{try{await api('/api/logout',{method:'POST'});loginView();}catch(error){$('notice').textContent=error.message;}});

function renderFeedback(){const month=$('feedbackMonth').value||today().slice(0,7),events=studentHistory.filter(item=>item.date?.slice(0,7)===month).sort((a,b)=>String(b.date).localeCompare(String(a.date))||String(a.studentName||'').localeCompare(String(b.studentName||''),'pt-BR'));const gained=events.filter(item=>item.type==='gained').length,lost=events.filter(item=>item.type==='lost').length;$('studentsGained').textContent=gained;$('studentsLost').textContent=lost;$('studentsNet').textContent=(gained-lost>0?'+':'')+(gained-lost);$('studentsChanges').textContent=events.length;$('feedbackRows').innerHTML=events.map(item=>`<tr><td><strong>${esc(item.studentName)}</strong></td><td>${item.type==='gained'?'Ganhamos aluno':'Perdemos aluno'}</td><td>${dateLabel(item.date)}</td></tr>`).join('');$('feedbackEmpty').hidden=events.length>0;}
function renderDebtors(){const filter=$('debtorsFilter').value,automatic=students.filter(student=>student.status==='Ativo'&&student.expiresAt&&student.expiresAt<today()&&!debtors.some(item=>item.studentId===student.id&&item.category==='Mensalidade'&&item.dueDate===student.expiresAt)).map(student=>({id:`auto-${student.id}-${student.expiresAt}`,studentId:student.id,studentName:student.name,category:'Mensalidade',description:'Mensalidade atrasada',amount:student.fee,dueDate:student.expiresAt,notes:'Gerada automaticamente: o plano venceu e a data de vencimento ainda não foi atualizada.',status:'Pendente',automatic:true})),all=[...debtors,...automatic],open=all.filter(item=>(item.status||'Pendente')==='Pendente'),list=all.filter(item=>filter==='all'||filter==='open'&&(item.status||'Pendente')==='Pendente'||filter==='settled'&&item.status==='Quitado').sort((a,b)=>String(a.dueDate||'9999-99-99').localeCompare(String(b.dueDate||'9999-99-99'))||String(a.studentName||'').localeCompare(String(b.studentName||''),'pt-BR'));$('debtorSummary').textContent=`${open.length} pendência(s) em aberto`;$('newDebtor').disabled=false;$('newDebtor').title='Registrar pendência ou anotação';$('debtorRows').innerHTML=list.map(item=>{const student=students.find(s=>s.id===item.studentId),name=student?.name||item.studentName||(item.studentId?'Aluno removido':'Anotação avulsa'),amount=item.amount===''||item.amount==null?'—':money(item.amount),due=item.dueDate?dateLabel(item.dueDate):'—',settled=item.status==='Quitado';const actions=item.automatic?`<button class="secondary table-action" data-debtor-annotate="${esc(item.studentId)}">Anotar</button><button class="secondary table-action" data-debtor-student="${esc(item.studentId)}">Atualizar vencimento</button>`:`<button class="secondary table-action" data-debtor-edit="${esc(item.id)}">Editar</button><button class="secondary table-action" data-debtor-toggle="${esc(item.id)}">${settled?'Reabrir':'Marcar quitado'}</button>`;return `<tr><td><strong>${esc(name)}</strong></td><td>${esc(item.category)}</td><td>${esc(item.description)}</td><td>${amount}</td><td>${due}</td><td>${esc(item.notes||'—')}</td><td><span class="pill ${settled?'':'late'}">${settled?'Quitado':'Pendente'}</span></td><td><div class="student-actions">${actions}</div></td></tr>`;}).join('');$('debtorsEmpty').hidden=list.length>0;}
function editDebtor(id,studentId=''){const item=debtors.find(row=>row.id===id)||{};$('debtorForm').reset();$('debtorId').value=item.id||'';$('debtorStudent').innerHTML='<option value="">Sem vínculo com aluno</option>'+students.map(student=>`<option value="${esc(student.id)}">${esc(student.name)}</option>`).join('');if(item.studentId||studentId)$('debtorStudent').value=item.studentId||studentId;$('debtorName').value=item.studentName||'';$('debtorCategory').value=['Mensalidade','Uniforme','Campeonato','Outro'].includes(item.category)?item.category:'Mensalidade';$('debtorStatus').value=item.status==='Quitado'?'Quitado':'Pendente';$('debtorDescription').value=item.description||(studentId?'Mensalidade atrasada':'');$('debtorAmount').value=item.amount??(studentId?(students.find(student=>student.id===studentId)?.fee??''):'');$('debtorDueDate').value=item.dueDate||(studentId?(students.find(student=>student.id===studentId)?.expiresAt||''):'');$('debtorNotes').value=item.notes||(studentId?'Anote aqui os detalhes da cobrança.':'');$('debtorFormTitle').textContent=item.id?'Editar pendência':'Registrar pendência';$('debtorFormError').textContent='';$('debtorDialog').showModal();$('debtorStudent').focus();}
async function saveDebtors(next){const button=$('saveDebtor');button.disabled=true;$('debtorFormError').textContent='';try{const result=await api('/api/admin/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({students,dataVersion,debtors:next})});dataVersion=result.dataVersion;debtors=next;renderDebtors();$('debtorDialog').close();$('notice').textContent='Pendência salva.';}catch(error){$('debtorFormError').textContent=error.message;}finally{button.disabled=false;}}
$('feedbackMonth').value=today().slice(0,7);$('feedbackMonth').addEventListener('change',renderFeedback);$('debtorsFilter').addEventListener('change',renderDebtors);$('newDebtor').addEventListener('click',()=>editDebtor());$('cancelDebtor').addEventListener('click',()=>$('debtorDialog').close());$('debtorForm').addEventListener('submit',async event=>{event.preventDefault();const id=$("debtorId").value||crypto.randomUUID(),student=students.find(item=>item.id===$("debtorStudent").value),studentName=student?.name||$("debtorName").value.trim(),description=$("debtorDescription").value.trim(),notes=$("debtorNotes").value.trim(),amount=$("debtorAmount").value;if(!description&&!notes&&amount===""){$("debtorFormError").textContent="Informe uma descrição, anotação ou valor.";return;}const original=debtors.find(item=>item.id===id)||{},entry={...original,id,studentId:student?.id||"",studentName,category:$("debtorCategory").value,description,amount:amount===""?"":Number(amount),dueDate:$("debtorDueDate").value,notes,status:$("debtorStatus").value,updatedAt:new Date().toISOString(),createdAt:original.createdAt||new Date().toISOString()},next=debtors.some(item=>item.id===id)?debtors.map(item=>item.id===id?entry:item):[...debtors,entry];await saveDebtors(next);});$('debtorRows').addEventListener('click',async event=>{const annotate=event.target.closest('[data-debtor-annotate]'),updateStudent=event.target.closest('[data-debtor-student]'),editButton=event.target.closest('[data-debtor-edit]'),toggle=event.target.closest('[data-debtor-toggle]');if(annotate){editDebtor('',annotate.dataset.debtorAnnotate);return;}if(updateStudent){edit(updateStudent.dataset.debtorStudent);return;}if(editButton){editDebtor(editButton.dataset.debtorEdit);return;}if(toggle){const next=debtors.map(item=>item.id===toggle.dataset.debtorToggle?{...item,status:item.status==='Quitado'?'Pendente':'Quitado',updatedAt:new Date().toISOString()}:item);await saveDebtors(next);}});
(async()=>{try{const data=await api('/api/session');if(data.authenticated)await load();else loginView();}catch(error){loginView();$('loginError').textContent=error.message;}})();

async function loadReminders() {
  try {
    const data = await api('/api/admin/reminders');
    whatsappMessageTemplate = data.messageTemplate || defaultMessageTemplate;
    whatsappMessageTemplates = Array.isArray(data.messageTemplates) ? data.messageTemplates : [whatsappMessageTemplate, '', '', ''];
    whatsappMessageTemplates = [whatsappMessageTemplate, ...whatsappMessageTemplates.slice(1, 4)];
    for (let index = 0; index < 4; index++) $(`whatsappMessageTemplate${index || ''}`).value = whatsappMessageTemplates[index] || '';
    dataVersion = data.dataVersion;
    $('reminderStatus').textContent = data.ready ? 'Automação ativada. Os vencimentos são verificados ao iniciar o sistema e a cada hora.' : 'Envio automático desligado. É necessário conectar a conta de WhatsApp da escola e configurar o modelo aprovado de mensagem.';
    const counts = {};
    for (const record of data.records) counts[record.status] = (counts[record.status] || 0) + 1;
    $('reminderSummary').textContent = `${counts.accepted || 0} avisos aceitos pelo WhatsApp (entrega não confirmada). ${counts.failed || 0} falhas. ${(counts.unknown || 0) + (counts.pending || 0)} envios sem confirmação. Envios com falha ou sem confirmação precisam de revisão e não são repetidos automaticamente.`;
  } catch (error) { $('reminderStatus').textContent = error.message; }
}

async function loadStorage() {
  try {
    const data = await api('/api/admin/storage');
    $('storageStatus').textContent = data.backend === 'supabase' && data.connected
      ? 'Banco externo conectado. Os cadastros ficam no Supabase e não dependem do arquivo temporário do Render.'
      : 'Armazenamento local: no Render Free, os cadastros podem ser perdidos em reinícios ou atualizações. Conecte o banco externo antes de cadastrar dados reais.';
  } catch (error) { $('storageStatus').textContent = error.message; }
}

function updatePlanOptions() {
  for (const button of document.querySelectorAll('[data-plan]')) {
    button.setAttribute('aria-pressed', String(button.dataset.plan === $('plan').value.trim()));
  }
}
for (const button of document.querySelectorAll('[data-plan]')) {
  button.addEventListener('click', () => {
    $('plan').value = button.dataset.plan;
    updatePlanOptions();
  });
}
$('plan').addEventListener('input', updatePlanOptions);

$('connectWhatsApp').addEventListener('click', () => {
  $('whatsappConnectionStatus').textContent = '';
  $('whatsappDialog').showModal();
});
$('closeWhatsApp').addEventListener('click', () => $('whatsappDialog').close());
$('verifyWhatsApp').addEventListener('click', async () => {
  $('verifyWhatsApp').disabled = true;
  $('whatsappConnectionStatus').textContent = 'Verificando a conexão com a Meta…';
  try {
    const data = await api('/api/admin/whatsapp/verify', { method: 'POST' });
    $('whatsappConnectionStatus').textContent = data.connected
      ? `Número conectado: ${data.phone}${data.name ? ' · ' + data.name : ''}. ${data.message}`
      : data.message;
  } catch (error) { $('whatsappConnectionStatus').textContent = error.message; }
  finally { $('verifyWhatsApp').disabled = false; }
});

$('saveMessageTemplate').addEventListener('click', async () => {
  const button = $('saveMessageTemplate'), messageTemplates = [0,1,2,3].map(index => $(`whatsappMessageTemplate${index || ''}`).value.trim()), messageTemplate = messageTemplates[0];
  $('messageTemplateStatus').className = 'message-status';
  $('messageTemplateStatus').textContent = '';
  if (!messageTemplate) { $('messageTemplateStatus').textContent = 'Preencha a mensagem de pagamento antes de salvar.'; return; }
  if (messageTemplates.some(message => message.length > 1500)) { $('messageTemplateStatus').textContent = 'Cada mensagem pode ter até 1.500 caracteres.'; return; }
  button.disabled = true;
  try {
    const result = await api('/api/admin/reminder-message', { method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messageTemplate, messageTemplates, dataVersion }) });
    whatsappMessageTemplate = messageTemplate; whatsappMessageTemplates = messageTemplates; dataVersion = result.dataVersion; render();
    $('messageTemplateStatus').className = 'message-status success';
    $('messageTemplateStatus').textContent = 'Mensagem salva. Os botões do WhatsApp usarão esse texto.';
  } catch (error) { $('messageTemplateStatus').textContent = error.message; }
  finally { button.disabled = false; }
});

