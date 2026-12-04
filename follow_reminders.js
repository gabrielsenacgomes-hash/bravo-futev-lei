'use strict';

// Persistent delivery ledger prevents repeated notices for the same due date.
const crypto = require('node:crypto');
function reminderConfig(env = process.env) {
  const names = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_NAME', 'WHATSAPP_GRAPH_VERSION'];
  const missing = names.filter(name => !env[name]);
  return { enabled: env.WHATSAPP_REMINDERS_ENABLED === 'true', missing,
    ready: env.WHATSAPP_REMINDERS_ENABLED === 'true' && missing.length === 0 };
}
function brazilDate(now) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const p = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function whatsappPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  // Local Brazilian numbers include DDD; international numbers must include 55.
  if (digits.length === 10 || digits.length === 11) return '55' + digits;
  if (/^55\d{10,11}$/.test(digits)) return digits;
  return null;
}
async function runReminders({ readData, saveData, env = process.env, fetchImpl = fetch, now = new Date() }) {
  if (!reminderConfig(env).ready) return;
  if (!/^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION) || !/^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID)) throw new Error('Configuração do WhatsApp inválida.');
  const day = brazilDate(now);
  const candidates = (await readData()).students.filter(student => student.status === 'Ativo' && /^\d{4}-\d{2}-\d{2}$/.test(student.expiresAt || '') && student.expiresAt < day);
  for (const candidate of candidates) {
    const data = await readData();
    const student = data.students.find(item => item.id === candidate.id);
    if (!student || student.status !== 'Ativo' || student.expiresAt !== candidate.expiresAt) continue;
    const key = crypto.createHash('sha256').update(`${student.id}:${student.expiresAt}`).digest('hex');
    data.reminders ||= {};
    if (data.reminders[key]) continue;
    const to = whatsappPhone(student.phone);
    if (!to) continue;
    // Save before sending: an interrupted request must not trigger duplicate delivery.
    data.reminders[key] = { studentId: student.id, dueDate: student.expiresAt, attemptedAt: now.toISOString(), status: 'pending' };
    await saveData(data);
    let result;
    try {
      const response = await fetchImpl(`https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
        method: 'POST', headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(20000), body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: {
          name: env.WHATSAPP_TEMPLATE_NAME, language: { code: env.WHATSAPP_TEMPLATE_LANGUAGE || 'pt_BR' },
          components: [{ type: 'body', parameters: [student.name, student.expiresAt.split('-').reverse().join('/'), new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(student.fee) || 0)].map(text => ({ type: 'text', text })) }]
        } })
      });
      const body = await response.json();
      result = response.ok && body.messages?.[0]?.id
        ? { status: 'accepted', messageId: body.messages[0].id }
        : { status: 'failed', httpStatus: response.status };
    } catch {
      result = { status: 'unknown' };
    }
    const latest = await readData();
    latest.reminders ||= {};
    latest.reminders[key] = { ...data.reminders[key], ...result };
    await saveData(latest);
  }
}
module.exports = { reminderConfig, runReminders, whatsappPhone };

async function verifyWhatsAppConnection({ env = process.env, fetchImpl = fetch } = {}) {
  const missing = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_GRAPH_VERSION'].filter(name => !env[name]);
  if (missing.length) return { connected: false, missing, message: 'A conta ainda não foi configurada. Conclua os passos de conexão abaixo.' };
  if (!/^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION) || !/^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID)) return { connected: false, message: 'Confira o identificador do número e a versão da API nas configurações do Render.' };
  try {
    const response = await fetchImpl(`https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}?fields=display_phone_number,verified_name`, {
      headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}` }, signal: AbortSignal.timeout(15000)
    });
    if (!response.ok) return { connected: false, message: 'O WhatsApp não autorizou a consulta. Confira a chave, suas permissões e o identificador do número.' };
    const data = await response.json();
    if (!data.id || !data.display_phone_number) return { connected: false, message: 'O WhatsApp não retornou um número válido para esta conta.' };
    return { connected: true, phone: data.display_phone_number, name: data.verified_name || '', message: 'Número verificado na Meta. Para os avisos automáticos, o modelo de mensagem também precisa estar aprovado e a automação ativada.' };
  } catch { return { connected: false, message: 'Não foi possível consultar o WhatsApp agora. Tente novamente em instantes.' }; }
}
module.exports.verifyWhatsAppConnection = verifyWhatsAppConnection;

function announcementConfig(env = process.env) {
  const names = ['WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_GRAPH_VERSION', 'WHATSAPP_ANNOUNCEMENT_TEMPLATE_NAME'];
  const missing = names.filter(name => !env[name]);
  return { enabled: env.WHATSAPP_ANNOUNCEMENTS_ENABLED === 'true', missing, ready: env.WHATSAPP_ANNOUNCEMENTS_ENABLED === 'true' && missing.length === 0 };
}
async function runAnnouncements({ readData, saveData, env = process.env, fetchImpl = fetch, now = new Date() }) {
  if (!announcementConfig(env).ready) return;
  if (!/^v\d+\.\d+$/.test(env.WHATSAPP_GRAPH_VERSION) || !/^\d+$/.test(env.WHATSAPP_PHONE_NUMBER_ID)) return;
  const due = (await readData()).announcements || [];
  for (const item of due.filter(entry => entry.status === 'scheduled' && Date.parse(entry.scheduledAt) <= now.valueOf())) {
    for (const studentId of item.studentIds || []) {
      let data = await readData(); data.announcements ||= [];
      const current = data.announcements.find(entry => entry.id === item.id);
      if (!current || current.status !== 'scheduled' || current.deliveries?.[studentId]) continue;
      const student = data.students.find(entry => entry.id === studentId);
      const to = student?.status === 'Ativo' ? whatsappPhone(student.phone) : null;
      if (!to) { current.deliveries ||= {}; current.deliveries[studentId] = { status: 'skipped', reason: 'Aluno inativo ou telefone inválido' }; await saveData(data); continue; }
      current.deliveries ||= {}; current.deliveries[studentId] = { status: 'pending', attemptedAt: now.toISOString() }; await saveData(data);
      let result;
      try {
        const response = await fetchImpl(`https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
          method: 'POST', headers: { Authorization: `Bearer ${env.WHATSAPP_ACCESS_TOKEN}`, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
          body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: { name: env.WHATSAPP_ANNOUNCEMENT_TEMPLATE_NAME, language: { code: env.WHATSAPP_ANNOUNCEMENT_TEMPLATE_LANGUAGE || 'pt_BR' }, components: [{ type: 'body', parameters: [{ type: 'text', text: student.name }, { type: 'text', text: current.message }] }] } })
        });
        const body = await response.json(); result = response.ok && body.messages?.[0]?.id ? { status: 'accepted', messageId: body.messages[0].id } : { status: 'failed', httpStatus: response.status };
      } catch { result = { status: 'unknown' }; }
      data = await readData(); data.announcements ||= [];
      const latest = data.announcements.find(entry => entry.id === item.id);
      if (latest) latest.deliveries[studentId] = { ...latest.deliveries[studentId], ...result };
      await saveData(data);
    }
    const data = await readData(); data.announcements ||= []; const latest = data.announcements.find(entry => entry.id === item.id);
    if (latest && (latest.studentIds || []).every(id => ['accepted','failed','unknown','skipped'].includes(latest.deliveries?.[id]?.status))) { latest.status = 'completed'; latest.completedAt = now.toISOString(); await saveData(data); }
  }
}
module.exports.announcementConfig = announcementConfig;
module.exports.runAnnouncements = runAnnouncements;