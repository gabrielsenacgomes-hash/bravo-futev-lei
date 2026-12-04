'use strict';
const $ = id => document.getElementById(id);
const money = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(value) || 0);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const digits = value => String(value || '').replace(/\D/g, '');
function today() { const parts = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()); const p=Object.fromEntries(parts.map(x=>[x.type,x.value])); return `${p.year}-${p.month}-${p.day}`; }
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : 'Não informado';
let students = [], dataVersion;
let revenueVisible = false;
const defaultMessageTemplate = 'Olá, {nome}! Aqui é da Bravo Futevôlei. Estou entrando em contato sobre seu plano {plano}, com vencimento em {vencimento}. O valor do plano é {valor}. Como posso ajudar?';
let whatsappMessageTemplates = [defaultMessageTemplate, '', '', ''];
let whatsappMessageTemplate = defaultMessageTemplate;
function loginView(){students=[]; $('rows').replaceChildren(); $('dashboard').hidden=true; $('logout').hidden=true; $('loginView').hidden=false; $('loading').hidden=true; $('studentDialog').close();$('whatsappDialog').close();}
async function api(path, options){const response=await fetch(path,options);const data=await response.json();if(response.status===401){loginView();throw new Error(data.error || 'Entre novamente.');}if(!response.ok)throw new Error(data.error || 'Não foi possível concluir a operação.');return data;}
async function load(){const data=await api('/api/admin/state');students=data.students || [];dataVersion=data.dataVersion;$('loginView').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false;$('loading').hidden=true;showPage('overview');render();await loadStorage();await loadReminders();await loadAnnouncements();renderAnnouncementRecipients();render();}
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
const pageCopy={overview:['Visão geral','Acompanhe alunos, vencimentos e valores da escola.'],dues:['Vencimentos','Consulte os alunos e acompanhe os próximos vencimentos.'],payments:['Pagamentos e valores','Consulte os valores cadastrados por aluno e o total previsto dos planos ativos.'],settings:['Configurações','Confira o armazenamento e a conexão de WhatsApp da escola.'],messages:['Mensagens WhatsApp','Gerencie as mensagens para alunos e acompanhe a automação do WhatsApp.'],events:['Eventos e avisos','Agende avisos e eventos para os alunos pelo WhatsApp.']};
function showPage(page){if(!pageCopy[page])page='overview';for(const button of document.querySelectorAll('[data-page]')){const selected=button.dataset.page===page;button.classList.toggle('active',selected);if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}for(const key of Object.keys(pageCopy))$(`page-${key}`).hidden=key!==page;$('pageTitle').textContent=pageCopy[page][0];$('pageDescription').textContent=pageCopy[page][1];const showTable=page==='dues'||page==='payments';$('studentTablePanel').hidden=!showTable;if(showTable){const slot=$(page==='dues'?'dueTableSlot':'paymentTableSlot');slot.append($('studentTablePanel'));$('studentTableTitle').textContent=page==='dues'?'Alunos e vencimentos':'Valores por aluno';}}
$('sidebarNav').addEventListener('click',event=>{const button=event.target.closest('[data-page]');if(button)showPage(button.dataset.page);});
function render(){const day=today(),query=$('search').value.trim().toLocaleLowerCase('pt-BR'),filter=$('filter').value;const active=students.filter(s=>s.status==='Ativo');const late=s=>s.status==='Ativo' && s.expiresAt && s.expiresAt<day;
$('total').textContent=students.length;$('active').textContent=active.length;$('overdue').textContent=students.filter(late).length;const revenueTotal=money(active.reduce((sum,s)=>sum+(Number(s.fee)||0),0)),revenueText=revenueVisible?revenueTotal:'••••••';
for(const id of ['revenue','paymentsRevenue'])$(id).textContent=revenueText;
const eyeOpen='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
const eyeClosed='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18M10.6 5.2A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a16 16 0 0 1-3.3 4.1M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7c1.5 0 2.8-.4 4-1"></path><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"></path></svg>';
for(const id of ['toggleRevenue','togglePaymentsRevenue']){const eye=$(id);eye.setAttribute('aria-label',revenueVisible?'Ocultar valor dos planos':'Mostrar valor dos planos');eye.setAttribute('aria-pressed',String(revenueVisible));eye.title=revenueVisible?'Ocultar valor':'Mostrar valor';eye.innerHTML=revenueVisible?eyeOpen:eyeClosed;}
const list=students.filter(s=>(!query || String(s.name).toLocaleLowerCase('pt-BR').includes(query) || (digits(query) && digits(s.phone).includes(digits(query)))) && (filter==='all' || filter==='active' && s.status==='Ativo' || filter==='inactive' && s.status==='Inativo' || filter==='late' && late(s) || filter==='today' && s.status==='Ativo' && s.expiresAt===day)).sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
$('rows').innerHTML=list.map(s=>{const overdue=s.expiresAt && s.expiresAt<day;const label=!s.expiresAt?'Sem vencimento':overdue?'Vencida':s.expiresAt===day?'Vence hoje':'A vencer';const number=whatsappNumber(s.phone);const templateOptions=whatsappMessageTemplates.map((message,index)=>`<option value="${index}" ${index>0&&!message?'disabled':''}>${['Pagamento','Mensagem 2','Mensagem 3','Mensagem 4'][index]}${index>0&&!message?' (configure acima)':''}</option>`).join('');const initialMessage=fillWhatsAppMessage(s);const whatsapp=number?`<div class="whatsapp-send"><select data-message-choice aria-label="Tipo de mensagem para ${esc(s.name)}">${templateOptions}</select><a class="whatsapp-button" data-whatsapp-link href="https://wa.me/${number}?text=${encodeURIComponent(initialMessage)}" target="_blank" rel="noopener noreferrer" aria-label="Chamar ${esc(s.name)} no WhatsApp">Chamar no WhatsApp</a></div>`:'<span class="foot">Telefone inválido</span>';return `<tr><td><strong>${esc(s.name)}</strong></td><td>${esc(s.phone)}</td><td>${esc(s.plan || '—')}</td><td>${s.fee==='' || s.fee==null?'Não informado':money(s.fee)}</td><td>${dateLabel(s.expiresAt)}</td><td><span class="pill ${overdue?'late':!s.expiresAt?'muted':''}">${label}</span></td><td><span class="pill ${s.status==='Ativo'?'':'muted'}">${esc(s.status || 'Inativo')}</span></td><td><div class="student-actions">${whatsapp}<button class="secondary table-action" data-edit="${esc(s.id)}" aria-label="Editar ${esc(s.name)}">Editar</button></div></td></tr>`;}).join('');$('empty').hidden=list.length>0;$('count').textContent=`${list.length} de ${students.length} alunos`;
}
function edit(id){const s=students.find(s=>s.id===id)||{};$('studentForm').reset();$('studentId').value=s.id||'';for(const field of ['name','phone','plan','fee','expiresAt','notes'])$(field).value=s[field]??'';$('status').value=['Ativo','Inativo','Experimental'].includes(s.status)?s.status:'Ativo';$('formTitle').textContent=s.id?'Editar aluno':'Cadastrar aluno';$('formError').textContent='';updatePlanOptions();$('studentDialog').showModal();$('name').focus();}
for(const id of ['toggleRevenue','togglePaymentsRevenue'])$(id).addEventListener('click',()=>{revenueVisible=!revenueVisible;render();});
$('search').addEventListener('input',render);$('filter').addEventListener('change',render);$('newStudent').addEventListener('click',()=>edit());$('cancel').addEventListener('click',()=>$('studentDialog').close());$('rows').addEventListener('click',event=>{const button=event.target.closest('[data-edit]');if(button)edit(button.dataset.edit);});
$('rows').addEventListener('change',event=>{const select=event.target.closest('[data-message-choice]');if(!select)return;const row=select.closest('tr'),link=row?.querySelector('[data-whatsapp-link]'),studentName=row?.querySelector('strong')?.textContent,student=students.find(item=>item.name===studentName);if(link&&student){const number=whatsappNumber(student.phone),template=whatsappMessageTemplates[Number(select.value)]||'';link.href=`https://wa.me/${number}?text=${encodeURIComponent(fillWhatsAppMessage(student,template))}`;}});
$('studentForm').addEventListener('submit',async event=>{event.preventDefault();const phone=digits($('phone').value);if(phone.length<10 || phone.length>15){$('formError').textContent='Informe um telefone com DDD, entre 10 e 15 dígitos.';return;}const id=$('studentId').value || crypto.randomUUID();const original=students.find(s=>s.id===id)||{};const updated={...original,id};for(const field of ['name','phone','plan','expiresAt','status','notes'])updated[field]=$(field).value.trim();updated.fee=Number($('fee').value);const next=students.some(s=>s.id===id)?students.map(s=>s.id===id?updated:s):[...students,updated];$('save').disabled=true;$('formError').textContent='';try{const result=await api('/api/admin/state',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({students:next,dataVersion})});dataVersion=result.dataVersion;students=next;render();$('studentDialog').close();$('notice').textContent='';}catch(error){$('formError').textContent=error.message;}finally{$('save').disabled=false;}});
$('loginForm').addEventListener('submit',async event=>{event.preventDefault();const button=event.submitter;button.disabled=true;$('loginError').textContent='';try{await api('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:$('password').value})});$('password').value='';await load();}catch(error){$('loginError').textContent=error.message;}finally{button.disabled=false;}});
$('logout').addEventListener('click',async()=>{try{await api('/api/logout',{method:'POST'});loginView();}catch(error){$('notice').textContent=error.message;}});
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

let announcementReady = false;
function renderAnnouncementRecipients() {
  const active = students.filter(student => student.status === 'Ativo').sort((a,b)=>String(a.name).localeCompare(String(b.name),'pt-BR'));
  const target = $('announcementRecipients'); if (!target) return;
  target.innerHTML = active.length ? active.map(student => { const number=whatsappNumber(student.phone); return `<label style="display:flex;gap:10px;align-items:center;padding:8px;border-bottom:1px solid #eceee5"><input type="checkbox" data-announcement-student value="${esc(student.id)}" ${number?'':'disabled'} style="width:auto"> <span>${esc(student.name)} <small>· ${esc(student.phone || 'Sem telefone válido')}</small></span></label>`; }).join('') : '<p class="foot">Nenhum aluno ativo cadastrado.</p>';
}
async function loadAnnouncements() {
  try {
    const data = await api('/api/admin/announcements'); announcementReady = !!data.ready;
    $('announcementStatus').textContent = data.ready ? 'Envio automático disponível. Confira os destinatários e a data antes de agendar.' : `Agendamento indisponível. Configure no Render: ${data.missing.join(', ') || 'WHATSAPP_ANNOUNCEMENTS_ENABLED=true'} e ative o envio após aprovar o modelo.`;
    $('scheduleAnnouncement').disabled = !announcementReady;
    const entries = [...(data.announcements || [])].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt)));
    $('announcementList').innerHTML = entries.length ? entries.map(item => { const counts={}; for(const delivery of Object.values(item.deliveries||{})) counts[delivery.status]=(counts[delivery.status]||0)+1; const when=new Date(item.scheduledAt).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'}); const summary=`${counts.accepted||0} aceitos · ${counts.failed||0} falhas · ${(counts.unknown||0)+(counts.pending||0)} sem confirmação`; return `<article class="message-box"><strong>${esc(item.title)}</strong><p>${esc(when)} · ${item.status==='scheduled'?'Agendado':item.status==='completed'?'Processado':esc(item.status)}</p><p>${esc(item.message)}</p><small>${(item.studentIds||[]).length} destinatário(s) · ${esc(summary)}</small></article>`; }).join('') : '<p class="foot">Nenhum evento ou aviso agendado.</p>';
  } catch (error) { $('announcementStatus').textContent = error.message; $('scheduleAnnouncement').disabled = true; }
}
$('selectAllAnnouncementStudents').addEventListener('click', () => { for (const checkbox of document.querySelectorAll('[data-announcement-student]:not(:disabled)')) checkbox.checked = true; });
$('announcementForm').addEventListener('submit', async event => {
  event.preventDefault(); const button=$('scheduleAnnouncement'), chosen=[...document.querySelectorAll('[data-announcement-student]:checked')].map(input=>input.value), local=$('announcementAt').value;
  $('announcementFormStatus').className='message-status'; $('announcementFormStatus').textContent='';
  if (!announcementReady) { $('announcementFormStatus').textContent='Configure o modelo aprovado e a integração do WhatsApp no Render antes de agendar.'; return; }
  if (!chosen.length) { $('announcementFormStatus').textContent='Selecione pelo menos um aluno.'; return; }
  if (!local || new Date(local).valueOf() <= Date.now()) { $('announcementFormStatus').textContent='Escolha uma data e hora futuras.'; return; }
  button.disabled=true;
  try {
    await api('/api/admin/announcements',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:$('announcementTitle').value,message:$('announcementMessage').value,scheduledAt:new Date(local).toISOString(),studentIds:chosen})});
    $('announcementForm').reset(); $('announcementFormStatus').className='message-status success'; $('announcementFormStatus').textContent='Aviso agendado. O servidor fará o envio automaticamente na data/hora escolhida.'; await loadAnnouncements();
  } catch(error) { $('announcementFormStatus').textContent=error.message; }
  finally { button.disabled=!announcementReady; }
});